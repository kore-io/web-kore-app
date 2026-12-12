import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { meFor, profileUnderTest } from '../../../../tests/profile';
import { apiError, mockApi, renderAreaScreen, renderRoute } from '../../../../tests/render-route';
import type { DashboardResponse } from '../../../shared/api/generated/model';

afterEach(() => vi.unstubAllGlobals());

const me = {
  user: { id: 'u1', name: 'Ana Beatriz Moreira', email: 'ana@exemplo.com', platformRole: 'none' },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-05T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'owner',
      weddingName: 'Ana & Marcos',
      eventDate: '2027-11-14',
      city: 'Campinas',
      state: 'SP',
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
};

const today = (hour: number, minute: number) => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

function dashboard(overrides: Partial<DashboardResponse> = {}): DashboardResponse {
  return {
    role: 'owner',
    stats: {
      guestsTotal: 142,
      confirmed: 96,
      declined: 18,
      pending: 28,
      adultsConfirmed: 82,
      childrenConfirmed: 11,
      babiesConfirmed: 3,
      partiesPending: 10,
      rsvpPercent: 80,
      partiesTotal: 58,
    },
    delivery: { notSent: 6, sent: 5, viewed: 4, responded: 43 },
    reminderQueue: { parties: 15, guests: 28, notReminded: 15 },
    site: {
      slug: 'ana-e-marcos',
      publishedAt: '2026-09-01T12:00:00Z',
      endDate: '2028-02-14',
      status: 'published',
    },
    rsvpDeadline: null,
    contactEmailChange: null,
    eventDate: null,
    daysUntilEvent: null,
    checklist: [
      { key: 'guests', done: true, progress: null },
      { key: 'appearance', done: true, progress: null },
      { key: 'publish', done: true, progress: null },
      { key: 'invites', done: false, progress: { done: 52, total: 58 } },
      { key: 'reminders', done: false, progress: { done: 0, total: 15 } },
    ],
    gifts: { keyState: 'active', listed: 0, declared: 0 },
    recentActivity: [
      {
        id: 'n1',
        source: 'notification',
        count: 1,
        readAt: null,
        at: today(20, 14),
        groups: [
          {
            at: today(20, 14),
            partyId: 'p1',
            name: 'Família Moreira',
            confirmed: 3,
            declined: 1,
          },
        ],
      },
    ],
    ...overrides,
  };
}

type Call = { method: string; path: string };

