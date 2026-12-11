import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../tests/render-route';

afterEach(() => {
  vi.unstubAllGlobals();
});

const me = (overrides: Record<string, unknown> = {}) => ({
  user: {
    id: 'u1',
    name: 'Ana Beatriz Moreira',
    email: 'ana.moreira@gmail.com',
    platformRole: 'none',
  },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-05T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'owner',
      weddingName: 'Ana & Marcos',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
  ...overrides,
});

/** Só o /me responde; as telas da área (o Dashboard) ficam com o 404 e o aviso delas. */
function meOnly(path: string, body: object = me()) {
  return path === '/v1/me'
    ? Response.json(body)
    : apiError({ status: 404, body: { error: 'NOT_FOUND' } });
}

describe('área do casal com o /v1/me (decisão 163)', () => {
  it('a Topbar e o menu com os nomes do casal, a pessoa, Configurações e o Sair (163(2); Penpot 03)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => meOnly(path));
    renderRoute({ url: '/app' });
    const trigger = await screen.findByRole('button', { name: 'Menu do usuário' });
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(within(screen.getByRole('banner')).getByText('Ana & Marcos')).toBeInTheDocument();
    await user.click(trigger);
    const menu = await screen.findByRole('menu');
    expect(
      screen.getByText('Ana Beatriz Moreira', { selector: '*:not(button *)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ana.moreira@gmail.com')).toBeInTheDocument();
    expect(screen.getByText('Perfil ativo: Casal · Ana & Marcos')).toBeInTheDocument();
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Configurações', 'Minha conta', 'Criar outro perfil Cerimonialista', 'Sair']);
  });

  it('Criar outro perfil leva ao cadastro do cerimonialista (Cadastro e perfil RN08; decisão 85)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => meOnly(path));
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    await user.click(await screen.findByRole('menuitem', { name: /Criar outro perfil/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista/cadastro'));
  });

  it('com o cadastro de cerimonialista fechado, sem o Criar outro perfil (RN08; decisão 308(1))', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => meOnly(path, me({ plannerSignupEnabled: false })));
    renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Configurações', 'Minha conta', 'Sair']);
  });

  it('com os dois perfis, só o Trocar de perfil, com a assessoria (RN08; Voz)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) =>
      meOnly(
        path,
        me({
          profiles: ['couple', 'planner'],
          planner: { organization: 'Prado Assessoria', weddingsCount: 2 },
        }),
      ),
    );
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Configurações',
      'Minha conta',
      'Trocar de perfil Cerimonialista · Prado Assessoria',
      'Sair',
    ]);
    await user.click(within(menu).getByRole('menuitem', { name: /Trocar de perfil/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfis'));
  });

  it('com o perfil de vendas: Trocar de perfil, sem o Criar outro perfil (RN08; RN15 do Login)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => meOnly(path, me({ profiles: ['couple', 'seller'] })));
    renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Configurações', 'Minha conta', 'Trocar de perfil Vendas · Kore', 'Sair']);
  });

  it('Configurações, no menu, abre as preferências de notificação (decisão 221)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => meOnly(path));
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Configurações' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/app/configuracoes/notificacoes'),
    );
  });

  it.each([
    [0, 'Notificações'],
    [1, 'Notificações, 1 não lida'],
    [3, 'Notificações, 3 não lidas'],
    [12, 'Notificações, mais de 9 não lidas'],
  ])(
    'o sino com %i não lidas: "%s"; tocar leva às Notificações (Central RN06)',
    async (count, name) => {
      const user = userEvent.setup();
      mockApi(({ path }) =>
        path.startsWith('/v1/me/notifications/unread-count')
          ? Response.json({ unreadCount: count })
          : meOnly(path),
      );
      const { router } = renderRoute({ url: '/app' });
      const bell = await screen.findByRole('button', { name });
      // O contador visual: o número até 9, "9+" acima (lib 0.2.0-homolog.44; decisão 241(1)).
      if (count > 0) expect(bell).toHaveTextContent(count > 9 ? '9+' : String(count));
      await user.click(bell);
      await waitFor(() => expect(router.state.location.pathname).toBe('/app/notificacoes'));
    },
  );

  const lifecycleOf = (overrides: Record<string, unknown>) => ({
    status: 'published',
    endDate: '2027-02-14',
    graceUntil: null,
    expiredAt: null,
    paidThrough: '2027-02-14',
    deletionScheduledFor: null,
    blocked: false,
    ...overrides,
  });
  const withLifecycle = (lifecycle: Record<string, unknown>) =>
    me({
      memberships: [
        {
          weddingId: 'w1',
          role: 'owner',
          weddingName: 'Ana & Marcos',
          eventDate: '2026-11-14',
          city: 'Campinas',
          state: 'SP',
          timezone: 'America/Sao_Paulo',
          lifecycle: lifecycleOf(lifecycle),
        },
      ],
    });

  it.each([
    ['published', {}, 'Publicado'],
    ['draft', { status: 'draft' }, 'Rascunho'],
    ['post_event', { status: 'post_event' }, 'Pós-evento'],
    // 18/02 em São Paulo: expira em 22/02 (graceUntil + 1), faltam 4 dias.
    ['grace', { status: 'grace', graceUntil: '2027-02-21' }, 'Vence em 4 dias'],
    ['grace no último dia', { status: 'grace', graceUntil: '2027-02-18' }, 'Último dia no ar'],
    ['expired', { status: 'expired', expiredAt: '2027-02-15' }, 'Expirado'],
  ])(
    'o selo de status do site na Topbar, pelo lifecycle do /me: %s (RN06; 329(3))',
    async (_name, lifecycle, label) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2027-02-18T15:00:00Z'));
      onTestFinished(() => {
        vi.useRealTimers();
      });
      mockApi(({ path }) => meOnly(path, withLifecycle(lifecycle)));
      renderRoute({ url: '/app' });
      const banner = await screen.findByRole('banner');
      expect(await within(banner).findByText(label)).toBeInTheDocument();
    },
  );

  it('sem o lifecycle no /me, a Topbar fica sem selo', async () => {
    mockApi(({ path }) => meOnly(path));
    renderRoute({ url: '/app' });
    const banner = await screen.findByRole('banner');
    await screen.findByRole('button', { name: 'Menu do usuário' });
    expect(within(banner).queryByText(/Publicado|Rascunho/)).toBeNull();
  });

  it('conta sem nome: o e-mail no lugar do nome', async () => {
    mockApi(({ path }) =>
      meOnly(
        path,
        me({ user: { id: 'u1', name: null, email: 'ana@exemplo.com', platformRole: 'none' } }),
      ),
    );
    renderRoute({ url: '/app' });
    expect(await screen.findByRole('button', { name: 'Menu do usuário' })).toHaveTextContent('A');
  });

  it('sem sessão: vai à Sessão expirada com a página atual no ?next= (RN10)', async () => {
    mockApi(() => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }));
    const { router } = renderRoute({ url: '/app' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/sessao-expirada'));
    expect(router.state.location.search).toBe('?next=%2Fapp');
    expect(await screen.findByText('Sua sessão terminou')).toBeInTheDocument();
  });

  it('com outro perfil ativo (ou nenhum): vai à Seleção de perfil (RN14)', async () => {
    // Dois perfis com o de cerimonialista ativo: a Seleção mostra a escolha.
    mockApi(({ path }) =>
      meOnly(
        path,
        me({
          activeProfile: 'planner',
          profiles: ['couple', 'planner'],
          planner: { organization: 'Prado Assessoria', weddingsCount: 3 },
        }),
      ),
    );
    const { router } = renderRoute({ url: '/app' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfis'));
    expect(
      await screen.findByRole('heading', { name: 'Com qual perfil você quer entrar?' }),
    ).toBeInTheDocument();
  });

  it('Sair encerra a sessão e vai ao Entrar (RN09)', async () => {
    const user = userEvent.setup();
    const requests: string[] = [];
    mockApi(({ method, path }) => {
      requests.push(`${method} ${path}`);
      return path === '/v1/auth/logout' ? new Response(null, { status: 204 }) : meOnly(path);
    });
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(requests).toContain('POST /v1/auth/logout');
  });

  it('Sair com a sessão já encerrada (401) vale como saído', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) =>
      path === '/v1/auth/logout'
        ? apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } })
        : meOnly(path),
    );
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    // Sem o Toast de erro do Sair (o aviso do Dashboard, que lê 404 aqui, não conta).
    expect(
      within(screen.getByRole('region', { name: /^Avisos/ })).queryByText(
        /Não foi possível continuar/,
      ),
    ).toBeNull();
  });

  it.each([
    ['rede', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['5xx', () => apiError({ status: 503, body: { error: 'Service Unavailable' } })],
  ])('se o Sair falhar (%s), avisa no Toast e fica na área (decisão 163(5))', async (_, fail) => {
    const user = userEvent.setup();
    mockApi(({ path }) => (path === '/v1/auth/logout' ? fail() : meOnly(path)));
    const { router } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }));
    expect(
      await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app');
  });

  it.each([
    ['rede', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['5xx', () => apiError({ status: 503, body: { error: 'Service Unavailable' } })],
  ])(
    'o /me falhando (%s): aviso com o Tentar de novo, que refaz o /me (decisão 164)',
    async (_, fail) => {
      const user = userEvent.setup();
      let calls = 0;
      // Conta só o /me: o layout também lê o site (o item Músicas, Música RN03).
      mockApi(({ path }) => {
        if (path !== '/v1/me') return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
        calls += 1;
        return calls === 1 ? fail() : Response.json(me());
      });
      const { container } = renderRoute({ url: '/app' });
      expect(await screen.findByText('Não foi possível continuar')).toBeInTheDocument();
      expect(screen.getByText('Confira sua conexão e tente de novo.')).toBeInTheDocument();
      await expectNoA11yViolations({ container });
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(await screen.findByRole('button', { name: 'Menu do usuário' })).toBeInTheDocument();
      // O Tentar de novo refaz o /me; o Dashboard, ao montar, também o relê (useActiveWedding).
      expect(calls).toBeGreaterThanOrEqual(2);
    },
  );

  it('oculta Dia do evento na Sidebar do vendedor colaborador e mantém para o casal (MM RN01; decisão 463(4))', async () => {
    mockApi(({ path }) =>
      meOnly(
        path,
        me({
          activeProfile: 'couple',
          profiles: ['couple', 'seller'],
          referrer: { id: 'r1', kind: 'seller', status: 'active' },
          memberships: [
            {
              weddingId: 'w1',
              role: 'collaborator',
              weddingName: 'Ana & Marcos',
              eventDate: '2026-11-14',
              city: 'Campinas',
              state: 'SP',
            },
          ],
        }),
      ),
    );
    renderRoute({ url: '/app' });
    await screen.findByRole('button', { name: 'Menu do usuário' });
    const nav = screen.getAllByRole('navigation', { name: 'Menu principal' })[0] as HTMLElement;
    expect(within(nav).queryByRole('link', { name: 'Dia do evento' })).toBeNull();
  });

  it('mostra Trocar de perfil (Casamentos de hoje) no menu do casal quando há acesso open de equipe, e oculta quando só upcoming (EE RN12)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) =>
      meOnly(
        path,
        me({
          profiles: ['couple'],
          eventStaffAccesses: [
            {
              weddingId: 'w-staff',
              state: 'open',
              windowStart: '2026-11-13T03:00:00Z',
              windowEnd: '2026-11-15T15:00:00Z',
              wedding: {
                names: 'Bia & Caio',
                eventDate: '2026-11-14',
                timezone: 'America/Sao_Paulo',
                city: 'Campinas',
                state: 'SP',
              },
            },
          ],
        }),
      ),
    );
    const { router, unmount } = renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    const switchItem = await screen.findByRole('menuitem', {
      name: /Trocar de perfil.*Casamentos de hoje/,
    });
    await user.click(switchItem);
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfis'));
    unmount();

    mockApi(({ path }) =>
      meOnly(
        path,
        me({
          profiles: ['couple'],
          eventStaffAccesses: [
            {
              weddingId: 'w-staff',
              state: 'upcoming',
              windowStart: '2026-11-20T03:00:00Z',
              windowEnd: '2026-11-22T15:00:00Z',
              wedding: {
                names: 'Bia & Caio',
                eventDate: '2026-11-21',
                timezone: 'America/Sao_Paulo',
                city: 'Campinas',
                state: 'SP',
              },
            },
          ],
        }),
      ),
    );
    renderRoute({ url: '/app' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    expect(screen.queryByRole('menuitem', { name: /Trocar de perfil/ })).toBeNull();
  });
});
