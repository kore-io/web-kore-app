import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { getAdminDataSubjectControllerListV1QueryKey } from '../../../shared/api/generated/admin/admin';
import type {
  AdminAlertResponse,
  AdminPersonResponse,
  AdminReferrerHeaderResponse,
  AdminWeddingGeneralResponse,
  DataSubjectRequestResponse,
} from '../../../shared/api/generated/model';
import { referrerHeader, REFERRER_ID } from '../referrers/referrers-fixtures';
import { generalDetail, WEDDING_ID, weddingGeneral } from '../wedding/wedding-fixtures';

/*
 * Os pedidos do titular no Backoffice (Conta RN18 e RN19; Pena W4 e W5; decisão 484): a fila, o
 * Excluir a conta pela ficha, a trava no lugar da data e os alertas.
 */

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-12T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Role = 'admin' | 'support';

const me = (platformRole: Role) => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-12-12T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const request = (
  overrides: Partial<DataSubjectRequestResponse> = {},
): DataSubjectRequestResponse => ({
  id: 'dsr-1',
  userId: 'u-ana',
  name: 'Ana Moreira',
  email: 'ana@exemplo.com',
  origin: 'self',
  requestedAt: '2026-12-11T13:00:00.000Z',
  receivedAt: null,
  respondBy: '2026-12-26',
  answeredAt: '2026-12-11T13:01:00.000Z',
  state: 'cooling_off',
  accessEndsAt: '2026-12-18T03:00:00.000Z',
  holds: [],
  ...overrides,
});

const alert = (overrides: Partial<AdminAlertResponse>): AdminAlertResponse => ({
  id: 'al-1',
  type: 'data_subject_deadline',
  status: 'open',
  createdAt: '2026-12-12T12:00:00.000Z',
  weddingId: null,
  coupleNames: null,
  userId: null,
  user: null,
  data: null,
  resolvedAt: null,
  resolvedByName: null,
  weddingBlocked: false,
  entityType: 'account_deletion_request',
  entityId: 'dsr-1',
  ...overrides,
});

