import {
  expectFrozen,
  FROZEN_REASON,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../../tests/account-freeze';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

/*
 * Comissões da cerimonialista (Comissões do indicador RN02 e RN07; Penpot 07; textos-f3 B6;
 * decisões 266(2), 284(3), 315 e 346).
 */

const URL = '/cerimonialista/comissoes';

const me = {
  user: { id: 'u1', name: 'Juliana Prado', email: 'juliana@prado.com.br', platformRole: 'none' },
  activeProfile: 'planner',
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 2 },
  referrer: null,
  plannerSignupEnabled: true,
};

const balances = {
  availableCents: 5582,
  pendingCents: 0,
  receivedCents: 17906,
  inPayoutCents: 0,
  adjustmentsCents: 0,
  paidPayouts: 3,
  nextReleaseAt: null,
};

function commission(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'commission',
    commissionId: 'c1',
    weddingId: 'w1',
    coupleNames: 'Isabela e Rodrigo',
    weddingPurged: false,
    clickable: true,
    paymentKind: 'publication',
    baseAmountCents: 33710,
    amountCents: 6742,
    ratePercent: 20,
    status: 'available',
    blockReason: null,
    holdReason: null,
    availableAt: '2026-10-10T03:00:00Z',
    paidAt: null,
    createdAt: '2026-11-12T15:00:00Z',
    ...overrides,
  };
}

const byPayment = [
  commission({ status: 'held', holdReason: 'dispute' }),
  commission({
    commissionId: 'c2',
    coupleNames: 'Marina e Caio',
    paymentKind: 'extension',
    baseAmountCents: 8700,
    amountCents: 1740,
    status: 'blocked',
    blockReason: 'wedding_blocked',
    createdAt: '2026-11-10T15:00:00Z',
  }),
  {
    kind: 'adjustment',
    adjustmentId: 'a1',
    coupleNames: 'Aline e Gustavo',
    weddingPurged: false,
    amountCents: -5002,
    reason: 'refund',
    createdAt: '2026-11-09T15:00:00Z',
    payoutStatus: null,
  },
  commission({
    commissionId: 'c3',
    coupleNames: 'Bianca e Henrique',
    status: 'pending',
    availableAt: '2026-12-09T03:00:00Z',
    createdAt: '2026-11-09T15:00:00Z',
  }),
  commission({
    commissionId: 'c4',
    coupleNames: 'Ana e Marcos',
    status: 'paid',
    paidAt: '2026-09-28T15:00:00Z',
    createdAt: '2026-08-10T15:00:00Z',
  }),
  commission({
    commissionId: 'c5',
    weddingId: null,
    coupleNames: null,
    weddingPurged: true,
    clickable: false,
    status: 'reversed',
    createdAt: '2025-10-20T15:00:00Z',
  }),
];

const byWedding = [
  {
    weddingId: 'w3',
    referralSource: 'referral_link',
    paymentsCount: 2,
    receivedCents: 0,
    totalCents: 4422,
    coupleNames: 'Bianca e Henrique',
    weddingPurged: false,
    clickable: true,
    availableCents: 0,
    pendingCents: 4422,
    releaseDates: ['2026-12-02T03:00:00Z', '2026-12-10T03:00:00Z'],
  },
  {
    weddingId: 'w4',
    referralSource: 'admin_reassigned',
    paymentsCount: 1,
    receivedCents: 0,
    totalCents: 6742,
    coupleNames: 'Ana e Marcos',
    weddingPurged: false,
    clickable: true,
    availableCents: 6742,
    pendingCents: 0,
    releaseDates: [],
  },
  {
    weddingId: 'w5',
    referralSource: 'created_by_planner',
    paymentsCount: 1,
    receivedCents: 6162,
    totalCents: 6162,
    coupleNames: 'Paula e Diego',
    weddingPurged: false,
    clickable: false,
    availableCents: 0,
    pendingCents: 0,
    releaseDates: [],
  },
  {
    weddingId: 'w6',
    referralSource: 'invited_before_payment',
    paymentsCount: 1,
    receivedCents: 0,
    totalCents: 1740,
    coupleNames: 'Lívia e Bruno',
    weddingPurged: false,
    clickable: true,
    availableCents: 0,
    pendingCents: 1740,
    releaseDates: ['2026-12-15T03:00:00Z'],
  },
];

const payoutsBody = {
  nextRequestAt: null,
  pixKeyActiveFrom: null,
  minimumCents: 5000,
  items: [],
  payoutsEnabled: true,
};

