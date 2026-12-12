import { act as domAct, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminReferrerHeaderResponse } from '../../../shared/api/generated/model';
import { REFERRER_ID, referrerDetail, referrerHeader } from '../referrers/referrers-fixtures';

/*
 * Trocar o e-mail de acesso pela ficha de quem indica (Conta RN07; Backoffice - acesso RN09;
 * decisões 400, 430, 470(4), 484(1) e (11) e 497).
 */

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-12T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Role = 'admin' | 'support';
type Access = AdminReferrerHeaderResponse['accessEmailChange'];
type Act = () => Response | Promise<Response>;

/** O app não quebra a palavra "e-mail" (U+2060 depois do hífen). */
const wj = (text: string) => text.replace(/([eE])-mail/g, '$1-⁠mail');
/** O texto com os espaços que não quebram trocados pelos comuns. */
const plain = (element: Element | null) => (element?.textContent ?? '').replaceAll(' ', ' ');

const CPF = '529.982.247-25';
const WHY = 'Perdeu o acesso ao e-mail antigo.';
const base = `/v1/admin/referrers/${REFERRER_ID}`;

const GENERIC = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
const DONE = wj('E-mail de acesso trocado. Enviamos o link para o novo e-mail.');
const HELP = 'O número é conferido no servidor. Você não vê o que está cadastrado.';
const NO_TAX_ID =
  'Sem CPF ou CNPJ cadastrado, não dá para conferir a identidade. Encaminhe o pedido para privacidade@kore.com.br.';
const CHECKS_FAILED = wj(
  'O CPF ou CNPJ não confere. Confira com a pessoa, pelo e-mail, e tente de novo.',
);
const LOCKED_ADMIN = 'A troca está travada nesta conta: 3 conferências falharam em 24 h.';
const LOCKED = `${LOCKED_ADMIN} Peça ao Admin para liberar.`;
const IN_USE = wj('Este e-mail já é de outra conta do Kore. Peça outro endereço.');
const ADMIN_ONLY = wj(
  'O e-mail de acesso desta conta já foi trocado nos últimos 7 dias. Só o Admin pode fazer outra troca. Peça ao Admin.',
);
const LIMIT = wj(
  'Você chegou ao limite de trocas de e-mail de acesso de hoje. Peça a troca ao Admin ou tente de novo amanhã.',
);

const header = (
  access: Partial<Access> = {},
  overrides: Partial<AdminReferrerHeaderResponse> = {},
) =>
  referrerHeader({
    accessEmailChange: { lockedUntil: null, adminOnlyUntil: null, taxIdCheck: true, ...access },
    ...overrides,
  });
const lockedHeader = () => header({ lockedUntil: '2026-12-13T14:00:00.000Z' });
const adminOnlyHeader = () => header({ adminOnlyUntil: '2026-12-18T12:00:00.000Z' });

const changed = () => Response.json({ status: 'changed' });
const failed = (status: number, error: string, extra: object = {}) =>
  apiError({ status, body: { error, ...extra } });

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
/** Dois cliques sem o redesenho entre eles (430). */
const twice = (target: HTMLElement) =>
  domAct(() => {
    target.click();
    target.click();
  });

/** Abre a ficha; depois da ação, o cabeçalho passa a ser o `after`. */
async function start({
  role = 'support',
  before = header(),
  after,
  act = changed,
}: {
  role?: Role;
  before?: AdminReferrerHeaderResponse;
  after?: AdminReferrerHeaderResponse;
  act?: Act;
} = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  let reads = 0;
  let alertReads = 0;
  mockApi(({ method, path, body }) => {
    const { pathname } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') {
      return Response.json({
        user: { id: 'u1', name: 'Renata Lima', email: 'renata@kore.com.br', platformRole: role },
        activeProfile: null,
        authenticatedAt: '2026-12-12T12:00:00Z',
        memberships: [],
        profiles: [],
        lastProfileOnDevice: null,
        planner: null,
        referrer: null,
        plannerSignupEnabled: true,
      });
    }
    if (pathname === '/v1/admin/alerts') {
      alertReads += 1;
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method !== 'GET') {
      writes.push({ method, path: pathname, body });
      return act();
    }
    if (pathname === base) {
      reads += 1;
      const referrer = writes.length > 0 && after ? after : before;
      const { weddings } = referrerDetail({ referrer });
      const answer = Response.json({ tab: 'weddings', referrer, weddings });
      // A releitura demora mais que o diálogo para fechar: a ordem entre os dois conta.
      return writes.length > 0 ? later(60).then(() => answer) : answer;
    }
    return failed(404, 'REFERRER_NOT_FOUND');
  });
  const user = userEvent.setup();
  const view = renderRoute({ url: `/admin/cerimonialistas/${REFERRER_ID}` });
  await screen.findByRole('region', { name: 'Perfil' });
  // O papel chega com o /me: os botões do cabeçalho são só do Admin.
  if (role === 'admin') await screen.findByRole('button', { name: 'Ajustar comissão' });
  return { ...view, user, writes, reads: () => reads, alertReads: () => alertReads };
}
type User = ReturnType<typeof userEvent.setup>;

