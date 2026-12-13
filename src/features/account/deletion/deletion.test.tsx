import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

const em = (text: string) => text.replaceAll('-mail', '-⁠mail');

const lifecycle = (overrides: Record<string, unknown> = {}) => ({
  status: 'published',
  blocked: false,
  endDate: '2099-06-01',
  graceUntil: null,
  expiredAt: null,
  paidThrough: '2099-06-01',
  deletionScheduledFor: null,
  deletionSource: null,
  deletionHold: null,
  ...overrides,
});

const membership = (overrides: Record<string, unknown> = {}) => ({
  weddingId: 'w1',
  role: 'owner',
  weddingName: 'Ana & Marcos',
  eventDate: '2099-03-20',
  city: 'São Paulo',
  state: 'SP',
  timezone: 'America/Sao_Paulo',
  lifecycle: lifecycle(),
  ...overrides,
});

const me = ({
  user = {},
  memberships = [],
  referrer = null,
  profile = 'seller',
}: {
  user?: Record<string, unknown>;
  memberships?: unknown[];
  referrer?: unknown;
  profile?: string;
} = {}) => ({
  user: {
    id: 'u1',
    name: 'Rafael Dias',
    email: 'rafael@kore.com.br',
    platformRole: 'none',
    emailChange: { availableAt: null, cancelableUntil: null },
    deletion: null,
    ...user,
  },
  activeProfile: profile,
  authenticatedAt: new Date().toISOString(),
  memberships,
  profiles: [profile],
  lastProfileOnDevice: profile,
  planner: null,
  referrer,
  plannerSignupEnabled: false,
  identities: [{ provider: 'email' }],
  eventStaffAccesses: [],
});

const preview = (overrides: Record<string, unknown> = {}) => ({
  accountDeletionDate: '2099-12-18',
  weddings: [],
  holds: [],
  refundOffers: [],
  payout: null,
  successorCandidates: [],
  ...overrides,
});

const scheduled = (overrides: Record<string, unknown> = {}) => ({
  requestedAt: '2099-12-11T15:00:00Z',
  accessEndsAt: '2099-12-18T03:00:00Z',
  soleOwnerAfterCancel: [],
  ...overrides,
});

type Call = { method: string; path: string; body: unknown };

