import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { commissionParts, twelveParts } from '../../../../tests/commission-parts';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type {
  AdminPaymentDetailResponse,
  AdminPaymentRowResponse,
} from '../../../shared/api/generated/model';
import { PAYMENT_ID, paymentDetail, paymentRow, WEDDING_ID } from './payments-fixtures';

/*
 * A Cobrança do Backoffice (Cobrança RN03, RN04 e RN07; Voz, páginas 15 e 16; decisão 419).
 */

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const me = {
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole: 'admin' },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

function api({
  items = [paymentRow()],
  total,
  detail = () => Response.json(paymentDetail()),
  download,
}: {
  items?: AdminPaymentRowResponse[];
  total?: number;
  detail?: () => Response;
  download?: () => Response;
} = {}) {
  const lists: URLSearchParams[] = [];
  const exports: URLSearchParams[] = [];
  mockApi(({ path }) => {
    const { pathname, searchParams } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me);
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (pathname === '/v1/admin/payments') {
      lists.push(searchParams);
      return Response.json({
        items,
        page: Number(searchParams.get('page') ?? 1),
        pageSize: 50,
        total: total ?? items.length,
      });
    }
    if (pathname === '/v1/admin/payments/export') {
      exports.push(searchParams);
      return download
        ? download()
        : new Response('linha\r\n', { headers: { 'Content-Type': 'text/csv' } });
    }
    if (pathname.startsWith('/v1/admin/payments/')) return detail();
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { lists, exports };
}

const plain = (element: Element) =>
  (element.textContent ?? '').replaceAll(' ', ' ').replaceAll('⁠', '');

const table = () => screen.findByRole('table', { name: 'Cobrança' });
const dataRow = async () => (await table()).querySelectorAll('[role="row"]')[1] as HTMLElement;

describe('a lista da Cobrança (RN03)', () => {
  it('abre no mês corrente de Brasília, com o subtítulo e a linha', async () => {
    const { lists } = api();
    const { container } = renderRoute({ url: '/admin/cobranca' });
    const line = plain(await dataRow());
    for (const text of [
      'P-0402',
      'Ana & Marcos',
      'Publicação',
      'R$ 337,10',
      'Cartão 2x',
      'Pago',
      '25/09/2026',
      ' · Publicação · 25/09',
      'R$ 337,10 · Cartão 2x',
    ]) {
      expect(line).toContain(text);
    }
    expect(line).not.toContain('Não aplicado');
    expect(screen.getByText('1 pagamento em setembro de 2026')).toBeInTheDocument();
    expect(Object.fromEntries(lists[0] as URLSearchParams)).toEqual({
      from: '2026-09-01T03:00:00.000Z',
      to: '2026-10-01T02:59:59.999Z',
      page: '1',
    });
    await waitFor(() => expect(document.title).toBe('Cobrança · Backoffice do Kore'));
    await expectNoA11yViolations({ container });
  });

  it('a extensão com os meses, o Pix, o casamento apagado e a data de criação', async () => {
    api({
      items: [
        paymentRow({
          kind: 'extension',
          monthsCovered: 3,
          method: 'pix',
          installments: 1,
          coupleNames: null,
          status: 'failed',
          paidAt: null,
          createdAt: '2026-09-02T02:00:00.000Z',
        }),
      ],
    });
    renderRoute({ url: '/admin/cobranca' });
    const line = plain(await dataRow());
    expect(line).toContain('Extensão (3 meses)');
    expect(line).toContain('Casamento apagado');
    expect(line).toContain('R$ 337,10 · Pix');
    expect(line).toContain('Falhou');
    // 02h de UTC ainda é o dia 1º em Brasília.
    expect(line).toContain('01/09/2026');
  });

  it.each([
    ['paid', false, true],
    ['paid', true, false],
    ['refund_requested', false, false],
  ] as const)('%s com aplicado=%s: a legenda "Não aplicado" %s', async (status, applied, shown) => {
    api({ items: [paymentRow({ status, applied })] });
    renderRoute({ url: '/admin/cobranca' });
    expect(plain(await dataRow()).includes('Não aplicado')).toBe(shown);
  });

  it('os filtros vão ao endereço e à API, e voltam à 1ª página', async () => {
    const { lists } = api({ total: 120 });
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cobranca?page=2' });
    await table();
    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(
      within(status)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Todos',
      'Pendente',
      'Pago',
      'Falhou',
      'Cancelado',
      'Reembolso pedido',
      'Reembolsado',
      'Contestado',
    ]);
    await user.selectOptions(status, 'canceled');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'extension');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Forma' }), 'pix');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Período' }), '2026-08');
    await waitFor(() =>
      expect(router.state.location.search).toBe(
        '?month=2026-08&status=canceled&kind=extension&method=pix',
      ),
    );
    await waitFor(() =>
      expect(Object.fromEntries(lists.at(-1) as URLSearchParams)).toEqual({
        from: '2026-08-01T03:00:00.000Z',
        to: '2026-09-01T02:59:59.999Z',
        status: 'canceled',
        kind: 'extension',
        method: 'pix',
        page: '1',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(lists.at(-1)?.get('page')).toBe('2'));
  });

  it('mês sem pagamento: o aviso com o mês, sem botão de limpar', async () => {
    api({ items: [] });
    renderRoute({ url: '/admin/cobranca?month=2026-08' });
    expect(await screen.findByText('Nenhum pagamento em agosto de 2026.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
  });

  it('com filtro, o vazio do filtro; Limpar volta ao mês corrente e aos Todos', async () => {
    api({ items: [] });
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cobranca?month=2026-08&status=paid' });
    expect(await screen.findByText('Nenhum pagamento com esses filtros.')).toBeInTheDocument();
    expect(
      screen.getByText('Mude ou limpe os filtros para ver os pagamentos.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });
});

describe('o detalhe do pagamento (RN04)', () => {
  const dialog = () => screen.findByRole('dialog');
  const rows = async () => {
    const box = await dialog();
    await within(box).findByText('Casal');
    return [...box.querySelectorAll('.kore-value-list__row')].map(
      (row) =>
        `${plain(row.querySelector('dt') as Element)}|${plain(row.querySelector('dd') as Element)}`,
    );
  };
  const open = (overrides: Partial<AdminPaymentDetailResponse> = {}) => {
    api({ detail: () => Response.json(paymentDetail(overrides)) });
    return renderRoute({ url: `/admin/cobranca/${PAYMENT_ID}` });
  };

  it('o código leva ao Dialog com as linhas na ordem; Fechar volta com os filtros e o foco', async () => {
    api();
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cobranca?status=paid' });
    const link = within(await table()).getByRole('link', { name: 'P-0402' });
    await user.click(link);
    expect(await screen.findByRole('dialog', { name: 'Pagamento P-0402' })).toBeInTheDocument();
    expect(await rows()).toEqual([
      'Casal|Ana & Marcos',
      'Tipo|Publicação',
      'Meses|9',
      'Período|De 25/09/2026 até 25/06/2027',
      'Ativação|R$ 149,00',
      'Desconto de indicação|−R$ 44,90',
      'Valor dos meses|R$ 261,00',
      'Valor|R$ 337,10',
      'Taxa do gateway|R$ 12,00',
      'Líquido|R$ 325,10',
      'Forma|Cartão 2x',
      'Status|Pago',
      'Pago em|25/09/2026',
      'Pagador|CPF final 4821',
      'Indicador|Juliana Prado',
      'Comissão|R$ 67,42 (20%)',
      'Status da comissão|Aguardando liberação',
      'ID no gateway|pay_local_8f3a',
    ]);
    expect(within(await dialog()).getByRole('link', { name: 'Ana & Marcos' })).toHaveAttribute(
      'href',
      `/admin/casamentos/${WEDDING_ID}`,
    );
    await expectNoA11yViolations({ container: await dialog() });
    await user.click(within(await dialog()).getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.pathname + router.state.location.search).toBe(
      '/admin/cobranca?status=paid',
    );
    await waitFor(() => expect(link).toHaveFocus());
  });

  it('a extensão sem indicador e pendente: sem Ativação, os nulos com traço', async () => {
    open({
      kind: 'extension',
      status: 'pending',
      paidAt: null,
      gatewayFeeCents: null,
      netCents: null,
      referralDiscountCents: 0,
      capDiscountCents: 4800,
      pixDiscountCents: 1000,
      installmentInterestCents: 1394,
      referrer: null,
      commission: null,
    });
    const list = await rows();
    expect(list.join('\n')).not.toMatch(/Ativação|Desconto de indicação|Status da comissão/);
    for (const line of [
      'Preço máximo|−R$ 48,00',
      'Desconto do Pix|−R$ 10,00',
      'Juros do cartão|R$ 13,94',
      'Taxa do gateway|—',
      'Líquido|—',
      'Pago em|—',
      'Indicador|Sem indicador',
      'Comissão|—',
    ]) {
      expect(list).toContain(line);
    }
  });

  it('cancelado: o selo e o porquê na linha Status', async () => {
    open({ status: 'canceled', applied: false });
    expect(await rows()).toContain('Status|Cancelado· Pix vencido ou trocado por outro pagamento');
  });

  it('contestado: o prazo da defesa e a comissão retida', async () => {
    open({
      status: 'disputed',
      dispute: { disputedAt: '2026-09-26T10:00:00Z', deadline: '2026-11-16' },
      commission: { amountCents: 6742, ratePercent: 20, status: 'held', parts: commissionParts() },
    });
    const list = await rows();
    expect(list).toContain('Prazo da defesa|até 16/11/2026, no Asaas');
    expect(list).toContain('Status|Contestado');
    expect(list).toContain('Status da comissão|Retida');
  });

  it('a comissão em partes: o estado e uma parte por linha (524)', async () => {
    open({
      commission: {
        amountCents: 6742,
        ratePercent: 20,
        status: 'pending',
        parts: twelveParts({ late: true }),
      },
    });
    const list = await rows();
    expect(list).toContain('Comissão|R$ 67,42 (20%)');
    expect(list).toContain(
      'Status da comissão|Liberando em partesDisponível: R$ 16,83Falta liberar: R$ 50,59Parte atrasada, sem dataPróxima parte prevista para 16/123 de 12 partes já entraram',
    );
  });

  const refund = paymentDetail().refund;

  it.each([
    ['couple', 'Texto do casal', 'Arrependimento pelo app'],
    ['admin', 'Cobrança em dobro', 'Reembolso do Admin: Cobrança em dobro'],
    ['admin', null, 'Reembolso do Admin'],
    ['automatic', null, 'Estorno automático (pagamento sem destino)'],
    ['chargeback', null, 'Contestação perdida'],
    ['manual', 'Devolvido por Pix', 'Reembolso feito por fora: Devolvido por Pix'],
  ])('reembolsado por %s (motivo %s): a data e a origem', async (origin, reason, text) => {
    open({
      status: 'refunded',
      applied: false,
      refundOrigin: origin,
      refund: { ...refund, origin, reason, refundedAt: '2026-09-20T12:00:00Z' },
    });
    const list = await rows();
    expect(list).toContain(`Reembolsado em|20/09/2026 · ${text}`);
    // No reembolsado, a origem já diz (419(13)).
    expect(list).toContain('Status|Reembolsado');
  });

  it('reembolso pedido que falhou, de um pagamento não aplicado', async () => {
    open({
      status: 'refund_requested',
      applied: false,
      refundOrigin: 'automatic',
      refund: {
        ...refund,
        origin: 'automatic',
        attempts: 3,
        lastError: 'insufficient_balance',
        failedAt: '2026-09-20T17:03:00Z',
      },
    });
    const list = await rows();
    for (const line of [
      'Status|Reembolso pedido· Recebido e não aplicado',
      'Origem|Estorno automático (pagamento sem destino)',
      'Tentativas de estorno|3',
      'Último erro|insufficient_balance',
      'Estorno falhou em|20/09/2026 às 14h03',
    ]) {
      expect(list).toContain(line);
    }
  });

  it('reembolso pedido sem falha: sem as linhas da falha', async () => {
    open({ status: 'refund_requested', refund: { ...refund, origin: 'admin', attempts: 1 } });
    expect((await rows()).join('\n')).not.toMatch(/Tentativas|Último erro|falhou|Origem/);
  });

  it('pago e não aplicado', async () => {
    open({ applied: false });
    expect(await rows()).toContain('Status|Pago· Recebido e não aplicado');
  });

  it.each([404, 400])('%i: "Pagamento não encontrado.", com o Fechar', async (status) => {
    api({ detail: () => apiError({ status, body: { error: 'PAYMENT_NOT_FOUND' } }) });
    renderRoute({ url: `/admin/cobranca/${PAYMENT_ID}` });
    const box = await dialog();
    expect(await within(box).findByText('Pagamento não encontrado.')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Fechar' })).toBeInTheDocument();
  });

  it('na outra falha, Tentar de novo', async () => {
    api({ detail: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    renderRoute({ url: `/admin/cobranca/${PAYMENT_ID}` });
    const box = await dialog();
    expect(await within(box).findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
});

describe('Exportar CSV (RN07)', () => {
  const openExport = async (url = '/admin/cobranca?month=2026-08') => {
    const user = userEvent.setup();
    renderRoute({ url });
    await table();
    await user.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    return { user, box: screen.getByRole('dialog', { name: 'Exportar CSV' }) };
  };

  it('com o mês da lista, baixa o arquivo e fecha', async () => {
    const { exports } = api();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => 'blob:csv');
    URL.revokeObjectURL = vi.fn();
    const { user, box } = await openExport();
    expect(box).toHaveAccessibleDescription(
      'Um arquivo CSV com os pagamentos e os estornos do período, com juros, taxa do gateway e líquido, para a contabilidade.',
    );
    expect(within(box).getByRole('combobox', { name: 'Período' })).toHaveValue('2026-08');
    await expectNoA11yViolations({ container: box });
    await user.selectOptions(within(box).getByRole('combobox', { name: 'Período' }), '2026-07');
    await user.click(within(box).getByRole('button', { name: 'Baixar CSV' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(Object.fromEntries(exports[0] as URLSearchParams)).toEqual({
      from: '2026-07-01T03:00:00.000Z',
      to: '2026-08-01T02:59:59.999Z',
    });
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('na falha, o aviso genérico e o Dialog fica', async () => {
    api({ download: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    const { user, box } = await openExport();
    await user.click(within(box).getByRole('button', { name: 'Baixar CSV' }));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Exportar CSV' })).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Baixar CSV' })).toBeEnabled();
  });
});

describe('o histórico e os filtros (sugestões do E30)', () => {
  it('Fechar o detalhe não empilha: o Voltar não reabre o Dialog', async () => {
    api();
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cobranca' });
    await user.click(within(await table()).getByRole('link', { name: 'P-0402' }));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('dois filtros trocados antes do redesenho valem os dois', async () => {
    api();
    const { router } = renderRoute({ url: '/admin/cobranca' });
    await table();
    const status = screen.getByLabelText('Status');
    const kind = screen.getByLabelText('Tipo');
    act(() => {
      fireEvent.change(status, { target: { value: 'paid' } });
      fireEvent.change(kind, { target: { value: 'extension' } });
    });
    await waitFor(() => expect(router.state.location.search).toBe('?status=paid&kind=extension'));
  });
});

describe('o detalhe do pagamento com conta excluída (Conta RN11)', () => {
  it('o indicador sai como "Conta excluída"', async () => {
    api({
      detail: () =>
        Response.json(paymentDetail({ referrer: { id: 'r1', name: '', accountDeleted: true } })),
    });
    renderRoute({ url: `/admin/cobranca/${PAYMENT_ID}` });
    const box = await screen.findByRole('dialog');
    await within(box).findByText('Casal');
    expect(box).toHaveTextContent('Conta excluída');
  });
});
