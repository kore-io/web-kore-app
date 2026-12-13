import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type {
  AdminHeldCommissionResponse,
  AdminPayoutResponse,
} from '../../../shared/api/generated/model';
import { referrerHeader, REFERRER_ID } from '../referrers/referrers-fixtures';

/*
 * A fila de Repasses e a aba Repasses do detalhe (Backoffice - cobrança RN09; Repasse RN05 e
 * RN06; decisões 318, 424 e 430).
 */

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] }));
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

const payout = (overrides: Partial<AdminPayoutResponse> = {}): AdminPayoutResponse => ({
  id: 'po1',
  status: 'requested',
  referrer: { id: REFERRER_ID, kind: 'planner', name: 'Fabiana Soares', accountDeleted: false },
  pixKeyType: 'email',
  pixKeyMasked: 'fab***@soarescerimonial.com.br',
  receiptUrl: null,
  requestedAt: '2026-09-25T19:40:00.000Z',
  holdReason: null,
  heldCommissions: [],
  pixKeyActiveFrom: null,
  releaseAmountCents: null,
  releaseBlock: null,
  processingAt: null,
  lastError: null,
  paidAt: null,
  rejectedAt: null,
  rejectReason: null,
  amountCents: 15804,
  canRetry: false,
  closing: false,
  ...overrides,
});

const commission = (
  overrides: Partial<AdminHeldCommissionResponse> = {},
): AdminHeldCommissionResponse => ({
  coupleNames: 'Ana & Marcos',
  status: 'reversed',
  blockReason: null,
  heldBy: null,
  amountCents: 6742,
  ...overrides,
});

const held = (overrides: Partial<AdminPayoutResponse> = {}) =>
  payout({
    status: 'held',
    holdReason: 'refund',
    heldCommissions: [commission()],
    releaseAmountCents: 9062,
    ...overrides,
  });

function api({
  role = 'admin',
  items = [payout()],
  total = items.length,
  act = () => Response.json({ status: 'processing' }),
  tabDetail,
  closingChecks = [],
  stalled,
}: {
  closingChecks?: object[];
  /** A aba que não responde. */
  stalled?: string;
  role?: 'admin' | 'support';
  items?: AdminPayoutResponse[];
  total?: number;
  act?: () => Response | Promise<Response>;
  tabDetail?: Record<string, unknown>;
} = {}) {
  const writes: { path: string; body: unknown; key: string | null }[] = [];
  const reads: string[] = [];
  const fetchMock = mockApi(({ method, path, body }) => {
    const { pathname, searchParams, search } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me(role));
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'POST') {
      const headers = new Headers(fetchMock.mock.calls.at(-1)?.[1]?.headers);
      writes.push({ path: pathname, body, key: headers.get('Idempotency-Key') });
      return act();
    }
    if (pathname === '/v1/admin/payouts') {
      reads.push(search);
      if (stalled && search.includes(stalled)) return new Promise<Response>(() => {});
      return Response.json({
        items,
        page: Number(searchParams.get('page') ?? 1),
        pageSize: 50,
        total,
        closingChecks,
      });
    }
    if (pathname === `/v1/admin/referrers/${REFERRER_ID}`) {
      const referrer = referrerHeader({ name: 'Fabiana Soares' });
      return Response.json(
        searchParams.get('tab') === 'payouts'
          ? { tab: 'payouts', referrer, ...tabDetail }
          : { tab: 'weddings', referrer, weddings: { items: [], page: 1, pageSize: 25, total: 0 } },
      );
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, reads };
}

const url = '/admin/cerimonialistas/repasses';
const open = async (address = url) => {
  const view = renderRoute({ url: address });
  await screen.findByRole('table', { name: 'Repasses' });
  return view;
};
const plain = (element: Element) => (element.textContent ?? '').replaceAll(' ', ' ');
const row = () =>
  screen
    .getByRole('table', { name: 'Repasses' })
    .querySelectorAll('[role="row"]')[1] as HTMLElement;
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('dialog');
const inDialog = (name: string) => within(dialog()).getByRole('button', { name });
const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
const toast = (text: string) => screen.findByText(text, { selector: '.kore-toast__message' });
const base = '/v1/admin/payouts/po1';
const refused = (status: number, error: string) => () => apiError({ status, body: { error } });

