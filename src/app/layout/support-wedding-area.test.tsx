import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../tests/render-route';
import { gift } from '../../features/gifts/list/gifts-test-fixtures';
import { siteWith } from '../../features/site/sections/section-test-fixtures';

/*
 * O Ver como o casal (Backoffice - acesso RN08; Voz, página 09; decisões 316(12) e 403).
 */

afterEach(() => vi.unstubAllGlobals());

const WEDDING = '22222222-2222-4222-8222-222222222222';
const BASE = `/admin/ver-como/${WEDDING}`;
const DETAIL = `/admin/casamentos/${WEDDING}`;
const READ_ONLY = 'Somente leitura no Ver como o casal.';
const ENDED = 'Sessão de suporte encerrada.';

const lifecycle = {
  status: 'published',
  blocked: false,
  endDate: '2027-02-14',
  graceUntil: null,
  expiredAt: null,
  paidThrough: '2027-02-14',
  deletionScheduledFor: null,
};

const session = (overrides: object = {}) => ({
  supportSessionId: 's1',
  weddingId: WEDDING,
  coupleNames: 'Ana & Marcos',
  partnerNames: ['Ana', 'Marcos'],
  lifecycle,
  startedAt: '2026-11-14T17:00:00.000Z',
  expiresAt: '2026-11-14T17:30:00.000Z',
  ...overrides,
});

const me = ({
  role = 'support',
  supportSession = session(),
}: { role?: string; supportSession?: object | null } = {}) => ({
  user: { id: 'u1', name: 'Bruno Tavares', email: 'bruno@kore.com.br', platformRole: role },
  activeProfile: null,
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
  supportSession,
});

const dashboard = {
  role: 'collaborator',
  stats: {
    guestsTotal: 0,
    confirmed: 0,
    declined: 0,
    pending: 0,
    adultsConfirmed: 0,
    childrenConfirmed: 0,
    babiesConfirmed: 0,
    partiesPending: 0,
    rsvpPercent: null,
    partiesTotal: 0,
  },
  delivery: { notSent: 0, sent: 0, viewed: 0, responded: 0 },
  reminderQueue: { parties: 0, guests: 0, notReminded: 0 },
  site: { slug: 'ana-e-marcos', publishedAt: null, endDate: '2027-02-14', status: 'published' },
  rsvpDeadline: null,
  eventDate: '2027-05-15',
  daysUntilEvent: 182,
  checklist: [],
  gifts: { keyState: 'active', listed: 0, declared: 0 },
  recentActivity: [],
};

const json = (body: unknown) => Response.json(body);

