import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

afterEach(() => {
  vi.unstubAllGlobals();
});

const URL = '/cerimonialista/link-de-indicacao';

const me = {
  user: {
    id: 'u1',
    name: 'Juliana Prado',
    email: 'juliana@pradoassessoria.com.br',
    platformRole: 'none',
  },
  activeProfile: 'planner',
  authenticatedAt: '2026-11-18T12:00:00Z',
  memberships: [],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
  referrer: null,
  plannerSignupEnabled: true,
  identities: [{ provider: 'email' }],
};

// A ordem é a do servidor, do cadastro mais recente (RN03); só Ana e Marcos é colaboração (RN05).
const referred = [
  {
    weddingId: null,
    partnerNames: ['Tatiane', 'Leandro'],
    status: 'draft',
    createdAt: '2026-11-18T12:00:00Z',
    clickable: false,
    commission: null,
  },
  {
    weddingId: null,
    partnerNames: ['Bianca', 'Henrique'],
    status: 'published',
    createdAt: '2026-11-10T12:00:00Z',
    clickable: false,
    commission: { totalCents: 4422, byStatus: [{ status: 'pending', amountCents: 4422 }] },
  },
  {
    weddingId: 'w1',
    partnerNames: ['Ana', 'Marcos'],
    status: 'published',
    createdAt: '2026-11-01T12:00:00Z',
    clickable: true,
    commission: {
      totalCents: 8482,
      byStatus: [
        { status: 'available', amountCents: 6742 },
        { status: 'pending', amountCents: 1740 },
      ],
    },
  },
];

