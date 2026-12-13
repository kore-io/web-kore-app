import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { commissionParts, twelveParts } from '../../../../tests/commission-parts';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type {
  AdminWeddingBillingResponse,
  AdminWeddingPaymentResponse,
} from '../../../shared/api/generated/model';
import { generalDetail, WEDDING_ID } from './wedding-fixtures';

/*
 * A aba Cobrança do casamento e o Estender como cortesia (Cobrança RN02 e RN06; decisão
 * 420(6), (7) e (16) a (19)).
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

const payment = (
  overrides: Partial<AdminWeddingPaymentResponse> = {},
): AdminWeddingPaymentResponse => ({
  id: 'p1',
  code: 'P-0402',
  kind: 'publication',
  method: 'card',
  refundOrigin: null,
  createdAt: '2026-08-10T13:00:00.000Z',
  paidAt: '2026-08-10T13:01:00.000Z',
  commission: {
    amountCents: 6742,
    status: 'available',
    referrerName: 'Juliana Prado',
    referrerNameAccountDeleted: false,
    parts: commissionParts(),
  },
  refundBlock: null,
  amountCents: 33710,
  status: 'paid',
  applied: true,
  installments: 2,
  installmentCents: 16855,
  monthsCovered: 9,
  refundable: true,
  ...overrides,
});

const billing = (
  overrides: Partial<AdminWeddingBillingResponse> = {},
): AdminWeddingBillingResponse => ({
  payments: [payment()],
  courtesies: [
    {
      id: 'c1',
      createdAt: '2026-09-26T12:00:00.000Z',
      adminName: 'Renata Lima',
      months: 3,
      newEndDate: '2027-05-14',
    },
    {
      id: 'c2',
      createdAt: '2026-09-01T12:00:00.000Z',
      adminName: null,
      months: 1,
      newEndDate: '2027-02-14',
    },
  ],
  courtesy: {
    options: [
      { months: 1, newEndDate: '2027-06-14' },
      { months: 2, newEndDate: '2027-07-14' },
    ],
    maxEndDate: '2027-07-14',
  },
  ...overrides,
});

function api({
  role = 'admin',
  data = billing(),
  act,
}: {
  role?: 'admin' | 'support';
  data?: AdminWeddingBillingResponse;
  act?: () => Response;
} = {}) {
  const writes: { path: string; body: unknown }[] = [];
  const tabs: string[] = [];
  mockApi(({ method, path, body }) => {
    const { pathname, searchParams } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me(role));
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'POST') {
      writes.push({ path: pathname, body });
      return act
        ? act()
        : Response.json(
            { previousEndDate: '2027-05-14', newEndDate: '2027-06-14', canceledPaymentId: null },
            { status: 201 },
          );
    }
    if (pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      const tab = searchParams.get('tab') ?? 'general';
      tabs.push(tab);
      return Response.json(tab === 'billing' ? { tab, billing: data } : generalDetail());
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, tabs };
}

const url = `/admin/casamentos/${WEDDING_ID}?tab=billing`;
const open = async () => {
  const view = renderRoute({ url });
  await screen.findByRole('heading', { level: 2, name: 'Pagamentos' });
  return view;
};
const plain = (element: Element) => (element.textContent ?? '').replaceAll('\u00a0', ' ');
const rows = () =>
  [...screen.getByRole('table', { name: 'Pagamentos' }).querySelectorAll('[role="row"]')].slice(1);

describe('a aba Cobrança (RN02)', () => {
  it('a linha, o código para o detalhe e as cortesias abaixo', async () => {
    api();
    const { container } = await open();
    const line = plain(rows()[0] as Element);
    for (const text of [
      '10/08/2026',
      'Publicação',
      'R$ 337,10',
      'Cartão 2x de R$ 168,55',
      'Pago',
      'R$ 67,42 de Juliana Prado, Disponível',
    ]) {
      expect(line).toContain(text);
    }
    expect(screen.getByRole('link', { name: 'P-0402' })).toHaveAttribute(
      'href',
      '/admin/cobranca/p1',
    );
    expect(screen.getAllByRole('listitem').map(plain)).toEqual(
      expect.arrayContaining([
        'Cortesia de 3 meses em 26/09/2026 por Renata Lima',
        'Cortesia de 1 mês em 01/09/2026',
      ]),
    );
    expect(screen.getByRole('button', { name: 'Reembolsar' })).toBeEnabled();
    await expectNoA11yViolations({ container });
  });

  it('o Reembolsar desabilitado com o motivo; sem nada, sem o botão', async () => {
    api({
      data: billing({
        payments: [
          payment({ refundable: false, refundBlock: { reason: 'later_courtesy', date: null } }),
          payment({
            id: 'p2',
            code: 'P-0399',
            status: 'refunded',
            applied: false,
            refundOrigin: 'automatic',
            refundable: false,
            commission: null,
            method: 'pix',
          }),
        ],
      }),
    });
    await open();
    expect(screen.getAllByRole('button', { name: 'Reembolsar' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Reembolsar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reembolsar' })).toHaveAccessibleDescription(
      'Há uma cortesia depois desta extensão. Por isso ela não pode ser reembolsada sozinha.',
    );
    expect(plain(rows()[1] as Element)).toContain('Estorno automático (pagamento sem destino)');
    // Sem ação, o traço, como nas outras colunas sem valor.
    expect(
      within(rows()[1] as HTMLElement)
        .getAllByRole('cell')
        .at(-1),
    ).toHaveTextContent('—');
  });

  it('"Não aplicado" só no pago sem destino; o Pix; a data é a do pagamento', async () => {
    api({
      data: billing({
        payments: [
          payment({ createdAt: '2026-08-01T13:00:00.000Z', paidAt: '2026-08-12T13:00:00.000Z' }),
          payment({ id: 'p2', code: 'P-0403', applied: false, method: 'pix' }),
          payment({ id: 'p3', code: 'P-0404', applied: false, status: 'pending' }),
        ],
      }),
    });
    await open();
    const [paid, unapplied, pending] = rows().map(plain);
    expect(paid).toContain('12/08/2026');
    expect(paid).not.toContain('Não aplicado');
    expect(paid).not.toContain('Estorno automático');
    expect(unapplied).toContain('Não aplicado');
    expect(unapplied).toContain('Pix');
    expect(unapplied).not.toContain('Cartão');
    expect(pending).not.toContain('Não aplicado');
  });

  it('sem pagamento, o vazio e a cortesia; sem cortesia possível, sem o botão', async () => {
    api({ data: billing({ payments: [], courtesy: null }) });
    await open();
    expect(
      screen.getByText('Nenhum pagamento ainda. Ele aparece aqui quando o casal publicar o site.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: 'Estender como cortesia' }),
    ).not.toBeInTheDocument();
  });

  it('o suporte não tem a aba: pelo endereço, cai na Geral', async () => {
    const { tabs } = api({ role: 'support' });
    renderRoute({ url });
    await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' });
    expect(screen.queryByRole('link', { name: 'Cobrança', current: 'page' })).toBeNull();
    expect(
      within(screen.getByRole('combobox', { name: /./ })).queryByRole('option', {
        name: 'Cobrança',
      }),
    ).toBeNull();
    expect(tabs).not.toContain('billing');
  });
});

describe('Estender como cortesia (RN06)', () => {
  const dialog = () => screen.getByRole('dialog', { name: 'Estender como cortesia' });
  const confirm = () => within(dialog()).getByRole('button', { name: 'Estender' });

  it('a nova data pelos meses; acima do limite, o erro e o botão parado', async () => {
    const { writes, tabs } = api();
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    expect(screen.getByText('Nova data de saída do ar: 14/06/2027')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Meses'), '3');
    expect(
      screen.getByText('Passa do limite: até 14/07/2027, 12 meses depois do casamento.'),
    ).toBeInTheDocument();
    await user.type(within(dialog()).getByRole('textbox'), 'Falha no envio de convites.');
    expect(confirm()).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Meses'), '1');
    const before = tabs.length;
    await user.click(confirm());
    expect(
      await screen.findByText('Data de saída do ar estendida para 14/06/2027.'),
    ).toBeInTheDocument();
    expect(writes).toEqual([
      {
        path: `/v1/admin/weddings/${WEDDING_ID}/courtesy`,
        body: { months: 1, reason: 'Falha no envio de convites.' },
      },
    ]);
    await waitFor(() => expect(tabs.length).toBeGreaterThan(before));
  });

  it('dois cliques seguidos mandam um pedido só (430)', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    await user.type(within(dialog()).getByRole('textbox'), 'Falha no envio de convites.');
    const target = confirm();
    fireEvent.click(target);
    fireEvent.click(target);
    await screen.findByText(/^Data de saída do ar estendida para/, {
      selector: '.kore-toast__message',
    });
    expect(writes).toHaveLength(1);
  });

  it('de 1 a 12 meses', async () => {
    api();
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    const months = screen.getByLabelText('Meses') as HTMLSelectElement;
    expect([...months.options].map((option) => option.value)).toEqual(
      Array.from({ length: 12 }, (_, index) => String(index + 1)),
    );
  });

  it('422: o limite fica no campo do mês recusado, e a aba é relida', async () => {
    const { tabs } = api({
      act: () => apiError({ status: 422, body: { error: 'END_DATE_OUT_OF_RANGE' } }),
    });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    await user.type(within(dialog()).getByRole('textbox'), 'Falha no envio de convites.');
    const before = tabs.length;
    await user.click(confirm());
    expect(
      await screen.findByText('Passa do limite: até 14/07/2027, 12 meses depois do casamento.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Meses')).toHaveAttribute('aria-invalid', 'true');
    expect(confirm()).toBeDisabled();
    await waitFor(() => expect(tabs.length).toBeGreaterThan(before));
    await user.selectOptions(screen.getByLabelText('Meses'), '2');
    expect(confirm()).toBeEnabled();
  });

  it('depois de uma falha, o Estender manda de novo', async () => {
    const { writes } = api({ act: () => apiError({ status: 500, body: { error: 'INTERNAL' } }) });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    await user.type(within(dialog()).getByRole('textbox'), 'Falha no envio de convites.');
    await user.click(confirm());
    await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.');
    await waitFor(() => expect(confirm()).toBeEnabled());
    await user.click(confirm());
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it('o casamento deixou de aceitar: o aviso genérico e o Dialog fecha', async () => {
    api({ act: () => apiError({ status: 409, body: { error: 'NOT_PUBLISHED' } }) });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Estender como cortesia' }));
    await user.type(within(dialog()).getByRole('textbox'), 'Falha no envio de convites.');
    await user.click(confirm());
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('a aba Cobrança com conta excluída (Conta RN11)', () => {
  it('a comissão sai como "de Conta excluída"', async () => {
    const commission = {
      amountCents: 6742,
      status: 'available' as const,
      referrerName: '',
      referrerNameAccountDeleted: true,
      parts: commissionParts(),
    };
    api({ data: billing({ payments: [payment({ commission })] }) });
    await open();
    expect(plain(rows()[0] as Element)).toContain('R$ 67,42 de Conta excluída');
  });
});

describe('a comissão em partes (decisão 524)', () => {
  const inParts = (overrides: object) =>
    payment({
      commission: {
        amountCents: 6742,
        status: 'pending',
        referrerName: 'Juliana Prado',
        referrerNameAccountDeleted: false,
        parts: twelveParts(),
        ...overrides,
      },
    });

  it('o estado na frase e as partes abaixo; com uma, a frase de hoje', async () => {
    api({
      data: billing({
        payments: [
          inParts({}),
          inParts({ status: 'paid', parts: twelveParts({ received: 12 }) }),
          payment(),
          inParts({ parts: twelveParts({ late: true, nextReleaseAt: null }) }),
        ],
      }),
    });
    const { container } = await open();
    const [parts, paid, single, late] = rows().map((item) => plain(item as Element));
    expect(parts).toContain(
      'R$ 67,42 de Juliana Prado, Liberando em partesDisponível: R$ 16,83Falta liberar: R$ 50,59Próxima parte prevista para 16/123 de 12 partes já entraram',
    );
    expect(paid).toContain('R$ 67,42 de Juliana Prado, PagaAs 12 partes já foram pagas');
    expect(single).toContain('R$ 67,42 de Juliana Prado, Disponível');
    expect(single).not.toContain('partes');
    expect(late).toContain('Falta liberar: R$ 50,59Parte atrasada, sem data3 de 12');
    await expectNoA11yViolations({ container });
  });
});