function api({
  meBody = me(),
  previewBody = preview(),
  previewResponse,
  request = () => Response.json({ accessEndsAt: '2099-12-18T03:00:00Z' }),
  cancel = () => new Response(null, { status: 204 }),
}: {
  meBody?: ReturnType<typeof me>;
  previewBody?: ReturnType<typeof preview>;
  previewResponse?: () => Response;
  request?: () => Response;
  cancel?: () => Response;
} = {}) {
  const calls: Call[] = [];
  const previews: string[] = [];
  mockApi((req) => {
    if (req.path === '/v1/me') return Response.json(meBody);
    if (req.path === '/v1/me/deletion-preview') {
      previews.push(req.path);
      return previewResponse ? previewResponse() : Response.json(previewBody);
    }
    if (req.method === 'POST' && req.path === '/v1/me/deletion') {
      calls.push(req);
      return request();
    }
    if (req.method === 'POST' && req.path === '/v1/me/deletion/cancel') {
      calls.push(req);
      return cancel();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  // Fora da enumeração: os testes comparam a lista de pedidos inteira.
  return Object.defineProperty(calls, 'previews', { value: previews }) as Call[] & {
    previews: string[];
  };
}

/** O da faixa: a tela congelada também tem o atalho junto da ação (Conta RN09). */
const findBannerCancel = async () =>
  within(await screen.findByRole('region', { name: 'Exclusão da conta' })).getByRole('button', {
    name: 'Cancelar a exclusão',
  });

describe('Minha conta › Excluir minha conta (Conta RN08; entrada)', () => {
  it('a seção fica à parte, com o botão que leva à tela guiada', async () => {
    const user = userEvent.setup();
    api();
    const { router } = renderRoute({ url: '/conta' });
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Excluir minha conta' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Você vê o que sai, e quando, antes de confirmar. Depois do pedido, tem 7 dias para desistir.',
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/conta/excluir'));
  });

  it('na janela do Cancelar da troca do e-mail, fica aria-disabled com o motivo e a data (484(3))', async () => {
    const user = userEvent.setup();
    api({
      meBody: me({
        user: { emailChange: { availableAt: null, cancelableUntil: '2099-12-18T17:00:00Z' } },
      }),
    });
    const { router } = renderRoute({ url: '/conta' });
    const button = await screen.findByRole('button', { name: 'Excluir minha conta' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(
      screen.getByText(
        em(
          'Seu e-mail foi trocado há pouco. Por segurança, você poderá excluir a conta a partir de 18 de dez. de 2099 às 14h.',
        ),
      ),
    ).toBeVisible();
    await user.click(button);
    expect(router.state.location.pathname).toBe('/conta');
  });

  it('casal e cerimonialista a têm em Configurações › Acesso, depois da troca do e-mail', async () => {
    api({
      meBody: me({ memberships: [membership()], profile: 'couple' }),
    });
    renderRoute({ url: '/app/configuracoes/acesso' });
    const heading = await screen.findByRole('heading', { level: 2, name: 'Excluir minha conta' });
    const change = screen.getByRole('heading', { level: 2, name: em('Trocar o e-mail') });
    expect(change.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('Admin e suporte não têm a seção', async () => {
    api({ meBody: me({ user: { platformRole: 'admin', emailChange: null } }) });
    renderRoute({ url: '/conta' });
    await screen.findByRole('heading', { level: 1, name: 'Minha conta' });
    expect(screen.queryByRole('heading', { name: 'Excluir minha conta' })).toBeNull();
  });

  it('com a exclusão agendada, a seção some e a faixa fica no lugar', async () => {
    api({ meBody: me({ user: { deletion: scheduled() } }) });
    renderRoute({ url: '/conta' });
    expect(await screen.findByRole('region', { name: 'Exclusão da conta' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Excluir minha conta' })).toBeNull();
  });
});

describe('Excluir minha conta › tela guiada (Conta RN08, RN09 e RN14)', () => {
  const weddings = [
    {
      weddingId: 'w1',
      name: 'Ana & Marcos',
      eventDate: '2099-03-20',
      outcome: 'deleted',
      deletionDate: '2099-12-18',
      ownerless: false,
      otherOwnerRequested: false,
    },
    {
      weddingId: 'w2',
      name: 'Bia & Caio',
      eventDate: '2099-05-01',
      outcome: 'kept',
      deletionDate: null,
      ownerless: false,
      otherOwnerRequested: false,
    },
    {
      weddingId: 'w3',
      name: 'Duda & Eli',
      eventDate: null,
      outcome: 'deleted',
      deletionDate: '2099-12-18',
      ownerless: true,
      otherOwnerRequested: false,
    },
    {
      weddingId: 'w4',
      name: 'Fabi & Gui',
      eventDate: '2099-09-09',
      outcome: 'deleted',
      deletionDate: '2099-12-18',
      ownerless: true,
      otherOwnerRequested: false,
    },
    {
      weddingId: 'w5',
      name: 'Lia & Davi',
      eventDate: '2099-07-07',
      outcome: 'deleted',
      deletionDate: '2099-12-18',
      ownerless: false,
      otherOwnerRequested: true,
    },
  ];
  const memberships = [
    membership(),
    membership({ weddingId: 'w2', weddingName: 'Bia & Caio' }),
    membership({
      weddingId: 'w5',
      weddingName: 'Lia & Davi',
      lifecycle: lifecycle({ status: 'draft' }),
    }),
  ];

  it('mostra o que sai e o que fica, com as datas da API, e fica acessível', async () => {
    api({ meBody: me({ memberships }), previewBody: preview({ weddings }) });
    const { container } = renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Excluir minha conta' }),
    ).toBeVisible();
    expect(
      screen.getByText('Confira o que acontece. Nada muda antes de você confirmar.'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Hoje: as ações com dinheiro e convites param. Você ainda entra no Kore e pode desistir.',
      ),
    ).toBeVisible();
    // O site no ar sai hoje; o rascunho e o do outro dono (com texto próprio) não repetem a linha.
    expect(
      screen.getByText(
        'Hoje: o site de Ana e Marcos sai do ar. Se você cancelar a exclusão, ele volta.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/o site de Lia e Davi sai do ar/)).toBeNull();
    expect(
      screen.getByText('18 de dez. de 2099: você perde o acesso, e sua conta é excluída.'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'O casamento de Ana e Marcos será excluído em 18 de dez. de 2099, com o site, a lista e tudo o que há nele.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'O casamento de Bia e Caio continua com a outra pessoa. Você sai dele em 18 de dez. de 2099. Seu nome continua no site, e a outra pessoa pode mudar.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'A outra pessoa do casal também pediu a exclusão. Se você confirmar, o casamento de Lia e Davi será excluído em 18 de dez. de 2099, e o site sai do ar hoje.',
      ),
    ).toBeVisible();
    // Os sem dono, por nome e data (com e sem data de casamento).
    expect(
      screen.getByRole('heading', {
        name: 'Casamentos que você criou e o casal ainda não aceitou',
      }),
    ).toBeVisible();
    expect(
      screen.getByText('Duda & Eli · Data a definir · será excluído em 18 de dez. de 2099'),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Fabi & Gui · casamento em 9 de set. de 2099 · será excluído em 18 de dez. de 2099',
      ),
    ).toBeVisible();
    await expectNoA11yViolations({ container });
  });

  it('a cerimonialista lê que o casamento continua com o casal', async () => {
    api({
      meBody: me({
        profile: 'planner',
        memberships: [
          membership({ weddingId: 'w2', weddingName: 'Bia & Caio', role: 'collaborator' }),
        ],
      }),
      previewBody: preview({ weddings: [weddings[1]] }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByText(
        'O casamento de Bia e Caio continua com o casal. Você sai dele em 18 de dez. de 2099.',
      ),
    ).toBeVisible();
  });

  it('com travas, o acesso sai do mesmo jeito e o resto espera (por kind, com e sem data)', async () => {
    api({
      meBody: me({ memberships }),
      previewBody: preview({
        weddings: [weddings[0]],
        holds: [
          { kind: 'refund_window', weddingName: 'Ana & Marcos', until: '2099-12-20T15:00:00Z' },
          { kind: 'dispute', weddingName: null, until: null },
        ],
      }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByRole('heading', { name: 'O que precisa terminar antes' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Você perde o acesso em 18 de dez. de 2099 do mesmo jeito. O restante é excluído depois.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Ana & Marcos: O prazo para desistir de um pagamento vai até 20 de dez. de 2099. Será excluído depois disso.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Há um pagamento contestado no banco do cartão. Será excluído depois da decisão.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        '18 de dez. de 2099: você perde o acesso. Seus dados são excluídos quando o que está pendente terminar.',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        'O casamento de Ana e Marcos será excluído quando o que está pendente terminar.',
      ),
    ).toBeVisible();
  });

  it('oferece o Desistir do pagamento antes de excluir, com o link da Cobrança', async () => {
    api({
      meBody: me({ memberships }),
      previewBody: preview({
        weddings: [weddings[0]],
        refundOffers: [
          {
            weddingId: 'w1',
            weddingName: 'Ana & Marcos',
            until: '2099-12-20T15:00:00Z',
            paymentId: 'p1',
          },
        ],
      }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByRole('heading', { name: 'Quer o dinheiro de volta primeiro?' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Você ainda pode desistir do pagamento de Ana e Marcos até 20 de dez. de 2099 e receber tudo de volta.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Desistir e pedir reembolso' })).toHaveAttribute(
      'href',
      '/app/cobranca',
    );
  });

  it('cerimonialista com saldo e sem dados: a data prevista e o convite a cadastrar, sem bloquear', async () => {
    api({
      meBody: me({ profile: 'planner', referrer: { kind: 'planner', referralCode: 'ABC' } }),
      previewBody: preview({
        payout: {
          balanceCents: 150_000,
          pendingCents: 50_000,
          expectedDate: '2099-12-30T15:00:00Z',
          hasTaxId: false,
          hasPixKey: false,
        },
      }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(await screen.findByRole('heading', { name: 'Seu saldo de comissões' })).toBeVisible();
    expect(
      screen.getByText(
        /Você tem R\$\s1\.000,00 para receber\. Pagamos tudo de uma vez, sem valor mínimo/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        /R\$\s500,00 ainda aguardam liberação\. O repasse está previsto para 30 de dez\. de 2099\./,
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Cadastrar dados para receber' })).toHaveAttribute(
      'href',
      '/cerimonialista/dados-para-receber',
    );
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toBeEnabled();
  });

  describe('com partes do cartão a receber (524(4) e 526)', () => {
    const DATE = '2099-12-30T15:00:00Z';
    const WHY =
      'No cartão em 12x, a última parte chega cerca de 13 meses depois do pagamento do casal.';
    const open = async (payout: object) => {
      api({
        meBody: me({ profile: 'planner', referrer: { kind: 'planner', referralCode: 'ABC' } }),
        previewBody: preview({
          payout: {
            balanceCents: 6742,
            pendingCents: 5059,
            installmentsCents: 5059,
            twoPayouts: true,
            firstPayoutWaits: false,
            expectedDate: null,
            noDateReason: null,
            hasTaxId: true,
            hasPixKey: true,
            ...payout,
          },
        }),
      });
      const view = renderRoute({ url: '/conta/excluir' });
      const section = await screen.findByRole('region', { name: 'Seu saldo de comissões' });
      const text = (element: Element) => (element.textContent ?? '').replaceAll('\u00a0', ' ');
      return {
        ...view,
        section,
        steps: within(section).queryAllByRole('listitem').map(text),
        paragraphs: [...section.querySelectorAll('p')].map(text),
      };
    };
    const NO_DATE = {
      late: 'Uma delas atrasou, por isso ainda não há data.',
      held: 'Uma comissão está retida, por isso ainda não há data.',
      blocked: 'Uma comissão está em análise pelo Kore, por isso ainda não há data.',
    };
    const reasons = ['late', 'held', 'blocked'] as const;

    it('dois repasses, com a previsão do segundo e o que fica guardado', async () => {
      const { steps, paragraphs, container } = await open({ expectedDate: DATE });
      expect(steps).toEqual([
        'R$ 16,83 já disponíveis, depois que sua conta perder o acesso.',
        'R$ 50,59 que ainda vão entrar, depois da última parte, prevista para 30 de dez. de 2099.',
      ]);
      expect(paragraphs).toEqual([
        'Pelos valores de hoje, você vai receber em dois repasses, sem valor mínimo:',
        'Entre um repasse e outro, não há pagamento.',
        WHY,
        em(
          'Guardamos seu e-mail até o último repasse, só para avisar você. Sua chave Pix fica no registro dos pagamentos, pelo prazo legal.',
        ),
      ]);
      await expectNoA11yViolations({ container });
    });

    it('outra comissão segura o primeiro; o segundo leva só as parcelas (526(3))', async () => {
      const { steps } = await open({
        balanceCents: 8742,
        pendingCents: 7059,
        firstPayoutWaits: true,
        noDateReason: 'held',
      });
      expect(steps).toEqual([
        'R$ 16,83 já disponíveis, depois que as outras comissões que aguardam liberação forem resolvidas.',
        `R$ 50,59 que ainda vão entrar, depois da última parte. ${NO_DATE.held}`,
      ]);
    });

    it.each(reasons)('sem data por %s, no segundo e no único', async (noDateReason) => {
      const two = await open({ noDateReason });
      expect(two.steps[1]).toBe(
        `R$ 50,59 que ainda vão entrar, depois da última parte. ${NO_DATE[noDateReason]}`,
      );
      two.unmount();
      const one = await open({
        balanceCents: 5059,
        twoPayouts: false,
        noDateReason,
      });
      expect(one.steps).toEqual([]);
      expect(one.paragraphs[0]).toBe(
        `Você tem R$ 50,59 a receber, em partes que ainda vão entrar. Pagamos tudo de uma vez, sem valor mínimo, depois da última parte. ${NO_DATE[noDateReason]}`,
      );
      expect(one.paragraphs).toContain(WHY);
    });

    it('um repasse só, com a data', async () => {
      const { paragraphs } = await open({
        balanceCents: 5059,
        twoPayouts: false,
        expectedDate: DATE,
      });
      expect(paragraphs[0]).toBe(
        'Você tem R$ 50,59 a receber, em partes que ainda vão entrar. Pagamos tudo de uma vez, sem valor mínimo, depois da última parte, prevista para 30 de dez. de 2099.',
      );
    });

    it('a API de antes dos dois repasses, sem os campos novos: a tela de hoje', async () => {
      const { steps, paragraphs } = await open({
        installmentsCents: undefined,
        twoPayouts: undefined,
        firstPayoutWaits: undefined,
        noDateReason: undefined,
      });
      expect(steps).toEqual([]);
      expect(paragraphs).toEqual([
        'Você tem R$ 16,83 para receber. Pagamos tudo de uma vez, sem valor mínimo, depois que sua conta perder o acesso.',
        'R$ 50,59 ainda aguardam liberação.',
      ]);
    });

    it.each([
      ['um ajuste negativo', 4559, 5059, 'R$ 45,59'],
      ['outra comissão no prazo', 7059, 7059, 'R$ 70,59'],
    ])(
      'um repasse só, com %s: o saldo inteiro, e não só as parcelas',
      async (_name, balanceCents, pendingCents, amount) => {
        const { paragraphs } = await open({
          balanceCents,
          pendingCents,
          twoPayouts: false,
          expectedDate: DATE,
        });
        expect(paragraphs[0]).toContain(`Você tem ${amount} a receber,`);
      },
    );

    it('sem parcelas a entrar, a tela de hoje, mesmo com o motivo', async () => {
      const { paragraphs } = await open({
        installmentsCents: 0,
        twoPayouts: false,
        noDateReason: 'held',
      });
      expect(paragraphs).toEqual([
        'Você tem R$ 16,83 para receber. Pagamos tudo de uma vez, sem valor mínimo, depois que sua conta perder o acesso.',
        'R$ 50,59 ainda aguardam liberação.',
      ]);
    });
  });

  it('o vendedor vê o saldo guardado e o privacidade@, sem convite de cadastro (484(7))', async () => {
    api({
      meBody: me({ referrer: { kind: 'seller', referralCode: 'XYZ' } }),
      previewBody: preview({
        payout: {
          balanceCents: 8_000,
          pendingCents: 0,
          expectedDate: null,
          hasTaxId: false,
          hasPixKey: false,
        },
      }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByText(
        /Você tem R\$\s80,00 guardados\. Para receber, escreva para privacidade@kore\.com\.br\./,
      ),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Cadastrar dados para receber' })).toBeNull();
    expect(screen.queryByText(/Falta cadastrar CPF ou CNPJ/)).toBeNull();
  });

  it('e-mail errado não envia; o certo envia uma vez, com o Toast e a volta à Minha conta', async () => {
    const user = userEvent.setup();
    const calls = api();
    const { router } = renderRoute({ url: '/conta/excluir' });
    const field = await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar'));
    await user.type(field, 'outro@kore.com.br');
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(screen.getByText(em('O e-mail não confere. Digite rafael@kore.com.br.'))).toBeVisible();
    expect(calls).toHaveLength(0);

    await user.clear(field);
    await user.type(field, 'RAFAEL@kore.com.br');
    await user.dblClick(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(
      await screen.findByText('Exclusão agendada. Você tem até 18 de dez. de 2099 para desistir.'),
    ).toBeVisible();
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/me/deletion', body: { email: 'RAFAEL@kore.com.br' } },
    ]);
    await waitFor(() => expect(router.state.location.pathname).toBe('/conta'));
  });

  it('a data do Toast é a de Brasília, não a do aparelho (accessEndsAt é 00h de lá)', async () => {
    const user = userEvent.setup();
    // 02h30 UTC do dia 19 ainda é 23h30 do dia 18 em Brasília.
    api({ request: () => Response.json({ accessEndsAt: '2099-12-19T02:30:00Z' }) });
    renderRoute({ url: '/conta/excluir' });
    await user.type(
      await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar')),
      'rafael@kore.com.br',
    );
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(
      await screen.findByText('Exclusão agendada. Você tem até 18 de dez. de 2099 para desistir.'),
    ).toBeVisible();
  });

  it('na janela do Cancelar, o botão fica aria-disabled com a data e não envia', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: me({
        user: { emailChange: { availableAt: null, cancelableUntil: '2099-12-18T17:00:00Z' } },
      }),
    });
    renderRoute({ url: '/conta/excluir' });
    const field = await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar'));
    const button = screen.getByRole('button', { name: 'Excluir minha conta' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.type(field, 'rafael@kore.com.br');
    await user.click(button);
    expect(calls).toHaveLength(0);
    expect(screen.getByText(/a partir de 18 de dez\. de 2099 às 14h\./)).toBeVisible();
  });

  it('409 RECENT_ACCESS_CHANGE em corrida mostra o mesmo motivo, com a data do corpo', async () => {
    const user = userEvent.setup();
    api({
      request: () =>
        apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2099-12-18T17:00:00Z' },
        }),
    });
    renderRoute({ url: '/conta/excluir' });
    await user.type(
      await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar')),
      'rafael@kore.com.br',
    );
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(await screen.findByText(/a partir de 18 de dez\. de 2099 às 14h\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('403 REAUTH_REQUIRED leva ao Entrar com o aviso, e o pedido não se repete', async () => {
    const user = userEvent.setup();
    const calls = api({
      request: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: '/conta/excluir' });
    await user.type(
      await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar')),
      'rafael@kore.com.br',
    );
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toContain('next=%2Fconta%2Fexcluir');
    expect(calls).toHaveLength(1);
  });

  it('409 ACCOUNT_DELETION_SCHEDULED e 403 ACCOUNT_DELETION_NOT_ALLOWED no pedido têm o texto próprio', async () => {
    const user = userEvent.setup();
    let code = 'ACCOUNT_DELETION_SCHEDULED';
    api({
      request: () =>
        apiError({
          status: code === 'ACCOUNT_DELETION_SCHEDULED' ? 409 : 403,
          body: { error: code },
        }),
    });
    renderRoute({ url: '/conta/excluir' });
    await user.type(
      await screen.findByLabelText(em('Digite rafael@kore.com.br para confirmar')),
      'rafael@kore.com.br',
    );
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(await screen.findByText('A exclusão já está agendada. Atualize a tela.')).toBeVisible();
    code = 'ACCOUNT_DELETION_NOT_ALLOWED';
    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }));
    expect(
      await screen.findByText('Esta conta não pode ser excluída por aqui. Fale com um Admin.'),
    ).toBeVisible();
  });

  it('a conta que não se exclui por aqui (403 na leitura) vê o texto, sem formulário', async () => {
    api({
      previewResponse: () =>
        apiError({ status: 403, body: { error: 'ACCOUNT_DELETION_NOT_ALLOWED' } }),
    });
    renderRoute({ url: '/conta/excluir' });
    expect(
      await screen.findByText('Esta conta não pode ser excluída por aqui. Fale com um Admin.'),
    ).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('já agendada, a tela volta à Minha conta (entrar de novo não pede de novo)', async () => {
    api({ meBody: me({ user: { deletion: scheduled() } }) });
    const { router } = renderRoute({ url: '/conta/excluir' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/conta'));
  });
});

describe('Faixa global da exclusão (Conta RN08; Pena W2a)', () => {
  const bannerMe = (deletion = scheduled(), memberships: unknown[] = []) =>
    me({ user: { deletion }, memberships });

  it('na Minha conta: região com nome, a data de Brasília, o aviso do código e o Cancelar de 44 px', async () => {
    api({ meBody: bannerMe(scheduled({ accessEndsAt: '2099-12-19T02:30:00Z' })) });
    const { container } = renderRoute({ url: '/conta' });
    const region = await screen.findByRole('region', { name: 'Exclusão da conta' });
    expect(
      within(region).getByText(
        'Sua conta será excluída. Você perde o acesso em 18 de dez. de 2099.',
      ),
    ).toBeVisible();
    expect(
      within(region).getByText(
        em('Para cancelar, você entra de novo com um código enviado ao seu e-mail.'),
      ),
    ).toBeVisible();
    const cancel = within(region).getByRole('button', { name: 'Cancelar a exclusão' });
    expect(cancel).toHaveClass('kore-account-banner__action');
    // O Cancelar é o primeiro controle da faixa.
    expect(within(region).getAllByRole('button')[0]).toBe(cancel);
    await expectNoA11yViolations({ container });
  });

  const frames = [
    {
      name: 'Área do Casal',
      url: '/app',
      profile: 'couple',
      memberships: () => [membership()],
    },
    {
      name: 'Área da cerimonialista',
      url: '/cerimonialista',
      profile: 'planner',
      memberships: () => [],
    },
    {
      name: 'casamento na Área da cerimonialista',
      url: '/cerimonialista/casamentos/w1',
      profile: 'planner',
      memberships: () => [membership({ role: 'collaborator' })],
    },
  ];

  it.each(frames)(
    'em cada moldura ($name): abaixo do cabeçalho e antes do conteúdo',
    async ({ url, profile, memberships }) => {
      api({
        meBody: me({
          user: { deletion: scheduled() },
          memberships: memberships(),
          profile,
        }),
      });
      renderRoute({ url });
      const region = await screen.findByRole('region', { name: 'Exclusão da conta' });
      const header = screen.getByRole('banner');
      expect(
        header.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        region.compareDocumentPosition(screen.getByRole('main')) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it.each(frames)(
    'ordem do Tab ($name): depois do cabeçalho, o primeiro foco é o Cancelar da faixa, antes do conteúdo',
    async ({ url, profile, memberships }) => {
      const user = userEvent.setup();
      api({
        meBody: me({
          user: { deletion: scheduled() },
          memberships: memberships(),
          profile,
        }),
      });
      renderRoute({ url });
      const region = await screen.findByRole('region', { name: 'Exclusão da conta' });
      const cancel = within(region).getByRole('button', { name: 'Cancelar a exclusão' });
      const main = screen.getByRole('main');
      const header = screen.getByRole('banner');
      let seenHeader = false;
      for (let step = 0; step < 40 && document.activeElement !== cancel; step += 1) {
        await user.tab();
        const focused = document.activeElement;
        if (focused && header.contains(focused)) seenHeader = true;
        // Nada do conteúdo recebe foco antes do Cancelar da faixa.
        if (focused !== cancel) expect(main.contains(focused)).toBe(false);
      }
      expect(document.activeElement).toBe(cancel);
      expect(seenHeader).toBe(true);
      // O próximo foco já é o do conteúdo (a faixa só tem o botão).
      await user.tab();
      expect(region.contains(document.activeElement)).toBe(false);
    },
  );

  it('sem exclusão agendada, não há faixa', async () => {
    api();
    renderRoute({ url: '/conta' });
    await screen.findByRole('heading', { level: 1, name: 'Minha conta' });
    expect(screen.queryByRole('region', { name: 'Exclusão da conta' })).toBeNull();
  });

  it('o /me é relido ao voltar à aba: o pedido do segundo dono aparece para o primeiro', async () => {
    let asked = false;
    mockApi((req) =>
      req.path === '/v1/me'
        ? Response.json(asked ? bannerMe() : me())
        : apiError({ status: 404, body: { error: 'NOT_FOUND' } }),
    );
    const { queryClient } = renderRoute({ url: '/conta' });
    // Como no app (query-client.ts): sem reler ao focar, salvo a opção da faixa.
    queryClient.setDefaultOptions({ queries: { retry: false, refetchOnWindowFocus: false } });
    await screen.findByRole('heading', { level: 1, name: 'Minha conta' });
    expect(screen.queryByRole('region', { name: 'Exclusão da conta' })).toBeNull();
    asked = true;
    window.dispatchEvent(new Event('visibilitychange'));
    expect(await screen.findByRole('region', { name: 'Exclusão da conta' })).toBeVisible();
  });

  it('cancela direto, tira a faixa e diz "O site voltou ao ar" quando a exclusão da conta o tirou', async () => {
    const user = userEvent.setup();
    let canceled = false;
    const calls: Call[] = [];
    const withDeletion = bannerMe(scheduled(), [
      membership({
        lifecycle: lifecycle({ deletionScheduledFor: '2099-12-18', deletionSource: 'account' }),
      }),
    ]);
    mockApi((req) => {
      if (req.path === '/v1/me') return Response.json(canceled ? me() : withDeletion);
      if (req.method === 'POST' && req.path === '/v1/me/deletion/cancel') {
        calls.push(req);
        canceled = true;
        return new Response(null, { status: 204 });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: '/conta' });
    await user.dblClick(await findBannerCancel());
    expect(await screen.findByText('Exclusão cancelada. O site voltou ao ar.')).toBeVisible();
    expect(calls).toHaveLength(1);
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Exclusão da conta' })).toBeNull(),
    );
  });

  it('sem casamento no ar, o Toast é só "Exclusão cancelada."', async () => {
    const user = userEvent.setup();
    api({
      meBody: bannerMe(scheduled(), [
        membership({
          lifecycle: lifecycle({
            status: 'draft',
            deletionScheduledFor: '2099-12-18',
            deletionSource: 'account',
          }),
        }),
      ]),
    });
    renderRoute({ url: '/conta' });
    await user.click(await findBannerCancel());
    expect(await screen.findByText('Exclusão cancelada.')).toBeVisible();
  });

  it('com soleOwnerAfterCancel (um casamento), confirma antes: continua só com você; Voltar não cancela', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: bannerMe(
        scheduled({ soleOwnerAfterCancel: [{ weddingId: 'w1', name: 'Ana & Marcos' }] }),
      ),
    });
    renderRoute({ url: '/conta' });
    await user.click(await findBannerCancel());
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Cancelar a exclusão da conta?',
    });
    expect(
      within(dialog).getByText(
        'A outra pessoa do casal pediu para excluir a conta. Se você cancelar a sua exclusão, o casamento de Ana e Marcos continua só com você.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).toHaveLength(0);

    await user.click(await findBannerCancel());
    const again = await screen.findByRole('alertdialog');
    await user.click(within(again).getByRole('button', { name: 'Cancelar a exclusão' }));
    await waitFor(() => expect(calls).toHaveLength(1));
  });

  it('com vários casamentos, a lista com "Nome & Nome"', async () => {
    const user = userEvent.setup();
    api({
      meBody: bannerMe(
        scheduled({
          soleOwnerAfterCancel: [
            { weddingId: 'w1', name: 'Ana & Marcos' },
            { weddingId: 'w2', name: 'Bia & Caio' },
          ],
        }),
      ),
    });
    renderRoute({ url: '/conta' });
    await user.click(await findBannerCancel());
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        'Nos casamentos abaixo, a outra pessoa do casal pediu para excluir a conta. Se você cancelar a sua exclusão, eles continuam só com você:',
      ),
    ).toBeVisible();
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Ana & Marcos', 'Bia & Caio']);
  });

  it('409 NO_ACCOUNT_DELETION: Toast e o /me relido tira a faixa (S6)', async () => {
    const user = userEvent.setup();
    let gone = false;
    mockApi((req) => {
      if (req.path === '/v1/me') return Response.json(gone ? me() : bannerMe());
      if (req.method === 'POST' && req.path === '/v1/me/deletion/cancel') {
        gone = true;
        return apiError({ status: 409, body: { error: 'NO_ACCOUNT_DELETION' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: '/conta' });
    await user.click(await findBannerCancel());
    expect(await screen.findByText('Não há exclusão agendada. Atualize a tela.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Exclusão da conta' })).toBeNull(),
    );
  });

  it('403 REAUTH_REQUIRED leva ao Entrar e volta à mesma tela, sem cancelar sozinho', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: bannerMe(),
      cancel: () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } }),
    });
    const { router } = renderRoute({ url: '/conta' });
    await user.click(await findBannerCancel());
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toContain('next=%2Fconta');
    expect(calls).toHaveLength(1);
  });
});

describe('Quem responde pela assessoria (484(15)(B))', () => {
  const candidates = [
    { userId: 'u-bia', name: 'Bia Nunes', email: 'bia@prado.com.br' },
    { userId: 'u-caio', name: null, email: 'caio@prado.com.br' },
  ];
  const planner = () => me({ profile: 'planner' });
  const type = async (user: ReturnType<typeof userEvent.setup>) =>
    user.type(await screen.findByRole('textbox'), 'rafael@kore.com.br');
  const submit = () => screen.getByRole('button', { name: 'Excluir minha conta' });

  it('é opcional, lista nome e e-mail e vai no pedido quando escolhida', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: planner(),
      previewBody: preview({ successorCandidates: candidates }),
    });
    const { container } = renderRoute({ url: '/conta/excluir' });
    const select = await screen.findByLabelText('Pessoa responsável');
    expect(select).toHaveAccessibleDescription(/Opcional\. A pessoa escolhida/);
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Não indicar agora', 'Bia Nunes · bia@prado.com.br', 'caio@prado.com.br']);
    await expectNoA11yViolations({ container });
    await user.selectOptions(select, 'u-bia');
    await type(user);
    await user.click(submit());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ email: 'rafael@kore.com.br', successorUserId: 'u-bia' });
  });

  it('sem escolha, o pedido vai sem ela', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: planner(),
      previewBody: preview({ successorCandidates: candidates }),
    });
    renderRoute({ url: '/conta/excluir' });
    await type(user);
    await user.click(submit());
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ email: 'rafael@kore.com.br' });
  });

  it('quem não pode mais: o aviso no campo, e a escolha se desfaz ao mudar', async () => {
    const user = userEvent.setup();
    const calls = api({
      meBody: planner(),
      previewBody: preview({ successorCandidates: candidates }),
      request: () => apiError({ status: 422, body: { error: 'INVALID_SUCCESSOR' } }),
    });
    renderRoute({ url: '/conta/excluir' });
    const select = await screen.findByLabelText('Pessoa responsável');
    await user.selectOptions(select, 'u-bia');
    await type(user);
    const before = calls.previews.length;
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta pessoa não pode mais responder pela assessoria. Escolha outra ou não indique agora.',
    );
    // A lista estava velha: a prévia é relida.
    await waitFor(() => expect(calls.previews.length).toBeGreaterThan(before));
    await user.selectOptions(select, 'u-caio');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('sem candidatas, o bloco não aparece', async () => {
    api({ meBody: planner() });
    renderRoute({ url: '/conta/excluir' });
    await screen.findByRole('textbox');
    expect(
      screen.queryByRole('heading', { name: 'Quem vai responder pela assessoria?' }),
    ).not.toBeInTheDocument();
  });
});