/** O GET /v1/me/referrer: com os dados para receber, por padrão (Repasse RN02). */
const referrerBody = {
  referralCode: 'juliana-prado',
  link: 'https://kore.com.br/i/juliana-prado',
  discountPercent: 10,
  ratePercent: 20,
  balances: { availableCents: 0, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
  taxIdMasked: '***.982.247-**',
  pixKeyMasked: 'jul***@pradoassessoria.com.br',
  payoutDataComplete: true,
};

function mockCommissions({
  balancesBody = balances,
  payment = byPayment,
  wedding = byWedding,
  total,
  payouts = payoutsBody,
  referrer = referrerBody,
}: {
  /** O GET /v1/me/referrer: os dados para receber (Repasse RN02). */
  referrer?: object;
  /** O GET dos repasses: o mínimo, o intervalo e os repasses ligados (Repasse RN04). */
  payouts?: object;
  balancesBody?: object;
  payment?: object[];
  wedding?: object[];
  total?: number;
} = {}) {
  const paths: string[] = [];
  mockApi(({ path }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/me/referrer/payouts') return Response.json(payouts);
    if (path === '/v1/me/referrer') return Response.json(referrer);
    if (path.startsWith('/v1/me/referrer/commissions')) {
      paths.push(path);
      const view = new URLSearchParams(path.split('?')[1]).get('view') ?? 'payment';
      const items = view === 'wedding' ? wedding : payment;
      return Response.json({
        balances: balancesBody,
        view,
        items,
        page: 1,
        pageSize: 50,
        total: total ?? items.length,
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return paths;
}

const row = (name: string) =>
  screen.getAllByRole('row').find((item) => within(item).queryByText(name)) as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Comissões (Comissões do indicador RN07)', () => {
  it('o Aguardando liberação dá a próxima liberação (349(1)), com o ano fora do corrente', async () => {
    mockCommissions({
      balancesBody: { ...balances, pendingCents: 1740, nextReleaseAt: '2026-12-21' },
    });
    const { unmount } = renderRoute({ url: URL });
    expect(await screen.findByText('próxima liberação prevista para 21/12')).toBeInTheDocument();
    expect(screen.queryByText('nada a liberar agora')).toBeNull();
    unmount();
    mockCommissions({
      balancesBody: { ...balances, pendingCents: 1740, nextReleaseAt: '2027-01-05' },
    });
    renderRoute({ url: URL });
    expect(
      await screen.findByText('próxima liberação prevista para 05/01/2027'),
    ).toBeInTheDocument();
  });

  it('os saldos e o Extrato Por pagamento, com o percentual só na célula da comissão (371, 373)', async () => {
    const paths = mockCommissions();
    const { container } = renderRoute({ url: URL });
    expect(await screen.findByRole('heading', { level: 1, name: 'Comissões' })).toBeInTheDocument();
    expect(await screen.findByText('R$ 55,82')).toBeInTheDocument();
    expect(screen.getByText('já pode pedir o repasse')).toBeInTheDocument();
    expect(screen.getByText('nada a liberar agora')).toBeInTheDocument();
    expect(screen.getByText('R$ 179,06')).toBeInTheDocument();
    expect(screen.getByText('em 3 repasses')).toBeInTheDocument();
    // O percentual gravado na linha, só na célula Comissão; nem no cabeçalho nem nos saldos.
    expect(within(row('Isabela e Rodrigo')).getByText('R$ 67,42 (20%)')).toBeInTheDocument();
    expect(screen.getAllByText(/%/)).toHaveLength(screen.getAllByText(/\(\d+%\)/).length);
    expect(screen.queryByText(/prazo de liberação/)).toBeNull();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Casamento',
      'Pagamento de origem',
      'Valor pago (sem juros)',
      'Comissão',
      'Status',
      'Data',
    ]);
    expect(paths[0]).toBe('/v1/me/referrer/commissions?view=payment&page=1');
    await expectNoA11yViolations({ container });
  });

  it('a Retida por reembolso pedido tem a legenda própria, e sem motivo só o selo (444(4))', async () => {
    mockCommissions({
      payment: [
        commission({
          commissionId: 'h1',
          coupleNames: 'Lara e Davi',
          status: 'held',
          holdReason: 'refund',
        }),
        commission({
          commissionId: 'h2',
          coupleNames: 'Rita e Caio',
          status: 'held',
          holdReason: null,
        }),
      ],
    });
    renderRoute({ url: URL });
    await screen.findByText('Lara e Davi');
    expect(
      within(row('Lara e Davi')).getByText(
        'O reembolso deste pagamento foi pedido. A comissão fica retida até a confirmação.',
      ),
    ).toBeInTheDocument();
    expect(within(row('Lara e Davi')).queryByText(/contestado/)).toBeNull();
    expect(within(row('Rita e Caio')).getByText('Retida')).toBeInTheDocument();
    expect(within(row('Rita e Caio')).queryByText(/retida até/)).toBeNull();
  });

  it('os selos e as legendas: Retida, Bloqueada (wedding_blocked), Aguardando com a data e Paga em', async () => {
    mockCommissions();
    renderRoute({ url: URL });
    const held = await screen.findByText('Retida');
    expect(held).toBeInTheDocument();
    expect(
      screen.getByText(
        'O pagamento foi contestado no banco do cartão. A comissão fica retida até a decisão.',
      ),
    ).toBeInTheDocument();
    expect(within(row('Marina e Caio')).getByText('Bloqueada')).toBeInTheDocument();
    expect(
      within(row('Marina e Caio')).getByText(
        'Comissão em análise pelo Kore. Para saber mais, escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
    expect(within(row('Marina e Caio')).getByText('Extensão')).toBeInTheDocument();
    expect(within(row('Bianca e Henrique')).getByText('Aguardando liberação')).toBeInTheDocument();
    expect(within(row('Bianca e Henrique')).getByText('Prevista para 09/12')).toBeInTheDocument();
    expect(within(row('Ana e Marcos')).getByText('Paga em 28/09')).toBeInTheDocument();
    expect(within(row('Ana e Marcos')).getByText('10/08')).toBeInTheDocument();
  });

  it('o ajuste em vermelho, sem selo, e a lápide sem link (RN07; Retenção RN03)', async () => {
    mockCommissions();
    renderRoute({ url: URL });
    const adjustment = within(
      await screen
        .findByText('Ajuste (estorno)')
        .then((cell) => cell.closest('[role="row"]') as HTMLElement),
    );
    expect(adjustment.getByText('−R$ 50,02')).toHaveClass('kore-commissions__negative');
    expect(adjustment.getByText('Desconta no próximo repasse')).toBeInTheDocument();
    const purged = row('Casamento apagado');
    expect(within(purged).queryByRole('link')).toBeNull();
    expect(within(purged).getByText('20/10/2025')).toBeInTheDocument();
    // O casamento que ela ainda vê abre o detalhe em Meus casamentos.
    expect(
      within(row('Isabela e Rodrigo')).getByRole('link', { name: 'Isabela e Rodrigo' }),
    ).toHaveAttribute('href', '/cerimonialista?casamento=w1');
  });

  it('o casal na linha do ajuste (347(2)) e o ajuste junto do "já pode pedir o repasse" (350(9))', async () => {
    mockCommissions({ balancesBody: { ...balances, adjustmentsCents: -5002, paidPayouts: 1 } });
    renderRoute({ url: URL });
    const adjustment = (await screen.findByText('Ajuste (estorno)')).closest(
      '[role="row"]',
    ) as HTMLElement;
    expect(within(adjustment).getByText('Aline e Gustavo')).toBeInTheDocument();
    // O ajuste primeiro, a ação depois; o espaço sem quebra antes do "·" (351(2)).
    const legend = await screen.findByText(
      'já com o ajuste de −R$ 50,02 · já pode pedir o repasse',
    );
    expect(legend.textContent).toContain('50,02\u00a0· já');
    expect(screen.getByText('em 1 repasse')).toBeInTheDocument();
  });

  it('o ajuste sem o pedido possível fica sozinho, e o positivo leva o "+" (351(2))', async () => {
    mockCommissions({
      balancesBody: { ...balances, availableCents: 100, adjustmentsCents: 5002 },
    });
    renderRoute({ url: URL });
    expect(await screen.findByText('já com o ajuste de +R$ 50,02')).toBeInTheDocument();
    expect(screen.queryByText(/já pode pedir o repasse/)).toBeNull();
  });

  it('o ajuste positivo sem repasse: "Soma no próximo repasse" (351(6))', async () => {
    mockCommissions({
      payment: [
        {
          kind: 'adjustment',
          adjustmentId: 'a3',
          coupleNames: null,
          weddingPurged: false,
          amountCents: 1000,
          reason: 'manual',
          createdAt: '2026-11-09T15:00:00Z',
          payoutStatus: null,
        },
      ],
    });
    renderRoute({ url: URL });
    expect(await screen.findByText('Soma no próximo repasse')).toBeInTheDocument();
    // O valor com o "+" (357(1)).
    expect(screen.getByText('+R$ 10,00')).toBeInTheDocument();
    expect(screen.queryByText('Desconta no próximo repasse')).toBeNull();
  });

  it('o ajuste manual é "Ajuste" (346(3))', async () => {
    mockCommissions({
      payment: [
        {
          kind: 'adjustment',
          adjustmentId: 'a2',
          coupleNames: null,
          weddingPurged: false,
          amountCents: 1000,
          reason: 'manual',
          createdAt: '2026-11-09T15:00:00Z',
          payoutStatus: 'paid',
        },
      ],
    });
    renderRoute({ url: URL });
    expect(await screen.findByText('Ajuste')).toBeInTheDocument();
    expect(screen.queryByText('Desconta no próximo repasse')).toBeNull();
  });

  it('com um repasse pedido: "R$ 0,00 (R$ 158,04 em repasse)" (RN07)', async () => {
    mockCommissions({ balancesBody: { ...balances, availableCents: 0, inPayoutCents: 15804 } });
    renderRoute({ url: URL });
    // Até 1279, o "(… em repasse)" segue o valor; de 1280 em diante, desce para a linha da
    // legenda (362(5)). O jsdom não aplica o CSS: as duas versões estão no documento.
    const parts = await screen.findAllByText('(R$ 158,04 em repasse)');
    expect(parts).toHaveLength(2);
    // A versão do valor: junto do "R$ 0,00" disponível.
    expect(parts[0]?.parentElement?.textContent?.replace(/\u00a0/g, ' ')).toBe(
      'R$ 0,00 (R$ 158,04 em repasse)',
    );
    expect(screen.queryByText('já pode pedir o repasse')).toBeNull();
  });

  it('Por casamento: as somas e as legendas (346(1))', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const paths = mockCommissions();
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Por casamento' }));
    // A aba não some na troca: o foco fica no botão (sugestão do Crivo).
    expect(screen.getByRole('button', { name: 'Por casamento' })).toHaveFocus();
    expect(await screen.findByText('próxima liberação prevista para 02/12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Por casamento' })).toHaveFocus();
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Casamento',
      'Origem',
      'Pagamentos',
      'Aguardando liberação',
      'Disponível',
      'Já recebido',
      'Total',
    ]);
    // A Origem (346(1)).
    expect(within(row('Bianca e Henrique')).getByText('Pelo seu link')).toBeInTheDocument();
    // O reatribuído pelo Admin: "Indicação alterada" (350(8); 351(1)).
    expect(within(row('Ana e Marcos')).getByText('Indicação alterada')).toBeInTheDocument();
    expect(within(row('Paula e Diego')).getByText('Criado por você')).toBeInTheDocument();
    expect(within(row('Lívia e Bruno')).getByText('Convite do casal')).toBeInTheDocument();
    expect(
      within(row('Paula e Diego'))
        .getAllByText('R$ 61,62')
        .map((cell) => cell.tagName),
    ).toContain('STRONG');
    expect(within(row('Bianca e Henrique')).getByText('2')).toBeInTheDocument();
    // No cartão, a frase da Voz no lugar do rótulo e do número (350(13)).
    expect(within(row('Bianca e Henrique')).getByText('2 pagamentos')).toBeInTheDocument();
    expect(within(row('Lívia e Bruno')).getByText('1 pagamento')).toBeInTheDocument();
    expect(within(row('Ana e Marcos')).getByText('já pode pedir o repasse')).toBeInTheDocument();
    expect(within(row('Paula e Diego')).getByText('nada a liberar agora')).toBeInTheDocument();
    expect(
      within(row('Lívia e Bruno')).getByText('próxima liberação prevista para 15/12'),
    ).toBeInTheDocument();
    expect(within(row('Bianca e Henrique')).getAllByText('R$ 44,22')).toHaveLength(2);
    expect(paths.at(-1)).toBe('/v1/me/referrer/commissions?view=wedding&page=1');
    // As 7 colunas viram cartões até 1280 px (bloqueante do Crivo no PR da 346).
    expect(screen.getByRole('table', { name: 'Por casamento' }).parentElement).toHaveClass(
      'kore-data-table--wide',
    );
  });

  it('Por casamento: o Disponível negativo em vermelho, sem legenda; o "—" só no zero (353(1))', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockCommissions({
      wedding: [
        {
          weddingId: 'w9',
          coupleNames: 'Aline e Gustavo',
          weddingPurged: false,
          clickable: false,
          referralSource: 'referral_link',
          paymentsCount: 1,
          pendingCents: 0,
          availableCents: -5002,
          receivedCents: 5002,
          totalCents: 0,
          releaseDates: [],
        },
      ],
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Por casamento' }));
    const aline = (await screen.findByText('Aline e Gustavo')).closest(
      '[role="row"]',
    ) as HTMLElement;
    expect(within(aline).getByText('−R$ 50,02')).toHaveClass('kore-commissions__negative');
    // O Aguardando liberação zerado segue com o "—".
    expect(within(aline).getByText('—')).toBeInTheDocument();
    expect(within(aline).getByText('R$ 0,00')).toBeInTheDocument();
  });

  it('o vazio (textos-f3 B6)', async () => {
    mockCommissions({
      payment: [],
      balancesBody: { ...balances, availableCents: 0, receivedCents: 0 },
    });
    renderRoute({ url: URL });
    expect(await screen.findByText('Você ainda não tem comissões.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Elas aparecem aqui quando um casal que você indicou pagar a publicação do site.',
      ),
    ).toBeInTheDocument();
  });

  it('mais de 50: a paginação com "Mostrando 1 a 50 de 60"', async () => {
    mockCommissions({ total: 60 });
    renderRoute({ url: URL });
    expect(await screen.findByText('Mostrando 1 a 50 de 60')).toBeInTheDocument();
  });

  describe('"já pode pedir o repasse" só quando o pedido é possível (Repasse RN04; 347)', () => {
    it.each([
      ['abaixo do mínimo', { balancesBody: { ...balances, availableCents: 1740 } }],
      [
        'antes do próximo pedido',
        { payouts: { ...payoutsBody, nextRequestAt: '2026-12-10T03:00:00Z' } },
      ],
      ['com os repasses desligados', { payouts: { ...payoutsBody, payoutsEnabled: false } }],
      ['com um repasse em aberto', { balancesBody: { ...balances, inPayoutCents: 2000 } }],
      [
        'sem os dados para receber (350(11))',
        { referrer: { ...referrerBody, pixKeyMasked: null, payoutDataComplete: false } },
      ],
      [
        'com um repasse retido na lista (a mesma regra do Pedir repasse, E19)',
        {
          payouts: {
            ...payoutsBody,
            items: [
              {
                id: 'p1',
                amountCents: 5582,
                status: 'held',
                holdReason: 'dispute',
                pixKeyMasked: 'jul***@pradoassessoria.com.br',
                requestedAt: '2026-11-20T15:00:00.000Z',
                paidAt: null,
                rejectReason: null,
                receiptUrl: null,
              },
            ],
          },
        },
      ],
      [
        'com a troca da chave Pix em carência (350(11))',
        { payouts: { ...payoutsBody, pixKeyActiveFrom: '2026-12-01T17:00:00Z' } },
      ],
    ])('%s: o cartão sem a legenda', async (_name, setup) => {
      mockCommissions(setup);
      renderRoute({ url: URL });
      await screen.findByText('Retida');
      expect(screen.queryByText('já pode pedir o repasse')).toBeNull();
    });

    it('abaixo do mínimo, na aba Por casamento: a linha disponível só com o valor', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      mockCommissions({ balancesBody: { ...balances, availableCents: 1740 } });
      renderRoute({ url: URL });
      await user.click(await screen.findByRole('button', { name: 'Por casamento' }));
      const [ana] = await screen.findAllByText('R$ 67,42');
      expect(
        within(ana?.closest('[role="row"]') as HTMLElement).queryByText('já pode pedir o repasse'),
      ).toBeNull();
      expect(screen.queryByText('já pode pedir o repasse')).toBeNull();
    });
  });

  describe('sem os dados para receber (Repasse RN02; 358(1))', () => {
    const missing = {
      ...referrerBody,
      taxIdMasked: null,
      pixKeyMasked: null,
      payoutDataComplete: false,
    };

    it('o Alert com o Cadastrar, que leva a Dados para receber', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      mockCommissions({ referrer: missing });
      renderRoute({ url: URL });
      expect(
        await screen.findByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Cadastrar' }));
      expect(
        await screen.findByRole('heading', { name: 'Dados para receber', level: 1 }),
      ).toBeInTheDocument();
    });

    it('com os dados completos ou sem nenhuma comissão, sem o Alert', async () => {
      mockCommissions();
      const { unmount } = renderRoute({ url: URL });
      await screen.findByText('já pode pedir o repasse');
      expect(
        screen.queryByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
      ).toBeNull();
      unmount();

      mockCommissions({ referrer: missing, payment: [], wedding: [] });
      renderRoute({ url: URL });
      await screen.findByText('Você ainda não tem comissões.');
      expect(
        screen.queryByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
      ).toBeNull();
    });
  });
});

