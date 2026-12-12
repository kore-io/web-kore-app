import {
  expectFrozen,
  FROZEN_REASON,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../tests/account-freeze';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../tests/render-route';
import { consumeReauthReturn } from '../access/reauth';

const em = (text: string) => text.replaceAll('-mail', '-⁠mail');

const me = ({ emailChange = { availableAt: null, cancelableUntil: null } as unknown } = {}) => ({
  user: {
    id: 'u1',
    name: 'Rafael Dias',
    email: 'rafael@kore.com.br',
    platformRole: 'none',
    emailChange,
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

type Call = { method: string; path: string; body: unknown };

function api({
  meBody = me(),
  request = () =>
    Response.json(
      { expiresAt: '2026-12-11T20:00:00Z', resendAvailableAt: '2026-12-11T19:00:00Z' },
      { status: 202 },
    ),
  confirm = () => Response.json({ email: 'novo@kore.com.br' }),
}: {
  meBody?: ReturnType<typeof me>;
  request?: () => Response;
  confirm?: () => Response;
} = {}) {
  const calls: Call[] = [];
  const state = { meBody };
  mockApi((req) => {
    if (req.path === '/v1/me') return Response.json(state.meBody);
    if (req.method === 'POST' && req.path === '/v1/me/email-change') {
      calls.push(req);
      return request();
    }
    if (req.method === 'POST' && req.path === '/v1/me/email-change/confirm') {
      calls.push(req);
      return confirm();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return Object.assign(calls, { state });
}

async function openCodeStep(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
  await user.click(screen.getByRole('button', { name: 'Receber código' }));
  await screen.findByRole('heading', { name: em('Confirmar o e-mail novo') });
}

async function typeCode(user: ReturnType<typeof userEvent.setup>, code = '481905') {
  await user.click(screen.getByRole('textbox', { name: 'Número 1 de 6' }));
  await user.keyboard(code);
}

describe('Minha conta › Trocar o e-mail (Conta RN01; /conta)', () => {
  it('mostra o e-mail atual e o formulário, acessível, sem scroll de lista', async () => {
    api();
    const { container } = renderRoute({ url: '/conta' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Minha conta' })).toBeVisible();
    expect(screen.getByText('rafael@kore.com.br')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receber código' })).toBeEnabled();
    await expectNoA11yViolations({ container });
  });

  it('sem emailChange (a conta não troca por aqui), a seção não aparece', async () => {
    api({ meBody: me({ emailChange: null }) });
    renderRoute({ url: '/conta' });
    await screen.findByRole('heading', { level: 1, name: 'Minha conta' });
    expect(screen.queryByRole('button', { name: 'Receber código' })).toBeNull();
  });

  it('o mesmo e-mail ou um e-mail inválido não chama a API', async () => {
    const user = userEvent.setup();
    const calls = api();
    renderRoute({ url: '/conta' });
    const field = await screen.findByLabelText('E-⁠mail novo');
    await user.type(field, 'RAFAEL@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(screen.getByText(em('Este já é o seu e-mail. Informe outro.'))).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'sem-arroba');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(screen.getByText(em('Informe um e-mail válido.'))).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it.each([
    ['sem origem', undefined],
    ['com a origem num casamento em que não é mais da equipe', { staffWeddingId: 'w9' }],
  ])('o Voltar, %s, leva à Seleção de perfil (502(2))', async (_, state) => {
    api();
    const { router } = renderRoute({ url: '/conta' });
    await screen.findByRole('heading', { level: 1, name: 'Minha conta' });
    await act(() => router.navigate('/conta', { state }));
    expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/perfis');
  });

  it('com availableAt no futuro, o botão fica aria-disabled com a data e não envia', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: me({ emailChange: { availableAt: '2099-03-05T15:00:00Z', cancelableUntil: null } }),
    });
    renderRoute({ url: '/conta' });
    const button = await screen.findByRole('button', { name: 'Receber código' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByText(
        /Dá para trocar o e-⁠mail uma vez a cada 7 dias\. Disponível a partir de .*2099/,
      ),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.click(button);
    expect(calls).toHaveLength(0);
  });

  it('o fluxo todo: e-mail novo, código e e-mail trocado; um clique duplo, um pedido (430)', async () => {
    const user = userEvent.setup();
    const calls = api();
    renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.dblClick(screen.getByRole('button', { name: 'Receber código' }));
    await screen.findByRole('heading', { name: em('Confirmar o e-mail novo') });
    expect(calls.filter((call) => call.path === '/v1/me/email-change')).toEqual([
      { method: 'POST', path: '/v1/me/email-change', body: { email: 'novo@kore.com.br' } },
    ]);
    expect(screen.getByText(/novo@kore\.com\.br\. Ele vale por 15 minutos/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar e-⁠mail' })).toBeDisabled();

    await typeCode(user);
    await user.dblClick(screen.getByRole('button', { name: 'Trocar e-⁠mail' }));
    expect(await screen.findByRole('heading', { name: em('E-mail trocado') })).toBeInTheDocument();
    expect(
      screen.getByText(em('Agora você entra com novo@kore.com.br. Saímos dos outros aparelhos.')),
    ).toBeInTheDocument();
    expect(calls.filter((call) => call.path.endsWith('/confirm'))).toEqual([
      { method: 'POST', path: '/v1/me/email-change/confirm', body: { code: '481905' } },
    ]);
  });

  it('Usar outro e-mail volta ao formulário, com o e-mail digitado', async () => {
    const user = userEvent.setup();
    api();
    renderRoute({ url: '/conta' });
    await openCodeStep(user);
    await user.click(screen.getByRole('button', { name: 'Usar outro e-⁠mail' }));
    expect(await screen.findByLabelText('E-⁠mail novo')).toHaveValue('novo@kore.com.br');
  });

  it('código errado: mostra as tentativas e marca as casas; vencido e travado têm o seu texto', async () => {
    const user = userEvent.setup();
    let body: Record<string, unknown> = { error: 'INVALID_CODE', attemptsLeft: 2 };
    let status = 422;
    api({ confirm: () => apiError({ status, body }) });
    renderRoute({ url: '/conta' });
    await openCodeStep(user);
    await typeCode(user);
    await user.click(screen.getByRole('button', { name: 'Trocar e-⁠mail' }));
    expect(await screen.findByText('Esse código não confere')).toBeInTheDocument();
    expect(screen.getByText(/Você ainda tem 2 tentativas\./)).toBeInTheDocument();

    body = { error: 'CHALLENGE_EXPIRED' };
    status = 410;
    await user.click(screen.getByRole('button', { name: 'Trocar e-⁠mail' }));
    expect(await screen.findByText('Esse código não vale mais')).toBeInTheDocument();
    expect(screen.getByText(/Peça um novo em Reenviar código\./)).toBeInTheDocument();

    body = { error: 'CHALLENGE_LOCKED' };
    await user.click(screen.getByRole('button', { name: 'Trocar e-⁠mail' }));
    expect(await screen.findByText(/Foram 5 tentativas\./)).toBeInTheDocument();
  });

  it('REAUTH_REQUIRED leva ao Entrar e volta à /conta', async () => {
    const user = userEvent.setup();
    api({ request: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }) });
    const { router } = renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fconta');
    expect(consumeReauthReturn({ returnPath: '/conta' })).toEqual({
      path: '/conta',
      profile: 'seller',
    });
  });

  it('no código, EMAIL_CHANGE_NOT_ALLOWED (a corrida com o Admin) mostra o aviso próprio', async () => {
    const user = userEvent.setup();
    api({ confirm: () => apiError({ status: 403, body: { error: 'EMAIL_CHANGE_NOT_ALLOWED' } }) });
    renderRoute({ url: '/conta' });
    await openCodeStep(user);
    await typeCode(user);
    await user.click(screen.getByRole('button', { name: 'Trocar e-\u2060mail' }));
    expect(
      await screen.findByText(em('Esta conta não troca o e-mail por aqui. Peça a um Admin.')),
    ).toBeInTheDocument();
  });

  it('no código, EMAIL_CHANGE_TOO_SOON relê o /me e volta ao formulário com o limite', async () => {
    const user = userEvent.setup();
    const calls = api({
      confirm: () =>
        apiError({
          status: 409,
          body: { error: 'EMAIL_CHANGE_TOO_SOON', availableAt: '2099-03-05T15:00:00Z' },
        }),
    });
    renderRoute({ url: '/conta' });
    await openCodeStep(user);
    calls.state.meBody = me({
      emailChange: { availableAt: '2099-03-05T15:00:00Z', cancelableUntil: null },
    });
    await typeCode(user);
    await user.click(screen.getByRole('button', { name: 'Trocar e-\u2060mail' }));
    expect(await screen.findByLabelText('E-\u2060mail novo')).toBeInTheDocument();
    expect(await screen.findByText(/Disponível a partir de .*2099/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receber código' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('um erro de rede usa o texto genérico já aprovado do Entrar', async () => {
    const user = userEvent.setup();
    api({ request: () => apiError({ status: 500, body: { error: 'INTERNAL' } }) });
    renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-\u2060mail novo'), 'novo@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível continuar');
    expect(alert).toHaveTextContent('Confira sua conexão e tente de novo.');
  });

  it('EMAIL_CHANGE_NOT_ALLOWED (a corrida com o Admin) avisa e deixa o formulário', async () => {
    const user = userEvent.setup();
    api({
      request: () => apiError({ status: 403, body: { error: 'EMAIL_CHANGE_NOT_ALLOWED' } }),
    });
    renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(
      await screen.findByText(em('Esta conta não troca o e-mail por aqui. Peça a um Admin.')),
    ).toBeInTheDocument();
  });

  it('429 e rede: o aviso certo, sem sair do passo', async () => {
    const user = userEvent.setup();
    api({ request: () => apiError({ status: 429, body: { error: 'TOO_MANY_REQUESTS' } }) });
    renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(await screen.findByText('Você pediu muitos códigos')).toBeInTheDocument();
  });

  it('sem sessão, /conta leva ao Entrar com o next', async () => {
    mockApi(() => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }));
    const { router } = renderRoute({ url: '/conta' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fconta');
  });
});

describe('Minha conta com a exclusão agendada (Conta RN09)', () => {
  it('o Receber código fica congelado; nem o clique nem o Enter pedem o código', async () => {
    const user = userEvent.setup();
    const calls = api({ meBody: withDeletion(me()) });
    const { container } = renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br{Enter}');
    expectFrozen(screen.getByRole('button', { name: 'Receber código' }));
    expect(calls).toHaveLength(0);
    await expectNoA11yViolations({ container });
  });

  it('a corrida: o 409 mostra o Toast com a data e relê o /me, que congela a tela', async () => {
    const user = userEvent.setup();
    const calls = api({
      request: () => {
        calls.state.meBody = withDeletion(me());
        return frozenError();
      },
    });
    renderRoute({ url: '/conta' });
    await user.type(await screen.findByLabelText('E-⁠mail novo'), 'novo@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Receber código' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Receber código' })).toHaveAccessibleDescription(
        FROZEN_REASON,
      ),
    );
    expect(calls).toHaveLength(1);
  });
});

describe('o saldo do vendedor na Minha conta (Conta RN08; 484(7))', () => {
  const HEADING = 'Seu saldo de comissões';
  const start = async (referrer: object | null) => {
    api({ meBody: { ...me(), referrer } as unknown as ReturnType<typeof me> });
    renderRoute({ url: '/conta' });
    await screen.findByRole('heading', { level: 1 });
  };
  const seller = (balanceCents: number) => ({ kind: 'seller', referralCode: 'X', balanceCents });

  it('com saldo: o valor e o caminho do privacidade@', async () => {
    await start(seller(12340));
    expect(screen.getByRole('region', { name: HEADING })).toHaveTextContent(
      /Você tem R\$\s123,40\. Se excluir a conta, o saldo fica guardado\. Para receber, escreva para privacidade@kore\.com\.br\./,
    );
  });

  it('sem saldo', async () => {
    await start(seller(0));
    expect(screen.getByRole('region', { name: HEADING })).toHaveTextContent(
      'Você não tem saldo de comissões.',
    );
  });

  it('saldo negativo: como sem saldo', async () => {
    await start(seller(-100));
    expect(screen.getByRole('region', { name: HEADING })).toHaveTextContent(
      'Você não tem saldo de comissões.',
    );
  });

  it.each([
    ['a cerimonialista', { kind: 'planner', referralCode: 'X', balanceCents: null }],
    [
      'a cerimonialista, mesmo com saldo',
      { kind: 'planner', referralCode: 'X', balanceCents: 500 },
    ],
    [
      'o vendedor sem o saldo na resposta',
      { kind: 'seller', referralCode: 'X', balanceCents: null },
    ],
    ['quem não indica', null],
  ])('%s não vê o bloco', async (_, referrer) => {
    await start(referrer);
    expect(screen.queryByRole('region', { name: HEADING })).toBeNull();
  });
});