function api({
  view = () => me(),
  site = siteWith,
  wedding = () => json({ summary: {}, total: 0, data: [], nextCursor: null }),
  end = () => json({ status: 'ended' }),
  board = dashboard,
}: {
  view?: () => object;
  /** O GET …/site do casamento (data, fuso e a pergunta de música). */
  site?: () => object;
  /** As outras leituras do casamento. */
  wedding?: (path: string) => Response;
  end?: () => Response;
  board?: object;
} = {}) {
  const calls: { method: string; path: string }[] = [];
  mockApi(({ method, path }) => {
    calls.push({ method, path });
    const { pathname } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return json(view());
    if (pathname === '/v1/auth/logout') return new Response(null, { status: 204 });
    if (pathname.startsWith('/v1/admin/support-sessions/')) return end();
    if (pathname.startsWith('/v1/admin')) {
      return apiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });
    }
    if (pathname === `/v1/weddings/${WEDDING}/site`) return json(site());
    if (pathname === `/v1/weddings/${WEDDING}/dashboard`) return json(board);
    if (pathname.startsWith(`/v1/weddings/${WEDDING}/`)) return wedding(pathname);
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

const open = async (url = BASE) => {
  const view = renderRoute({ url });
  await screen.findByText('Você está vendo como Ana e Marcos · Somente leitura');
  return view;
};

describe('a moldura do Ver como o casal (RN08)', () => {
  it('a faixa, o casal na Topbar sem sino, o menu do casal e o Dashboard em leitura', async () => {
    const calls = api();
    const { container } = await open();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeEnabled();
    expect(screen.getByText('Ana & Marcos')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.queryByText(/Olá, Bruno/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Notificações/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Você colabora neste casamento.')).not.toBeInTheDocument();
    const menu = screen.getAllByRole('navigation', { name: 'Menu principal' })[0] as HTMLElement;
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Dashboard', BASE],
      ['Convidados', `${BASE}/convidados`],
      ['Envios', `${BASE}/envios`],
      ['Site', `${BASE}/site`],
      ['Presentes', `${BASE}/presentes`],
      ['Dia do evento', `${BASE}/dia-do-evento`],
      ['Cobrança e publicação', `${BASE}/cobranca`],
      ['Colaboradores', `${BASE}/colaboradores`],
      ['Configurações', `${BASE}/configuracoes/casamento`],
    ]);
    const send = await screen.findByRole('button', { name: 'Enviar convites' });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription(READ_ONLY);
    // Nada pessoal é lido: nem central, nem preferências.
    expect(calls.filter((call) => call.path.includes('notification'))).toEqual([]);
    await expectNoA11yViolations({ container });
  });

  it.each([
    [{ keyState: 'none', listed: 0, declared: 0 }, 'Cadastrar chave Pix', 2],
    [{ keyState: 'active', listed: 0, declared: 0 }, 'Adicionar presente', 1],
  ])(
    'o Dashboard sem escrever presentes: o motivo é o do Ver como, e não o da colaboradora (403(6))',
    async (gifts, name, total) => {
      api({ board: { ...dashboard, gifts } });
      await open();
      const buttons = await screen.findAllByRole('button', { name });
      expect(buttons).toHaveLength(total);
      for (const button of buttons) {
        expect(button).toBeDisabled();
        expect(button).toHaveAccessibleDescription(READ_ONLY);
      }
      expect(screen.queryByText('Só o casal pode cadastrar a chave Pix.')).not.toBeInTheDocument();
    },
  );

  it('o aviso do e-mail de contato trocado aparece como para o outro dono (Conta, A1)', async () => {
    api({
      board: {
        ...dashboard,
        contactEmailChange: {
          email: 'novo@exemplo.com',
          changedAt: '2026-11-12T15:00:00Z',
          until: '2026-11-19T15:00:00Z',
        },
      },
    });
    await open();
    expect(await screen.findByText('O e-\u2060mail de contato do site mudou')).toBeInTheDocument();
    expect(
      screen.getByText(/Agora é novo@exemplo\.com, porque uma pessoa do casal trocou/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver Dados básicos' })).toHaveAttribute(
      'href',
      `${BASE}/site/dados-basicos`,
    );
  });

  it('a chave Pix pendente pela troca do e-mail aparece com a data, como para o outro dono (Conta, A1)', async () => {
    api({
      wedding: (path) =>
        path.endsWith('/pix-key')
          ? json({
              restricted: false,
              current: {
                id: 'pk-0',
                keyType: 'email',
                keyMasked: 'ana***@gmail.com',
                holderName: 'Ana Moreira',
                city: 'Campinas',
                activeFrom: '2026-09-01T14:00:00Z',
              },
              pending: {
                id: 'pk-2',
                kind: 'change',
                status: 'pending_activation',
                cause: 'email_change',
                keyType: 'random',
                keyMasked: 'a1b2…c3d4',
                holderName: 'Marcos Silva',
                city: 'Campinas',
                activeFrom: '2026-12-18T17:00:00Z',
                requestedAt: '2026-12-11T17:00:00Z',
                confirmExpiresAt: null,
                requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: false },
              },
              changeInProgressUntil: null,
              history: [],
              recentAccessChangeUntil: null,
              recentAccessChangeCause: null,
            })
          : json({ summary: {}, total: 0, data: [], nextCursor: null }),
    });
    await open(`${BASE}/presentes/chave-pix`);
    expect(
      await screen.findByText(
        /Um e-\u2060mail de acesso foi trocado há pouco\. Por segurança, a chave nova vale a partir de 18\/12 às 14h\. Até lá, o site usa a chave atual\./,
      ),
    ).toBeInTheDocument();
  });

  it('o Menu do usuário é o do staff, só com Sair, que sai do Kore', async () => {
    const calls = api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(screen.getByRole('button', { name: /Menu do usuário/ }));
    const items = screen.getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Sair']);
    await user.click(items[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(calls).toContainEqual({ method: 'POST', path: '/v1/auth/logout' });
    expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
  });

  it('quem não é da equipe vai ao Sem acesso, mesmo com uma sessão no /me', async () => {
    api({ view: () => me({ role: 'none' }) });
    const { router } = renderRoute({ url: BASE });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/sem-acesso'));
    expect(screen.queryByText(/Você está vendo como/)).not.toBeInTheDocument();
  });

  it.each([null, session({ weddingId: 'outro' })])(
    'sem a sessão deste casamento (%j): o detalhe, sem aviso',
    async (supportSession) => {
      api({ view: () => me({ supportSession }) });
      const { router } = renderRoute({ url: `${BASE}/convidados` });
      await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL));
      expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
    },
  );

  it('quem não é da equipe vai ao Sem acesso', async () => {
    api({ view: () => me({ role: 'none', supportSession: null }) });
    const { router } = renderRoute({ url: BASE });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/sem-acesso'));
  });

  it('sem sessão de login, o Entrar do Backoffice com a volta', async () => {
    mockApi(() => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }));
    const { router } = renderRoute({ url: BASE });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent(BASE)}`);
  });

  it.each(['notificacoes', 'configuracoes/notificacoes', 'nao-existe'])(
    '/%s vai ao Dashboard do casal visto',
    async (path) => {
      api();
      const { router } = await open(`${BASE}/${path}`);
      await waitFor(() => expect(router.state.location.pathname).toBe(BASE));
    },
  );

  it('o bloqueado mostra a faixa dele, e o motivo dos botões segue o do Ver como', async () => {
    api({
      view: () => me({ supportSession: session({ lifecycle: { ...lifecycle, blocked: true } }) }),
    });
    await open();
    expect(screen.getByText(/O site foi bloqueado/)).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Enviar convites' }),
    ).toHaveAccessibleDescription(READ_ONLY);
  });
});

describe('o fim da sessão (RN08; decisão 403(8))', () => {
  it.each([
    ['a resposta', () => json({ status: 'ended' })],
    ['já encerrada', () => apiError({ status: 404, body: { error: 'SUPPORT_SESSION_NOT_FOUND' } })],
  ])('Sair (%s): o aviso e a volta ao detalhe', async (_, end) => {
    const calls = api({ end });
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL));
    expect(calls).toContainEqual({ method: 'POST', path: '/v1/admin/support-sessions/s1/end' });
    expect(screen.getAllByText(ENDED)).toHaveLength(1);
  });

  it('dois toques seguidos no Sair mandam um pedido só (430)', async () => {
    const calls = api({ end: () => json({ status: 'ended' }) });
    const { router } = await open();
    const button = screen.getByRole('button', { name: 'Sair' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL));
    expect(calls.filter((call) => call.path.endsWith('/end'))).toHaveLength(1);
  });

  it('o Sair que falha mantém a tela, com o aviso genérico', async () => {
    api({ end: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(screen.getByRole('button', { name: 'Sair' }));
    expect(await screen.findByText(/Não foi possível continuar/)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(BASE);
  });

  it.each([
    ['idle', 'Sessão de suporte encerrada depois de 30 minutos sem uso.'],
    ['max_duration', 'Sessão de suporte encerrada: o limite é de 2 horas.'],
  ])('o fim automático (%s): o aviso e a volta ao detalhe', async (reason, text) => {
    api({
      wedding: () => apiError({ status: 403, body: { error: 'SUPPORT_SESSION_ENDED', reason } }),
    });
    const { router } = renderRoute({ url: `${BASE}/convidados` });
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL));
    expect(screen.queryByText(ENDED)).not.toBeInTheDocument();
  });

  it('encerrada em outra aba: a leitura recusada relê o /me, avisa e volta', async () => {
    let ended = false;
    api({
      view: () => me(ended ? { supportSession: null } : {}),
      wedding: () => {
        ended = true;
        return apiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });
      },
    });
    const { router } = renderRoute({ url: `${BASE}/convidados` });
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL));
  });
});

describe('as telas em leitura (RN08; decisão 403(6))', () => {
  const reads = (path: string) => {
    if (path.endsWith('/tags')) return json({ limit: 10, data: [] });
    if (path.endsWith('/parties')) {
      return json({
        summary: { guests: 3, namedGuests: 3, parties: 1, confirmed: 0, declined: 0, pending: 3 },
        total: 0,
        data: [],
        nextCursor: null,
      });
    }
    if (path.endsWith('/memberships')) {
      return json({
        members: [
          {
            id: 'm1',
            userId: 'u9',
            name: 'Ana Moreira',
            role: 'owner',
            kind: null,
            since: '2026-08-05T12:00:00Z',
            isMe: false,
          },
        ],
        pendingInvitations: [],
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  };

  it.each([
    ['', 'Editar site'],
    ['site/dados-basicos', 'Pré-visualizar'],
    ['convidados/exportar', /Exportar 3/],
    ['colaboradores', 'Convidar cerimonialista'],
    ['colaboradores', 'Remover'],
    ['cobranca/publicar', 'Pagar e publicar'],
    ['configuracoes/casamento', 'Excluir o casamento'],
  ])('%s: "%s" desabilitado, com o motivo do Ver como', async (path, name) => {
    api({ wedding: reads });
    await open(`${BASE}/${path}`);
    // No Dashboard, o Editar site está no cabeçalho e no cartão Status do site.
    await screen.findAllByRole('button', { name });
    await waitFor(() => {
      for (const button of screen.getAllByRole('button', { name })) {
        expect(button).toBeDisabled();
        expect(button).toHaveAccessibleDescription(READ_ONLY);
      }
    });
    expect(screen.queryByRole('button', { name: /Sair deste casamento/ })).not.toBeInTheDocument();
  });
});

describe('o Painel do grupo e a Cobrança em leitura (RN08)', () => {
  const party = {
    id: 'p1',
    name: 'Família Moreira',
    contactGuestId: null,
    internalNote: null,
    tags: [],
    deliveryStatus: 'not_sent',
    plusOneSlots: 0,
    history: [],
    version: 1,
    link: { url: 'http://localhost:5174/ana-e-marcos/grupo/abc', regeneratedAt: null },
    guests: [],
  };

  it('Ver como este grupo, que cria um link de prévia, fica desabilitado', async () => {
    api({
      wedding: (path) =>
        path.endsWith('/parties/p1')
          ? json(party)
          : apiError({ status: 404, body: { error: 'NOT_FOUND' } }),
    });
    await open(`${BASE}/convidados/grupos/p1`);
    const preview = await screen.findByRole('button', { name: 'Ver como este grupo' });
    expect(preview).toBeDisabled();
    expect(preview).toHaveAccessibleDescription(READ_ONLY);
    // O link deixaria o staff responder pelo grupo: nem o botão nem o endereço (decisão 412).
    const copy = screen.getByRole('button', { name: 'Copiar link' });
    expect(copy).toBeDisabled();
    expect(copy).toHaveAccessibleDescription(READ_ONLY);
    expect(screen.getByRole('button', { name: 'Regenerar link' })).toBeDisabled();
    expect(screen.queryByText(/ana-e-marcos\/grupo/)).not.toBeInTheDocument();
  });

  it('o ⋮ do grupo na lista: o Copiar link desabilitado, com o motivo', async () => {
    const listed = {
      id: 'p1',
      name: 'Família Moreira',
      contact: null,
      firstGuestName: 'Célia Moreira',
      people: 1,
      counts: { confirmed: 0, declined: 0, pending: 1, pendingPlusOnes: 0 },
      deliveryStatus: 'not_sent',
      respondedAt: null,
      respondedBy: null,
      lastResponse: null,
      tags: [],
    };
    const user = userEvent.setup();
    api({
      wedding: (path) => {
        if (path.endsWith('/tags')) return json({ limit: 10, data: [] });
        if (path.endsWith('/parties')) {
          return json({
            summary: {
              guests: 1,
              namedGuests: 1,
              parties: 1,
              confirmed: 0,
              declined: 0,
              pending: 1,
            },
            total: 1,
            data: [listed],
            nextCursor: null,
          });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      },
    });
    await open(`${BASE}/convidados`);
    await user.click(await screen.findByRole('button', { name: 'Ações de Família Moreira' }));
    const item = screen.getByRole('menuitem', { name: 'Copiar link' });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).toHaveAccessibleDescription(READ_ONLY);
  });

  it('no rascunho, o Publicar o site da Cobrança fica desabilitado', async () => {
    api({
      view: () => me({ supportSession: session({ lifecycle: { ...lifecycle, status: 'draft' } }) }),
      wedding: (path) =>
        path.endsWith('/billing')
          ? json({ status: 'draft', publishedAt: null, endDate: null, awaitingPayment: false })
          : apiError({ status: 404, body: { error: 'NOT_FOUND' } }),
    });
    await open(`${BASE}/cobranca`);
    const publish = await screen.findByRole('button', { name: 'Publicar o site' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription(READ_ONLY);
  });
});

describe('o papel e as leituras do Ver como (RN08)', () => {
  it('a cobrança é a da colaboradora: o que é só do dono volta à Cobrança', async () => {
    api();
    const { router } = await open(`${BASE}/cobranca/data-de-saida`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/cobranca`));
    await router.navigate(`${BASE}/cobranca/pix`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`${BASE}/cobranca/publicar`));
  });

  it('Colaboradores não pede o casamento de Meus casamentos, que a API recusa ao staff', async () => {
    const calls = api({
      wedding: (path) =>
        path.endsWith('/memberships')
          ? json({ members: [], pendingInvitations: [] })
          : apiError({ status: 404, body: { error: 'NOT_FOUND' } }),
    });
    await open(`${BASE}/colaboradores`);
    await screen.findByRole('button', { name: 'Convidar cerimonialista' });
    expect(calls.filter((call) => call.path.startsWith('/v1/me/weddings'))).toEqual([]);
  });

  it('as Músicas: o Exportar leva dados para fora e fica fechado, com o motivo', async () => {
    api({
      site: () => ({
        ...siteWith(),
        songQuestion: { enabled: true, text: 'Que música não pode faltar na festa?' },
      }),
      wedding: (path) =>
        path.includes('/song-suggestions')
          ? json({
              items: [
                {
                  guestId: 'g1',
                  song: 'Evidências',
                  guestName: 'Célia Moreira',
                  partyName: 'Família Moreira',
                  suggestedAt: '2026-09-12T23:14:00Z',
                },
              ],
              nextCursor: null,
              total: 1,
            })
          : apiError({ status: 404, body: { error: 'NOT_FOUND' } }),
    });
    await open(`${BASE}/musicas`);
    const exportButton = await screen.findByRole('button', { name: 'Exportar para o DJ' });
    await waitFor(() => expect(exportButton).toBeDisabled());
    expect(exportButton).toHaveAccessibleDescription(READ_ONLY);
  });
});