function api({
  weddings = referred,
  discountPercent = 10 as number | null,
  ratePercent = 20,
  failWeddings = false,
}: {
  weddings?: object[];
  discountPercent?: number | null;
  ratePercent?: number;
  failWeddings?: boolean;
} = {}) {
  mockApi(({ path }) => {
    if (path === '/v1/me') return Response.json(me);
    if (path === '/v1/me/referrer') {
      return Response.json({
        referralCode: 'juliana-prado',
        link: 'https://kore.com.br/i/juliana-prado',
        discountPercent,
        ratePercent,
        balances: { availableCents: 0, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
        taxIdMasked: null,
        pixKeyMasked: null,
      });
    }
    if (path === '/v1/me/referrer/weddings') {
      return failWeddings
        ? apiError({ status: 503, body: { error: 'UNAVAILABLE' } })
        : Response.json(weddings);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
}

describe('Link de indicação (Link de indicação RN01 a RN06; Penpot 09; decisão 288)', () => {
  it('o link, o subtítulo do desconto e da comissão e a lista Casal · Status · Comissão', async () => {
    api();
    const { container } = renderRoute({ url: URL });
    expect(
      await screen.findByRole('heading', { name: 'Link de indicação', level: 1 }),
    ).toBeVisible();
    expect(
      await screen.findByText(
        'Quem se cadastrar por este link ganha 10% de desconto na ativação. Você ganha 20% do que o casal pagar pelo site, sem os juros do cartão.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('kore.com.br/i/juliana-prado')).toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'Casais com a sua indicação' });
    const table = within(list).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Casal', 'Status', 'Comissão']);
    // A Comissão com a F3 (Comissões RN08; 288(1)): "—" sem pagamento; a soma e o estado em
    // legenda; com estados diferentes, cada um com o valor.
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Tatiane e LeandroRascunho—');
    expect(rows[2]).toHaveTextContent('R$ 44,22aguardando');
    expect(rows[3]).toHaveTextContent('R$ 84,82R$ 67,42 disponível · R$ 17,40 aguardando');
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Tatiane e Leandro', 'Bianca e Henrique', 'Ana e Marcos']);
    expect(within(table).getByText('Rascunho')).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('só a linha de quem colabora abre o detalhe de Meus casamentos (RN05)', async () => {
    const user = userEvent.setup();
    api();
    const { router } = renderRoute({ url: URL });
    const list = await screen.findByRole('region', { name: 'Casais com a sua indicação' });
    const table = within(list).getByRole('table');
    expect(within(table).queryByRole('link', { name: 'Tatiane e Leandro' })).toBeNull();
    expect(within(table).queryByRole('link', { name: 'Bianca e Henrique' })).toBeNull();
    const cards = within(list).getByRole('list');
    expect(
      within(cards)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([expect.stringContaining('Ana e Marcos')]);
    const link = within(table).getByRole('link', { name: 'Ana e Marcos' });
    expect(link).toHaveAttribute('href', '/cerimonialista?casamento=w1');
    await user.click(link);
    // O detalhe abre sobre Meus casamentos.
    await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
  });

  it('sem o clickable do servidor, a linha não abre, mesmo com o weddingId (RN05)', async () => {
    api({
      weddings: [
        { ...referred[2], clickable: false },
        { ...referred[0], weddingId: null, clickable: false },
      ],
    });
    renderRoute({ url: URL });
    const list = await screen.findByRole('region', { name: 'Casais com a sua indicação' });
    expect(within(list).queryAllByRole('link')).toEqual([]);
  });

  it('Copiar link e Compartilhar no WhatsApp com a mensagem da Voz (RN02)', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    vi.stubGlobal('open', open);
    api();
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Copiar link' }));
    expect(await screen.findByText('Link copiado.')).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(
      'https://kore.com.br/i/juliana-prado',
    );
    await user.click(screen.getByRole('button', { name: 'Compartilhar no WhatsApp' }));
    const message =
      'Oi! Uso o Kore para organizar os casamentos dos meus clientes. Se vocês se cadastrarem por este link, ganham 10% de desconto na ativação do site: https://kore.com.br/i/juliana-prado';
    expect(open).toHaveBeenCalledWith(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener',
    );
  });

  it('com o desconto desligado: sem o subtítulo e a mensagem sem desconto (decisão 250(b))', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    vi.stubGlobal('open', open);
    api({ discountPercent: null });
    renderRoute({ url: URL });
    await user.click(await screen.findByRole('button', { name: 'Compartilhar no WhatsApp' }));
    expect(screen.queryByText(/desconto na ativação/)).toBeNull();
    const message =
      'Oi! Uso o Kore para organizar os casamentos dos meus clientes. Vocês podem se cadastrar por este link: https://kore.com.br/i/juliana-prado';
    expect(open).toHaveBeenCalledWith(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener',
    );
  });

  it('o vazio com o Compartilhar no WhatsApp (RN06)', async () => {
    const user = userEvent.setup();
    const open = vi.fn();
    vi.stubGlobal('open', open);
    api({ weddings: [] });
    const { container } = renderRoute({ url: URL });
    const list = await screen.findByRole('region', { name: 'Casais com a sua indicação' });
    expect(
      within(list).getByText('Nenhum casal se cadastrou pelo seu link ainda.'),
    ).toBeInTheDocument();
    expect(
      within(list).getByText('Compartilhe com os casais que você atende.'),
    ).toBeInTheDocument();
    expect(within(list).queryByRole('table')).toBeNull();
    await user.click(within(list).getByRole('button', { name: 'Compartilhar no WhatsApp' }));
    expect(open).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations({ container });
  });

  it('a falha de leitura mostra o aviso com Tentar de novo', async () => {
    api({ failWeddings: true });
    renderRoute({ url: URL });
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeInTheDocument();
    expect(screen.queryByText('kore.com.br/i/juliana-prado')).toBeNull();
  });

  it.each([
    [
      'sem o desconto, só a comissão (373(2))',
      { discountPercent: null, ratePercent: 20 },
      'Você ganha 20% do que cada casal indicado pagar pelo site, sem os juros do cartão.',
    ],
    [
      'com a comissão em 0%, só a frase do desconto (373(3))',
      { discountPercent: 10, ratePercent: 0 },
      'Quem se cadastrar por este link ganha 10% de desconto na ativação.',
    ],
  ])('o subtítulo %s', async (_name, options, text) => {
    api(options);
    renderRoute({ url: URL });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/ 0%/)).toBeNull();
  });

  it('sem desconto e com a comissão em 0%, sem subtítulo nem "0%"', async () => {
    api({ discountPercent: null, ratePercent: 0 });
    renderRoute({ url: URL });
    await screen.findByRole('table');
    expect(screen.queryByText(/ganha/)).toBeNull();
    expect(screen.queryByText(/0%/)).toBeNull();
  });

  it('a comissão recebida com a aguardando: "R$ 50,02 recebido · R$ 17,40 aguardando" (363(1))', async () => {
    api({
      weddings: [
        {
          ...referred[1],
          commission: {
            totalCents: 6742,
            byStatus: [
              { status: 'pending', amountCents: 1740 },
              { status: 'paid', amountCents: 5002 },
            ],
          },
        },
      ],
    });
    renderRoute({ url: URL });
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(
      'R$ 67,42R$ 50,02 recebido · R$ 17,40 aguardando',
    );
  });

  it('a comissão recebida: "R$ 50,02 recebido" (363(1))', async () => {
    api({
      weddings: [
        {
          ...referred[1],
          commission: { totalCents: 5002, byStatus: [{ status: 'paid', amountCents: 5002 }] },
        },
      ],
    });
    renderRoute({ url: URL });
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('R$ 50,02recebido');
  });

  it('o rascunho com o Pix pendente: "Aguardando pagamento" no lugar de Rascunho (RN03; 364(2))', async () => {
    api({ weddings: [{ ...referred[0], awaitingPayment: true }] });
    renderRoute({ url: URL });
    const table = await screen.findByRole('table');
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getByText('Aguardando pagamento')).toBeInTheDocument();
    expect(within(row).queryByText('Rascunho')).toBeNull();
  });

  it('a comissão com a soma zero: "—" (Comissões RN08; sugestão do Crivo no E20)', async () => {
    api({
      weddings: [{ ...referred[1], commission: { totalCents: 0, byStatus: [] } }],
    });
    renderRoute({ url: URL });
    const table = await screen.findByRole('table');
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(within(row).getByText('—')).toBeInTheDocument();
    expect(within(row).queryByText(/R\$/)).toBeNull();
  });
});