function api({
  role = 'admin',
  pages = { '': { items: [request()], nextCursor: null } },
  wedding = {},
  referrer = {},
  alerts = [],
  act = () =>
    Response.json(
      { requestId: 'dsr-9', accessEndsAt: '2026-12-19T03:00:00.000Z' },
      { status: 201 },
    ),
}: {
  role?: Role;
  /** A resposta por consulta: "state=…", "cursor=…" ou vazia. */
  pages?: Record<string, { items: DataSubjectRequestResponse[]; nextCursor: string | null }>;
  wedding?: Partial<AdminWeddingGeneralResponse>;
  referrer?: Partial<AdminReferrerHeaderResponse>;
  alerts?: AdminAlertResponse[];
  act?: () => Response | Promise<Response>;
} = {}) {
  const reads: string[] = [];
  const writes: { path: string; body: unknown }[] = [];
  const details: string[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (url.pathname === '/v1/me') return Response.json(me(role));
    if (url.pathname === '/v1/admin/alerts') {
      return Response.json({
        items: alerts,
        page: 1,
        pageSize: 25,
        total: alerts.length,
        openCount: alerts.length,
      });
    }
    if (method === 'POST') {
      writes.push({ path: url.pathname, body });
      return act();
    }
    if (url.pathname === '/v1/admin/data-subject-requests') {
      const key = url.searchParams.toString();
      reads.push(key);
      return Response.json(pages[key] ?? { items: [], nextCursor: null });
    }
    if (url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      details.push(path);
      return Response.json(generalDetail(wedding));
    }
    if (url.pathname === `/v1/admin/referrers/${REFERRER_ID}`) {
      details.push(path);
      return Response.json({
        tab: 'weddings',
        referrer: referrerHeader(referrer),
        weddings: { items: [], page: 1, pageSize: 25, total: 0 },
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, writes, details };
}

const queueUrl = '/admin/pedidos-do-titular';
/** Tempo para um segundo pedido, se a trava deixasse, chegar à API. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('A fila de pedidos do titular (RN19)', () => {
  it('pessoa, origem, datas, situação e resposta', async () => {
    api({
      pages: {
        '': {
          items: [
            request(),
            request({
              id: 'dsr-2',
              name: null,
              email: null,
              origin: 'admin',
              receivedAt: '2026-12-01',
              respondBy: '2026-12-16',
              answeredAt: null,
              state: 'waiting_hold',
              holds: [
                { kind: 'refund_in_progress', until: null },
                { kind: 'dispute', until: null },
              ],
            }),
            request({ id: 'dsr-3', state: 'completed' }),
            request({ id: 'dsr-4', state: 'waiting_hold', holds: [] }),
          ],
          nextCursor: null,
        },
      },
    });
    const { container } = renderRoute({ url: queueUrl });
    await screen.findByRole('table');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pedidos do titular');
    const [first, second, third, fourth] = rows();
    expect(first).toHaveTextContent('Ana Moreira');
    expect(first).toHaveTextContent('ana@exemplo.com');
    expect(first).toHaveTextContent('Pela própria pessoa');
    expect(first).toHaveTextContent('11/12/2026');
    expect(first).toHaveTextContent('26/12/2026');
    expect(first).toHaveTextContent('Em 7 dias');
    expect(first).toHaveTextContent('Respondido em 11/12/2026');
    expect(second).toHaveTextContent('Conta excluída');
    expect(second).toHaveTextContent('Aberto pelo Admin');
    // O dia informado pelo Admin vale sobre o do pedido.
    expect(second).toHaveTextContent('01/12/2026');
    expect(second).toHaveTextContent('Acesso encerrado, aguardando reembolso e contestação');
    expect(second).toHaveTextContent('Sem resposta');
    expect(third).toHaveTextContent('Concluído');
    // O texto inteiro: sem trava, nada de "aguardando".
    expect(within(fourth as HTMLElement).getByText('Acesso encerrado')).toBeVisible();
    expect(fourth).not.toHaveTextContent('aguardando');
    await expectNoA11yViolations({ container });
  });

  it('sem nome, o e-mail aparece uma vez; travas de mesmo nome não se repetem', async () => {
    api({
      pages: {
        '': {
          items: [
            request({
              name: null,
              email: 'sem.nome@exemplo.com',
              state: 'waiting_hold',
              holds: [
                { kind: 'dispute', until: null },
                { kind: 'dispute', until: null },
              ],
            }),
          ],
          nextCursor: null,
        },
      },
    });
    renderRoute({ url: queueUrl });
    await screen.findByRole('table');
    const [row] = rows();
    expect(within(row as HTMLElement).getAllByText('sem.nome@exemplo.com')).toHaveLength(1);
    expect(
      within(row as HTMLElement).getByText('Acesso encerrado, aguardando contestação'),
    ).toBeVisible();
  });

  it('a continuação pelo cursor soma as páginas', async () => {
    const { reads } = api({
      pages: {
        '': { items: [request()], nextCursor: 'c2' },
        'cursor=c2': {
          items: [request({ id: 'dsr-2', name: 'Marcos Lima' })],
          nextCursor: null,
        },
      },
    });
    renderRoute({ url: queueUrl });
    const user = userEvent.setup();
    const more = await screen.findByRole('button', { name: 'Carregar mais' });
    fireEvent.click(more);
    await user.click(more);
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(reads).toEqual(['', 'cursor=c2']);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).not.toBeInTheDocument();
  });

  it('filtra por situação; o vazio do filtro tem o Limpar filtros', async () => {
    const { reads } = api();
    const { router } = renderRoute({ url: queueUrl });
    const user = userEvent.setup();
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText('Situação'), 'completed');
    expect(await screen.findByText('Nenhum pedido nesta situação.')).toBeVisible();
    expect(reads).toContain('state=completed');
    expect(router.state.location.search).toBe('?state=completed');
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(await screen.findByRole('table')).toBeVisible();
    expect(router.state.location.search).toBe('');
  });

  it('sem pedido nenhum, o vazio sem filtro', async () => {
    api({ pages: {} });
    renderRoute({ url: queueUrl });
    expect(await screen.findByText('Nenhum pedido de exclusão.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
  });

  it('o suporte não tem o item no menu nem lê a fila', async () => {
    const { reads } = api({ role: 'support' });
    renderRoute({ url: queueUrl });
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Pedidos do titular',
    );
    expect(screen.queryByRole('link', { name: 'Pedidos do titular' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(reads).toEqual([]);
  });
});

const openWedding = async () => {
  const view = renderRoute({ url: `/admin/casamentos/${WEDDING_ID}` });
  await screen.findByRole('heading', { level: 1 });
  return view;
};

const person = (changes: Partial<AdminPersonResponse>): AdminPersonResponse[] =>
  (weddingGeneral().people ?? []).map((item) =>
    item.userId === 'u-ana' ? { ...item, ...changes } : item,
  );

/** O diálogo da Ana, com tudo preenchido. */
async function fillCouple(user: ReturnType<typeof userEvent.setup>) {
  const [ana] = await screen.findAllByRole('button', { name: 'Excluir a conta' });
  await user.click(ana as HTMLElement);
  const dialog = await screen.findByRole('dialog', { name: 'Excluir a conta de Ana Moreira?' });
  await user.click(within(dialog).getByRole('checkbox', { name: 'Data e cidade do casamento' }));
  await user.click(within(dialog).getByRole('checkbox', { name: 'Nome da outra pessoa do casal' }));
  await user.type(within(dialog).getByLabelText(/Últimos 4 dígitos/), '4725');
  await user.type(within(dialog).getByLabelText('Motivo'), 'Pedido por privacidade@kore.com.br.');
  return dialog;
}

const submit = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: 'Excluir a conta' });

describe('Excluir a conta pela ficha (RN18)', () => {
  it('do casal: só envia com as conferências; manda, avisa a data e relê a ficha', async () => {
    const { writes, details } = api();
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    fireEvent.change(within(dialog).getByLabelText(/Recebido em/), {
      target: { value: '2026-12-08' },
    });
    const before = details.length;
    await user.click(submit(dialog));
    expect(await screen.findByText('Exclusão agendada para 19 de dez.')).toBeVisible();
    expect(writes).toEqual([
      {
        path: '/v1/admin/users/u-ana/deletion',
        body: {
          reason: 'Pedido por privacidade@kore.com.br.',
          weddingId: WEDDING_ID,
          checks: { eventDateAndCity: true, partnerName: true },
          payerLast4: '4725',
          receivedAt: '2026-12-08',
        },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(details.length).toBeGreaterThan(before);
  });

  it('cada conferência e o motivo seguram o envio', async () => {
    api();
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    expect(submit(dialog)).toBeEnabled();
    for (const name of ['Data e cidade do casamento', 'Nome da outra pessoa do casal']) {
      const box = within(dialog).getByRole('checkbox', { name });
      await user.click(box);
      expect(submit(dialog)).toBeDisabled();
      await user.click(box);
      expect(submit(dialog)).toBeEnabled();
    }
    const digits = within(dialog).getByLabelText(/Últimos 4 dígitos/);
    await user.type(digits, '{Backspace}');
    expect(submit(dialog)).toBeDisabled();
    await user.type(digits, '5');
    expect(submit(dialog)).toBeEnabled();
    const reason = within(dialog).getByLabelText('Motivo');
    expect(reason).toHaveAccessibleDescription(
      'O motivo fica no Log. Não escreva nome, e-\u2060mail nem documento.',
    );
    await user.clear(reason);
    await user.type(reason, 'Nove 123.   ');
    expect(submit(dialog)).toBeDisabled();
    await user.type(reason, '4');
    expect(submit(dialog)).toBeEnabled();
  });

  it('depois do pedido, a fila guardada fica velha', async () => {
    api();
    const { queryClient } = await openWedding();
    const queue = getAdminDataSubjectControllerListV1QueryKey();
    queryClient.setQueryData(queue, { pages: [], pageParams: [] });
    const user = userEvent.setup();
    await user.click(submit(await fillCouple(user)));
    await waitFor(() => expect(queryClient.getQueryState(queue)?.isInvalidated).toBe(true));
  });

  it('a janela do Cancelar sem a data: o aviso genérico, sem um aviso vazio', async () => {
    api({ act: () => apiError({ status: 409, body: { error: 'RECENT_ACCESS_CHANGE' } }) });
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    await user.click(submit(dialog));
    expect(
      (
        await screen.findAllByText(
          `Não foi possível continuar. Confira sua conexão e tente de novo.`,
        )
      )[0],
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('pela ficha do indicador, quem também tem casamento é mandado para lá (489)', async () => {
    api({ act: () => apiError({ status: 422, body: { error: 'CHECKS_REQUIRED' } }) });
    renderRoute({ url: `/admin/cerimonialistas/${REFERRER_ID}` });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Excluir a conta' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Motivo'), 'Pedido por e-mail antigo.');
    await user.type(
      within(dialog).getByLabelText('CPF ou CNPJ informado pela pessoa'),
      '52998224725',
    );
    await user.click(submit(dialog));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta pessoa também tem um casamento no Kore. Abra o casamento em Casamentos e exclua a conta por lá.',
    );
    expect(submit(dialog)).toBeDisabled();
  });

  it('dois toques seguidos mandam um pedido só (430)', async () => {
    const { writes } = api({ act: () => new Promise<Response>(() => undefined) });
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    // Os dois toques no mesmo quadro, antes de o botão se desabilitar: só a trava segura.
    const button = submit(dialog);
    act(() => {
      button.click();
      button.click();
    });
    await settle();
    expect(writes).toHaveLength(1);
    expect(submit(dialog)).toBeDisabled();
  });

  it('o dia do pedido no futuro não envia', async () => {
    const { writes } = api();
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    fireEvent.change(within(dialog).getByLabelText(/Recebido em/), {
      target: { value: '2026-12-13' },
    });
    expect(
      within(dialog).getByText('A data não pode ser no futuro. Escolha hoje ou antes.'),
    ).toBeVisible();
    expect(submit(dialog)).toBeDisabled();
    expect(writes).toEqual([]);
  });

  it('"hoje" é o dia de Brasília, mesmo já virado em UTC', async () => {
    // 22h de 12/12 em Brasília.
    vi.setSystemTime(new Date('2026-12-13T01:00:00Z'));
    api();
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    expect(within(dialog).getByLabelText(/Recebido em/)).toHaveAttribute('max', '2026-12-12');
  });

  it.each([
    [422, 'CHECKS_REQUIRED', 'Faltam conferências. Preencha todos os campos.', true],
    [
      422,
      'CHECKS_FAILED',
      'Os dados não conferem. Confira com a pessoa, pelo e-⁠mail, e tente de novo.',
      true,
    ],
    [
      409,
      'LAST_ADMIN',
      'Esta é a única conta Admin. Dê o papel de Admin a outra pessoa antes.',
      false,
    ],
    [
      403,
      'ACCOUNT_DELETION_NOT_ALLOWED',
      'Contas da equipe do Kore não são excluídas por aqui. Tire o papel e bloqueie a conta.',
      false,
    ],
    [
      409,
      'ACCOUNT_DELETION_SCHEDULED',
      'Já há um pedido de exclusão aberto para esta conta.',
      false,
    ],
    [404, 'USER_NOT_FOUND', 'Esta conta não existe mais. Atualize a tela.', false],
  ])('%i %s fica no diálogo', async (status, error, message, retry) => {
    api({ act: () => apiError({ status, body: { error } }) });
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    await user.click(submit(dialog));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    if (retry) expect(submit(dialog)).toBeEnabled();
    else expect(submit(dialog)).toBeDisabled();
  });

  it('quem também indica: a falta de conferência mostra o CPF ou CNPJ, que vai junto', async () => {
    let attempts = 0;
    const { writes } = api({
      act: () =>
        ++attempts === 1
          ? apiError({ status: 422, body: { error: 'CHECKS_REQUIRED' } })
          : Response.json(
              { requestId: 'dsr-9', accessEndsAt: '2026-12-19T03:00:00.000Z' },
              { status: 201 },
            ),
    });
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    expect(within(dialog).queryByLabelText(/CPF ou CNPJ/)).not.toBeInTheDocument();
    await user.click(submit(dialog));
    await user.type(
      await within(dialog).findByLabelText('CPF ou CNPJ informado pela pessoa'),
      '52998224725',
    );
    await user.click(submit(dialog));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]?.body).toMatchObject({ weddingId: WEDDING_ID, taxId: '529.982.247-25' });
    expect(writes[0]?.body).not.toHaveProperty('taxId');
  });

  it('a janela do Cancelar diz a partir de quando', async () => {
    api({
      act: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-12-18T17:00:00.000Z' },
        }),
    });
    await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    await user.click(submit(dialog));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'A exclusão pode ser pedida a partir de 18 de dez. às 14h.',
    );
    expect(submit(dialog)).toBeDisabled();
  });

  it('sem a sessão recente, volta ao Entrar do Backoffice', async () => {
    api({ act: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }) });
    const { router } = await openWedding();
    const user = userEvent.setup();
    const dialog = await fillCouple(user);
    await user.click(submit(dialog));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
  });

  it('com pedido aberto, o suporte e o Admin veem o estado, sem o botão', async () => {
    api({ role: 'support', wedding: { people: person({ deletionState: 'cooling_off' }) } });
    await openWedding();
    expect(await screen.findByText('Exclusão pedida: em 7 dias')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Excluir a conta' })).not.toBeInTheDocument();
  });

  it('o Admin não tem o botão de quem já pediu, só o da outra pessoa', async () => {
    api({ wedding: { people: person({ deletionState: 'waiting_hold' }) } });
    await openWedding();
    expect(await screen.findByText('Exclusão pedida: acesso encerrado')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Excluir a conta' })).toHaveLength(1);
  });

  it('do indicador com documento: pede o CPF ou CNPJ e manda sem casamento', async () => {
    const { writes } = api();
    renderRoute({ url: `/admin/cerimonialistas/${REFERRER_ID}` });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Excluir a conta' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Motivo'), 'Pedido por e-mail antigo.');
    expect(submit(dialog)).toBeDisabled();
    await user.type(
      within(dialog).getByLabelText('CPF ou CNPJ informado pela pessoa'),
      '52998224725',
    );
    await user.click(submit(dialog));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      path: '/v1/admin/users/11111111-1111-4111-8111-111111111111/deletion',
      body: { reason: 'Pedido por e-mail antigo.', taxId: '529.982.247-25' },
    });
  });

  it('do indicador sem documento: só o motivo', async () => {
    const { writes } = api({ referrer: { taxIdMasked: null, taxIdType: null } });
    renderRoute({ url: `/admin/cerimonialistas/${REFERRER_ID}` });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Excluir a conta' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText(/CPF ou CNPJ/)).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Motivo'), 'Pedido por e-mail antigo.');
    await user.click(submit(dialog));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toEqual({ reason: 'Pedido por e-mail antigo.' });
  });
});

