import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminWeddingGeneralResponse } from '../../../shared/api/generated/model';
import { generalDetail, WEDDING_ID } from './wedding-fixtures';

/*
 * Reatribuir o indicador (Backoffice - acesso RN07; Voz, página 07; decisões 256(3),
 * 316(11)(a) e 395(1) e (4)).
 */

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const me = (platformRole: 'admin' | 'support') => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const person = (id: string, name: string) => ({
  id,
  kind: 'planner',
  name,
  creditName: null,
  email: `${name.split(' ')[0]?.toLowerCase()}@exemplo.com`,
  cities: [],
  status: 'active',
  couplesCount: 0,
  balances: { availableCents: 0, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
});
const fabiana = person('33333333-3333-4333-8333-333333333333', 'Fabiana Soares');

function api({
  role = 'admin',
  wedding = {},
  act = () => Response.json({ status: 'reassigned' }),
  referrersTotal = 1,
  found = [fabiana],
}: {
  found?: object[];
  role?: 'admin' | 'support';
  wedding?: Partial<AdminWeddingGeneralResponse> | (() => Partial<AdminWeddingGeneralResponse>);
  act?: () => Response | Promise<Response>;
  referrersTotal?: number;
} = {}) {
  const reads: string[] = [];
  const searches: string[] = [];
  const puts: { path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (url.pathname === '/v1/admin/referrers') {
      searches.push(url.search);
      return Response.json({ items: found, page: 1, pageSize: 25, total: referrersTotal });
    }
    if (method === 'PUT') {
      puts.push({ path, body });
      return act();
    }
    if (url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(url.search);
      return Response.json(generalDetail(typeof wedding === 'function' ? wedding() : wedding));
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, searches, puts };
}

const open = async () => {
  const view = renderRoute({ url: `/admin/casamentos/${WEDDING_ID}` });
  await screen.findByRole('heading', { level: 1 });
  return view;
};

const panel = () => screen.getByRole('region', { name: 'Indicador' });
const button = () => screen.getByRole('button', { name: 'Reatribuir indicador' });
const dialog = () => screen.getByRole('dialog');
const field = () => within(dialog()).getByRole('combobox', { name: 'Novo indicador' });
const confirm = () => within(dialog()).getByRole('button', { name: 'Reatribuir' });
const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';

const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(button());
  await user.type(field(), 'fabi');
  await user.click(await screen.findByRole('option', { name: /Fabiana Soares/ }));
  await user.type(
    within(dialog()).getByRole('textbox', { name: 'Motivo' }),
    'Indicação feita por engano',
  );
};

describe('Reatribuir o indicador (RN07)', () => {
  it('o suporte não vê o botão', async () => {
    api({ role: 'support' });
    await open();
    expect(screen.queryByRole('button', { name: /Reatribuir/ })).not.toBeInTheDocument();
  });

  it('a busca cortada diz o total no rodapé (398(2))', async () => {
    api({ referrersTotal: 30 });
    const user = userEvent.setup();
    await open();
    await user.click(button());
    await user.type(field(), 'fabi');
    expect(
      (await screen.findAllByText(/^Mostrando 1 de 30 indicadores\. Digite mais/)).length,
    ).toBeGreaterThan(0);
  });

  it.each([
    [
      { publicationPaidAt: '2026-08-10T17:00:00.000Z' },
      'Indisponível: a publicação foi paga em 10/08.',
    ],
    [
      {
        pendingPayment: {
          paymentId: 'p1',
          method: 'pix' as const,
          amountCents: 30_810,
          createdAt: '2026-09-25T18:00:00.000Z',
        },
      },
      'Indisponível: há um pagamento aguardando confirmação.',
    ],
  ])('desabilitado com o motivo: %j', async (wedding, reason) => {
    api({ wedding });
    await open();
    expect(button()).toBeDisabled();
    expect(button()).toHaveAccessibleDescription(reason);
  });

  it.each([
    ['Juliana Prado', 'Reatribuído em 26/09/2026 · antes: Juliana Prado'],
    [null, 'Reatribuído em 26/09/2026 · antes: Sem indicador'],
  ])('a última reatribuição (antes: %s)', async (previousName, line) => {
    api({
      wedding: {
        reassignment: {
          at: '2026-09-26T13:00:00.000Z',
          previousName,
          previousNameAccountDeleted: false,
        },
      },
    });
    await open();
    expect(panel()).toHaveTextContent(line);
  });

  it('escolhe entre os ativos, com o motivo; o Toast e o detalhe relido', async () => {
    const user = userEvent.setup();
    let reassigned = false;
    const { reads, searches, puts } = api({
      wedding: () =>
        reassigned
          ? {
              referrer: {
                id: fabiana.id,
                kind: 'planner',
                name: fabiana.name,
                accountDeleted: false,
              },
              referralSource: 'admin_reassigned',
              reassignment: {
                at: '2026-09-26T13:00:00.000Z',
                previousName: 'Juliana Prado',
                previousNameAccountDeleted: false,
              },
            }
          : {},
      act: () => {
        reassigned = true;
        return Response.json({ status: 'reassigned' });
      },
    });
    await open();
    expect(button()).toBeEnabled();
    await user.click(button());
    expect(
      screen.getByRole('dialog', { name: 'Reatribuir o indicador de Ana & Marcos' }),
    ).toHaveTextContent('Os dois indicadores recebem um aviso.');
    expect(confirm()).toBeDisabled();
    await user.click(field());
    // "Sem indicador" sempre está na lista, com a ajuda da busca.
    expect(screen.getByRole('option', { name: 'Sem indicador' })).toBeInTheDocument();
    expect(within(dialog()).getAllByText(/Digite 2 letras ou mais/).length).toBeGreaterThan(0);
    await user.type(field(), 'fabi');
    await user.click(await screen.findByRole('option', { name: /Fabiana Soares/ }));
    expect(searches).toEqual(['?q=fabi&status=active']);
    expect(field()).toHaveValue('Fabiana Soares');
    // Sem o motivo, ainda não.
    expect(confirm()).toBeDisabled();
    const reason = within(dialog()).getByRole('textbox', { name: 'Motivo' });
    expect(reason).toHaveAccessibleDescription('Fica no log da aplicação.');
    await user.type(reason, '  Indicação feita por engano ');
    await expectNoA11yViolations({ container: dialog() });
    await user.click(confirm());
    expect(await screen.findByText('Indicador reatribuído.')).toBeInTheDocument();
    expect(puts).toEqual([
      {
        path: `/v1/admin/weddings/${WEDDING_ID}/referrer`,
        body: { referrerId: fabiana.id, reason: 'Indicação feita por engano' },
      },
    ]);
    await waitFor(() => expect(panel()).toHaveTextContent('Fabiana Soares · Indicação alterada'));
    expect(panel()).toHaveTextContent('antes: Juliana Prado');
    expect(reads).toHaveLength(2);
    await waitFor(() => expect(button()).toHaveFocus());
  });

  it('dois toques seguidos no Reatribuir mandam um pedido só (430)', async () => {
    const user = userEvent.setup();
    const { puts } = api({});
    await open();
    await user.click(button());
    await user.type(field(), 'fabi');
    await user.click(await screen.findByRole('option', { name: /Fabiana Soares/ }));
    await user.type(
      within(dialog()).getByRole('textbox', { name: 'Motivo' }),
      'Indicação por engano',
    );
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    expect(await screen.findByText('Indicador reatribuído.')).toBeInTheDocument();
    expect(puts).toHaveLength(1);
  });

  it('o motivo pede 10 caracteres, sem os espaços das pontas', async () => {
    const user = userEvent.setup();
    api();
    await open();
    await user.click(button());
    await user.type(field(), 'fabi');
    await user.click(await screen.findByRole('option', { name: /Fabiana Soares/ }));
    const reason = within(dialog()).getByRole('textbox', { name: 'Motivo' });
    await user.type(reason, '  123456789  ');
    expect(confirm()).toBeDisabled();
    await user.clear(reason);
    await user.type(reason, '1234567890');
    expect(confirm()).toBeEnabled();
  });

  it('"Sem indicador" tira o indicador; sem indicador, escolher o mesmo não muda nada', async () => {
    const user = userEvent.setup();
    const { puts } = api();
    await open();
    await user.click(button());
    await user.click(field());
    await user.click(screen.getByRole('option', { name: 'Sem indicador' }));
    await user.type(
      within(dialog()).getByRole('textbox', { name: 'Motivo' }),
      'O casal veio sozinho',
    );
    await user.click(confirm());
    await waitFor(() => expect(puts[0]?.body).toMatchObject({ referrerId: null }));
  });

  it('já sem indicador, "Sem indicador" não habilita', async () => {
    const user = userEvent.setup();
    api({ wedding: { referrer: null, referralSource: null } });
    await open();
    await user.click(button());
    await user.click(field());
    await user.click(screen.getByRole('option', { name: 'Sem indicador' }));
    await user.type(
      within(dialog()).getByRole('textbox', { name: 'Motivo' }),
      'O casal veio sozinho',
    );
    expect(confirm()).toBeDisabled();
  });

  it.each([
    ['REFERRER_NOT_ACTIVE', 'Este indicador não está ativo. Escolha outro ou Sem indicador.'],
    ['SELF_REFERRAL', 'Este indicador é dono do casamento. Escolha outro ou Sem indicador.'],
  ])('%s: o motivo no campo, e escolher outro limpa', async (error, message) => {
    const user = userEvent.setup();
    api({ act: () => apiError({ status: 409, body: { error } }) });
    await open();
    await fill(user);
    await user.click(confirm());
    await waitFor(() => expect(within(dialog()).getByText(message)).toBeInTheDocument());
    expect(screen.queryByText(generic)).not.toBeInTheDocument();
    await user.click(field());
    await user.click(screen.getByRole('option', { name: 'Sem indicador' }));
    expect(within(dialog()).queryByText(message)).not.toBeInTheDocument();
  });

  it.each([
    [
      'ALREADY_PAID',
      { paidAt: '2026-08-10T17:00:00.000Z' },
      'Indisponível: a publicação foi paga em 10/08.',
    ],
    ['PAYMENT_PENDING', {}, 'Indisponível: há um pagamento aguardando confirmação.'],
  ])(
    '%s: o Toast com o motivo, o Dialog fecha e o detalhe é relido',
    async (error, extra, text) => {
      const user = userEvent.setup();
      const { reads } = api({
        act: () => apiError({ status: 409, body: { error, ...extra } }),
      });
      await open();
      await fill(user);
      await user.click(confirm());
      expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(reads).toHaveLength(2));
    },
  );

  it('a falha da API: o aviso, e o Dialog fica', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      act: () => apiError({ status: 503, body: { error: 'UNAVAILABLE' } }),
    });
    await open();
    await fill(user);
    await user.click(confirm());
    expect((await screen.findAllByText(generic)).length).toBeGreaterThan(0);
    expect(field()).toHaveValue('Fabiana Soares');
    expect(reads).toHaveLength(1);
  });
});

describe('a busca do novo indicador com conta excluída (Conta RN11)', () => {
  it('a opção diz "Conta excluída"', async () => {
    api({ found: [{ ...fabiana, name: '', email: null, accountDeleted: true }] });
    const user = userEvent.setup();
    await open();
    await user.click(button());
    await user.type(field(), 'fabi');
    expect(await screen.findByRole('option', { name: /Conta excluída/ })).toBeInTheDocument();
  });
});