describe('a fila (RN09; 424)', () => {
  it('as abas com o total, as colunas e a linha', async () => {
    const { reads } = api({ total: 3 });
    const { container } = await open();
    expect(screen.getByRole('link', { name: 'Repasses 3' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Solicitados' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Indicador',
      'Perfil',
      'Valor',
      'Chave Pix',
      'Pedido em',
      'Ações',
    ]);
    expect(screen.getByText('3 repasses')).toHaveClass('kore-admin-payouts__sr-only');
    for (const text of ['Fabiana Soares', 'Cerimonialista', 'R$ 158,04', '25/09/2026']) {
      expect(plain(row())).toContain(text);
    }
    expect(screen.getByRole('link', { name: 'Fabiana Soares' })).toHaveAttribute(
      'href',
      `/admin/cerimonialistas/${REFERRER_ID}`,
    );
    expect(reads).toContain('?status=requested');
    await expectNoA11yViolations({ container });
  });

  it.each([
    ['', 'Nenhum repasse solicitado.'],
    ['?tab=held', 'Nenhum repasse retido.'],
    [
      '?tab=history',
      'Ainda não há repasses no histórico. Os repasses pagos e recusados aparecem aqui.',
    ],
  ])('%s sem nada: o vazio', async (search, text) => {
    api({ items: [] });
    renderRoute({ url: `${url}${search}` });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('o suporte não lê a fila', async () => {
    const { reads } = api({ role: 'support' });
    renderRoute({ url });
    expect(await screen.findByText('Só o admin acessa os repasses.')).toBeInTheDocument();
    expect(reads).toEqual([]);
  });

  it('em processamento: o selo, sem Pagar nem Recusar; o Tentar só com a falha aberta', async () => {
    api({ items: [payout({ status: 'processing' })] });
    await open();
    expect(plain(row())).toContain('Em processamento');
    expect(within(row()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('os retidos: uma linha por causa', async () => {
    api({
      items: [
        held({
          holdReason: 'pix_key_change',
          pixKeyActiveFrom: '2026-09-28T17:00:00.000Z',
          heldCommissions: [
            commission(),
            commission({ status: 'held', heldBy: 'refund' }),
            commission({ status: 'held', heldBy: 'dispute' }),
            commission({ status: 'blocked', blockReason: 'admin' }),
            commission({ status: 'blocked', blockReason: 'wedding_blocked' }),
            commission({ coupleNames: null }),
          ],
        }),
      ],
    });
    await open(`${url}?tab=held`);
    for (const text of [
      'Comissão estornada: Ana e Marcos, R$ 67,42',
      'Comissão em estorno: Ana e Marcos, R$ 67,42',
      'Comissão contestada: Ana e Marcos, R$ 67,42',
      'Comissão bloqueada: Ana e Marcos, R$ 67,42',
      'Comissão bloqueada: casamento de Ana e Marcos bloqueado',
      'Comissão estornada: Casamento apagado, R$ 67,42',
      'Troca de chave Pix em andamento, vale em 28/09 às 14h',
    ]) {
      expect(plain(row())).toContain(text);
    }
  });

  it.each([
    ['pix_key_change', 'Troca de chave Pix em andamento'],
    ['referrer_blocked', 'Indicador bloqueado'],
  ] as const)('retido por %s sem comissão', async (holdReason, text) => {
    api({ items: [held({ holdReason, heldCommissions: [] })] });
    await open(`${url}?tab=held`);
    expect(plain(row())).toContain(text);
  });

  it('o histórico: quando, o selo e o comprovante ou o motivo', async () => {
    api({
      items: [
        payout({
          status: 'paid',
          paidAt: '2026-09-20T12:00:00.000Z',
          receiptUrl: 'https://storage.test/receipt',
        }),
        payout({
          id: 'po2',
          status: 'rejected',
          rejectedAt: '2026-09-18T12:00:00.000Z',
          rejectReason: 'O titular da chave não confere.',
        }),
        payout({ id: 'po3', status: 'paid', paidAt: '2026-09-10T12:00:00.000Z' }),
      ],
    });
    await open(`${url}?tab=history`);
    const lines = [
      ...screen.getByRole('table', { name: 'Repasses' }).querySelectorAll('[role="row"]'),
    ]
      .slice(1)
      .map(plain);
    expect(lines[0]).toContain('20/09/2026');
    expect(lines[0]).toContain('Pago');
    expect(lines[1]).toContain('Recusado');
    expect(lines[1]).toContain('O titular da chave não confere.');
    expect(lines[2]).toContain('—');
    expect(screen.getByRole('link', { name: 'Ver comprovante' })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(screen.queryByRole('button', { name: /Pagar|Recusar|Liberar/ })).not.toBeInTheDocument();
  });
});

describe('Pagar (RN09; 424)', () => {
  const ask = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button('Pagar'));
    expect(screen.getByRole('dialog', { name: /^Pagar R\$\s158,04 a Fabiana Soares\?$/ })).toBe(
      dialog(),
    );
  };

  it('o Dialog com a chave e o pedido; paga com a Idempotency-Key e relê', async () => {
    const { writes, reads } = api();
    const user = userEvent.setup();
    await open();
    await ask(user);
    const text = plain(dialog()).replaceAll('⁠', '');
    expect(text).toContain('fab***@soarescerimonial.com.br (e-mail)');
    expect(text).toContain('25/09/2026 às 16h40');
    expect(text).toContain(
      'O Pix sai pelo Asaas para a chave gravada no pedido. O comprovante fica no histórico.',
    );
    await expectNoA11yViolations({ container: dialog() });
    const before = reads.length;
    await user.click(inDialog('Pagar pelo Asaas'));
    expect(
      await toast('Pix enviado. O status muda para Pago quando o Asaas confirmar.'),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]?.path).toBe(`${base}/pay`);
    expect(writes[0]?.key).toBeTruthy();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('a chave nasce ao abrir o Dialog e se repete nas tentativas dele', async () => {
    const { writes } = api({ act: refused(503, 'GATEWAY_UNAVAILABLE') });
    const user = userEvent.setup();
    await open();
    await ask(user);
    await user.click(inDialog('Pagar pelo Asaas'));
    await toast('O Asaas não respondeu. Tente de novo em alguns minutos.');
    await waitFor(() => expect(inDialog('Pagar pelo Asaas')).toBeEnabled());
    await user.click(inDialog('Pagar pelo Asaas'));
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(writes[1]?.key).toBe(writes[0]?.key);
    await waitFor(() => expect(inDialog('Cancelar')).toBeEnabled());
    await user.click(inDialog('Cancelar'));
    await ask(user);
    await user.click(inDialog('Pagar pelo Asaas'));
    await waitFor(() => expect(writes).toHaveLength(3));
    expect(writes[2]?.key).not.toBe(writes[0]?.key);
  });

  it.each([
    [409, 'PAYOUT_NOT_REQUESTED', 'Este repasse não está mais em Solicitados. Atualize a tela.'],
    [
      409,
      'PAYOUT_HELD',
      'Este repasse está retido e não pode ser pago. Libere o repasse na aba Retidos ou recuse o pedido.',
    ],
    [
      409,
      'PAYOUT_AMOUNT_MISMATCH',
      'O valor deste repasse não bate com as comissões e os ajustes dele. Atualize a tela e confira o extrato antes de pagar.',
    ],
    [
      409,
      'PAYOUTS_DISABLED',
      'Os repasses estão desligados. Ligue os repasses na configuração do servidor e tente de novo.',
    ],
    [409, 'REFERRER_BLOCKED', 'Este cadastro está bloqueado. Desbloqueie antes de pagar.'],
    [
      409,
      'PIX_KEY_CHANGE_PENDING',
      'A troca da chave Pix ainda não vale. Tente depois que a nova chave valer.',
    ],
    [404, 'PAYOUT_NOT_FOUND', generic],
  ])('%i %s: o aviso, o Dialog fecha e a fila é relida', async (status, error, message) => {
    const { reads } = api({ act: refused(status, error) });
    const user = userEvent.setup();
    await open();
    await ask(user);
    const before = reads.length;
    await user.click(inDialog('Pagar pelo Asaas'));
    expect(await toast(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reads.length).toBeGreaterThan(before);
  });

  it('sem a sessão recente, o Entrar do Backoffice com o aviso', async () => {
    api({ act: refused(403, 'REAUTH_REQUIRED') });
    const user = userEvent.setup();
    const { router } = await open();
    await ask(user);
    await user.click(inDialog('Pagar pelo Asaas'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fadmin%2Fcerimonialistas%2Frepasses');
  });
});

describe('Tentar o Pix de novo (318(22); 424)', () => {
  const items = [payout({ status: 'processing', canRetry: true })];
  const ask = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button('Tentar o Pix de novo'));
    expect(
      screen.getByRole('dialog', {
        name: /^Tentar o Pix de R\$\s158,04 a Fabiana Soares de novo\?$/,
      }),
    ).toBe(dialog());
    await user.click(inDialog('Tentar o Pix de novo'));
  };

  it.each([
    ['paid', 'O Asaas já tinha enviado este Pix. O status foi atualizado.'],
    ['pending', 'Pix reenviado. O status muda para Pago quando o Asaas confirmar.'],
    ['failed', 'O Pix falhou. O repasse voltou para a fila.'],
    ['unchanged', 'O status deste repasse não mudou.'],
  ])('%s', async (status, message) => {
    const { writes } = api({ items, act: () => Response.json({ status }) });
    const user = userEvent.setup();
    await open();
    await ask(user);
    expect(await toast(message)).toBeInTheDocument();
    expect(writes.map((write) => write.path)).toEqual([`${base}/retry`]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each([
    ['PAYOUT_STATUS_CONFLICT', 'Este repasse não está em processamento. Atualize a tela.'],
    ['PAYOUT_NOT_FAILED', 'Este repasse não tem falha para tentar de novo. Atualize a tela.'],
  ])('409 %s', async (error, message) => {
    api({ items, act: refused(409, error) });
    const user = userEvent.setup();
    await open();
    await ask(user);
    expect(await toast(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('o alerta do repasse resolvido pelo sistema (517(1))', () => {
  it('sem alerta aberto, o repasse em processamento não tem o Tentar o Pix de novo', async () => {
    api({ items: [payout({ status: 'processing', canRetry: false })] });
    await open();
    expect(plain(row())).toContain('Fabiana Soares');
    expect(screen.queryByRole('button', { name: 'Tentar o Pix de novo' })).toBeNull();
  });

  it('o Pix que anda depois de tentar de novo tira o botão da linha', async () => {
    const items = [payout({ status: 'processing', canRetry: true })];
    api({
      items,
      act: () => {
        items[0] = payout({ status: 'processing', canRetry: false });
        return Response.json({ status: 'pending' });
      },
    });
    const user = userEvent.setup();
    await open();
    await user.click(button('Tentar o Pix de novo'));
    await user.click(inDialog('Tentar o Pix de novo'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Tentar o Pix de novo' })).toBeNull(),
    );
    expect(plain(row())).toContain('Fabiana Soares');
  });
});

describe('Liberar (RN09; 424)', () => {
  it.each([
    [[commission()], 'O valor foi recalculado sem a comissão estornada: R$ 90,62.'],
    [
      [commission({ status: 'blocked', blockReason: 'admin' })],
      'O valor foi recalculado sem a comissão bloqueada: R$ 90,62.',
    ],
    [
      [commission(), commission({ status: 'blocked' })],
      'O valor foi recalculado sem as comissões que saíram: R$ 90,62.',
    ],
    [[], 'O repasse volta a Solicitados com o mesmo valor: R$ 90,62.'],
  ])('o texto pelo que sai (%#)', async (heldCommissions, text) => {
    const { writes } = api({
      items: [held({ heldCommissions })],
      act: () => Response.json({ status: 'requested', amountCents: 9062 }),
    });
    const user = userEvent.setup();
    await open(`${url}?tab=held`);
    await user.click(button('Liberar'));
    expect(screen.getByRole('dialog', { name: 'Liberar o repasse de Fabiana Soares?' })).toBe(
      dialog(),
    );
    expect(plain(dialog())).toContain(text);
    await user.click(inDialog('Liberar'));
    expect(await toast('Repasse liberado.')).toBeInTheDocument();
    expect(writes.map((write) => write.path)).toEqual([`${base}/release`]);
  });

  it.each([
    ['below_minimum', [commission()], 'Abaixo de R$ 50 depois do estorno. Recuse o pedido.'],
    [
      'below_minimum',
      [commission({ status: 'blocked' })],
      'Abaixo de R$ 50 depois do bloqueio. Recuse o pedido.',
    ],
    // Nada saiu do repasse: foi o mínimo que subiu (438(2)).
    ['below_minimum', [], 'Abaixo do repasse mínimo de R$ 50. Recuse o pedido.'],
    [
      'below_minimum',
      [commission({ status: 'held' })],
      'Abaixo do repasse mínimo de R$ 50. Recuse o pedido.',
    ],
    [
      'held',
      [commission({ status: 'held' })],
      'Ainda há uma comissão bloqueada ou retida neste repasse. Resolva a comissão antes de liberar.',
    ],
    ['referrer_blocked', [], 'Desbloqueie o cadastro antes de liberar.'],
    ['pix_key_change', [], 'A troca da chave Pix ainda não vale.'],
  ] as const)('desabilitado por %s, com o motivo (%#)', async (reason, list, text) => {
    api({
      items: [held({ heldCommissions: [...list], releaseBlock: { reason, minimumCents: 5000 } })],
    });
    await open(`${url}?tab=held`);
    expect(button('Liberar')).toBeDisabled();
    expect(button('Liberar').getAttribute('aria-describedby')).toBeTruthy();
    expect(button('Liberar')).toHaveAccessibleDescription(text.replace('R$ ', 'R$ '));
    expect(button('Recusar')).toBeEnabled();
  });

  it.each([
    ['PAYOUT_STATUS_CONFLICT', 'Este repasse não está mais retido. Atualize a tela.'],
    ['REFERRER_BLOCKED', 'Desbloqueie o cadastro antes de liberar.'],
    [
      'PAYOUT_HELD',
      'Ainda há uma comissão bloqueada ou retida neste repasse. Resolva a comissão antes de liberar.',
    ],
    ['PIX_KEY_CHANGE_PENDING', 'A troca da chave Pix ainda não vale.'],
  ])('409 %s', async (error, message) => {
    api({ items: [held()], act: refused(409, error) });
    const user = userEvent.setup();
    await open(`${url}?tab=held`);
    await user.click(button('Liberar'));
    await user.click(inDialog('Liberar'));
    expect(await toast(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Liberar abaixo do mínimo na hora (RN09)', () => {
  it('sem trava na linha, o mínimo é o do corpo da recusa', async () => {
    api({
      items: [held()],
      act: () =>
        apiError({
          status: 409,
          body: { error: 'PAYOUT_BELOW_MINIMUM', amountCents: 4000, minimumCents: 6000 },
        }),
    });
    const user = userEvent.setup();
    await open(`${url}?tab=held`);
    await user.click(button('Liberar'));
    await user.click(inDialog('Liberar'));
    expect(
      await screen.findByText(/^Abaixo de R\$\s60 depois do estorno\. Recuse o pedido\.$/, {
        selector: '.kore-toast__message',
      }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Recusar (RN09)', () => {
  it('com o motivo de 10 ou mais; o aviso e a releitura', async () => {
    const { writes } = api({ act: () => Response.json({ status: 'rejected' }) });
    const user = userEvent.setup();
    await open();
    await user.click(button('Recusar'));
    expect(
      screen.getByRole('dialog', {
        name: /^Recusar o repasse de R\$\s158,04 de Fabiana Soares\?$/,
      }),
    ).toHaveAccessibleDescription(
      'As comissões voltam a Disponível e este pedido não conta para o limite de 30 dias.',
    );
    const field = within(dialog()).getByRole('textbox', { name: 'Motivo' });
    // O motivo chega a quem pediu: a ajuda diz isso, e não só o log (435(1)).
    expect(field).toHaveAccessibleDescription(
      'Quem pediu o repasse vê este motivo em Repasses. Por exemplo: o titular da chave não confere com o cadastro.',
    );
    await user.type(field, '123456789');
    expect(inDialog('Recusar')).toBeDisabled();
    await user.type(field, '0');
    await user.click(inDialog('Recusar'));
    expect(
      await toast('Repasse recusado. As comissões voltaram a Disponível.'),
    ).toBeInTheDocument();
    expect(writes).toEqual([{ path: `${base}/reject`, body: { reason: '1234567890' }, key: null }]);
  });
});

describe('Recusar o que já saiu de Solicitados (RN09)', () => {
  it('409 PAYOUT_NOT_REQUESTED: o texto próprio e o Dialog fecha', async () => {
    api({ act: refused(409, 'PAYOUT_NOT_REQUESTED') });
    const user = userEvent.setup();
    await open();
    await user.click(button('Recusar'));
    await user.type(within(dialog()).getByRole('textbox'), 'O titular não confere.');
    await user.click(inDialog('Recusar'));
    expect(
      await toast('Este repasse não está mais em Solicitados. Atualize a tela.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('um clique, um pedido (430)', () => {
  const twice = (name: string) => {
    const target = inDialog(name);
    fireEvent.click(target);
    fireEvent.click(target);
  };
  const never = () => new Promise<Response>(() => {});

  it.each([
    ['', {}, 'Pagar', 'Pagar pelo Asaas'],
    ['', { status: 'processing', canRetry: true }, 'Tentar o Pix de novo', 'Tentar o Pix de novo'],
    ['?tab=held', { status: 'held' }, 'Liberar', 'Liberar'],
  ] as const)('%s %o: %s', async (search, overrides, trigger, confirm) => {
    const { writes } = api({ items: [payout(overrides)], act: never });
    const user = userEvent.setup();
    await open(`${url}${search}`);
    await user.click(button(trigger));
    twice(confirm);
    await waitFor(() => expect(writes.length).toBeGreaterThan(0));
    expect(writes).toHaveLength(1);
  });

  it('no Recusar', async () => {
    const { writes } = api({ act: never });
    const user = userEvent.setup();
    await open();
    await user.click(button('Recusar'));
    await user.type(within(dialog()).getByRole('textbox'), 'O titular não confere.');
    twice('Recusar');
    await waitFor(() => expect(writes.length).toBeGreaterThan(0));
    expect(writes).toHaveLength(1);
  });
});

describe('a aba Repasses do detalhe (424)', () => {
  const tabDetail = {
    payouts: {
      items: [
        {
          id: 'po1',
          status: 'paid',
          holdReason: null,
          amountCents: 15804,
          pixKeyMasked: 'fab***@soarescerimonial.com.br',
          receiptUrl: null,
          requestedAt: '2026-09-01T12:00:00.000Z',
          processingAt: null,
          paidAt: '2026-09-03T12:00:00.000Z',
          rejectedAt: null,
          rejectReason: null,
          closing: false,
        },
      ],
      page: 1,
      pageSize: 25,
      total: 1,
    },
    pixKeyHistory: [
      {
        pixKeyMasked: 'fab***@soarescerimonial.com.br',
        pixKeyType: 'email',
        activeFrom: '2026-08-01T12:00:00.000Z',
        replacedAt: null,
      },
      {
        pixKeyMasked: '(19) 9****-2216',
        pixKeyType: 'phone',
        activeFrom: '2026-03-02T12:00:00.000Z',
        replacedAt: '2026-08-01T12:00:00.000Z',
      },
    ],
  };
  const address = `/admin/cerimonialistas/${REFERRER_ID}?tab=payouts`;

  it('o selo Encerramento só no repasse de encerramento (496(4))', async () => {
    const [common] = tabDetail.payouts.items;
    const items = [
      { ...common, id: 'po2', amountCents: 6742, closing: true },
      { ...common, closing: false },
    ];
    api({ tabDetail: { ...tabDetail, payouts: { ...tabDetail.payouts, items, total: 2 } } });
    renderRoute({ url: address });
    const table = await screen.findByRole('table', { name: 'Repasses' });
    const [closing, other] = [...table.querySelectorAll('[role="row"]')].slice(1);
    expect(closing).toHaveTextContent('Encerramento');
    expect(closing).toHaveTextContent(
      'Saldo de uma conta excluída, pago sem mínimo. Com parcelas a receber, são dois repasses.',
    );
    expect(other).not.toHaveTextContent('Encerramento');
  });

  it('a chave, o histórico e os repasses, só para ler', async () => {
    api({ tabDetail });
    const { container } = renderRoute({ url: address });
    const table = await screen.findByRole('table', { name: 'Repasses' });
    expect(screen.getByText('1 repasse')).toHaveClass('kore-admin-payouts__sr-only');
    const text = plain(table);
    for (const value of ['R$ 158,04', '01/09/2026', '03/09/2026', 'Pago', '—']) {
      expect(text).toContain(value);
    }
    expect(
      screen.getByText('Somente leitura. A chave Pix só pode ser trocada na conta de quem indica.'),
    ).toBeInTheDocument();
    // Cada troca: a data, a chave de antes, a nova e a situação.
    const [latest, first] = [
      ...screen
        .getByRole('table', { name: 'Histórico de trocas' })
        .querySelectorAll('[role="row"]'),
    ]
      .slice(1)
      .map((line) =>
        [...line.querySelectorAll('[role="cell"], [role="rowheader"]')].map((cell) =>
          plain(cell).replaceAll('\u2060', ''),
        ),
      );
    expect(latest?.join('|')).toMatch(
      /01\/08\/2026\|.*\(19\) 9\*{4}-2216 \(celular\)\|.*fab\*{3}@soarescerimonial\.com\.br \(e-mail\)\|.*Ativa$/,
    );
    expect(first?.join('|')).toMatch(
      /02\/03\/2026\|.*—\|.*\(19\) 9\*{4}-2216 \(celular\)\|.*Substituída$/,
    );
    // A chave que vale, na linha de cima.
    expect(
      screen.getByText(/^fab\*{3}@soarescerimonial\.com\.br \(e-.?mail\)$/, { selector: 'dd' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pagar|Recusar|Liberar/ })).not.toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('sem repasse, o vazio', async () => {
    api({
      tabDetail: { payouts: { items: [], page: 1, pageSize: 25, total: 0 }, pixKeyHistory: [] },
    });
    renderRoute({ url: address });
    expect(await screen.findByText('Nenhum repasse pedido ainda.')).toBeInTheDocument();
  });

  it('o suporte não tem a aba: pelo endereço, cai nos Casamentos', async () => {
    api({ role: 'support' });
    renderRoute({ url: address });
    expect(await screen.findByText('Nenhum casamento ainda.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Repasses' })).not.toBeInTheDocument();
  });
});

describe('a fila com conta excluída (Conta RN11)', () => {
  const referrer = { id: REFERRER_ID, kind: 'planner' as const, name: '', accountDeleted: true };

  it('a linha e o que o leitor de tela ouve nos botões', async () => {
    api({ items: [payout({ referrer })] });
    await open();
    expect(within(row()).getByRole('link', { name: 'Conta excluída' })).toBeInTheDocument();
    expect(button('Pagar').getAttribute('aria-description')).toMatch(/^Conta excluída, /);
  });

  it('o Dialog do Pagar', async () => {
    api({ items: [payout({ referrer })] });
    const user = userEvent.setup();
    await open();
    await user.click(button('Pagar'));
    expect(plain(dialog())).toContain('Conta excluída');
  });

  it('o título do Liberar', async () => {
    api({ items: [held({ referrer })] });
    const user = userEvent.setup();
    await open(`${url}?tab=held`);
    await user.click(button('Liberar'));
    expect(
      screen.getByRole('dialog', { name: 'Liberar o repasse de Conta excluída?' }),
    ).toBeInTheDocument();
  });
});

describe('o repasse de encerramento na fila (Conta RN15; decisões 493 e 494)', () => {
  const check = (referrerId: string, overrides: object = {}) => ({
    referrerId,
    name: 'Juliana Prado',
    accountDeleted: false,
    state: 'checking',
    reason: 'open_payout',
    since: '2026-09-20T12:00:00.000Z',
    balanceCents: 6742,
    ...overrides,
  });

  it('a linha do encerramento com o selo e a ajuda; a comum, sem', async () => {
    api({ items: [payout({ closing: true })] });
    await open();
    expect(row()).toHaveTextContent('Encerramento');
    expect(row()).toHaveTextContent(
      'Saldo de uma conta excluída, pago sem mínimo. Com parcelas a receber, são dois repasses.',
    );
    expect(screen.queryByRole('table', { name: 'Encerramento em conferência' })).toBeNull();
  });

  it('a linha comum não tem o selo', async () => {
    api();
    await open();
    expect(row()).not.toHaveTextContent('Encerramento');
  });

  it('em conferência: o indicador, o motivo, o saldo e desde quando, em qualquer aba', async () => {
    api({
      items: [],
      closingChecks: [
        check('r1'),
        check('r2', { reason: 'recent_pix_key' }),
        check('r3', { reason: 'rejected_payout' }),
        check('r4', { state: 'no_pix_key', reason: null, name: null, accountDeleted: true }),
      ],
    });
    renderRoute({ url: `${url}?tab=history` });
    const table = await screen.findByRole('table', { name: 'Encerramento em conferência' });
    const lines = within(table).getAllByRole('row').slice(1).map(plain);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain('Juliana Prado');
    expect(lines[0]).toContain('Há um repasse aberto');
    expect(lines[0]).toContain('R$ 67,42');
    expect(lines[0]).toContain('20/09/2026');
    expect(lines[1]).toContain('Chave Pix cadastrada há pouco tempo');
    expect(lines[2]).toContain('Repasse recusado');
    expect(lines[3]).toContain('Sem chave Pix');
    expect(within(table).getByRole('link', { name: 'Conta excluída' })).toHaveAttribute(
      'href',
      '/admin/cerimonialistas/r4',
    );
  });
});

describe('a lista de conferência ao trocar de aba (Conta RN15)', () => {
  it('a última fica enquanto a outra aba carrega', async () => {
    api({
      stalled: 'history',
      closingChecks: [
        {
          referrerId: 'r1',
          name: 'Juliana Prado',
          accountDeleted: false,
          state: 'no_pix_key',
          reason: null,
          since: '2026-09-20T12:00:00.000Z',
          balanceCents: 6742,
        },
      ],
    });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('link', { name: 'Histórico' }));
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Repasses' })).toBeNull());
    expect(screen.getByRole('table', { name: 'Encerramento em conferência' })).toBeInTheDocument();
  });
});