describe('A trava no Admin › Casamento (RN11)', () => {
  it.each([
    [null, 'Exclusão aguardando o reembolso'],
    ['2026-12-18T12:00:00.000Z', 'Exclusão aguardando o reembolso · prevista para 18 de dez.'],
  ])('no lugar da data que já passou (até %s)', async (until, text) => {
    api({
      wedding: { purgeAt: '2026-12-01', deletionHold: { kind: 'refund_in_progress', until } },
    });
    await openWedding();
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.queryByText('01/12/2026')).not.toBeInTheDocument();
  });
});

describe('Os alertas dos pedidos (RN19)', () => {
  it('rótulo e detalhe de cada um; o que a API não manda fica de fora', async () => {
    api({
      alerts: [
        alert({ data: { respondBy: '2026-12-13', userId: 'u-ana' } }),
        alert({
          id: 'al-2',
          type: 'data_subject_request_by_admin',
          data: { requestId: 'dsr-1', byName: 'Renata Lima' },
        }),
        alert({ id: 'al-3', type: 'data_subject_request_by_admin', data: { requestId: 'dsr-2' } }),
        alert({ id: 'al-4', type: 'data_subject_email_failed', data: {} }),
        alert({
          id: 'al-5',
          userId: 'u-rui',
          user: { name: 'Rui Alves', email: 'rui@exemplo.com', accountDeleted: false },
          data: { respondBy: '2026-12-13' },
        }),
        alert({
          id: 'al-6',
          userId: 'u-x',
          user: { name: null, email: null, accountDeleted: true },
          data: { respondBy: '2026-12-13' },
        }),
      ],
    });
    renderRoute({ url: '/admin/alertas' });
    await screen.findByRole('table');
    const [deadline, byAdmin, unnamed, failed, named, gone] = rows();
    expect(named).toHaveTextContent('Rui Alves');
    expect(gone).toHaveTextContent('Conta excluída');
    expect(deadline).toHaveTextContent('Prazo do pedido do titular');
    expect(deadline).toHaveTextContent('Responder até 13/12');
    expect(byAdmin).toHaveTextContent('Exclusão aberta pelo Admin');
    expect(byAdmin).toHaveTextContent('por Renata Lima');
    expect(unnamed).not.toHaveTextContent(/por /);
    expect(failed).toHaveTextContent('E-⁠mail do pedido não foi enviado');
    expect(failed).toHaveTextContent('O pedido segue sem resposta');
  });
});

