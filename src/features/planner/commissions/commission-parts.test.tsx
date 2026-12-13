import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { commissionParts, twelveParts } from '../../../../tests/commission-parts';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { CommissionPartsResponse } from '../../../shared/api/generated/model';

/*
 * A comissão do cartão parcelado, em partes (decisões 521, 524 e 526; textos da Pena, itens 1 a
 * 4). Com a API de antes das partes, as linhas são as do commissions-page.test.tsx.
 */

const URL = '/cerimonialista/comissoes';
const HELP = 'Por que a comissão vem em partes';

const balances = {
  availableCents: 1683,
  pendingCents: 5059,
  receivedCents: 0,
  inPayoutCents: 0,
  adjustmentsCents: 0,
  paidPayouts: 0,
  nextReleaseAt: '2026-12-16' as string | null,
  late: false,
};

const line = (parts: CommissionPartsResponse, overrides: object = {}) => ({
  kind: 'commission',
  commissionId: 'c1',
  weddingId: 'w1',
  coupleNames: 'Ana e Marcos',
  weddingPurged: false,
  clickable: true,
  paymentKind: 'publication',
  baseAmountCents: 33710,
  amountCents: 6742,
  ratePercent: 20,
  status: 'pending',
  blockReason: null,
  holdReason: null,
  parts,
  availableAt: '2026-11-11T03:00:00Z',
  paidAt: null,
  createdAt: '2026-08-10T15:00:00Z',
  ...overrides,
});

const wedding = (overrides: object = {}) => ({
  weddingId: 'w1',
  coupleNames: 'Ana e Marcos',
  weddingPurged: false,
  clickable: true,
  referralSource: 'referral_link',
  paymentsCount: 1,
  availableCents: 0,
  pendingCents: 5059,
  receivedCents: 1683,
  totalCents: 6742,
  releaseDates: [] as string[],
  late: false,
  ...overrides,
});