const profile = () => screen.getByRole('region', { name: 'Perfil' });
const area = () => profile().querySelector('.kore-admin-referrer__access-email');
const BUTTON = wj('Trocar o e-mail de acesso');
const opener = () => within(profile()).getByRole('button', { name: BUTTON });
const unlockOpener = () => within(profile()).queryByRole('button', { name: 'Liberar trava' });
const dialog = () => screen.getByRole('dialog');
const inDialog = () => within(dialog());
const taxId = () => inDialog().getByRole('textbox', { name: 'CPF ou CNPJ informado pela pessoa' });
const email = () => inDialog().getByRole('textbox', { name: wj('Novo e-mail') });
const reason = () => inDialog().getByRole('textbox', { name: 'Motivo' });
const confirm = () => inDialog().getByRole('button', { name: wj('Trocar e-mail') });
const cancel = () => inDialog().getByRole('button', { name: 'Cancelar' });
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

async function fill(
  user: User,
  { document = '52998224725', address = 'ju.nova@exemplo.com', why = WHY } = {},
) {
  await user.click(opener());
  if (document) await user.type(taxId(), document);
  if (address) await user.type(email(), address);
  if (why) await user.type(reason(), why);
}

describe('o Trocar o e-mail de acesso na ficha (Conta RN07)', () => {
  it.each(['support', 'admin'] as const)('%s: o botão abre o diálogo', async (role) => {
    const { user } = await start({ role });
    expect(opener()).not.toHaveAttribute('aria-disabled');
    expect(opener()).not.toHaveAccessibleDescription();
    expect(unlockOpener()).toBeNull();
    await user.click(opener());
    expect(
      screen.getByRole('dialog', { name: wj('Trocar o e-mail de acesso de Juliana Prado') }),
    ).toBeInTheDocument();
  });

  it.each([
    ['support', 'sem CPF ou CNPJ', () => header({ taxIdCheck: false }), NO_TAX_ID],
    ['admin', 'sem CPF ou CNPJ', () => header({ taxIdCheck: false }), NO_TAX_ID],
    [
      'support',
      'sem CPF ou CNPJ e com a troca só do Admin, que também não teria como conferir',
      () => header({ taxIdCheck: false, adminOnlyUntil: '2026-12-18T12:00:00.000Z' }),
      NO_TAX_ID,
    ],
    ['support', 'com a troca só do Admin', adminOnlyHeader, ADMIN_ONLY],
    ['support', 'travada', lockedHeader, LOCKED],
    ['admin', 'travada', lockedHeader, LOCKED_ADMIN],
  ] as const)('%s, %s: desabilitado, com o motivo, e não abre', async (role, _, before, text) => {
    const { user } = await start({ role, before: before() });
    expect(opener()).toHaveAttribute('aria-disabled', 'true');
    const description = opener().getAttribute('aria-describedby') ?? '';
    expect(plain(document.getElementById(description))).toBe(text);
    // Continua no Tab, para o motivo ser lido.
    opener().focus();
    expect(opener()).toHaveFocus();
    await user.click(opener());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await expectNoA11yViolations({ container: profile() });
  });

  it('a 2ª troca, ou o Cancelar valendo, o Admin faz (484(11))', async () => {
    const { user } = await start({ role: 'admin', before: adminOnlyHeader() });
    expect(opener()).not.toHaveAttribute('aria-disabled');
    expect(within(profile()).queryByText(ADMIN_ONLY)).not.toBeInTheDocument();
    await user.click(opener());
    expect(dialog()).toBeInTheDocument();
  });

  it('travada: o Liberar trava é só do Admin', async () => {
    const { unmount } = await start({ before: lockedHeader() });
    expect(unlockOpener()).toBeNull();
    unmount();
    await start({ role: 'admin', before: lockedHeader() });
    expect(unlockOpener()).toBeEnabled();
  });

  it.each([
    ['excluída', { accountDeleted: true, email: null, status: 'inactive' }],
    ['bloqueada', { status: 'blocked' }],
  ] as const)('a conta %s, que a API recusa, não tem o botão (497)', async (_, overrides) => {
    await start({
      role: 'admin',
      before: header({ lockedUntil: '2026-12-13T14:00:00.000Z' }, overrides),
    });
    expect(within(profile()).queryByRole('button', { name: BUTTON })).toBeNull();
    expect(unlockOpener()).toBeNull();
    expect(area()).toBeEmptyDOMElement();
  });

  it('nos 7 dias da exclusão, a API aceita: o botão fica', async () => {
    await start({ before: header({}, { deletionState: 'cooling_off' }) });
    expect(opener()).not.toHaveAttribute('aria-disabled');
  });
});

