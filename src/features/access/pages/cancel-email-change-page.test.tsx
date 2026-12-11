import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

const em = (text: string) => text.replaceAll('-mail', '-⁠mail');

type Call = { method: string; path: string; body: unknown };

function api(respond: () => Response) {
  const calls: Call[] = [];
  mockApi((req) => {
    calls.push(req);
    if (req.method === 'POST' && req.path === '/v1/email-change-cancellations') return respond();
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

async function cancel({ respond }: { respond: () => Response }) {
  const user = userEvent.setup();
  const calls = api(respond);
  const view = renderRoute({ url: '/cancelar-troca-email#t=tok-email-1', strict: true });
  await user.dblClick(screen.getByRole('button', { name: 'Cancelar a troca' }));
  return { calls, user, ...view };
}

describe('CancelEmailChangePage (/cancelar-troca-email; Conta RN03)', () => {
  it('não chama a API ao abrir, tira o token da URL e cancela uma vez só (430)', async () => {
    const user = userEvent.setup();
    const calls = api(() => Response.json({ deletionCanceled: false, pixKeyCanceled: false }));
    const { container, router } = renderRoute({
      url: '/cancelar-troca-email#t=tok-email-1',
      strict: true,
    });
    expect(
      screen.getByRole('heading', { level: 1, name: 'Cancelar a troca do e-⁠mail' }),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    expect(window.location.hash).toBe('');
    await expectNoA11yViolations({ container });

    await user.dblClick(screen.getByRole('button', { name: 'Cancelar a troca' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Troca cancelada' })).toBeVisible();
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/email-change-cancellations', body: { token: 'tok-email-1' } },
    ]);
    expect(screen.queryByText(/exclusão da conta/)).toBeNull();
    expect(screen.queryByText(/chave Pix feito depois/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Entrar no Kore' })).toHaveAttribute('href', '/entrar');
  });

  it('mostra a exclusão e a chave Pix canceladas, quando a API diz', async () => {
    await cancel({
      respond: () => Response.json({ deletionCanceled: true, pixKeyCanceled: true }),
    });
    expect(await screen.findByText('A exclusão da conta também foi cancelada.')).toBeVisible();
    expect(
      screen.getByText('O pedido de chave Pix feito depois da troca também foi cancelado.'),
    ).toBeVisible();
  });

  it('sem token no fragmento, o link não vale', () => {
    api(() => Response.json({}));
    renderRoute({ url: '/cancelar-troca-email' });
    expect(screen.getByRole('heading', { name: 'Este link não vale mais' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Cancelar a troca' })).toBeNull();
  });

  it('410: o link venceu', async () => {
    await cancel({
      respond: () => apiError({ status: 410, body: { error: 'EMAIL_CHANGE_LINK_EXPIRED' } }),
    });
    expect(await screen.findByRole('heading', { name: 'Este link não vale mais' })).toBeVisible();
  });

  it('409 EMAIL_CHANGE_LINK_USED: o link já foi usado, com o Entrar', async () => {
    await cancel({
      respond: () => apiError({ status: 409, body: { error: 'EMAIL_CHANGE_LINK_USED' } }),
    });
    expect(await screen.findByRole('heading', { name: 'Este link já foi usado' })).toBeVisible();
    expect(
      screen.getByText(em('A troca já foi cancelada. Entre com o e-mail antigo.')),
    ).toBeVisible();
  });

  it('409 EMAIL_CHANGE_CANCEL_UNAVAILABLE: não cancelou, com o link da privacidade e sem tentar de novo', async () => {
    await cancel({
      respond: () => apiError({ status: 409, body: { error: 'EMAIL_CHANGE_CANCEL_UNAVAILABLE' } }),
    });
    expect(
      await screen.findByRole('heading', { name: 'Não foi possível cancelar a troca' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'privacidade@kore.com.br' })).toHaveAttribute(
      'href',
      'mailto:privacidade@kore.com.br',
    );
    expect(screen.getByText(/Este link continua valendo até o fim dos 7 dias\./)).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('Este link já foi usado')).toBeNull();
  });

  it('429 e rede: o aviso na própria tela, e o botão segue para tentar de novo', async () => {
    const { user } = await cancel({
      respond: () => apiError({ status: 429, body: { error: 'RATE_LIMITED' } }),
    });
    expect(
      await screen.findByText('Muitas tentativas seguidas. Espere um pouco e tente de novo.'),
    ).toBeVisible();
    mockApi(() => apiError({ status: 500, body: { error: 'INTERNAL' } }));
    await user.click(screen.getByRole('button', { name: 'Cancelar a troca' }));
    expect(
      await screen.findByText('Não foi possível cancelar. Confira sua conexão e tente de novo.'),
    ).toBeVisible();
  });
});
