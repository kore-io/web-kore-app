import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type {
  AdminPersonResponse,
  AdminWeddingGeneralResponse,
} from '../../../shared/api/generated/model';
import { generalDetail, WEDDING_ID, weddingGeneral } from './wedding-fixtures';

/*
 * Ajudar a recuperar o acesso (Backoffice - acesso RN09; Voz; decisões 125(c), 253, 264(A),
 * 316(11)(b) e 400).
 */

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-11-14T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Role = 'admin' | 'support';
type Wedding = Partial<AdminWeddingGeneralResponse>;

/** O app não quebra a palavra "e-mail" (U+2060 depois do hífen). */
const wj = (text: string) => text.replace(/([eE])-mail/g, '$1-\u2060mail');

/** O "24 h" não quebra de linha (a descrição acessível guarda o espaço). */
const nb = (text: string) => text.replaceAll('24 h', '24\u00a0h');

const me = (platformRole: Role) => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

/** As pessoas da fixture, com o que o teste muda na Ana. */
const peopleWithAna = (ana: Partial<AdminPersonResponse>): AdminPersonResponse[] =>
  (weddingGeneral().people ?? []).map((person) =>
    person.userId === 'u-ana' ? { ...person, ...ana } : person,
  );

const locked: Wedding = {
  accessEmailChange: { payerCheck: true, lockedUntil: '2026-11-15T14:00:00.000Z' },
};

function api({
  role = 'support',
  wedding = {},
  act = () => Response.json({ status: 'changed' }),
}: {
  role?: Role;
  wedding?: Wedding | (() => Wedding);
  act?: () => Response | Promise<Response>;
} = {}) {
  const reads: string[] = [];
  const alertReads: string[] = [];
  const writes: { method: string; path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      alertReads.push(path);
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'PUT' || method === 'POST') {
      writes.push({ method, path, body });
      return act();
    }
    if (url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(url.search);
      return Response.json(generalDetail(typeof wedding === 'function' ? wedding() : wedding));
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, writes, alertReads };
}

const open = async () => {
  const view = renderRoute({ url: `/admin/casamentos/${WEDDING_ID}` });
  await screen.findByRole('heading', { level: 1 });
  return view;
};

const panel = () => screen.getByRole('region', { name: 'Casal' });
const buttons = () =>
  within(panel()).getAllByRole('button', { name: 'Ajudar a recuperar o acesso' });
const anaButton = () => buttons()[0] as HTMLElement;
const dialog = () => screen.getByRole('dialog');
const inDialog = () => within(dialog());
const confirm = () => inDialog().getByRole('button', { name: wj('Trocar e-mail') });
const check = (name: string) => inDialog().getByRole('checkbox', { name });
const digits = () =>
  inDialog().getByRole('textbox', { name: 'Últimos 4 dígitos do CPF de quem pagou' });
const emailField = () => inDialog().getByRole('textbox', { name: wj('Novo e-mail') });
const reasonField = () => inDialog().getByRole('textbox', { name: 'Motivo' });
type User = ReturnType<typeof userEvent.setup>;

const fill = async (user: User, { email = 'ana.nova@exemplo.com', payer = true } = {}) => {
  await user.click(anaButton());
  await user.click(check('Data e cidade do casamento'));
  await user.click(check('Nome da outra pessoa do casal'));
  if (payer) await user.type(digits(), '4725');
  await user.type(emailField(), email);
  await user.type(reasonField(), 'A noiva perdeu o acesso ao e-mail antigo.');
};

const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
const checksFailed = wj(
  'Os dados não conferem. Confira com o casal, pelo e-mail, e tente de novo.',
);
const lockedShort = 'A troca está travada neste casamento: 3 conferências falharam em 24 h.';
const lockedFull = `${lockedShort} Peça ao Admin para liberar.`;
const adminOnly = wj(
  'O e-mail de acesso desta conta já foi trocado nos últimos 7 dias. Só o Admin pode fazer outra troca. Peça ao Admin.',
);
const limit = wj(
  'Você chegou ao limite de trocas de e-mail de acesso de hoje. Peça a troca ao Admin ou tente de novo amanhã.',
);