describe('o diálogo da troca (Conta RN07)', () => {
  it('a ajuda do documento, o corpo do pedido, o Toast e a releitura', async () => {
    const after = header({}, { email: 'ju.nova@exemplo.com' });
    const { user, writes, reads, alertReads, queryClient } = await start({ after });
    await fill(user, { address: '  ju.nova@exemplo.com  ', why: `  ${WHY}  ` });
    expect(taxId()).toHaveValue(CPF);
    expect(taxId()).toHaveAccessibleDescription(HELP);
    expect(taxId()).toHaveAttribute('autocomplete', 'off');
    await expectNoA11yViolations({ container: dialog() });
    const before = reads();
    const alertsBefore = alertReads();
    await user.click(confirm());
    expect(await screen.findByText(DONE)).toBeInTheDocument();
    await closed();
    expect(writes).toEqual([
      {
        method: 'PUT',
        path: `${base}/access-email`,
        body: { taxId: CPF, newEmail: 'ju.nova@exemplo.com', reason: WHY },
      },
    ]);
    // Fecha com a ficha já relida.
    expect(within(profile()).getByText('ju.nova@exemplo.com')).toBeInTheDocument();
    expect(reads()).toBeGreaterThan(before);
    await waitFor(() => expect(alertReads()).toBeGreaterThan(alertsBefore));
    expect(opener()).toHaveFocus();
    // O documento digitado não fica em lugar nenhum.
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toEqual([]));
    expect(document.body.textContent).not.toContain(CPF);
  });

  it('para o suporte, a próxima passa a ser só do Admin: o foco volta ao botão desabilitado', async () => {
    const { user } = await start({ after: adminOnlyHeader() });
    await fill(user);
    await user.click(confirm());
    await closed();
    expect(opener()).toHaveAttribute('aria-disabled', 'true');
    expect(opener()).toHaveFocus();
  });

  it.each([
    ['sem o documento', { document: '' }],
    ['sem o e-mail', { address: '' }],
    ['com o e-mail só de espaços', { address: '   ' }],
    ['sem o motivo', { why: '' }],
    ['com 9 letras no motivo, fora os espaços das pontas', { why: '  123456789  ' }],
  ])('%s não confirma, nem pelo Enter', async (_, values) => {
    const { user, writes } = await start();
    await fill(user, values);
    expect(confirm()).toBeDisabled();
    fireEvent.submit(dialog().querySelector('form') as HTMLFormElement);
    await domAct(() => later(30));
    expect(writes).toEqual([]);
  });

  it('o motivo com 10 letras confirma', async () => {
    const { user } = await start();
    await fill(user, { why: '1234567890' });
    expect(confirm()).toBeEnabled();
  });

  it('o e-mail fora do formato fica no campo, sem pedido, e o erro some ao digitar', async () => {
    const { user, writes } = await start();
    await fill(user, { address: 'ju.nova' });
    await user.click(confirm());
    expect(email()).toHaveAccessibleDescription(wj('Informe um e-mail válido.'));
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(writes).toEqual([]);
    await user.type(email(), '@');
    expect(email()).not.toHaveAccessibleDescription();
  });

  it.each([
    ['incompleto', '5299822472'],
    ['com o dígito errado', '52998224724'],
    ['CNPJ com o dígito errado', '11222333000180'],
  ])('o documento %s fica no campo, sem gastar uma conferência', async (_, document) => {
    const { user, writes } = await start();
    await fill(user, { document });
    await user.click(confirm());
    expect(taxId()).toHaveAccessibleDescription(
      'Este CPF ou CNPJ não é válido. Confira os números.',
    );
    expect(taxId()).toHaveAttribute('aria-invalid', 'true');
    await domAct(() => later(30));
    expect(writes).toEqual([]);
    await user.type(taxId(), '{Backspace}');
    expect(taxId()).toHaveAccessibleDescription(HELP);
  });

  it('o CNPJ válido vai à API', async () => {
    const { user, writes } = await start();
    await fill(user, { document: '11222333000181' });
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toMatchObject({ taxId: '11.222.333/0001-81' });
  });

  it('dois envios seguidos viram um pedido (430)', async () => {
    const { user, writes } = await start({ act: () => new Promise<Response>(() => {}) });
    await fill(user);
    twice(confirm());
    await domAct(() => later(30));
    expect(writes).toHaveLength(1);
  });

  it('enviando, não fecha pelo Esc, e o Cancelar fica travado', async () => {
    const { user } = await start({ act: () => new Promise<Response>(() => {}) });
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(confirm()).toHaveAttribute('aria-busy', 'true'));
    expect(cancel()).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(dialog()).toBeInTheDocument();
  });

  it('o documento que não confere: o erro no campo, some ao digitar, e dá para tentar de novo', async () => {
    const { user, writes, reads } = await start({ act: () => failed(422, 'CHECKS_FAILED') });
    await fill(user);
    const before = reads();
    await user.click(confirm());
    await waitFor(() => expect(taxId()).toHaveAccessibleDescription(CHECKS_FAILED));
    expect(taxId()).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    await user.type(taxId(), '{Backspace}');
    expect(taxId()).toHaveAccessibleDescription(HELP);
    await user.type(taxId(), '5');
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(2));
    await waitFor(() => expect(taxId()).toHaveAccessibleDescription(CHECKS_FAILED));
  });

  it('a 3ª conferência errada trava, e o foco volta ao botão', async () => {
    const { user } = await start({
      after: lockedHeader(),
      act: () => failed(422, 'CHECKS_FAILED'),
    });
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(plain(inDialog().getByRole('alert'))).toBe(LOCKED));
    expect(confirm()).toBeDisabled();
    await user.click(cancel());
    await closed();
    expect(opener()).toHaveFocus();
  });

  it('o e-mail de outra conta: o erro no campo, some ao digitar, e dá para tentar de novo', async () => {
    const { user, writes } = await start({ act: () => failed(409, 'EMAIL_IN_USE') });
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(email()).toHaveAccessibleDescription(IN_USE));
    await user.type(email(), '.br');
    expect(email()).not.toHaveAccessibleDescription();
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it.each([
    ['support', 409, 'ACCESS_EMAIL_LOCKED', {}, LOCKED],
    ['admin', 409, 'ACCESS_EMAIL_LOCKED', {}, LOCKED_ADMIN],
    ['support', 422, 'CHECKS_REQUIRED', {}, NO_TAX_ID],
    ['support', 429, 'RATE_LIMITED', { retryAt: '2026-12-13T03:00:00.000Z' }, LIMIT],
    ['support', 403, 'ACCESS_EMAIL_CHANGE_TOO_SOON', {}, ADMIN_ONLY],
  ] as const)(
    '%s, %i %s: o motivo no diálogo, a ficha relida, e não tenta de novo',
    async (role, status, error, extra, text) => {
      const { user, reads } = await start({ role, act: () => failed(status, error, extra) });
      await fill(user);
      const before = reads();
      await user.click(confirm());
      await waitFor(() => expect(plain(inDialog().getByRole('alert'))).toBe(text));
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
      expect(confirm()).toBeDisabled();
      await user.type(taxId(), '{Backspace}');
      expect(plain(inDialog().getByRole('alert'))).toBe(text);
    },
  );

  it.each([
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
  ])('%i %s: o aviso genérico, o diálogo fica, e dá para tentar de novo', async (status, error) => {
    const { user, writes } = await start({ act: () => failed(status, error) });
    await fill(user);
    await user.click(confirm());
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
    expect(taxId()).toHaveValue(CPF);
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it.each([
    [403, 'ACTION_NOT_ALLOWED'],
    [404, 'REFERRER_NOT_FOUND'],
  ])('%i %s: o aviso genérico, fecha, relê e o foco fica no bloco', async (status, error) => {
    const { user } = await start({
      after: header({}, { status: 'blocked' }),
      act: () => failed(status, error),
    });
    await fill(user);
    await user.click(confirm());
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
    await closed();
    await waitFor(() =>
      expect(within(profile()).queryByRole('button', { name: BUTTON })).toBeNull(),
    );
    expect(area()).toHaveFocus();
  });

  it('sem a sessão recente: o Entrar do Backoffice', async () => {
    const { user, router } = await start({ act: () => failed(403, 'REAUTH_REQUIRED') });
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(screen.queryByText(GENERIC)).not.toBeInTheDocument();
  });
});

describe('Liberar a trava do indicador (Conta RN07)', () => {
  const submit = () => inDialog().getByRole('button', { name: 'Liberar trava' });
  const ask = async (user: User, why = 'Identidade confirmada por telefone.') => {
    await user.click(unlockOpener() as HTMLElement);
    await user.type(reason(), why);
  };
  const unlocked = () => Response.json({ status: 'unlocked' });
  const startLocked = ({
    act = unlocked,
    after,
  }: { act?: Act; after?: AdminReferrerHeaderResponse } = {}) =>
    start({ role: 'admin', before: lockedHeader(), act, ...(after && { after }) });

  it('os textos, um pedido só, a releitura e o foco no bloco', async () => {
    const { user, writes } = await startLocked({ after: header() });
    await ask(user, '123456789');
    expect(submit()).toBeDisabled();
    await user.type(reason(), '0');
    const shown = screen.getByRole('dialog', { name: wj('Liberar a trava da troca de e-mail?') });
    expect(plain(shown)).toContain(
      'A troca ganha mais 3 tentativas, com a mesma conferência. Uma nova liberação só é possível depois de 24 h.',
    );
    expect(reason()).toHaveAccessibleDescription('Fica no log da aplicação.');
    twice(submit());
    expect(await screen.findByText('Trava liberada.')).toBeInTheDocument();
    await closed();
    expect(writes).toEqual([
      { method: 'POST', path: `${base}/access-email-unlock`, body: { reason: '1234567890' } },
    ]);
    expect(unlockOpener()).toBeNull();
    expect(opener()).not.toHaveAttribute('aria-disabled');
    expect(area()).toHaveFocus();
  });

  it('há menos de 24 h: diz desde quando, e não tenta de novo', async () => {
    const { user } = await startLocked({
      act: () => failed(409, 'UNLOCK_TOO_SOON', { availableAt: '2026-12-13T17:30:00.000Z' }),
    });
    await ask(user);
    await user.click(submit());
    expect(plain(await inDialog().findByRole('alert'))).toBe(
      'A trava desta conta já foi liberada nas últimas 24 h. Tente de novo a partir de 13 de dez. às 14h30.',
    );
    expect(submit()).toBeDisabled();
  });

  it.each([
    [409, 'NOT_LOCKED', 'Esta conta não está com a troca travada. Atualize a tela.'],
    [404, 'REFERRER_NOT_FOUND', GENERIC],
  ])('%i %s: o Toast, fecha e relê', async (status, error, text) => {
    const { user, reads } = await startLocked({ act: () => failed(status, error) });
    await ask(user);
    const before = reads();
    await user.click(submit());
    expect(await screen.findByText(text)).toBeInTheDocument();
    await closed();
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
  });

  it('noutra falha, o diálogo fica com o motivo', async () => {
    const { user, writes } = await startLocked({ act: () => failed(500, 'INTERNAL_ERROR') });
    await ask(user);
    await user.click(submit());
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
    await user.click(submit());
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it('sem a sessão recente: o Entrar do Backoffice', async () => {
    const { user, router } = await startLocked({ act: () => failed(403, 'REAUTH_REQUIRED') });
    await ask(user);
    await user.click(submit());
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
  });
});