/** A API das Comissões com o POST do repasse (E19): guarda os corpos e as chaves mandadas. */
function mockRequest({
  meBody = () => me,
  post,
  payouts = payoutsBody,
  referrer = referrerBody,
  balancesBody = balances,
}: {
  meBody?: () => object;
  post: (count: number) => Response;
  payouts?: object;
  referrer?: object;
  balancesBody?: object;
}) {
  const sent: { body: unknown; key: string | null }[] = [];
  let reads = 0;
  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/v1/me') return Response.json(meBody());
    if (path === '/v1/me/referrer') return Response.json(referrer);
    if (method === 'GET' && path === '/v1/me/referrer/payouts') {
      reads += 1;
      return Response.json(payouts);
    }
    if (method === 'POST' && path === '/v1/me/referrer/payouts') {
      const call = fetchMock.mock.calls.at(-1);
      const headers = new Headers(call?.[1]?.headers);
      sent.push({ body, key: headers.get('Idempotency-Key') });
      return post(sent.length);
    }
    if (path.startsWith('/v1/me/referrer/commissions')) {
      const view = new URLSearchParams(path.split('?')[1]).get('view') ?? 'payment';
      const items = view === 'wedding' ? byWedding : byPayment;
      return Response.json({
        balances: balancesBody,
        view,
        items,
        page: 1,
        pageSize: 50,
        total: items.length,
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { sent, reads: () => reads };
}

const payout = (overrides: Record<string, unknown> = {}) => ({
  id: 'p1',
  amountCents: 5582,
  status: 'requested',
  holdReason: null,
  pixKeyMasked: 'jul***@pradoassessoria.com.br',
  requestedAt: '2026-11-26T15:00:00.000Z',
  paidAt: null,
  rejectReason: null,
  receiptUrl: null,
  ...overrides,
});

describe('Pedir repasse (Repasse RN01 e RN04; E19)', () => {
  it('o Dialog com o valor e a chave, o POST com o valor e a Idempotency-Key, e o Toast', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { sent } = mockRequest({
      post: () => Response.json(payout(), { status: 201 }),
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Pedir o repasse de R$\u00a055,82?',
    });
    expect(
      within(dialog).getByText('O valor vai para a chave Pix jul***@pradoassessoria.com.br.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText('Repasse de R$ 55,82 solicitado.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ expectedAmountCents: 5582 });
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('dois toques seguidos no Dialog mandam um pedido de repasse só (430)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { sent } = mockRequest({ post: () => Response.json(payout(), { status: 201 }) });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog');
    const confirm = within(dialog).getByRole('button', { name: 'Pedir repasse' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText('Repasse de R$ 55,82 solicitado.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
  });

  it.each([
    [
      'os repasses desligados',
      { payouts: { ...payoutsBody, payoutsEnabled: false } },
      'Os repasses ainda não estão abertos. Suas comissões continuam guardadas.',
    ],
    [
      'sem os dados para receber',
      { referrer: { ...referrerBody, pixKeyMasked: null, payoutDataComplete: false } },
      'Cadastre seu CPF ou CNPJ e sua chave Pix para pedir o repasse.',
    ],
    [
      'a troca da chave em carência',
      { payouts: { ...payoutsBody, pixKeyActiveFrom: '2026-11-28T17:00:00.000Z' } },
      'Você pode pedir o repasse quando a nova chave Pix valer, em 28 de nov. às 14h.',
    ],
    [
      'um repasse em aberto',
      { payouts: { ...payoutsBody, items: [payout({ status: 'held', holdReason: 'dispute' })] } },
      'Você já tem um repasse em andamento. Veja a situação em Repasses.',
    ],
    [
      'antes de 30 dias',
      { payouts: { ...payoutsBody, nextRequestAt: '2026-12-26T03:00:00.000Z' } },
      'Você pode pedir de novo a partir de 26 de dez.',
    ],
    [
      'abaixo do mínimo',
      { balancesBody: { ...balances, availableCents: 3760 } },
      'Você pode pedir o repasse a partir de R$ 50. Faltam R$ 12,40.',
    ],
  ])('%s: o botão desabilitado com o motivo', async (_name, setup, reason) => {
    mockRequest({ post: () => new Response(null, { status: 500 }), ...setup });
    renderRoute({ url: URL });
    expect(await screen.findByRole('button', { name: 'Pedir repasse' })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  it('exatamente o mínimo: pode pedir', async () => {
    mockRequest({
      post: () => new Response(null, { status: 500 }),
      balancesBody: { ...balances, availableCents: 5000 },
    });
    renderRoute({ url: URL });
    expect(await screen.findByRole('button', { name: 'Pedir repasse' })).toBeEnabled();
  });

  it('o 409 PAYOUT_AMOUNT_CHANGED: o título com o valor novo, o Alert e o pedido de novo (247(1); 318, item 13)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { sent } = mockRequest({
      post: (count) =>
        count === 1
          ? apiError({ status: 409, body: { error: 'PAYOUT_AMOUNT_CHANGED', amountCents: 5210 } })
          : Response.json(payout({ amountCents: 5210 }), { status: 201 }),
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    expect(
      await within(dialog).findByText(
        'O valor mudou. Confira o novo valor antes de pedir o repasse.',
      ),
    ).toBeInTheDocument();
    expect(dialog).toHaveAccessibleName('Pedir o repasse de R$\u00a052,10?');
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText('Repasse de R$ 52,10 solicitado.')).toBeInTheDocument();
    expect(sent.map((request) => request.body)).toEqual([
      { expectedAmountCents: 5582 },
      { expectedAmountCents: 5210 },
    ]);
    expect(sent[0]?.key).not.toBe(sent[1]?.key);
  });

  it('o 409 PAYOUT_BELOW_MINIMUM: o texto do mínimo no Toast de Erro', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    mockRequest({
      post: () =>
        apiError({
          status: 409,
          body: { error: 'PAYOUT_BELOW_MINIMUM', balanceCents: 3760, minimumCents: 5000 },
        }),
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText(
        'Você pode pedir o repasse a partir de R$ 50. Faltam R$ 12,40.',
      ),
    ).toBeInTheDocument();
  });

  it('o 409 PAYOUT_OPEN: o Toast de Erro, a lista relida e a tela leva à linha do aberto (247(2))', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    let opened = false;
    const { reads } = mockRequest({
      post: () => {
        // Outra aba já pediu: a próxima leitura traz o repasse aberto.
        opened = true;
        return apiError({ status: 409, body: { error: 'PAYOUT_OPEN', payoutId: 'p9' } });
      },
      payouts: new Proxy(payoutsBody, {
        get: (target, key) =>
          key === 'items'
            ? opened
              ? [payout({ id: 'p9', requestedAt: '2026-11-25T15:00:00.000Z' })]
              : []
            : target[key as keyof typeof target],
      }),
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog');
    const before = reads();
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(
      await within(region).findByText(
        'Você já tem um repasse em andamento. Veja a situação em Repasses.',
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const row = await screen.findByText('25/11/2026');
    await waitFor(() => expect(document.activeElement).toBe(row.closest('[role="row"]')));
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('a falha de rede: o aviso genérico, e o próximo toque reaproveita a chave', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { sent } = mockRequest({
      post: (count) => {
        if (count === 1) throw new TypeError('rede');
        return Response.json(payout(), { status: 201 });
      },
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Pedir repasse' }),
    );
    const region = screen.getByRole('region', { name: /^Avisos/ });
    expect(await within(region).findByText(/^Não foi possível continuar/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pedir repasse' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Pedir repasse' }),
    );
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.key).toBe(sent[0]?.key);
  });
});

describe('Repasses (Repasse RN06, RN07 e RN09)', () => {
  it('o vazio', async () => {
    mockRequest({ post: () => new Response(null, { status: 500 }) });
    renderRoute({ url: URL });
    expect(await screen.findByText('Você ainda não pediu nenhum repasse.')).toBeInTheDocument();
  });

  it('as situações, as legendas, as datas com o ano e Ver comprovante', async () => {
    mockRequest({
      post: () => new Response(null, { status: 500 }),
      payouts: {
        ...payoutsBody,
        items: [
          payout({ id: 'p5', status: 'held', holdReason: 'pix_key_change' }),
          payout({ id: 'p4', status: 'processing', requestedAt: '2026-10-26T15:00:00.000Z' }),
          payout({
            id: 'p3',
            status: 'rejected',
            rejectReason: 'Chave Pix de outra pessoa.',
            requestedAt: '2026-09-26T15:00:00.000Z',
          }),
          payout({
            id: 'p2',
            status: 'paid',
            requestedAt: '2026-08-26T15:00:00.000Z',
            paidAt: '2026-08-28T15:00:00.000Z',
            receiptUrl: 'https://api.kore.local/comprovante/p2',
          }),
        ],
      },
    });
    const { container } = renderRoute({ url: URL });
    const table = await screen.findByRole('table', { name: 'Repasses' });
    expect(within(table).getByText('Retido')).toBeInTheDocument();
    expect(
      within(table).getByText(
        'Repasse retido até a nova chave Pix valer. Se você cancelar a troca, ele segue na hora.',
      ),
    ).toBeInTheDocument();
    expect(within(table).getByText('Em processamento')).toBeInTheDocument();
    expect(
      within(table).getByText(
        'O Pix foi enviado e está sendo confirmado. O status muda para Pago quando o banco confirmar.',
      ),
    ).toBeInTheDocument();
    expect(within(table).getByText('Recusado')).toBeInTheDocument();
    expect(within(table).getByText('Chave Pix de outra pessoa.')).toBeInTheDocument();
    // Com o repasse retido em aberto, ela não pode pedir: a frase não promete (bloqueante do
    // Crivo no E19); o motivo do Admin e o link ficam.
    expect(
      within(table).queryByText(
        'O pedido recusado não conta para o limite: você pode pedir de novo agora.',
      ),
    ).toBeNull();
    expect(within(table).getByRole('link', { name: 'Dados para receber' })).toHaveAttribute(
      'href',
      '/cerimonialista/dados-para-receber',
    );
    // "Pago" é também o rótulo da data do pagamento: na linha paga, o selo e o rótulo.
    const paidRow = within(table)
      .getAllByRole('row')
      .find((row) => within(row).queryByText('Ver comprovante')) as HTMLElement;
    expect(within(paidRow).getAllByText('Pago').length).toBeGreaterThan(1);
    expect(within(table).getAllByText('26/08/2026').length).toBeGreaterThan(0);
    expect(within(table).getAllByText('28/08/2026').length).toBeGreaterThan(0);
    expect(within(table).getByRole('link', { name: 'Ver comprovante' })).toHaveAttribute(
      'href',
      'https://api.kore.local/comprovante/p2',
    );
    await expectNoA11yViolations({ container });
  });

  it('"você pode pedir de novo agora" só no recusado mais recente e com o pedido possível (RN07)', async () => {
    const rejected = (id: string, requestedAt: string) =>
      payout({ id, status: 'rejected', rejectReason: `Motivo ${id}.`, requestedAt });
    const sentence = 'O pedido recusado não conta para o limite: você pode pedir de novo agora.';
    mockRequest({
      post: () => new Response(null, { status: 500 }),
      payouts: {
        ...payoutsBody,
        items: [
          rejected('p3', '2026-11-20T15:00:00.000Z'),
          rejected('p2', '2026-10-20T15:00:00.000Z'),
        ],
      },
    });
    const { unmount } = renderRoute({ url: URL });
    const table = await screen.findByRole('table', { name: 'Repasses' });
    expect(within(table).getAllByText(sentence)).toHaveLength(1);
    const latest = within(table)
      .getAllByRole('row')
      .find((row) => within(row).queryByText('Motivo p3.')) as HTMLElement;
    expect(within(latest).getByText(sentence)).toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: 'Dados para receber' })).toHaveLength(2);
    unmount();

    // Com um pago depois do recusado, os 30 dias contam: nenhuma linha promete.
    mockRequest({
      post: () => new Response(null, { status: 500 }),
      payouts: {
        ...payoutsBody,
        nextRequestAt: '2026-12-28T03:00:00.000Z',
        items: [
          payout({
            id: 'p4',
            status: 'paid',
            requestedAt: '2026-11-25T15:00:00.000Z',
            paidAt: '2026-11-26T12:00:00.000Z',
          }),
          rejected('p3', '2026-11-20T15:00:00.000Z'),
        ],
      },
    });
    renderRoute({ url: URL });
    expect(await screen.findByText('Motivo p3.')).toBeInTheDocument();
    expect(screen.queryByText(sentence)).toBeNull();
    expect(screen.getByText('Você pode pedir de novo a partir de 28 de dez.')).toBeInTheDocument();
  });
});

describe('Pedir repasse com a exclusão da conta agendada (Conta RN09)', () => {
  it('o Pedir repasse fica congelado e não abre o Dialog', async () => {
    const { sent } = mockRequest({
      meBody: () => withDeletion(me),
      post: () => Response.json(payout(), { status: 201 }),
    });
    renderRoute({ url: URL });
    expectFrozen(await screen.findByRole('button', { name: 'Pedir repasse' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('a corrida: o 409 fecha o Dialog, mostra o Toast e congela a tela', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let current: object = me;
    mockRequest({
      meBody: () => current,
      post: () => {
        current = withDeletion(me);
        return frozenError();
      },
    });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Pedir repasse' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Pedir repasse' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Pedir repasse' })).toHaveAccessibleDescription(
        FROZEN_REASON,
      ),
    );
  });
});