describe('Ajudar a recuperar o acesso, na ficha (RN09)', () => {
  it('um botão por pessoa do casal, com o nome na descrição, e nenhum para quem colabora', async () => {
    api();
    await open();
    expect(buttons()).toHaveLength(2);
    expect(anaButton()).toBeEnabled();
    expect(anaButton()).toHaveAccessibleDescription('Ana Moreira');
    const people = screen.getByRole('region', { name: 'Pessoas com acesso' });
    expect(within(people).queryByRole('button')).not.toBeInTheDocument();
    expect(within(panel()).queryByText(/travad/)).not.toBeInTheDocument();
    await expectNoA11yViolations({ container: panel() });
  });

  it.each(['support', 'admin'] as const)(
    'a 2ª troca em 7 dias é só do Admin (%s)',
    async (role) => {
      api({
        role,
        wedding: {
          people: peopleWithAna({ accessEmailAdminOnlyUntil: '2026-11-20T12:00:00.000Z' }),
        },
      });
      await open();
      if (role === 'admin') {
        await waitFor(() => expect(anaButton()).toBeEnabled());
        expect(within(panel()).queryByText(adminOnly)).not.toBeInTheDocument();
        return;
      }
      expect(anaButton()).toBeDisabled();
      expect(anaButton()).toHaveAccessibleDescription(`Ana Moreira ${adminOnly}`);
      expect(buttons()[1]).toBeEnabled();
    },
  );

  it('travada: o suporte lê a quem pedir, e os botões ficam desabilitados', async () => {
    api({ wedding: locked });
    await open();
    expect(within(panel()).getByText(lockedFull)).toBeInTheDocument();
    for (const button of buttons()) expect(button).toBeDisabled();
    expect(anaButton()).toHaveAccessibleDescription(nb(`Ana Moreira ${lockedFull}`));
    expect(
      within(panel()).queryByRole('button', { name: 'Liberar trava' }),
    ).not.toBeInTheDocument();
    await expectNoA11yViolations({ container: panel() });
  });

  it('travada: o Admin lê sem o pedido, com o Liberar trava', async () => {
    api({ role: 'admin', wedding: locked });
    await open();
    expect(await within(panel()).findByRole('button', { name: 'Liberar trava' })).toBeEnabled();
    expect(within(panel()).getByText(lockedShort)).toBeInTheDocument();
    expect(within(panel()).queryByText(/Peça ao Admin/)).not.toBeInTheDocument();
  });

  it('a trava de 48 h, pela data mais longa, por extenso (400(3))', async () => {
    api({
      wedding: {
        people: peopleWithAna({ accessChangeLockedUntil: '2026-11-16T17:00:00.000Z' }).map(
          (person) =>
            person.userId === 'u-marcos'
              ? { ...person, accessChangeLockedUntil: '2026-11-15T12:30:00.000Z' }
              : person,
        ),
      },
    });
    await open();
    expect(
      within(panel()).getByText('Chave Pix e remoção de pessoas travadas até 16 de nov. às 14h.'),
    ).toBeInTheDocument();
    expect(within(panel()).queryByText(/15 de nov/)).not.toBeInTheDocument();
  });
});

