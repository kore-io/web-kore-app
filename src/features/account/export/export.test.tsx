import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { consumeReauthReturn } from '../../access/reauth';

const em = (text: string) => text.replaceAll('-mail', '-⁠mail');

const me = ({
  cancelableUntil = null as string | null,
  platformRole = 'none',
  deletion = null as { accessEndsAt: string } | null,
} = {}) => ({
  user: {
    id: 'u1',
    name: 'Rafael Dias',
    email: 'rafael@kore.com.br',
    platformRole,
    emailChange: { availableAt: null, cancelableUntil },
    deletion,
  },
  activeProfile: 'seller',
  authenticatedAt: new Date().toISOString(),
  memberships: [],
  profiles: ['seller'],
  lastProfileOnDevice: 'seller',
  planner: null,
  referrer: null,
  plannerSignupEnabled: false,
  identities: [{ provider: 'email' }],
  eventStaffAccesses: [],
});

const sent = () =>
  Response.json(
    { emailMasked: 'r***@kore.com.br', expiresAt: '2026-12-13T12:00:00.000Z' },
    { status: 202 },
  );

const file = () =>
  new Response('{"account":{}}', {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="meus-dados-kore.json"',
    },
  });

function api({
  signedIn = true,
  meBody = me(),
  request = sent,
  download = file,
}: {
  signedIn?: boolean;
  meBody?: ReturnType<typeof me>;
  request?: () => Response;
  download?: () => Response;
} = {}) {
  const calls: { path: string; body: unknown }[] = [];
  let session = signedIn;
  mockApi((req) => {
    if (req.method === 'POST' && req.path === '/v1/auth/logout') {
      session = false;
      return new Response(null, { status: 204 });
    }
    if (req.path === '/v1/me') {
      return session
        ? Response.json(meBody)
        : apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
    }
    if (req.method === 'POST' && req.path === '/v1/me/data-export') {
      calls.push(req);
      return request();
    }
    if (req.method === 'POST' && req.path === '/v1/me/data-export/download') {
      calls.push(req);
      return download();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

const askButton = () => screen.findByRole('button', { name: 'Receber o link' });

beforeEach(() => {
  window.sessionStorage.clear();
});

describe('Minha conta › Exportar meus dados (Conta RN20 e RN21)', () => {
  it('um pedido no clique duplo; o e-mail mascarado e as 24 horas, sem baixar nada', async () => {
    const calls = api();
    const { container } = renderRoute({ url: '/conta' });
    await userEvent.dblClick(await askButton());
    expect(await screen.findByText(em('Confira seu e-mail'))).toBeInTheDocument();
    expect(
      screen.getByText('Enviamos o link para r***@kore.com.br. Ele vale por 24 horas.'),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Receber o link' })).toBeNull();
    await expectNoA11yViolations({ container });
  });

  it('com o Cancelar da troca de e-mail valendo: desabilitado, com a data, sem pedir', async () => {
    const calls = api({ meBody: me({ cancelableUntil: '2099-03-10T15:00:00.000Z' }) });
    renderRoute({ url: '/conta' });
    const button = await askButton();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(/poderá exportar os dados a partir de/);
    await userEvent.click(button);
    expect(calls).toHaveLength(0);
  });

  it('nos 7 dias da exclusão: travado, com o motivo e o Cancelar, sem pedir (RN09)', async () => {
    const calls = api({
      meBody: me({ deletion: { accessEndsAt: '2099-03-10T15:00:00.000Z' } }),
    });
    renderRoute({ url: '/conta' });
    const button = await askButton();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(
      'Indisponível porque sua conta será excluída em 10 de mar. de 2099.',
    );
    await userEvent.click(button);
    expect(calls).toHaveLength(0);
  });

  it('a exclusão pedida em outro aparelho: o Toast com a data', async () => {
    api({
      request: () =>
        apiError({
          status: 409,
          body: {
            error: 'ACCOUNT_DELETION_SCHEDULED',
            accessEndsAt: '2099-03-10T15:00:00.000Z',
          },
        }),
    });
    renderRoute({ url: '/conta' });
    await userEvent.click(await askButton());
    expect((await screen.findAllByText(/10 de mar\. de 2099/))[0]).toBeInTheDocument();
  });

  it('a recusa RECENT_ACCESS_CHANGE mostra a data e trava o botão', async () => {
    api({
      request: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2099-03-10T15:00:00.000Z' },
        }),
    });
    renderRoute({ url: '/conta' });
    await userEvent.click(await askButton());
    expect(await screen.findByText(/poderá exportar os dados a partir de/)).toBeInTheDocument();
    expect(await askButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('o 4º pedido do dia', async () => {
    api({
      request: () =>
        apiError({
          status: 429,
          body: { error: 'TOO_MANY_DATA_EXPORTS', availableAt: '2099-03-10T15:00:00.000Z' },
        }),
    });
    renderRoute({ url: '/conta' });
    await userEvent.click(await askButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você já pediu o arquivo 3 vezes hoje. Tente de novo amanhã.',
    );
  });

  it('com login velho, leva ao Entrar e guarda a volta, sem repetir o pedido', async () => {
    const calls = api({
      request: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: '/conta' });
    await userEvent.click(await askButton());
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(
      await screen.findByText('Por segurança, entre de novo para exportar seus dados.'),
    ).toBeInTheDocument();
    expect(consumeReauthReturn({ returnPath: '/conta' })).toMatchObject({ path: '/conta' });
    expect(calls).toHaveLength(1);
  });
});

describe('/meus-dados (Conta RN21)', () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click');
  beforeEach(() => {
    click.mockReset().mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:dados');
    URL.revokeObjectURL = vi.fn();
  });

  const downloadButton = () => screen.findByRole('button', { name: 'Baixar arquivo' });

  it('tira o token da URL e baixa o arquivo uma vez no clique duplo', async () => {
    const calls = api();
    const { router, container } = renderRoute({ url: '/meus-dados#t=segredo' });
    const button = await downloadButton();
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    await expectNoA11yViolations({ container });
    // Os dois cliques no mesmo instante, com o primeiro pedido ainda em voo.
    fireEvent.click(button);
    fireEvent.click(button);
    expect((await screen.findAllByText('Arquivo baixado.'))[0]).toBeInTheDocument();
    expect(calls).toEqual([expect.objectContaining({ body: { token: 'segredo' } })]);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('sem sessão, vai ao Entrar com a volta e sem o token no endereço', async () => {
    api({ signedIn: false });
    const { router } = renderRoute({ url: '/meus-dados#t=segredo' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fmeus-dados');
    expect(window.sessionStorage.getItem('kore.dataExportToken')).toBe('segredo');
  });

  it('na volta do Entrar, sem fragmento, usa o token guardado', async () => {
    window.sessionStorage.setItem('kore.dataExportToken', 'guardado');
    const calls = api();
    renderRoute({ url: '/meus-dados' });
    await userEvent.click(await downloadButton());
    await waitFor(() => expect(calls[0]?.body).toEqual({ token: 'guardado' }));
  });

  it('410: o link venceu, o token sai do aparelho e há o caminho para Minha conta', async () => {
    api({ download: () => apiError({ status: 410, body: { error: 'DATA_EXPORT_EXPIRED' } }) });
    renderRoute({ url: '/meus-dados#t=segredo' });
    await userEvent.click(await downloadButton());
    expect(await screen.findByRole('heading', { name: 'Este link venceu' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Minha conta' })).toHaveAttribute(
      'href',
      '/conta',
    );
    expect(window.sessionStorage.getItem('kore.dataExportToken')).toBeNull();
  });

  it('404: não vale para esta conta; Entrar com outra conta guarda o token', async () => {
    api({ download: () => apiError({ status: 404, body: { error: 'DATA_EXPORT_NOT_FOUND' } }) });
    renderRoute({ url: '/meus-dados#t=segredo' });
    await userEvent.click(await downloadButton());
    const main = await screen.findByRole('main');
    expect(
      await within(main).findByRole('heading', { name: 'Este link não vale para esta conta' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar com outra conta' })).toBeEnabled();
    expect(window.sessionStorage.getItem('kore.dataExportToken')).toBe('segredo');
  });

  it('Entrar com outra conta: sai, vai ao Entrar com a volta e guarda o token', async () => {
    const calls = api({
      download: () => apiError({ status: 404, body: { error: 'DATA_EXPORT_NOT_FOUND' } }),
    });
    const { router } = renderRoute({ url: '/meus-dados#t=segredo' });
    await userEvent.click(await downloadButton());
    await userEvent.click(await screen.findByRole('button', { name: 'Entrar com outra conta' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fmeus-dados');
    expect(window.sessionStorage.getItem('kore.dataExportToken')).toBe('segredo');
    expect(calls).toHaveLength(1);
  });

  it('a sessão que caiu no download (401) vai ao Entrar com a volta', async () => {
    api({ download: () => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }) });
    const { router } = renderRoute({ url: '/meus-dados#t=segredo' });
    await userEvent.click(await downloadButton());
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fmeus-dados');
  });

  it('outro link colado na mesma aba vale o novo', async () => {
    let attempts = 0;
    const calls = api({
      download: () =>
        ++attempts === 1
          ? apiError({ status: 410, body: { error: 'DATA_EXPORT_EXPIRED' } })
          : file(),
    });
    const { router } = renderRoute({ url: '/meus-dados#t=velho' });
    await userEvent.click(await downloadButton());
    await screen.findByRole('heading', { name: 'Este link venceu' });
    await act(() => router.navigate('/meus-dados#t=novo'));
    await userEvent.click(await downloadButton());
    await waitFor(() => expect(calls[1]?.body).toEqual({ token: 'novo' }));
    expect(window.sessionStorage.getItem('kore.dataExportToken')).toBe('novo');
    expect(router.state.location.hash).toBe('');
  });

  it('na falha, a frase de rede e o botão de novo', async () => {
    let attempts = 0;
    api({
      download: () => (++attempts === 1 ? apiError({ status: 500, body: { error: 'X' } }) : file()),
    });
    renderRoute({ url: '/meus-dados#t=segredo' });
    await userEvent.click(await downloadButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível baixar. Confira sua conexão e tente de novo.',
    );
    await userEvent.click(await downloadButton());
    expect((await screen.findAllByText('Arquivo baixado.'))[0]).toBeInTheDocument();
  });
});