/** A assessoria com um membro, a equipe do evento e a dona que saiu. */
const organization = (overrides: Record<string, unknown> = {}) => ({
  id: 'org-1',
  name: 'Prado Assessoria',
  hasOwner: false,
  members: [
    { userId: 'u-bia', name: 'Bia Nunes', email: 'bia@prado.com.br', role: 'member' },
    { userId: 'u-caio', name: null, email: 'caio@prado.com.br', role: 'member' },
    { userId: 'u-duda', name: 'Duda Reis', email: 'duda@prado.com.br', role: 'event_staff' },
  ],
  ...overrides,
});

const ownerlessAlert = alert({
  id: 'al-org',
  type: 'organization_without_owner',
  entityType: 'organization',
  entityId: 'org-1',
  data: { memberCount: 2, organizationName: 'Prado Assessoria' },
});

function ownerApi({
  role = 'admin',
  view = () => Response.json(organization()),
  assign = () => Response.json({ status: 'assigned' }),
}: {
  role?: Role;
  view?: () => Response;
  assign?: () => Response | Promise<Response>;
} = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const reads: string[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (url.pathname === '/v1/me') return Response.json(me(role));
    if (url.pathname === '/v1/admin/alerts') {
      reads.push(url.search);
      return Response.json({
        items: [ownerlessAlert],
        page: 1,
        pageSize: 25,
        total: 1,
        openCount: 1,
      });
    }
    if (method === 'PUT') {
      writes.push({ method, path: url.pathname, body });
      return assign();
    }
    if (url.pathname === '/v1/admin/organizations/org-1') return view();
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, reads };
}