describe('Trocar o e-mail de acesso (RN09)', () => {
  it('só confirma com as 3 conferências, o e-mail e o motivo; troca e relê', async () => {
    const { writes, reads } = api();
    const user = userEvent.setup();
    await open();
    await user.click(anaButton());
    expect(
      screen.getByRole('dialog', { name: wj('Trocar o e-mail de acesso de Ana Moreira') }),
    ).toHaveAccessibleDescription(wj('Confira com o casal, pelo e-mail:'));
    await expectNoA11yViolations({ container: dialog() });
    await user.type(emailField(), 'ana.nova@exemplo.com');
    await user.type(reasonField(), 'A noiva perdeu o acesso ao e-mail antigo.');
    expect(confirm()).toBeDisabled();
    await user.click(check('Data e cidade do casamento'));
    await user.click(check('Nome da outra pessoa do casal'));
    expect(confirm()).toBeDisabled();
    // Só dígitos, e só 4.
    await user.type(digits(), 'a47-2');
    expect(confirm()).toBeDisabled();
    await user.type(digits(), '59');
    expect(digits()).toHaveValue('4725');
    expect(confirm()).toBeEnabled();
    const before = reads.length;
    await user.click(confirm());
    expect(
      await screen.findByText(wj('E-mail de acesso trocado. Enviamos o link para o novo e-mail.')),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toEqual([
      {
        method: 'PUT',
        path: `/v1/admin/weddings/${WEDDING_ID}/access-email`,
        body: {
          userId: 'u-ana',
          newEmail: 'ana.nova@exemplo.com',
          checks: { eventDateAndCity: true, partnerName: true },
          payerLast4: '4725',
          reason: 'A noiva perdeu o acesso ao e-mail antigo.',
        },
      },
    ]);
    expect(reads.length).toBeGreaterThan(before);
  });

  it('dois toques seguidos no Trocar o e-mail mandam um pedido só (430)', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await user.click(anaButton());
    await user.type(emailField(), 'ana.nova@exemplo.com');
    await user.type(reasonField(), 'A noiva perdeu o acesso ao e-mail antigo.');
    await user.click(check('Data e cidade do casamento'));
    await user.click(check('Nome da outra pessoa do casal'));
    await user.type(digits(), '4725');
    const target = confirm();
    act(() => {
      target.click();
      target.click();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toHaveLength(1);
  });

  it.each(['Data e cidade do casamento', 'Nome da outra pessoa do casal'])(
    'só com "%s" marcada, não confirma',
    async (only) => {
      api();
      const user = userEvent.setup();
      await open();
      await user.click(anaButton());
      await user.type(digits(), '4725');
      await user.type(emailField(), 'ana.nova@exemplo.com');
      await user.type(reasonField(), 'A noiva perdeu o acesso ao e-mail antigo.');
      await user.click(check(only));
      expect(confirm()).toBeDisabled();
    },
  );

  it('o motivo pede 10 caracteres, sem os espaços das pontas', async () => {
    api();
    const user = userEvent.setup();
    await open();
    await fill(user);
    await user.clear(reasonField());
    await user.type(reasonField(), '  123456789  ');
    expect(confirm()).toBeDisabled();
    await user.clear(reasonField());
    await user.type(reasonField(), '1234567890');
    expect(confirm()).toBeEnabled();
  });

  it('o novo e-mail vai sem os espaços das pontas', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await fill(user, { email: '  ana.nova@exemplo.com  ' });
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toHaveProperty('newEmail', 'ana.nova@exemplo.com');
  });

  it.each([
    ['a troca', () => Response.json({ status: 'changed' })],
    ['a conferência errada', () => apiError({ status: 422, body: { error: 'CHECKS_FAILED' } })],
  ])('%s relê os alertas (o contador da Topbar)', async (_, act) => {
    const { alertReads } = api({ act });
    const user = userEvent.setup();
    await open();
    await fill(user);
    await waitFor(() => expect(alertReads.length).toBeGreaterThan(0));
    const before = alertReads.length;
    await user.click(confirm());
    await waitFor(() => expect(alertReads.length).toBeGreaterThan(before));
  });

  it('sem pagamento, não pede nem manda os 4 dígitos', async () => {
    const { writes } = api({
      wedding: { accessEmailChange: { payerCheck: false, lockedUntil: null } },
    });
    const user = userEvent.setup();
    await open();
    await fill(user, { payer: false });
    expect(inDialog().getByText('Sem pagamento, não há CPF para conferir.')).toBeInTheDocument();
    expect(inDialog().queryByRole('textbox', { name: /4 dígitos/ })).not.toBeInTheDocument();
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).not.toHaveProperty('payerLast4');
  });

  it('o e-mail fora do formato fica no campo, sem chamar a API', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await fill(user, { email: 'ana.nova' });
    await user.click(confirm());
    expect(emailField()).toHaveAccessibleDescription(wj('Informe um e-mail válido.'));
    expect(emailField()).toHaveAttribute('aria-invalid', 'true');
    expect(writes).toHaveLength(0);
  });

  it('o e-mail de outra conta fica no campo até mudar', async () => {
    api({ act: () => apiError({ status: 409, body: { error: 'EMAIL_IN_USE' } }) });
    const user = userEvent.setup();
    await open();
    await fill(user);
    await user.click(confirm());
    await waitFor(() =>
      expect(emailField()).toHaveAccessibleDescription(
        wj('Este e-mail já é de outra conta do Kore. Peça ao casal outro endereço.'),
      ),
    );
    await user.type(emailField(), 'x');
    expect(emailField()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('a conferência errada deixa tentar de novo, até travar', async () => {
    let isLocked = false;
    const { reads, writes } = api({
      wedding: () => (isLocked ? locked : {}),
      act: () => apiError({ status: 422, body: { error: 'CHECKS_FAILED' } }),
    });
    const user = userEvent.setup();
    await open();
    await fill(user);
    const before = reads.length;
    await user.click(confirm());
    expect(await inDialog().findByRole('alert')).toHaveTextContent(checksFailed);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
    expect(confirm()).toBeEnabled();
    // A 3ª falha trava: a ficha relida já vem com a trava.
    isLocked = true;
    await user.click(confirm());
    await waitFor(() => expect(inDialog().getByRole('alert')).toHaveTextContent(lockedFull));
    expect(confirm()).toBeDisabled();
    expect(writes).toHaveLength(2);
    // Ao fechar, o botão está desabilitado: o foco vai para o bloco.
    await user.click(inDialog().getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(panel()).toContainElement(document.activeElement as HTMLElement));
  });

  it.each([
    ['support', 409, { error: 'ACCESS_EMAIL_LOCKED' }, lockedFull],
    ['admin', 409, { error: 'ACCESS_EMAIL_LOCKED' }, lockedShort],
    ['support', 429, { error: 'RATE_LIMITED', retryAt: '2026-11-15T03:00:00.000Z' }, limit],
    ['support', 403, { error: 'ACCESS_EMAIL_CHANGE_TOO_SOON' }, adminOnly],
  ] as const)('%s, %i %j: fica no Dialog, sem tentar de novo', async (role, status, body, text) => {
    api({ role, act: () => apiError({ status, body }) });
    const user = userEvent.setup();
    await open();
    await fill(user);
    await user.click(confirm());
    expect(await inDialog().findByRole('alert')).toHaveTextContent(text);
    // O texto inteiro, e nada além; o "24 h" não quebra de linha.
    expect(inDialog().getByRole('alert').textContent?.replaceAll('\u00a0', ' ')).toBe(text);
    expect(confirm()).toBeDisabled();
  });

  it.each([
    ['support', 429, 'RATE_LIMITED'],
    ['support', 500, 'INTERNAL_ERROR'],
  ] as const)('%s, %i %s: o aviso genérico, e o Dialog fica', async (role, status, error) => {
    api({ role, act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    await fill(user);
    await user.click(confirm());
    expect(await screen.findByText(generic)).toBeInTheDocument();
    expect(emailField()).toHaveValue('ana.nova@exemplo.com');
  });

  it.each([
    ['admin', 403, 'ACTION_NOT_ALLOWED'],
    // Quem deixou de ser dono, ou é da equipe: não é a 2ª troca (402(2)).
    ['support', 403, 'ACTION_NOT_ALLOWED'],
    ['support', 404, 'WEDDING_NOT_FOUND'],
  ] as const)('%s, %i %s: o aviso genérico, e a ficha relida', async (role, status, error) => {
    const { reads } = api({ role, act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    await waitFor(() => expect(anaButton()).toBeEnabled());
    await fill(user);
    const before = reads.length;
    await user.click(confirm());
    expect(await screen.findByText(generic)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reads.length).toBeGreaterThan(before);
  });

  it('um pagamento que a ficha não mostrava: relê e pede os 4 dígitos', async () => {
    let payer = false;
    api({
      wedding: () => ({ accessEmailChange: { payerCheck: payer, lockedUntil: null } }),
      act: () => {
        payer = true;
        return apiError({ status: 422, body: { error: 'CHECKS_REQUIRED' } });
      },
    });
    const user = userEvent.setup();
    await open();
    await fill(user, { payer: false });
    await user.click(confirm());
    expect(await screen.findByText(generic)).toBeInTheDocument();
    await waitFor(() => expect(digits()).toBeInTheDocument());
    expect(confirm()).toBeDisabled();
  });
});

describe('Liberar a trava (RN09; decisão 400)', () => {
  const unlockButton = () => within(panel()).findByRole('button', { name: 'Liberar trava' });
  const submit = () => inDialog().getByRole('button', { name: 'Liberar trava' });
  const ask = async (user: User) => {
    await user.click(await unlockButton());
    await user.type(reasonField(), 'Identidade confirmada por telefone.');
  };

  it('com o motivo; libera, relê e leva o foco ao bloco', async () => {
    let isLocked = true;
    const { writes } = api({
      role: 'admin',
      wedding: () => (isLocked ? locked : {}),
      act: () => {
        isLocked = false;
        return Response.json({ status: 'unlocked' });
      },
    });
    const user = userEvent.setup();
    await open();
    await user.click(await unlockButton());
    expect(
      screen.getByRole('dialog', { name: wj('Liberar a trava da troca de e-mail?') }),
    ).toHaveAccessibleDescription(
      nb(
        'A troca ganha mais 3 tentativas, com as mesmas conferências. Uma nova liberação só é possível depois de 24 h.',
      ),
    );
    // O exemplo vai na ajuda, que não some ao digitar (402).
    expect(reasonField()).toHaveAccessibleDescription(
      'Fica no log da aplicação. Por exemplo: identidade confirmada com o casal por telefone.',
    );
    expect(reasonField()).not.toHaveAttribute('placeholder');
    await expectNoA11yViolations({ container: dialog() });
    await user.type(reasonField(), '123456789');
    expect(submit()).toBeDisabled();
    await user.type(reasonField(), '0');
    await user.click(submit());
    expect(await screen.findByText('Trava liberada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toEqual([
      {
        method: 'POST',
        path: `/v1/admin/weddings/${WEDDING_ID}/access-email/unlock`,
        body: { reason: '1234567890' },
      },
    ]);
    expect(within(panel()).queryByText(lockedShort)).not.toBeInTheDocument();
    expect(anaButton()).toBeEnabled();
    await waitFor(() => expect(panel()).toContainElement(document.activeElement as HTMLElement));
  });

  it('dois toques seguidos no Liberar a trava mandam um pedido só (430)', async () => {
    let isLocked = true;
    const { writes } = api({
      role: 'admin',
      wedding: () => (isLocked ? locked : {}),
      act: () => {
        isLocked = false;
        return Response.json({ status: 'unlocked' });
      },
    });
    const user = userEvent.setup();
    await open();
    await user.click(await unlockButton());
    await user.type(reasonField(), '1234567890');
    fireEvent.click(submit());
    fireEvent.click(submit());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes).toHaveLength(1);
  });

  it('há menos de 24 h: diz desde quando, e não tenta de novo', async () => {
    api({
      role: 'admin',
      wedding: locked,
      act: () =>
        apiError({
          status: 409,
          body: { error: 'UNLOCK_TOO_SOON', availableAt: '2026-11-16T17:30:00.000Z' },
        }),
    });
    const user = userEvent.setup();
    await open();
    await ask(user);
    await user.click(submit());
    expect(await inDialog().findByRole('alert')).toHaveTextContent(
      'A trava deste casamento já foi liberada nas últimas 24 h. Tente de novo a partir de 16 de nov. às 14h30.',
    );
    expect(submit()).toBeDisabled();
  });

  it.each([
    [409, 'NOT_LOCKED', 'Este casamento não está com a troca travada. Atualize a tela.'],
    [404, 'WEDDING_NOT_FOUND', generic],
  ])('%i %s: o Toast, e a ficha relida', async (status, error, text) => {
    const { reads } = api({
      role: 'admin',
      wedding: locked,
      act: () => apiError({ status, body: { error } }),
    });
    const user = userEvent.setup();
    await open();
    await ask(user);
    const before = reads.length;
    await user.click(submit());
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reads.length).toBeGreaterThan(before);
  });

  it('na outra falha, o Dialog fica com o motivo', async () => {
    api({
      role: 'admin',
      wedding: locked,
      act: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }),
    });
    const user = userEvent.setup();
    await open();
    await ask(user);
    await user.click(submit());
    expect(await screen.findByText(generic)).toBeInTheDocument();
    expect(reasonField()).toHaveValue('Identidade confirmada por telefone.');
    expect(submit()).toBeEnabled();
  });
});