describe('os Presentes no Ver como o casal (RN08; Chave Pix do casal RN12; 437(9), (10) e 438(4))', () => {
  const admin = () => me({ role: 'admin' });
  const shown = {
    keyType: 'cpf',
    keyMasked: '***.456.789-**',
    holderName: 'Ana Moreira',
    city: 'Campinas',
    activeFrom: '2026-09-01T12:00:00.000Z',
  };
  const history = [
    {
      ...shown,
      id: 'k1',
      requestedAt: '2026-09-01T12:00:00.000Z',
      requestedByName: 'Ana Moreira',
      kind: 'first',
      status: 'active',
      previousKeyMasked: null,
      canceledAt: null,
      cancelReason: null,
    },
  ];
  const keyState = (over: object = {}) => ({
    restricted: false,
    current: shown,
    pending: null,
    changeInProgressUntil: null,
    history,
    recentAccessChangeUntil: null,
    recentAccessChangeCause: null,
    ...over,
  });
  const restricted = keyState({ restricted: true, current: null, history: null });
  const pixKey = (state: object) => (path: string) =>
    path.endsWith('/pix-key') ? json(state) : apiError({ status: 404, body: { error: 'X' } });

  it('o Admin vê a tela das pessoas donas em leitura, com "Só o casal pode trocar a chave Pix."', async () => {
    api({ view: admin, wedding: pixKey(keyState()) });
    const { router } = await open(`${BASE}/presentes/chave-pix`);
    const change = await screen.findByRole('button', { name: 'Trocar chave' });
    for (const button of [change, screen.getByRole('button', { name: /nome ou cidade/i })]) {
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('Só o casal pode trocar a chave Pix.');
    }
    expect(screen.getByText('***.456.789-**')).toBeInTheDocument();
    expect(screen.queryByText(/Peça ao casal/)).not.toBeInTheDocument();
    expect(screen.queryByText(READ_ONLY)).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`${BASE}/presentes/chave-pix`);
  });

  it('o Admin sem chave: o cadastro fechado com "Só o casal pode cadastrar a chave Pix.", sem ir ao Entrar', async () => {
    // A sessão do staff é antiga: no casal, o cadastro pediria o novo login.
    api({ view: admin, wedding: pixKey(keyState({ current: null, history: [] })) });
    const { router } = await open(`${BASE}/presentes/chave-pix`);
    const submit = await screen.findByRole('button', { name: 'Testar o QR' });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription('Só o casal pode cadastrar a chave Pix.');
    expect(router.state.location.pathname).toBe(`${BASE}/presentes/chave-pix`);
  });

  it('o Admin vê o Histórico de trocas', async () => {
    api({ view: admin, wedding: pixKey(keyState()) });
    await open(`${BASE}/presentes/chave-pix/historico`);
    expect(await screen.findByRole('table', { name: 'Histórico de trocas' })).toHaveTextContent(
      '***.456.789-**',
    );
  });

  it.each(['chave-pix', 'chave-pix/historico'])(
    'o suporte em %s: "Só o admin vê a chave Pix.", sem dado nenhum',
    async (path) => {
      api({ wedding: pixKey(restricted) });
      await open(`${BASE}/presentes/${path}`);
      expect(await screen.findByText('Só o admin vê a chave Pix.')).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent('456.789');
    },
  );

  const declared = {
    data: [
      {
        id: 'd1',
        giftId: 'g1',
        partyName: 'Família Rocha',
        createdAt: '2026-09-28T01:30:00Z',
        signerName: 'Carla Rocha',
        amountCents: 20000,
        message: 'Aproveitem muito!',
        giftTitle: 'Jogo de panelas',
      },
    ],
    nextCursor: null,
    giftOptions: [],
  };
  const informed = (path: string) =>
    path.endsWith('/declared-gifts')
      ? json(declared)
      : apiError({ status: 404, body: { error: 'X' } });

  const list = (path: string) => {
    if (path.endsWith('/pix-key')) return json(restricted);
    if (path.endsWith('/gifts')) {
      return json({ limit: 100, count: 1, data: [gift({ id: 'g1', title: 'Jogo de panelas' })] });
    }
    return apiError({ status: 404, body: { error: 'X' } });
  };

  it.each([
    ['presentes', 'Adicionar presente'],
    ['presentes/novo', 'Salvar'],
  ])('%s: "%s" desabilitado, com o motivo do Ver como', async (path, name) => {
    api({ wedding: list });
    await open(`${BASE}/${path}`);
    const button = await screen.findByRole('button', { name });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(READ_ONLY);
  });

  it('Informados, o Admin: como o casal, com o Exportar e o Ocultar fechados', async () => {
    api({ view: admin, wedding: informed });
    const user = userEvent.setup();
    await open(`${BASE}/presentes/informados`);
    const table = await screen.findByRole('table', { name: 'Informados' });
    expect(table).toHaveTextContent('Carla Rocha');
    expect(table).toHaveTextContent('Aproveitem muito!');
    expect(screen.getByRole('switch', { name: 'Ocultos' })).toBeEnabled();
    const exportButton = screen.getByRole('button', { name: /Exportar/ });
    expect(exportButton).toBeDisabled();
    expect(exportButton).toHaveAccessibleDescription(READ_ONLY);
    await user.click(screen.getByRole('button', { name: /Família Rocha/ }));
    expect(screen.getByRole('menuitem', { name: /Ocultar/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('Informados, o suporte: como a colaboradora, sem valor, quem assinou nem Exportar', async () => {
    api({ wedding: informed });
    await open(`${BASE}/presentes/informados`);
    const table = await screen.findByRole('table', { name: 'Informados' });
    expect(table).not.toHaveTextContent('Carla Rocha');
    expect(table).not.toHaveTextContent('R$');
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Ocultos' })).not.toBeInTheDocument();
  });
});