async function openOwnerDialog(user: ReturnType<typeof userEvent.setup>) {
  return (await openOwnerAlert(user)).dialog;
}

async function openOwnerAlert(user: ReturnType<typeof userEvent.setup>) {
  const view = renderRoute({ url: '/admin/alertas' });
  const button = await screen.findByRole('button', { name: 'Indicar responsável' });
  expect(rows()[0]).toHaveTextContent('Assessoria sem responsável');
  expect(rows()[0]).toHaveTextContent('Prado Assessoria');
  expect(rows()[0]).toHaveTextContent(
    'A conta responsável foi excluída · 2 pessoas podem ser indicadas',
  );
  await user.click(button);
  return { view, dialog: await screen.findByRole('dialog') };
}

const confirm = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: 'Indicar responsável' });

describe('Indicar a pessoa responsável pela assessoria (484(15)(B))', () => {
  it('o alerta diz a assessoria e quantas pessoas; só membros na escolha; indica e avisa', async () => {
    const { writes, reads } = ownerApi();
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    await within(dialog).findByText('Indicar responsável por Prado Assessoria');
    const select = within(dialog).getByLabelText('Pessoa responsável');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Escolha uma pessoa', 'Bia Nunes · bia@prado.com.br', 'caio@prado.com.br']);

    expect(within(dialog).getByLabelText('Motivo')).toHaveAccessibleDescription(
      'O motivo fica no Log. Não escreva nome, e-\u2060mail nem documento.',
    );
    // Sem escolha e sem motivo, os campos dizem o que falta.
    await user.click(confirm(dialog));
    expect(within(dialog).getByText('Escolha quem vai responder pela assessoria.')).toBeVisible();
    expect(
      within(dialog).getByText('Escreva o motivo com pelo menos 10 caracteres.'),
    ).toBeVisible();
    expect(writes).toEqual([]);

    // Só o motivo: falta a pessoa. Só a pessoa, com o motivo curto: falta o motivo.
    const reason = within(dialog).getByLabelText('Motivo');
    await user.type(reason, 'A equipe confirmou o nome.');
    await user.click(confirm(dialog));
    expect(within(dialog).getByText('Escolha quem vai responder pela assessoria.')).toBeVisible();
    expect(writes).toEqual([]);
    await user.selectOptions(select, 'u-bia');
    await user.clear(reason);
    await user.type(reason, 'Curto');
    await user.click(confirm(dialog));
    expect(
      within(dialog).getByText('Escreva o motivo com pelo menos 10 caracteres.'),
    ).toBeVisible();
    expect(writes).toEqual([]);

    await user.clear(reason);
    await user.type(reason, 'A equipe confirmou o nome.');
    await expectNoA11yViolations({ container: dialog });
    const before = reads.length;
    await user.click(confirm(dialog));
    expect(await screen.findByText('Bia Nunes agora responde pela assessoria.')).toBeVisible();
    expect(writes).toEqual([
      {
        method: 'PUT',
        path: '/v1/admin/organizations/org-1/owner',
        body: { userId: 'u-bia', reason: 'A equipe confirmou o nome.' },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reads.length).toBeGreaterThan(before);
  });

  it('dois toques seguidos mandam um pedido só (430)', async () => {
    const { writes } = ownerApi({ assign: () => new Promise<Response>(() => undefined) });
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    await user.selectOptions(await within(dialog).findByLabelText('Pessoa responsável'), 'u-bia');
    await user.type(within(dialog).getByLabelText('Motivo'), 'A equipe confirmou o nome.');
    // Os dois toques no mesmo quadro, antes de o botão se desabilitar: só a trava segura.
    const button = confirm(dialog);
    act(() => {
      button.click();
      button.click();
    });
    await settle();
    expect(writes).toHaveLength(1);
    expect(confirm(dialog)).toBeDisabled();
  });

  it('sem a sessão recente, volta ao Entrar do Backoffice (501(1))', async () => {
    ownerApi({ assign: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }) });
    const user = userEvent.setup();
    const { view, dialog } = await openOwnerAlert(user);
    await user.selectOptions(await within(dialog).findByLabelText('Pessoa responsável'), 'u-bia');
    await user.type(within(dialog).getByLabelText('Motivo'), 'A equipe confirmou o nome.');
    await user.click(confirm(dialog));
    await waitFor(() => expect(view.router.state.location.pathname).toBe('/admin/entrar'));
  });

  it.each([
    [409, 'ORGANIZATION_HAS_OWNER', 'Esta assessoria já tem responsável. Atualize a tela.'],
    [
      422,
      'NOT_AN_ORGANIZATION_MEMBER',
      'Esta pessoa saiu da assessoria ou está sem acesso. Escolha outra.',
    ],
    [404, 'ORGANIZATION_NOT_FOUND', 'Esta assessoria não existe mais. Atualize a tela.'],
  ])('%i %s fica no diálogo', async (status, error, message) => {
    const closes = error !== 'NOT_AN_ORGANIZATION_MEMBER';
    ownerApi({ assign: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    await user.selectOptions(await within(dialog).findByLabelText('Pessoa responsável'), 'u-bia');
    await user.type(within(dialog).getByLabelText('Motivo'), 'A equipe confirmou o nome.');
    await user.click(confirm(dialog));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    if (closes) await waitFor(() => expect(confirm(dialog)).toBeDisabled());
    else await waitFor(() => expect(confirm(dialog)).toBeEnabled());
  });

  it('já com responsável ao abrir: o aviso, e nada se envia', async () => {
    const { writes } = ownerApi({
      view: () => Response.json(organization({ hasOwner: true })),
    });
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta assessoria já tem responsável. Atualize a tela.',
    );
    expect(confirm(dialog)).toBeDisabled();
    expect(writes).toEqual([]);
  });

  it('sem membro para indicar, só o Fechar', async () => {
    ownerApi({ view: () => Response.json(organization({ members: [] })) });
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    expect(await within(dialog).findByText('Ninguém para indicar')).toBeVisible();
    expect(dialog).toHaveTextContent(
      'A assessoria não tem outra pessoa com acesso ativo. Se isso não vai mudar, resolva o alerta.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('a assessoria que não existe mais', async () => {
    ownerApi({
      view: () => apiError({ status: 404, body: { error: 'ORGANIZATION_NOT_FOUND' } }),
    });
    const user = userEvent.setup();
    const dialog = await openOwnerDialog(user);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Esta assessoria não existe mais. Atualize a tela.',
    );
  });

  it('o suporte vê o alerta, sem o botão', async () => {
    ownerApi({ role: 'support' });
    renderRoute({ url: '/admin/alertas' });
    expect(await screen.findByText('Assessoria sem responsável')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Indicar responsável' })).not.toBeInTheDocument();
  });
});