function mockDashboard({
  data = dashboard(),
  lifecycle,
}: {
  data?: DashboardResponse | null;
  /** O lifecycle do /me (o selo e o texto do cartão Status; E8). */
  lifecycle?: Record<string, unknown>;
} = {}) {
  const calls: Call[] = [];
  const meWith = lifecycle
    ? {
        ...me,
        memberships: me.memberships.map((membership) => ({
          ...membership,
          eventDate: '2026-11-14',
          timezone: 'America/Sao_Paulo',
          lifecycle: {
            status: 'published',
            endDate: '2027-02-14',
            graceUntil: null,
            expiredAt: null,
            paidThrough: '2027-02-14',
            deletionScheduledFor: null,
            blocked: false,
            ...lifecycle,
          },
        })),
      }
    : me;
  mockApi(({ method, path }) => {
    if (path === '/v1/me') return Response.json(meFor(meWith));
    if (path === '/v1/weddings/w1/dashboard') {
      return data ? Response.json(data) : apiError({ status: 500, body: { error: 'INTERNAL' } });
    }
    calls.push({ method, path });
    if (path.startsWith('/v1/me/notifications/') && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

const card = (title: string) =>
  screen.getByRole('heading', { name: title, level: 2 }).closest('section') as HTMLElement;

describe('Dashboard do casal (RN01 a RN08)', () => {
  it('a saudação, os números do casamento e os cartões da F5 e da F7, sem os das fases futuras', async () => {
    mockDashboard();
    renderRoute({ url: '/app' });
    expect(await screen.findByRole('heading', { name: 'Olá, Ana', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('142')).toBeInTheDocument();
    expect(
      screen.getByText('em 58 grupos · 96 confirmados, 18 recusados e 28 pendentes'),
    ).toBeInTheDocument();
    expect(screen.getByText('82 adultos, 11 crianças e 3 bebês confirmados')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('114 de 142 responderam · sem prazo')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByText(/Recados|Cadastrar chave Pix/)).toBeNull();
    // Os cartões levam às telas deles.
    expect(screen.getByRole('link', { name: /^Convidados142/ })).toHaveAttribute(
      'href',
      '/app/convidados',
    );
    expect(screen.getByRole('link', { name: /^Buffet96/ })).toHaveAttribute(
      'href',
      '/app/convidados?resposta=confirmados',
    );
    expect(screen.getByRole('link', { name: /^Taxa de resposta80%/ })).toHaveAttribute(
      'href',
      '/app/envios/prazo',
    );
  });

  it('a contagem com prazo e data, e o Dashboard marcado na Sidebar', async () => {
    // O relógio fixo em 2026: o ano aparece porque o casamento e o prazo são de outro ano.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-12T15:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockDashboard({
      data: dashboard({
        daysUntilEvent: 1,
        eventDate: '2027-11-14',
        rsvpDeadline: '2027-10-15',
      }),
    });
    renderRoute({ url: '/app' });
    expect(
      await screen.findByText('Falta 1 dia para o casamento · dom., 14 de nov. de 2027'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('114 de 142 responderam · prazo: 15 de out. de 2027'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
  });

  it('Envios: os 4 status, cada um abre Enviar convites com o filtro (RN02)', async () => {
    const user = userEvent.setup();
    mockDashboard();
    const { router } = renderRoute({ url: '/app' });
    await screen.findByText('142');
    const rows = within(card('Envios'))
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(rows).toEqual([
      'Não enviado6 grupos',
      'Enviado5 grupos',
      'Visualizado4 grupos',
      'Respondido43 grupos',
    ]);
    await user.click(within(card('Envios')).getByRole('link', { name: /^Visualizado/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/envios/convites'));
    expect(router.state.location.search).toBe('?envio=visualizado');
  });

  it('o Status do site publicado: o selo, o endereço, "No ar até" e Editar site', async () => {
    // O relógio fixo em 2026: o ano do "No ar até" (2028) aparece por ser de outro ano.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-12T15:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockDashboard();
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const site = card('Status do site');
    expect(within(site).getByText('Publicado')).toBeInTheDocument();
    expect(within(site).getByText('kore.com.br/ana-e-marcos')).toBeInTheDocument();
    expect(within(site).getByText('No ar até seg., 14 de fev. de 2028.')).toBeInTheDocument();
    expect(within(site).getByRole('button', { name: 'Editar site' })).toBeInTheDocument();
  });

  it('o Checklist com o andamento dos envios e do lembrete (RN03)', async () => {
    mockDashboard();
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const items = within(card('Checklist')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Cadastrar os convidados feito',
      'Escolher a aparência feito',
      'Publicar o site feito',
      'Enviar os convites (52 de 58 grupos)',
      'Lembrar os pendentes (15 grupos)',
    ]);
    expect(items[0]).toHaveAttribute('data-state', 'done');
    // O "feito" é só para o leitor de tela (decisão 239(B2)).
    expect(within(items[0] as HTMLElement).getByRole('link')).toHaveAccessibleName(
      'Cadastrar os convidados feito',
    );
    expect(within(items[3] as HTMLElement).getByRole('link')).toHaveAccessibleName(
      'Enviar os convites (52 de 58 grupos)',
    );
    expect(items[3]).toHaveAttribute('data-state', 'next');
    expect(within(items[4] as HTMLElement).getByRole('link')).toHaveAttribute(
      'href',
      '/app/envios/lembrete',
    );
  });

  it('o Checklist com "Cadastrar a chave Pix", que leva à Chave Pix (RN03)', async () => {
    mockDashboard({
      data: dashboard({
        checklist: [
          { key: 'appearance', done: true, progress: null },
          { key: 'pixKey', done: false, progress: null },
        ],
      }),
    });
    renderRoute({ url: '/app' });
    await screen.findByRole('heading', { name: 'Checklist' });
    expect(
      within(card('Checklist')).getByRole('link', { name: 'Cadastrar a chave Pix' }),
    ).toHaveAttribute('href', '/app/presentes/chave-pix');
  });

  it('a taxa de resposta sai inteira, sem as casas da API (decisão 258)', async () => {
    mockDashboard({
      data: dashboard({ stats: { ...dashboard().stats, rsvpPercent: 66.67 } }),
    });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.queryByText(/66[.,]67/)).toBeNull();
  });

  it('antes de publicar: Enviar convites desabilitado com o motivo, Envios com a frase, o Montar é grátis e o Publicar (RN03, RN05; Publicar e pagar RN13; 243(c))', async () => {
    mockDashboard({
      data: dashboard({
        site: { slug: 'ana-e-marcos', publishedAt: null, endDate: null, status: 'draft' },
        stats: { ...dashboard().stats, confirmed: 0, declined: 0, rsvpPercent: 0 },
        checklist: [
          { key: 'guests', done: true, progress: null },
          { key: 'appearance', done: true, progress: null },
          { key: 'publish', done: false, progress: null },
          { key: 'invites', done: false, progress: { done: 0, total: 58 } },
        ],
      }),
    });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const send = screen.getByRole('button', { name: 'Enviar convites' });
    expect(send).toBeDisabled();
    expect(send).toHaveAccessibleDescription('Publiquem o site para começar os envios.');
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('0 de 142 responderam · sem prazo')).toBeInTheDocument();
    expect(
      within(card('Envios')).getByText('Os envios começam depois de publicar o site.'),
    ).toBeInTheDocument();
    // Antes de publicar, os números ficam, sem levar aos envios.
    expect(within(card('Envios')).queryAllByRole('link')).toHaveLength(0);
    expect(within(card('Envios')).getByText('6 grupos')).toBeInTheDocument();
    expect(within(card('Status do site')).getByText('Rascunho')).toBeInTheDocument();
    // A5 do Penpot: a linha do preço e o Publicar no lugar do Editar site (decisão 243(c)).
    expect(
      within(card('Status do site')).getByText(
        'Montar é grátis. Vocês só pagam quando publicarem.',
      ),
    ).toBeInTheDocument();
    expect(within(card('Status do site')).getByRole('button', { name: 'Publicar' })).toBeEnabled();
    expect(
      within(card('Status do site')).queryByRole('button', { name: 'Editar site' }),
    ).toBeNull();
    expect(
      within(card('Checklist')).getByRole('link', { name: 'Publicar o site' }),
    ).toHaveAttribute('href', '/app/cobranca/publicar');
    expect(within(card('Checklist')).queryByText(/Lembrar os pendentes/)).toBeNull();
    expect(within(card('Checklist')).getByText('Publicar o site').closest('li')).toHaveAttribute(
      'data-state',
      'next',
    );
  });

  it('a Atividade recente: o texto, a data e abrir leva ao grupo e marca como lida (RN04)', async () => {
    const user = userEvent.setup();
    const calls = mockDashboard();
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const activity = card('Atividade recente');
    const item = within(activity).getByRole('link', {
      name: /Família Moreira respondeu o convite/,
    });
    expect(item).toHaveTextContent('hoje às 20h14');
    expect(item).toHaveAttribute('href', '/app/convidados/grupos/p1');
    await user.click(item);
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'POST', path: '/v1/me/notifications/n1/read' }),
    );
  });

  it('a Atividade recente sem os avisos de cobrança (o payload deles vira o groups), que entram na F3', async () => {
    mockDashboard({
      data: dashboard({
        recentActivity: [
          {
            id: 'nb',
            source: 'notification',
            count: 1,
            readAt: null,
            at: today(21, 0),
            // Como a API manda: o payload do billing no lugar dos grupos.
            groups: [
              { kind: 'payment_confirmed', at: today(21, 0) },
            ] as unknown as DashboardResponse['recentActivity'][number]['groups'],
          },
          ...dashboard().recentActivity,
        ],
      }),
    });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const links = within(card('Atividade recente')).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Família Moreira respondeu o convite');
    expect(screen.queryByText(/^ respondeu o convite/)).toBeNull();
    expect(
      within(card('Atividade recente'))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).not.toContain('/app/convidados/grupos/undefined');
  });

  it('a Atividade agrupada leva à lista na ordem de Respondido em (RN04; decisão 246)', async () => {
    const group = (partyId: string, name: string) => ({
      at: today(20, 14),
      partyId,
      name,
      confirmed: 1,
      declined: 0,
    });
    mockDashboard({
      data: dashboard({
        recentActivity: [
          {
            id: 'n2',
            source: 'notification',
            count: 2,
            readAt: null,
            at: today(20, 14),
            groups: [group('p1', 'Família Moreira'), group('p2', 'Família Duarte')],
          },
        ],
      }),
    });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    expect(
      within(card('Atividade recente')).getByRole('link', { name: /2 grupos responderam/ }),
    ).toHaveAttribute('href', '/app/convidados?ordem=respondido');
  });

  it('a Atividade recente vazia', async () => {
    mockDashboard({ data: dashboard({ recentActivity: [] }) });
    renderRoute({ url: '/app' });
    expect(
      await screen.findByText(
        'Ainda não há respostas. Elas aparecem aqui conforme os grupos respondem.',
      ),
    ).toBeInTheDocument();
  });

  describe('o e-mail de contato trocado pela outra pessoa do casal (Conta RN05)', () => {
    const changed = {
      email: 'novo@exemplo.com',
      changedAt: '2026-11-12T15:00:00Z',
      until: '2026-11-19T15:00:00Z',
    };

    it('o casal: o aviso com o e-mail, a data em que some e o atalho, sem role alert', async () => {
      const user = userEvent.setup();
      mockDashboard({ data: dashboard({ contactEmailChange: changed }) });
      const { router } = renderRoute({ url: '/app' });
      const notice = (await screen.findByText('O e-\u2060mail de contato do site mudou')).closest(
        '.kore-alert',
      ) as HTMLElement;
      expect(notice).not.toHaveAttribute('role', 'alert');
      expect(
        within(notice).getByText(
          /Agora é novo@exemplo\.com, porque a outra pessoa do casal trocou o e-\u2060mail de acesso\. Se não combinaram isso, confiram em Site › Editor › Dados básicos\. Este aviso some em 19 de nov\./,
        ),
      ).toBeInTheDocument();
      await user.click(within(notice).getByRole('link', { name: 'Ver Dados básicos' }));
      expect(router.state.location.pathname).toBe('/app/site/dados-basicos');
    });

    it('sem contactEmailChange, sem aviso', async () => {
      mockDashboard();
      renderRoute({ url: '/app' });
      await screen.findByText('142');
      expect(screen.queryByText('O e-\u2060mail de contato do site mudou')).toBeNull();
    });

    it('a cerimonialista (Ver como o casal): o texto de uma pessoa do casal', async () => {
      profileUnderTest.current = 'planner';
      mockDashboard({ data: dashboard({ contactEmailChange: changed }) });
      renderAreaScreen({ url: '/app' });
      expect(
        await screen.findByText(
          /Agora é novo@exemplo\.com, porque uma pessoa do casal trocou o e-\u2060mail de acesso\. Este aviso some em 19 de nov\./,
        ),
      ).toBeInTheDocument();
    });
  });

  it('a colaboradora: a faixa e o motivo no singular (RN01, RN05)', async () => {
    profileUnderTest.current = 'planner';
    mockDashboard({
      data: dashboard({
        role: 'collaborator',
        site: { slug: 'ana-e-marcos', publishedAt: null, endDate: null, status: 'draft' },
      }),
    });
    renderAreaScreen({ url: '/app' });
    expect(await screen.findByText('Você colabora neste casamento.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar convites' })).toHaveAccessibleDescription(
      'Os envios começam depois que o casal publicar o site.',
    );
  });

  it('a colaboradora antes de publicar: o Montar é grátis na versão dela e o Publicar (Publicar e pagar RN13; 323)', async () => {
    const user = userEvent.setup();
    profileUnderTest.current = 'planner';
    mockDashboard({
      data: dashboard({
        role: 'collaborator',
        site: { slug: 'ana-e-marcos', publishedAt: null, endDate: null, status: 'draft' },
      }),
    });
    const { router } = renderAreaScreen({ url: '/app' });
    await screen.findByText('Você colabora neste casamento.');
    expect(
      within(card('Status do site')).getByText('Montar é grátis. O casal só paga quando publicar.'),
    ).toBeInTheDocument();
    await user.click(within(card('Status do site')).getByRole('button', { name: 'Publicar' }));
    // A tela de publicar mostra a ela o motivo (decisão 323).
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/cobranca\/publicar$/));
  });

  it('publicado: sem o Montar é grátis, com o Editar site', async () => {
    mockDashboard({ data: dashboard() });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    expect(screen.queryByText(/^Montar é grátis/)).toBeNull();
    expect(within(card('Status do site')).queryByRole('button', { name: 'Publicar' })).toBeNull();
    expect(
      within(card('Status do site')).getByRole('button', { name: 'Editar site' }),
    ).toBeEnabled();
  });

  it('a colaboradora com o casamento aguardando o casal: o aviso no Status do site (Colaboradora RN04)', async () => {
    profileUnderTest.current = 'planner';
    mockDashboard({
      data: dashboard({
        role: 'collaborator',
        site: { slug: 'ana-e-marcos', publishedAt: null, endDate: null, status: 'awaiting_couple' },
        checklist: [
          { key: 'guests', done: true, progress: null },
          { key: 'publish', done: false, progress: null },
        ],
      }),
    });
    renderAreaScreen({ url: '/app' });
    await screen.findByText('Você colabora neste casamento.');
    expect(
      within(card('Status do site')).getByText('O casal ainda não aceitou o convite.'),
    ).toBeInTheDocument();
    // Decisão 325: o Publicar desabilitado com o motivo, no cartão e no Checklist.
    const publish = within(card('Status do site')).getByRole('button', { name: 'Publicar' });
    expect(publish).toBeDisabled();
    expect(publish).toHaveAccessibleDescription('O casal ainda não aceitou o convite.');
    const checklist = card('Checklist');
    expect(within(checklist).queryByRole('link', { name: /Publicar o site/ })).toBeNull();
    const item = within(checklist).getByText('Publicar o site').closest('li') as HTMLElement;
    expect(within(item).getByText('O casal ainda não aceitou o convite.')).toBeInTheDocument();
  });

  it('o site em rascunho: sem o aviso do casal (Colaboradora RN04)', async () => {
    profileUnderTest.current = 'planner';
    mockDashboard({
      data: dashboard({
        role: 'collaborator',
        site: { slug: 'ana-e-marcos', publishedAt: null, endDate: null, status: 'draft' },
      }),
    });
    renderAreaScreen({ url: '/app' });
    await screen.findByText('Você colabora neste casamento.');
    expect(screen.queryByText('O casal ainda não aceitou o convite.')).toBeNull();
  });

  it('sem convidados: o vazio com Adicionar convidados; o Status e o Checklist continuam (RN06)', async () => {
    const user = userEvent.setup();
    mockDashboard({
      data: dashboard({
        stats: { ...dashboard().stats, guestsTotal: 0, partiesTotal: 0 },
        delivery: { notSent: 0, sent: 0, viewed: 0, responded: 0 },
      }),
    });
    const { router } = renderRoute({ url: '/app' });
    expect(
      await screen.findByRole('heading', { name: 'Vocês ainda não cadastraram convidados.' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Buffet')).toBeNull();
    expect(card('Status do site')).toBeInTheDocument();
    expect(card('Checklist')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Adicionar convidados' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/convidados/novo'));
  });

  it('sem grupos, "Enviar os convites" sem a contagem "(0 de 0 grupos)"', async () => {
    mockDashboard({
      data: dashboard({
        stats: { ...dashboard().stats, guestsTotal: 0, partiesTotal: 0 },
        checklist: [
          { key: 'guests', done: false, progress: null },
          { key: 'invites', done: false, progress: { done: 0, total: 0 } },
        ],
      }),
    });
    renderRoute({ url: '/app' });
    await screen.findByRole('heading', { name: 'Vocês ainda não cadastraram convidados.' });
    expect(
      within(card('Checklist'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Cadastrar os convidados', 'Enviar os convites']);
  });

  it('sem convidados, a colaboradora lê o vazio dela (RN06)', async () => {
    profileUnderTest.current = 'planner';
    mockDashboard({
      data: dashboard({
        role: 'collaborator',
        stats: { ...dashboard().stats, guestsTotal: 0, partiesTotal: 0 },
        delivery: { notSent: 0, sent: 0, viewed: 0, responded: 0 },
      }),
    });
    renderAreaScreen({ url: '/app' });
    expect(
      await screen.findByRole('heading', { name: 'Este casamento ainda não tem convidados.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar convidados' })).toBeInTheDocument();
  });

  it('se o Dashboard não carrega, o aviso com o Tentar de novo', async () => {
    mockDashboard({ data: null });
    renderRoute({ url: '/app' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('é acessível', async () => {
    mockDashboard();
    const { container } = renderRoute({ url: '/app' });
    await screen.findByText('142');
    await expectNoA11yViolations({ container });
  });

  describe('o casamento bloqueado (Bloqueado RN04; 329(4))', () => {
    const LOCKED = 'Indisponível enquanto o site está bloqueado.';

    it('o Enviar convites desabilitado com o motivo do bloqueio, à frente dos outros', async () => {
      mockDashboard({ lifecycle: { blocked: true } });
      renderRoute({ url: '/app' });
      await screen.findByText('142');
      const send = screen.getByRole('button', { name: 'Enviar convites' });
      expect(send).toBeDisabled();
      expect(send).toHaveAccessibleDescription(LOCKED);
      // Editar site continua: o Editor é leitura (RN03).
      for (const edit of screen.getAllByRole('button', { name: 'Editar site' })) {
        expect(edit).toBeEnabled();
      }
    });

    it('o cartão Status: o selo de antes, sem o texto nem a ação do expirado', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
      mockDashboard({
        data: dashboard({ site: { ...dashboard().site, status: 'expired' } }),
        lifecycle: { status: 'expired', expiredAt: '2027-02-22', blocked: true },
      });
      renderRoute({ url: '/app' });
      await screen.findByText('142');
      const status = card('Status do site');
      expect(within(status).getByText('Expirado')).toBeInTheDocument();
      expect(within(status).queryByText(/^O site está fora do ar/)).toBeNull();
      expect(within(status).queryByRole('button', { name: 'Renovar' })).toBeNull();
      vi.useRealTimers();
    });

    it('no rascunho, o Publicar desabilitado com o motivo do bloqueio', async () => {
      mockDashboard({
        data: dashboard({ site: { ...dashboard().site, status: 'draft' } }),
        lifecycle: { status: 'draft', blocked: true },
      });
      renderRoute({ url: '/app' });
      await screen.findByText('142');
      const publish = within(card('Status do site')).getByRole('button', { name: 'Publicar' });
      expect(publish).toBeDisabled();
      expect(publish).toHaveAccessibleDescription(LOCKED);
    });

    it('sem grupos, o Adicionar convidados desabilitado com o motivo', async () => {
      mockDashboard({
        data: dashboard({ stats: { ...dashboard().stats, partiesTotal: 0 } }),
        lifecycle: { blocked: true },
      });
      renderRoute({ url: '/app' });
      const add = await screen.findByRole('button', { name: 'Adicionar convidados' });
      expect(add).toBeDisabled();
      expect(add).toHaveAccessibleDescription(LOCKED);
    });
  });

  it('a exclusão agendada: o selo de antes, sem o "No ar até" (o site está fora do ar; Retenção RN05)', async () => {
    mockDashboard({ lifecycle: { deletionScheduledFor: '2027-02-25' } });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    const status = card('Status do site');
    expect(within(status).getByText('Publicado')).toBeInTheDocument();
    expect(within(status).queryByText(/^No ar até/)).toBeNull();
  });

  describe('o cartão Status pelo ciclo de vida (Penpot 03, A5; Data de saída RN06; E8)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('carência: o selo "Vence em 4 dias" e o texto da faixa, no lugar do "No ar até"', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-02-18T15:00:00Z'));
      mockDashboard({ lifecycle: { status: 'grace', graceUntil: '2027-02-21' } });
      renderRoute({ url: '/app' });
      await screen.findByRole('heading', { name: 'Status do site', level: 2 });
      expect(
        await within(card('Status do site')).findByText('Vence em 4 dias'),
      ).toBeInTheDocument();
      expect(
        within(card('Status do site')).getByText(
          'A data de saída do ar passou. O site fica no ar só até 21 de fev. Adiem a data para mantê-lo.',
        ),
      ).toBeInTheDocument();
      expect(within(card('Status do site')).queryByText(/^No ar até/)).toBeNull();
    });

    it.each(['grace', 'post_event'] as const)(
      '%s: o Enviar convites desabilitado com o motivo do pós-evento, sem o "Publiquem o site" (332; 337(1); 338)',
      async (status) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2027-02-18T15:00:00Z'));
        mockDashboard({
          data: dashboard({ site: { ...dashboard().site, status } }),
          lifecycle: { status, graceUntil: status === 'grace' ? '2027-02-21' : null },
        });
        renderRoute({ url: '/app' });
        await screen.findByText('142');
        const send = screen.getByRole('button', { name: 'Enviar convites' });
        expect(send).toBeDisabled();
        expect(send).toHaveAccessibleDescription(
          'O casamento já aconteceu. Não dá mais para enviar convites, save the date nem lembretes.',
        );
        expect(screen.queryByText('Publiquem o site para começar os envios.')).toBeNull();
        // O cartão Envios segue levando aos Envios, só leitura.
        expect(within(card('Envios')).getAllByRole('link').length).toBeGreaterThan(0);
      },
    );

    it('expirado: o Enviar convites desabilitado com o texto da RN07, e o cartão Envios sem a legenda de publicar (331(3))', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
      mockDashboard({
        data: dashboard({ site: { ...dashboard().site, status: 'expired' } }),
        lifecycle: { status: 'expired', expiredAt: '2027-02-22' },
      });
      renderRoute({ url: '/app' });
      await screen.findByText('142');
      const send = screen.getByRole('button', { name: 'Enviar convites' });
      expect(send).toBeDisabled();
      expect(send).toHaveAccessibleDescription(
        'O site está fora do ar. Renovem o site para enviar.',
      );
      expect(
        within(card('Envios')).queryByText('Os envios começam depois de publicar o site.'),
      ).toBeNull();
      expect(within(card('Envios')).queryAllByRole('link')).toHaveLength(0);
    });

    it('a colaboradora no expirado: o texto dela, sem botão de renovar (RN06)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
      profileUnderTest.current = 'planner';
      mockDashboard({
        data: dashboard({ role: 'collaborator' }),
        lifecycle: { status: 'expired', expiredAt: '2027-02-22' },
      });
      renderAreaScreen({ url: '/app' });
      await screen.findByText('Você colabora neste casamento.');
      expect(
        await within(card('Status do site')).findByText(
          'O site está fora do ar desde 22 de fev. Peça ao casal para renovar.',
        ),
      ).toBeInTheDocument();
      expect(within(card('Status do site')).getByText('Expirado')).toBeInTheDocument();
      expect(within(card('Status do site')).queryByRole('button', { name: /Renovar/ })).toBeNull();
    });

    it('caso B: o Voltar ao ar no cartão e o motivo da Pena no Enviar convites (E10; 333(2); pena-331)', async () => {
      const user = userEvent.setup();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-01T15:00:00Z'));
      mockDashboard({
        data: dashboard({ site: { ...dashboard().site, status: 'expired' } }),
        lifecycle: { status: 'expired', expiredAt: '2026-11-28', paidThrough: '2027-02-14' },
      });
      const { router } = renderRoute({ url: '/app' });
      await screen.findByText('142');
      expect(screen.getByRole('button', { name: 'Enviar convites' })).toHaveAccessibleDescription(
        'O site está fora do ar. Voltem o site ao ar, sem custo, para enviar.',
      );
      await user.click(
        within(card('Status do site')).getByRole('button', { name: 'Voltar ao ar' }),
      );
      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/app/cobranca/data-de-saida'),
      );
    });

    it('sem renovação: o Exportar os convidados do casal no cartão (314(1))', async () => {
      const user = userEvent.setup();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-11-25T15:00:00Z'));
      mockDashboard({ lifecycle: { status: 'expired', expiredAt: '2027-11-22' } });
      const { router } = renderRoute({ url: '/app' });
      await screen.findByRole('heading', { name: 'Status do site', level: 2 });
      await user.click(
        await within(card('Status do site')).findByRole('button', {
          name: 'Exportar os convidados',
        }),
      );
      await waitFor(() => expect(router.state.location.pathname).toBe('/app/convidados/exportar'));
    });
  });
});

