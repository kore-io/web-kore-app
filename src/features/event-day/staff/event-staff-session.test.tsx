import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { ToastProvider } from '@kore-io/design';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoot } from '../../../app/app-root';
import { routes } from '../../../app/routes';
import { ApiError } from '../../../shared/api/http-client';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { destinationAfterLogin } from '../../access/login-navigation';
import { EventStaffArea } from './event-staff-area';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const baseStaffMe = (overrides: Record<string, unknown> = {}) => ({
  user: {
    id: 'u9',
    name: 'Carla Dias',
    email: 'carla@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: null,
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  identities: [{ provider: 'email' }],
  supportSession: null,
  eventStaffAccesses: [],
  plannerSignupEnabled: true,
  ...overrides,
});

const accessOf = (overrides: Record<string, unknown> = {}) => ({
  weddingId: 'w1',
  state: 'open',
  windowStart: '2026-11-13T03:00:00Z',
  windowEnd: '2026-11-15T15:00:00Z',
  wedding: {
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    timezone: 'America/Sao_Paulo',
    city: 'Campinas',
    state: 'SP',
  },
  ...overrides,
});

function setupMe(me: object | (() => Response)) {
  const calls: { method: string; path: string }[] = [];
  mockApi(({ method, path }) => {
    calls.push({ method, path });
    if (path === '/v1/me') return typeof me === 'function' ? me() : Response.json(me);
    if (path === '/v1/auth/logout' && method === 'POST') return new Response(null, { status: 204 });
    if (path === '/v1/me/active-profile' && method === 'POST') {
      return Response.json({ activeProfile: 'planner', home: '/cerimonialista' });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Sessão e roteamento da equipe do evento (W3; EE RN05, RN07, RN12; decisões 407(2), 417(1), 459(7), 460 #9)', () => {
  it('destinationAfterLogin preserva /equipe e /equipe/:weddingId ao voltar do login', () => {
    expect(destinationAfterLogin({ next: 'choose_profile', returnPath: '/equipe/w1' })).toEqual({
      kind: 'route',
      path: '/equipe/w1',
    });
    expect(destinationAfterLogin({ next: 'home', returnPath: '/equipe' })).toEqual({
      kind: 'route',
      path: '/equipe',
    });
  });

  it('só-equipe com 1 acesso open entra direto em /equipe/:weddingId com Topbar mínima e sem Sidebar', async () => {
    setupMe(baseStaffMe({ eventStaffAccesses: [accessOf()] }));
    const { router, container } = renderRoute({ url: '/perfis' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe/w1'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    // Sem Sidebar, sem sino, sem botão de troca (só 1 casamento aberto e sem outro perfil).
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: /Trocar de/i })).toBeNull();
    expect(screen.queryByText(/Criar o site do casamento/i)).toBeNull();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    await expectNoA11yViolations({ container });
  });

  it('Minha conta antes do Sair, e o Voltar para o casamento de onde saiu (501(9) e 502(2))', async () => {
    const accesses = [accessOf({ weddingId: 'w1' }), accessOf({ weddingId: 'w2' })];
    setupMe(baseStaffMe({ eventStaffAccesses: accesses }));
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/equipe/w2' });
    const account = await screen.findByRole('button', { name: 'Minha conta' });
    const names = screen.getAllByRole('button').map((item) => item.textContent);
    expect(names.slice(names.indexOf('Minha conta'))).toEqual(['Minha conta', 'Sair']);
    await user.click(account);
    await waitFor(() => expect(router.state.location.pathname).toBe('/conta'));
    const back = await screen.findByRole('link', { name: 'Voltar' });
    expect(back).toHaveAttribute('href', '/equipe/w2');
    await user.click(back);
    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe/w2'));
  });

  const upcoming = (weddingId: string) => accessOf({ weddingId, state: 'upcoming' });
  const suspended = accessOf({ weddingId: 'w2', state: 'suspended' });

  it.each([
    ['a lista de hoje', '/equipe', [accessOf(), accessOf({ weddingId: 'w2' })], '/equipe'],
    ['a lista dos próximos', '/equipe', [upcoming('w1'), upcoming('w2')], '/equipe'],
    ['antes da janela', '/equipe', [upcoming('w2')], '/equipe'],
    ['antes da janela, no casamento', '/equipe/w2', [accessOf(), upcoming('w2')], '/equipe/w2'],
    [
      'antes da janela sem data, no casamento',
      '/equipe/w2',
      [accessOf({ weddingId: 'w2', state: 'upcoming', windowStart: null, windowEnd: null })],
      '/equipe/w2',
    ],
    ['suspenso', '/equipe', [suspended], '/equipe'],
    ['suspenso, no casamento', '/equipe/w2', [accessOf(), suspended], '/equipe/w2'],
    ['encerrado', '/equipe', [], '/equipe'],
    ['encerrado, no casamento', '/equipe/w2', [upcoming('w1')], '/equipe'],
  ])(
    'fora da moldura, %s: Minha conta antes do Sair, e o Voltar certo (501(9))',
    async (_, url, eventStaffAccesses, destination) => {
      setupMe(baseStaffMe({ eventStaffAccesses }));
      const user = userEvent.setup();
      const { router } = renderRoute({ url });
      const account = await screen.findByRole('button', { name: 'Minha conta' });
      const names = screen.getAllByRole('button').map((item) => item.textContent);
      expect(names.slice(names.indexOf('Minha conta'))).toEqual(['Minha conta', 'Sair']);
      await user.click(account);
      await waitFor(() => expect(router.state.location.pathname).toBe('/conta'));
      const back = await screen.findByRole('link', { name: 'Voltar' });
      expect(back).toHaveAttribute('href', destination);
      await user.click(back);
      await waitFor(() => expect(router.state.location.pathname).toBe(destination));
      expect(await screen.findByRole('button', { name: 'Minha conta' })).toBeInTheDocument();
    },
  );

  it('só-equipe com >1 acesso open abre "Casamentos de hoje" e Topbar traz "Trocar de casamento" (Pena 53 e 460 #9)', async () => {
    const user = userEvent.setup();
    setupMe(
      baseStaffMe({
        eventStaffAccesses: [
          accessOf({ weddingId: 'w1' }),
          accessOf({
            weddingId: 'w2',
            wedding: {
              names: 'Fernanda & João',
              eventDate: '2026-11-14',
              timezone: 'America/Sao_Paulo',
              city: 'Vinhedo',
              state: 'SP',
            },
          }),
        ],
      }),
    );
    const { router, container } = renderRoute({ url: '/perfis' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Casamentos de hoje' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Escolha o casamento em que você vai trabalhar.')).toBeInTheDocument();
    expect(screen.getAllByText('Equipe do evento')).toHaveLength(2);
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: /Fernanda & João/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe/w2'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fernanda & João' }),
    ).toBeInTheDocument();
    const switchWedding = screen.getByRole('button', { name: 'Trocar de casamento' });
    expect(switchWedding).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar de perfil' })).toBeNull();

    await user.click(switchWedding);
    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe'));
  });

  it('só-equipe sem open e com 1 upcoming mostra "Antes da janela" (Pena 50) e nunca oferta de criar site', async () => {
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    setupMe(baseStaffMe({ eventStaffAccesses: [accessOf({ state: 'upcoming' })] }));
    const { router, container } = renderRoute({ url: '/perfis' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe'));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Seu acesso começa em 13 de nov., às 0h',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Casamento de Ana e Marcos · sáb., 14 de nov. de 2026 · Campinas (SP). Entre no Kore na véspera, quando o acesso começa: na porta o sinal pode falhar e o código de entrada demorar.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    expect(screen.queryByText(/Criar o site do casamento/i)).toBeNull();
    await expectNoA11yViolations({ container });
  });

  it('só-equipe com 1 upcoming sem data diz que o acesso ainda não tem data (decisão 482)', async () => {
    setupMe(
      baseStaffMe({
        eventStaffAccesses: [
          accessOf({
            state: 'upcoming',
            windowStart: null,
            windowEnd: null,
            wedding: {
              names: 'Ana & Marcos',
              eventDate: null,
              timezone: 'America/Sao_Paulo',
              city: 'Campinas',
              state: 'SP',
            },
          }),
        ],
      }),
    );
    renderRoute({ url: '/equipe' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seu acesso ainda não tem data' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'O casamento de Ana e Marcos ainda não tem data, e o acesso da equipe só vale com ela. Fale com quem convidou você.',
      ),
    ).toBeInTheDocument();
  });

  it('com mais de um por vir mostra Próximos casamentos e a linha do que não tem data (decisão 482)', async () => {
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    setupMe(
      baseStaffMe({
        eventStaffAccesses: [
          accessOf({ weddingId: 'w1', state: 'upcoming' }),
          accessOf({
            weddingId: 'w2',
            state: 'upcoming',
            windowStart: null,
            windowEnd: null,
            wedding: {
              names: 'Fernanda & João',
              eventDate: null,
              timezone: 'America/Sao_Paulo',
              city: null,
              state: null,
            },
          }),
        ],
      }),
    );
    renderRoute({ url: '/equipe' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Próximos casamentos' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Seu acesso começa em 13 de nov., às 0h')).toBeInTheDocument();
    expect(screen.getByText('Seu acesso começa quando o casamento tiver data')).toBeInTheDocument();
    // "Data a definir" fica só na linha de data e cidade.
    expect(screen.getAllByText('Data a definir')).toHaveLength(1);
  });

  it('só-equipe com 1 upcoming fora de São Paulo formata "Seu acesso começa em…" no fuso do casamento (America/Manaus → 0h; decisão 468)', async () => {
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    setupMe(
      baseStaffMe({
        eventStaffAccesses: [
          accessOf({
            weddingId: 'w-manaus',
            state: 'upcoming',
            // 19/12 00:00 e 21/12 12:00 em America/Manaus (UTC-4).
            windowStart: '2026-12-19T04:00:00Z',
            windowEnd: '2026-12-21T16:00:00Z',
            wedding: {
              names: 'Ana & Marcos',
              eventDate: '2026-12-20',
              timezone: 'America/Manaus',
              city: 'Manaus',
              state: 'AM',
            },
          }),
        ],
      }),
    );
    renderRoute({ url: '/equipe' });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Seu acesso começa em 19 de dez., às 0h',
      }),
    ).toBeInTheDocument();
  });

  it('só-equipe com >1 upcoming lista cartões em ordem de abertura no fuso de cada casamento com Sair (decisões 459(7) e 468)', async () => {
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    setupMe(
      baseStaffMe({
        eventStaffAccesses: [
          accessOf({ weddingId: 'w1', state: 'upcoming' }),
          accessOf({
            weddingId: 'w2',
            state: 'upcoming',
            // 20/11 00:00 e 22/11 12:00 em America/Manaus (UTC-4).
            windowStart: '2026-11-20T04:00:00Z',
            windowEnd: '2026-11-22T16:00:00Z',
            wedding: {
              names: 'Beatriz & Lucas',
              eventDate: '2026-11-21',
              timezone: 'America/Manaus',
              city: 'Manaus',
              state: 'AM',
            },
          }),
        ],
      }),
    );
    const { container } = renderRoute({ url: '/equipe' });
    expect(await screen.findByText('Ana & Marcos')).toBeInTheDocument();
    expect(screen.getByText('Seu acesso começa em 13 de nov., às 0h')).toBeInTheDocument();
    expect(screen.getByText('Beatriz & Lucas')).toBeInTheDocument();
    expect(screen.getByText('Seu acesso começa em 20 de nov., às 0h')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('só-equipe com acesso suspended mostra "Seu acesso não está disponível" sem motivo nem nome do casal (Pena 51)', async () => {
    setupMe(baseStaffMe({ eventStaffAccesses: [accessOf({ state: 'suspended' })] }));
    const { router, container } = renderRoute({ url: '/perfis' });

    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seu acesso não está disponível' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Fale com quem convidou você para saber mais.')).toBeInTheDocument();
    expect(screen.queryByText(/Ana/)).toBeNull();
    expect(screen.queryByText(/bloquead/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('sem acesso válido em /equipe mostra "O acesso à equipe do evento terminou" (Pena 52)', async () => {
    setupMe(baseStaffMe({ eventStaffAccesses: [] }));
    const { container } = renderRoute({ url: '/equipe' });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'O acesso à equipe do evento terminou',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'O dia do evento acabou, e o acesso ao casamento terminou com ele. Agradecemos a ajuda.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('1 perfil + acesso open de equipe NÃO pula /perfis, mostra "Casamentos de hoje" acima e Topbar traz "Trocar de perfil" (407(2) E3, 460 #9)', async () => {
    const user = userEvent.setup();
    setupMe(
      baseStaffMe({
        profiles: ['planner'],
        planner: { organization: 'Prado Assessoria', weddingsCount: 3 },
        eventStaffAccesses: [
          accessOf({ weddingId: 'w1' }),
          accessOf({
            weddingId: 'w2',
            wedding: {
              names: 'Fernanda & João',
              eventDate: '2026-11-14',
              timezone: 'America/Sao_Paulo',
              city: 'Vinhedo',
              state: 'SP',
            },
          }),
        ],
      }),
    );
    const { router, container } = renderRoute({ url: '/perfis' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Casamentos de hoje' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Com qual perfil você quer entrar?' }),
    ).toBeInTheDocument();
    // Com apenas 1 perfil, não diz "sua conta tem dois perfis".
    expect(screen.queryByText(/dois perfis/i)).toBeNull();
    expect(screen.getByRole('button', { name: /^Cerimonialista/ })).toBeInTheDocument();
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: /Ana & Marcos/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/equipe/w1'));
    // Mesmo com 2 casamentos abertos, quem tem outro perfil vê SÓ "Trocar de perfil" (460 #9).
    expect(await screen.findByRole('button', { name: 'Trocar de perfil' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trocar de casamento' })).toBeNull();
  });

  it('1 perfil + acesso de equipe fora da janela (upcoming) continua pulando /perfis direto ao perfil (EE RN12)', async () => {
    const calls = setupMe(
      baseStaffMe({
        profiles: ['planner'],
        planner: { organization: 'Prado Assessoria', weddingsCount: 3 },
        eventStaffAccesses: [accessOf({ state: 'upcoming' })],
      }),
    );
    const { router } = renderRoute({ url: '/perfis' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/cerimonialista'));
    expect(calls.some((call) => call.path === '/v1/me/active-profile')).toBe(true);
  });

  it('escuta 404 WEDDING_NOT_FOUND no QueryCache e MutationCache, relê /v1/me e transiciona na hora para suspenso/removido (EE RN07 e RN09)', async () => {
    const user = userEvent.setup();
    let revoked = false;
    setupMe(() =>
      Response.json(
        baseStaffMe({
          eventStaffAccesses: revoked ? [accessOf({ state: 'suspended' })] : [accessOf()],
        }),
      ),
    );

    function Trigger404() {
      const probe = useQuery({
        queryKey: ['probe-404'],
        enabled: false,
        retry: false,
        queryFn: async () => {
          throw new ApiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });
        },
      });
      const mut = useMutation({
        mutationFn: async () => {
          throw new ApiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });
        },
      });
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              revoked = true;
              void probe.refetch();
            }}
          >
            Falhar leitura
          </button>
          <button
            type="button"
            onClick={() => {
              revoked = true;
              mut.mutate();
            }}
          >
            Falhar gravação
          </button>
        </div>
      );
    }

    const renderCustom = () => {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const router = createMemoryRouter(
        [
          {
            element: <AppRoot />,
            children: [
              {
                path: '/equipe/:weddingId',
                element: <EventStaffArea />,
                children: [{ index: true, element: <Trigger404 /> }],
              },
            ],
          },
        ],
        { initialEntries: ['/equipe/w1'] },
      );
      render(
        <QueryClientProvider client={qc}>
          <ToastProvider label="Avisos" dismissLabel="Fechar">
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>,
      );
    };

    renderCustom();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();

    // 1) Falha em leitura -> relê /me -> tela de suspenso sem nome do casal.
    await user.click(screen.getByRole('button', { name: 'Falhar leitura' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seu acesso não está disponível' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Ana & Marcos/)).toBeNull();

    // 2) Falha em mutação -> relê /me -> tela de encerrado se a janela já passou.
    cleanup();
    revoked = false;
    setupMe(() =>
      Response.json(
        baseStaffMe({
          eventStaffAccesses: revoked ? [] : [accessOf()],
        }),
      ),
    );
    renderCustom();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-11-15T16:00:00Z'));
    await user.click(screen.getByRole('button', { name: 'Falhar gravação' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'O acesso à equipe do evento terminou',
      }),
    ).toBeInTheDocument();
    // 3) Remoção antes do fim da janela (200 sem o acesso): mostra Pena 51, NÃO "terminou".
    cleanup();
    vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
    revoked = false;
    setupMe(() =>
      Response.json(
        baseStaffMe({
          profiles: ['planner'],
          eventStaffAccesses: revoked ? [] : [accessOf()],
        }),
      ),
    );
    renderCustom();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Falhar leitura' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seu acesso não está disponível' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /terminou/i })).toBeNull();
  });

  it('só-equipe com acesso aberto que recebe 401 no /me mostra Pena 51 (removida) ou Pena 52 (janela encerrada), sem ir a Sessão expirada (decisão 469(1))', async () => {
    const user = userEvent.setup();
    let expired = false;
    setupMe(() =>
      expired
        ? apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } })
        : Response.json(baseStaffMe({ eventStaffAccesses: [accessOf()] })),
    );

    function Trigger401() {
      const probe = useQuery({
        queryKey: ['probe-401'],
        enabled: false,
        retry: false,
        queryFn: async () => {
          throw new ApiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
        },
      });
      return (
        <button
          type="button"
          onClick={() => {
            expired = true;
            void probe.refetch();
          }}
        >
          Perder sessão
        </button>
      );
    }

    const mountArea = () => {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const router = createMemoryRouter(
        [
          {
            element: <AppRoot />,
            children: [
              {
                path: '/equipe/:weddingId',
                element: <EventStaffArea />,
                children: [{ index: true, element: <Trigger401 /> }],
              },
              { path: '/sessao-expirada', element: <h1>Sessão expirada</h1> },
            ],
          },
        ],
        { initialEntries: ['/equipe/w1'] },
      );
      render(
        <QueryClientProvider client={qc}>
          <ToastProvider label="Avisos" dismissLabel="Fechar">
            <RouterProvider router={router} />
          </ToastProvider>
        </QueryClientProvider>,
      );
      return router;
    };

    // Caso 1: removida dentro da janela -> 401 -> Pena 51 ("Seu acesso não está disponível").
    const router1 = mountArea();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Perder sessão' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seu acesso não está disponível' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Fale com quem convidou você para saber mais.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    // Sem sessão, a Minha conta só levaria ao Entrar.
    expect(screen.queryByRole('button', { name: 'Minha conta' })).toBeNull();
    expect(router1.state.location.pathname).toBe('/equipe/w1');

    // Caso 2: janela já passou -> 401 -> Pena 52 ("O acesso à equipe do evento terminou").
    cleanup();
    expired = false;
    vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
    const router2 = mountArea();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-11-15T16:00:00Z'));
    await user.click(screen.getByRole('button', { name: 'Perder sessão' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'O acesso à equipe do evento terminou',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    expect(router2.state.location.pathname).toBe('/equipe/w1');
  });

  it('404 de outro erro (ex.: CHECK_IN_QR_INVALID) não invalida /v1/me e /equipe/:id em upcoming mostra Antes da janela', async () => {
    const user = userEvent.setup();
    let meCalls = 0;
    setupMe(() => {
      meCalls += 1;
      return Response.json(baseStaffMe({ eventStaffAccesses: [accessOf()] }));
    });

    function TriggerOther404() {
      const probe = useQuery({
        queryKey: ['probe-other-404'],
        enabled: false,
        retry: false,
        queryFn: async () => {
          throw new ApiError({ status: 404, body: { error: 'CHECK_IN_QR_INVALID' } });
        },
      });
      return (
        <button type="button" onClick={() => void probe.refetch()}>
          Falhar QR
        </button>
      );
    }

    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const router = createMemoryRouter(
      [
        {
          element: <AppRoot />,
          children: [
            {
              path: '/equipe/:weddingId',
              element: <EventStaffArea />,
              children: [{ index: true, element: <TriggerOther404 /> }],
            },
          ],
        },
      ],
      { initialEntries: ['/equipe/w1'] },
    );
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider label="Avisos" dismissLabel="Fechar">
          <RouterProvider router={router} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
    const callsBefore = meCalls;
    await user.click(screen.getByRole('button', { name: 'Falhar QR' }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(meCalls).toBe(callsBefore);

    // Acesso direto a /equipe/:id quando state === 'upcoming' mostra Antes da janela (Pena 50).
    cleanup();
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    setupMe(baseStaffMe({ eventStaffAccesses: [accessOf({ state: 'upcoming' })] }));
    renderRoute({ url: '/equipe/w1' });
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Seu acesso começa em 13 de nov., às 0h',
      }),
    ).toBeInTheDocument();
  });

  it('só-equipe com 1 aberto vai direto de /perfis a /equipe/:id; quem tem outro perfil em /equipe vê Casamentos de hoje sem redirecionar', async () => {
    // 1) Em /perfis, só-equipe com 1 aberto redireciona direto a /equipe/w1 (sem passar por /equipe).
    setupMe(baseStaffMe({ eventStaffAccesses: [accessOf()] }));
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const profilesRoute = routes.flatMap((r) => r.children ?? []).find((r) => r.id === 'profiles');
    if (!profilesRoute) throw new Error('Expected profiles route');
    const directRouter = createMemoryRouter(
      [
        { path: '/perfis', element: profilesRoute.element },
        { path: '/equipe/:weddingId', element: <h1>Destino direto</h1> },
        { path: '/equipe', element: <h1>Passou por lista</h1> },
      ],
      { initialEntries: ['/perfis'] },
    );
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider label="Avisos" dismissLabel="Fechar">
          <RouterProvider router={directRouter} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Destino direto' }),
    ).toBeInTheDocument();
    expect(directRouter.state.location.pathname).toBe('/equipe/w1');

    // 2) Em /equipe, quem tem outro perfil + 1 aberto fica na lista com Trocar de perfil (não redireciona).
    cleanup();
    setupMe(
      baseStaffMe({
        profiles: ['planner'],
        planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
        eventStaffAccesses: [accessOf()],
      }),
    );
    const { router } = renderRoute({ url: '/equipe' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Casamentos de hoje' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trocar de perfil' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/equipe');
  });

  it('401 em /equipe/:weddingId sem acesso aberto prévio vai para Sessão expirada preservando ?next= e erro de carga oferece Tentar de novo', async () => {
    const user = userEvent.setup();
    setupMe(() => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }));
    const { router } = renderRoute({ url: '/equipe/w1' });
    await waitFor(() =>
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
        '/sessao-expirada?next=%2Fequipe%2Fw1',
      ),
    );

    cleanup();
    let fail = true;
    setupMe(() =>
      fail
        ? apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } })
        : Response.json(baseStaffMe({ eventStaffAccesses: [accessOf()] })),
    );
    renderRoute({ url: '/equipe/w1' });
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    fail = false;
    await user.click(retry);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' }),
    ).toBeInTheDocument();
  });
});

// Garante que rotas declaradas incluem /equipe e /equipe/:weddingId no router real.
describe('rotas da equipe montadas no router real', () => {
  it('routes contém /equipe e /equipe/:weddingId', () => {
    const flat = JSON.stringify(routes);
    expect(flat).toContain('/equipe');
    expect(flat).toContain('/equipe/:weddingId');
  });
});
