import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { consumeReauthReturn } from '../../access/reauth';

const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

describe('CancelPixKeyLinkPage (/cancelar-troca-pix)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('troca: não lê dados ao abrir, limpa fragmento, cancela só no POST sob StrictMode e oferece Sair de todos os aparelhos (RN10)', async () => {
    const user = userEvent.setup();
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      calls.push(req);
      if (req.method === 'POST' && req.path === '/v1/pix-key-cancellations') {
        return Response.json({ canceled: true });
      }
      if (req.method === 'GET' && req.path === '/v1/me') {
        return apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container, router } = renderRoute({
      url: '/cancelar-troca-pix#t=tok-cancel-1',
      strict: true,
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Cancelar a troca da chave Pix' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A chave atual continua valendo.')).toBeInTheDocument();
    // Um botão só e zero chamadas à API ao abrir.
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(calls).toHaveLength(0);
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Troca cancelada' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Se não foi você, saia de todos os aparelhos.')).toBeInTheDocument();
    expect(calls[0]).toMatchObject({
      method: 'POST',
      path: '/v1/pix-key-cancellations',
      body: { token: 'tok-cancel-1' },
    });

    // Sem sessão, Sair de todos os aparelhos leva a /entrar?next=/app/configuracoes/acesso (396(3)).
    await user.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fapp%2Fconfiguracoes%2Facesso');
    // Depois do login, o perfil do casal é ativado e a pessoa chega a Configurações › Acesso.
    expect(consumeReauthReturn({ returnPath: '/app/configuracoes/acesso' })).toEqual({
      path: '/app/configuracoes/acesso',
      profile: 'couple',
    });
  });

  it('primeira chave (#t=…&p=cadastro): textos do cadastro (decisão 383(1))', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'POST' && req.path === '/v1/pix-key-cancellations') {
        return Response.json({ canceled: true });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container } = renderRoute({
      url: '/cancelar-troca-pix#t=tok-first-cancel&p=cadastro',
      strict: true,
    });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Cancelar o cadastro da chave Pix' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A chave deste pedido não vai para o site.')).toBeInTheDocument();
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Cancelar o cadastro' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cadastro cancelado' }),
    ).toBeInTheDocument();
    expect(screen.getByText('A chave deste pedido não vai para o site.')).toBeInTheDocument();
  });

  it('exibe erro 404 distinto para troca vs cadastro', async () => {
    const user = userEvent.setup();
    mockApi(() => apiError({ status: 404, body: { error: 'PIX_KEY_NOT_FOUND' } }));

    const first = renderRoute({ url: '/cancelar-troca-pix#t=bad' });
    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));
    expect(
      await screen.findByText(
        'Este link não vale mais. Se você não reconhecer a chave Pix no Kore, escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
    first.unmount();

    renderRoute({ url: '/cancelar-troca-pix#t=bad&p=cadastro' });
    await user.click(screen.getByRole('button', { name: 'Cancelar o cadastro' }));
    expect(
      await screen.findByText(
        'Este link não vale mais. Se a chave já foi confirmada e você não a reconhece, desligue a seção Presentes no Editor do site, salve e escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
  });

  it('mantém o botão na tela em 429 e erro de rede', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    mockApi(() => {
      attempt += 1;
      if (attempt === 1) {
        return apiError({ status: 429, body: { error: 'RATE_LIMITED' } });
      }
      throw new TypeError('Failed to fetch');
    });

    renderRoute({ url: '/cancelar-troca-pix#t=tok-retry' });

    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));
    expect(
      await screen.findByText('Muitas tentativas seguidas. Espere um pouco e tente de novo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar a troca' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));
    expect(
      await screen.findByText('Não foi possível cancelar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar a troca' })).toBeInTheDocument();
  });

  it('com sessão ativa, Sair de todos os aparelhos abre confirmação e chama logout-all', async () => {
    const user = userEvent.setup();
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      calls.push(req);
      if (req.method === 'POST' && req.path === '/v1/pix-key-cancellations') {
        return Response.json({ canceled: true });
      }
      if (req.method === 'GET' && req.path === '/v1/me') {
        return Response.json({
          user: { id: 'u-ana', name: 'Ana', email: 'ana@exemplo.com', platformRole: 'none' },
          activeProfile: 'couple',
          authenticatedAt: '2026-09-27T12:00:00Z',
          memberships: [],
          profiles: ['couple'],
          lastProfileOnDevice: 'couple',
          planner: null,
          referrer: null,
          plannerSignupEnabled: true,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/auth/logout-all') {
        return new Response(null, { status: 204 });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({ url: '/cancelar-troca-pix#t=tok-ok' });
    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));
    await user.click(await screen.findByRole('button', { name: 'Sair de todos os aparelhos' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Sair de todos os aparelhos?' });
    expect(dialog).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sair de todos' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(calls.some((call) => call.path === '/v1/auth/logout-all')).toBe(true);
    expect(await screen.findByRole('textbox', { name: em('E-mail') })).toBeInTheDocument();
  });

  it('dois cliques no cancelar pelo link mandam um POST só', async () => {
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      if (req.method === 'POST' && req.path === '/v1/pix-key-cancellations') {
        calls.push(req);
        return new Promise<Response>(() => undefined);
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/cancelar-troca-pix#t=tok-double' });

    const cancel = screen.getByRole('button', { name: 'Cancelar a troca' });
    act(() => {
      cancel.click();
      cancel.click();
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls).toHaveLength(1);
  });
});