function open({
  items = [],
  weddings = [],
  balancesBody = balances,
}: {
  items?: object[];
  weddings?: object[];
  balancesBody?: object;
}) {
  mockApi(({ path }) => {
    if (path === '/v1/me')
      return Response.json({
        user: { id: 'u1', name: 'Juliana', email: 'juliana@prado.com.br', platformRole: 'none' },
        activeProfile: 'planner',
        authenticatedAt: '2026-11-14T12:00:00Z',
        memberships: [],
        profiles: ['planner'],
        lastProfileOnDevice: 'planner',
        planner: { organization: 'Prado Assessoria', weddingsCount: 2 },
        referrer: null,
        plannerSignupEnabled: true,
      });
    if (path === '/v1/me/referrer/payouts')
      return Response.json({
        nextRequestAt: null,
        pixKeyActiveFrom: null,
        minimumCents: 5000,
        items: [],
        payoutsEnabled: true,
      });
    if (path === '/v1/me/referrer') return Response.json({ payoutDataComplete: true });
    if (path.startsWith('/v1/me/referrer/commissions')) {
      const view = path.includes('view=wedding') ? 'wedding' : 'payment';
      const shown = view === 'wedding' ? weddings : items;
      return Response.json({
        balances: balancesBody,
        view,
        items: shown,
        page: 1,
        pageSize: 50,
        total: Math.max(items.length, weddings.length),
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return renderRoute({ url: URL });
}

const plain = (element: Element) => (element.textContent ?? '').replaceAll(' ', ' ');

/** O selo e as linhas do status de Ana e Marcos. */
async function status() {
  const row = (await screen.findByText('Ana e Marcos')).closest('[role="row"]') as HTMLElement;
  const cell = within(row).getAllByRole('cell')[4] as HTMLElement;
  return {
    // Sem o rótulo do cartão, que já é o nome da coluna.
    text: plain(cell.querySelector('.kore-data-table__cell-value') as HTMLElement),
    lines: within(cell).queryAllByRole('listitem').map(plain),
  };
}

const card = async (label: string) =>
  plain((await screen.findAllByText(label))[0]?.parentElement as HTMLElement);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Por pagamento, em partes', () => {
  it.each([
    {
      name: 'nenhuma entrou',
      parts: twelveParts({ received: 0, availableCents: 0, pendingCents: 6742 }),
      status: 'pending',
      badge: 'Aguardando liberação',
      lines: [
        'Falta liberar: R$ 67,42',
        'Próxima parte prevista para 16/12',
        'Comissão em 12 partes',
      ],
    },
    {
      name: 'uma entrou, no prazo',
      parts: twelveParts({ received: 1, availableCents: 0, pendingCents: 6742 }),
      status: 'pending',
      badge: 'Aguardando liberação',
      lines: [
        'Falta liberar: R$ 67,42',
        'Próxima parte prevista para 16/12',
        '1 de 12 partes já entrou',
      ],
    },
    {
      name: 'três entraram',
      parts: twelveParts(),
      status: 'pending',
      badge: 'Liberando em partes',
      lines: [
        'Disponível: R$ 16,83',
        'Falta liberar: R$ 50,59',
        'Próxima parte prevista para 16/12',
        '3 de 12 partes já entraram',
      ],
    },
    {
      name: 'três pagas, uma disponível e uma em repasse',
      parts: twelveParts({
        received: 5,
        availableCents: 561,
        inPayoutCents: 561,
        paidCents: 1683,
        pendingCents: 3937,
        nextReleaseAt: '2027-01-17T03:00:00Z',
      }),
      status: 'pending',
      badge: 'Liberando em partes',
      lines: [
        'Disponível: R$ 5,61',
        'Em repasse: R$ 5,61',
        'Já recebido: R$ 16,83',
        'Falta liberar: R$ 39,37',
        'Próxima parte prevista para 17/01/2027',
        '5 de 12 partes já entraram',
      ],
    },
    {
      name: 'todas entraram',
      parts: twelveParts({
        received: 12,
        availableCents: 5059,
        paidCents: 1683,
        pendingCents: 0,
        nextReleaseAt: null,
      }),
      status: 'available',
      badge: 'Disponível',
      lines: ['Disponível: R$ 50,59', 'Já recebido: R$ 16,83', 'As 12 partes já entraram'],
    },
    {
      name: 'todas pagas, sem a data',
      parts: twelveParts({ received: 12, availableCents: 0, paidCents: 6742, pendingCents: 0 }),
      status: 'paid',
      badge: 'Paga',
      lines: ['As 12 partes já foram pagas'],
    },
    {
      name: 'atrasada, sem outra data',
      parts: twelveParts({ late: true, nextReleaseAt: null }),
      status: 'pending',
      badge: 'Liberando em partes',
      lines: [
        'Disponível: R$ 16,83',
        'Falta liberar: R$ 50,59',
        'Uma parte atrasou e ainda não chegou ao Kore',
        '3 de 12 partes já entraram',
      ],
    },
  ])('$name', async ({ parts, status: value, badge, lines }) => {
    const { container } = open({
      items: [line(parts, { status: value, paidAt: '2026-11-20T15:00:00Z' })],
    });
    const shown = await status();
    expect(shown.lines).toEqual(lines);
    // Só o selo antes das linhas: sem a legenda nem a data da linha inteira.
    expect(shown.text).toBe(badge + lines.join(''));
    await expectNoA11yViolations({ container });
  });

  it('Retida: a legenda de hoje e só o que já saiu', async () => {
    open({
      items: [line(twelveParts({ paidCents: 561 }), { status: 'held', holdReason: 'refund' })],
    });
    const shown = await status();
    expect(shown.text).toContain('RetidaO reembolso deste pagamento foi pedido.');
    expect(shown.lines).toEqual(['Já recebido: R$ 5,61']);
  });

  it('com uma parte, a linha é a de hoje; atrasada, sem a data que passou', async () => {
    const { unmount } = open({
      items: [line(commissionParts(), { availableAt: '2026-12-09T03:00:00Z' })],
    });
    expect((await status()).text).toBe('Aguardando liberaçãoPrevista para 09/12');
    expect(screen.queryByText(HELP)).toBeNull();
    unmount();
    open({ items: [line(commissionParts({ late: true }))] });
    expect((await status()).text).toBe(
      'Aguardando liberaçãoO valor atrasou e ainda não chegou ao Kore',
    );
    expect(screen.queryByText(HELP)).toBeNull();
  });
});

describe('a explicação', () => {
  it('fechada acima da lista; o atraso só com parte atrasada', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const late = /Uma parte atrasada não quer dizer que o casal atrasou/;
    const { container, unmount } = open({ items: [line(twelveParts())] });
    const title = await screen.findByText(HELP);
    const details = title.closest('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    await user.click(title);
    expect(details.open).toBe(true);
    expect(within(details).getByText('Dá para receber tudo antes?')).toBeInTheDocument();
    expect(within(details).queryByText(late)).toBeNull();
    expect(
      details.compareDocumentPosition(screen.getByRole('table', { name: 'Por pagamento' })),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await expectNoA11yViolations({ container });
    unmount();
    open({ items: [line(twelveParts({ late: true }))] });
    await screen.findByText(HELP);
    expect(screen.getByText(late)).toBeInTheDocument();
  });
});

describe('a próxima liberação e o atraso', () => {
  it.each([
    [{}, 'próxima liberação prevista para 16/12'],
    [{ late: true }, 'próxima liberação prevista para 16/12 · há outra atrasada'],
    [{ late: true, nextReleaseAt: null }, 'liberação atrasada, ainda sem data'],
    [{ pendingCents: 0, nextReleaseAt: null }, 'nada a liberar agora'],
  ])('no cartão Aguardando liberação: %o', async (overrides, text) => {
    open({ items: [line(twelveParts())], balancesBody: { ...balances, ...overrides } });
    await status();
    expect((await card('Aguardando liberação')).endsWith(text)).toBe(true);
  });

  const dates = ['2027-01-17T03:00:00Z', '2026-12-16T03:00:00Z', '2027-02-18T03:00:00Z'];
  it.each([
    [{ releaseDates: dates }, 0, 'próxima liberação prevista para 16/12'],
    [
      { releaseDates: dates, late: true },
      0,
      'próxima liberação prevista para 16/12 · há outra atrasada',
    ],
    [{ late: true }, 0, 'liberação atrasada, ainda sem data'],
    [{ pendingCents: 0 }, 0, 'nada a liberar agora'],
    [
      { releaseDates: dates, availableCents: 6000 },
      6000,
      'já pode pedir o repasse · próxima liberação prevista para 16/12',
    ],
    [{ late: true, availableCents: 6000 }, 6000, 'já pode pedir o repasse · há liberação atrasada'],
    [{ pendingCents: 0, availableCents: 6000 }, 6000, 'já pode pedir o repasse'],
    // Abaixo do mínimo, ainda não dá para pedir: só a data.
    [{ releaseDates: dates, availableCents: 561 }, 561, 'próxima liberação prevista para 16/12'],
  ])('em Por casamento, só a data mais próxima: %o', async (overrides, availableCents, text) => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open({ weddings: [wedding(overrides)], balancesBody: { ...balances, availableCents } });
    await user.click(await screen.findByRole('button', { name: 'Por casamento' }));
    const cell = (await screen.findByText('Ana e Marcos')).closest('[role="cell"]') as HTMLElement;
    expect(plain(cell)).toBe(`Ana e Marcos${text}`);
  });
});