describe('Dashboard › Presentes (Presentes informados RN12; Dashboard RN05; decisão 396(7))', () => {
  afterEach(() => {
    profileUnderTest.current = 'couple';
  });

  type Gifts = DashboardResponse['gifts'];
  const gifts = (over: Partial<Gifts>): Gifts => ({
    keyState: 'active',
    listed: 2,
    declared: 23,
    ...over,
  });
  const quickAction = () =>
    screen
      .queryAllByRole('button', { name: 'Cadastrar chave Pix' })
      .filter((button) => !button.closest('section'));

  async function open(over: Partial<Gifts>, lifecycle?: Record<string, unknown>) {
    const planner = profileUnderTest.current === 'planner';
    mockDashboard({
      data: dashboard({ gifts: gifts(over), role: planner ? 'collaborator' : 'owner' }),
      ...(lifecycle && { lifecycle }),
    });
    const view = planner ? renderAreaScreen({ url: '/app' }) : renderRoute({ url: '/app' });
    await screen.findByRole('heading', { name: 'Presentes', level: 2 });
    return view;
  }

  it.each([
    [2, 23, '2 presentes na lista', '23 presentes informados'],
    [1, 1, '1 presente na lista', '1 presente informado'],
    [3, 0, '3 presentes na lista', 'Nenhum presente informado ainda.'],
    [0, 2, '0 presentes na lista', '2 presentes informados'],
  ])(
    '%i na lista e %i informados: os números, sem R$, e o cartão leva a Presentes',
    async (listed, declared, first, second) => {
      const { container } = await open({ listed, declared });
      const link = card('Presentes').closest('a') as HTMLElement;
      expect(link).toHaveAttribute('href', '/app/presentes');
      expect(within(link).getByText(first)).toBeInTheDocument();
      expect(within(link).getByText(second)).toBeInTheDocument();
      expect(link).not.toHaveTextContent('R$');
      expect(quickAction()).toHaveLength(0);
      await expectNoA11yViolations({ container });
    },
  );

  it('sem chave: o cartão e a ação rápida levam ao cadastro', async () => {
    const user = userEvent.setup();
    const { router, container } = await open({ keyState: 'none' });
    const section = card('Presentes');
    expect(section).toHaveTextContent('Cadastrem a chave Pix para o site mostrar os presentes.');
    expect(within(section).getByRole('link', { name: 'Presentes' })).toHaveAttribute(
      'href',
      '/app/presentes',
    );
    expect(within(section).getByRole('button', { name: 'Cadastrar chave Pix' })).toBeEnabled();
    await expectNoA11yViolations({ container });
    await user.click(quickAction()[0] as HTMLElement);
    expect(router.state.location.pathname).toBe('/app/presentes/chave-pix');
  });

  it('sem chave, o botão do cartão leva à Chave Pix', async () => {
    const user = userEvent.setup();
    const { router } = await open({ keyState: 'none' });
    await user.click(
      within(card('Presentes')).getByRole('button', { name: 'Cadastrar chave Pix' }),
    );
    expect(router.state.location.pathname).toBe('/app/presentes/chave-pix');
  });

  it('sem chave, a cerimonialista vê os dois botões desabilitados com o motivo', async () => {
    profileUnderTest.current = 'planner';
    await open({ keyState: 'none' });
    expect(card('Presentes')).toHaveTextContent('Sem a chave Pix, o site não mostra os presentes.');
    const buttons = screen.getAllByRole('button', { name: 'Cadastrar chave Pix' });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toBeDisabled();
      expect(button).toHaveAccessibleDescription('Só o casal pode cadastrar a chave Pix.');
    }
  });

  it('a primeira chave esperando o link: Ver a chave Pix, sem a ação rápida', async () => {
    const user = userEvent.setup();
    const { router } = await open({ keyState: 'awaiting_confirmation' });
    // O "e-mail" leva o WORD JOINER depois do hífen (decisão 161).
    expect(card('Presentes')).toHaveTextContent(/Confirmem a chave Pix pelo e-.?mail\./u);
    expect(quickAction()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Ver a chave Pix' }));
    expect(router.state.location.pathname).toBe('/app/presentes/chave-pix');
  });

  it('esperando o link, a cerimonialista só lê', async () => {
    profileUnderTest.current = 'planner';
    await open({ keyState: 'awaiting_confirmation' });
    expect(card('Presentes')).toHaveTextContent('A chave Pix ainda espera confirmação.');
    expect(within(card('Presentes')).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['couple', 'Vocês ainda não adicionaram presentes.'],
    ['planner', 'Este casamento ainda não tem presentes.'],
  ] as const)('sem presentes (%s): o texto e o Adicionar presente', async (profile, text) => {
    profileUnderTest.current = profile;
    const user = userEvent.setup();
    const { router } = await open({ listed: 0, declared: 0 });
    expect(card('Presentes')).toHaveTextContent(text);
    await user.click(screen.getByRole('button', { name: 'Adicionar presente' }));
    expect(router.state.location.pathname).toMatch(/\/presentes\/novo$/);
  });

  it.each([
    ['bloqueado', { blocked: true }],
    ['com a exclusão agendada', { deletionScheduledFor: '2027-02-25' }],
  ])(
    '%s: os botões travados apontam para o motivo do topo, que o cartão não repete (434(4))',
    async (_, lifecycle) => {
      for (const [over, name] of [
        [{ keyState: 'none' }, 'Cadastrar chave Pix'],
        [{ listed: 0, declared: 0 }, 'Adicionar presente'],
      ] as const) {
        const { unmount } = await open(over, lifecycle);
        const top = document.getElementById('kore-dashboard-closed') as HTMLElement;
        const reason = top.textContent as string;
        const button = within(card('Presentes')).getByRole('button', { name });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute('aria-describedby', top.id);
        expect(within(card('Presentes')).queryByText(reason)).not.toBeInTheDocument();
        expect(screen.getAllByText(reason)).toHaveLength(1);
        if (name === 'Cadastrar chave Pix') {
          expect(quickAction()[0]).toBeDisabled();
          expect(quickAction()[0]).toHaveAttribute('aria-describedby', top.id);
        }
        unmount();
      }
    },
  );

  it('bloqueado, esperando o link: o Ver a chave Pix segue ligado, por ser leitura (434(3))', async () => {
    await open({ keyState: 'awaiting_confirmation' }, { blocked: true });
    expect(screen.getByRole('button', { name: 'Ver a chave Pix' })).toBeEnabled();
  });
});

describe('Dashboard › o agradecimento do site (Agradecimento RN08; 484(12))', () => {
  const TITLE = 'O agradecimento do site';
  const DEFAULT_TEXT =
    'Foi muito especial ter você por perto neste momento. Cada abraço, cada mensagem e cada presença vão ficar na nossa memória.';

  function mockThankYou({
    status = 'post_event',
    thankYouMessage = null,
    blocked = false,
    contactEmailChange = null,
  }: {
    status?: string;
    thankYouMessage?: string | null;
    blocked?: boolean;
    contactEmailChange?: DashboardResponse['contactEmailChange'];
  } = {}) {
    const calls: string[] = [];
    const data = dashboard({ contactEmailChange });
    mockApi(({ path }) => {
      calls.push(path);
      if (path === '/v1/me') {
        const memberships = me.memberships.map((membership) => ({
          ...membership,
          timezone: 'America/Sao_Paulo',
          lifecycle: {
            status,
            endDate: '2028-02-14',
            graceUntil: null,
            expiredAt: null,
            paidThrough: '2028-02-14',
            deletionScheduledFor: null,
            blocked,
          },
        }));
        return Response.json(meFor({ ...me, memberships }));
      }
      if (path === '/v1/weddings/w1/dashboard') {
        return Response.json({ ...data, site: { ...data.site, status } });
      }
      if (path === '/v1/weddings/w1/site') return Response.json({ thankYouMessage, sections: [] });
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    return calls;
  }

  it('no pós-evento com o texto do Kore: o cartão mostra o texto no ar e leva ao Editor', async () => {
    const user = userEvent.setup();
    mockThankYou();
    const { router, container } = renderRoute({ url: '/app' });
    const heading = await screen.findByRole('heading', { name: TITLE, level: 2 });
    const section = heading.closest('section') as HTMLElement;
    expect(
      within(section).getByText(
        'Depois da festa, o site mostra este texto. Querem escrever com as palavras de vocês?',
      ),
    ).toBeInTheDocument();
    expect(within(section).getByText(DEFAULT_TEXT)).toBeInTheDocument();
    await expectNoA11yViolations({ container });
    await user.click(within(section).getByRole('button', { name: 'Escrever agradecimento' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/agradecimento'));
  });

  it('no pós-evento com o e-mail de contato trocado: o aviso e o cartão juntos', async () => {
    mockThankYou({
      contactEmailChange: {
        email: 'novo@exemplo.com',
        changedAt: '2026-11-12T15:00:00Z',
        until: '2026-11-19T15:00:00Z',
      },
    });
    renderRoute({ url: '/app' });
    expect(await screen.findByRole('heading', { name: TITLE, level: 2 })).toBeVisible();
    expect(screen.getByText('O e-\u2060mail de contato do site mudou')).toBeVisible();
  });

  it('a cerimonialista lê a versão dela (Voz, 186) e leva ao Editor do casamento', async () => {
    const user = userEvent.setup();
    profileUnderTest.current = 'planner';
    mockThankYou();
    const { router } = renderAreaScreen({ url: '/app' });
    const heading = await screen.findByRole('heading', { name: TITLE, level: 2 });
    const section = heading.closest('section') as HTMLElement;
    expect(
      within(section).getByText(
        'Depois da festa, o site mostra este texto. Escreva com o casal um texto com as palavras do casal.',
      ),
    ).toBeInTheDocument();
    expect(
      within(section).queryByText(/Querem escrever com as palavras de vocês/),
    ).not.toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Escrever agradecimento' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/site/agradecimento'));
  });

  it('com o texto do casal salvo, o cartão some', async () => {
    const calls = mockThankYou({ thankYouMessage: 'Foi lindo.' });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    await waitFor(() => expect(calls).toContain('/v1/weddings/w1/site'));
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
  });

  it('antes do pós-evento, sem o cartão', async () => {
    mockThankYou({ status: 'published' });
    renderRoute({ url: '/app' });
    await screen.findByText('142');
    expect(screen.queryByRole('heading', { name: TITLE })).not.toBeInTheDocument();
  });

  it('bloqueado: o botão desabilitado, descrito pelo motivo do topo', async () => {
    mockThankYou({ blocked: true });
    renderRoute({ url: '/app' });
    const button = await screen.findByRole('button', { name: 'Escrever agradecimento' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
  });
});
