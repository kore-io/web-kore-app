import { ToastProvider } from '@kore-io/design';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AreaProvider, type Area } from '../../../app/area';
import type { CheckInBoardResponse } from '../../../shared/api/generated/model';
import { onSupportSessionEnded, onWeddingBlocked } from '../../../shared/api/http-client';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi } from '../../../../tests/render-route';
import { CheckInPage } from './check-in-page';
import { CHECK_IN_BOARD_POLL_MS, useCheckInBoard } from './use-check-in-board';

const baseBoard = (overrides: Partial<CheckInBoardResponse> = {}): CheckInBoardResponse => ({
  slug: 'ana-e-marcos',
  mode: 'live',
  reason: null,
  window: { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' },
  confirmedArrived: 1,
  confirmedTotal: 12,
  unconfirmedArrived: 2,
  revision: 'rev-1',
  ...overrides,
});

const baseMe = (overrides: Record<string, unknown> = {}) => ({
  user: { id: 'u1', name: 'Ana Beatriz', email: 'ana@kore.com', platformRole: 'none' },
  activeProfile: 'couple',
  authenticatedAt: '2026-11-14T15:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'owner',
      weddingNames: 'Ana & Marcos',
      timezone: 'America/Sao_Paulo',
      lifecycle: { blocked: false, deletionScheduledFor: null },
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  identities: [{ provider: 'email' }],
  supportSession: null,
  eventStaffAccesses: [],
  plannerSignupEnabled: true,
  ...overrides,
});

const baseSeating = (showQrOnSite = false) => ({
  settings: { showTableOnSite: true, showQrOnSite },
  tables: [],
  guests: [],
  attention: [],
});

function renderCheckIn({
  area = { base: '/app', kind: 'couple' },
  staffMode = false,
}: {
  area?: Area;
  staffMode?: boolean;
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const initialPath = staffMode ? '/equipe/w1' : `${area.base}/dia-do-evento/check-in`;
  const router = createMemoryRouter(
    [
      {
        path: staffMode ? '/equipe/:weddingId' : `${area.base}/dia-do-evento/check-in`,
        element: <CheckInPage staffMode={staffMode} siteUrl="https://kore.com.br" />,
      },
      { path: '*', element: <div data-testid="other-route" /> },
    ],
    { initialEntries: [initialPath] },
  );

  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider label="Avisos" dismissLabel="Fechar aviso">
        <AreaProvider area={area}>
          <RouterProvider router={router} />
        </AreaProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

  return { ...rendered, router, queryClient };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Placar ao vivo, listas com cursor e controles de QR/portaria (W5; CI RN10, RN14; MQ RN01, RN05; Pena 31, 69–71, 75, 89)', () => {
  it('faz polling a cada 8s com If-None-Match/304, atualiza o placar e mostra "A lista mudou." sem reordenar sozinho', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    let revision = 'rev-1';
    let confirmedArrived = 1;
    let etag = '"etag-1"';
    const ifNoneMatches: (string | null)[] = [];
    const listRequests: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const parsed = new URL(url, 'http://localhost');
      const path = `${parsed.pathname}${parsed.search}`;

      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') {
        const headers = new Headers(init?.headers);
        const sentEtag = headers.get('If-None-Match');
        ifNoneMatches.push(sentEtag);
        if (sentEtag === etag) {
          return new Response(null, { status: 304, headers: { ETag: etag } });
        }
        return Response.json(
          baseBoard({ confirmedArrived, confirmedTotal: 12, unconfirmedArrived: 2, revision }),
          { headers: { ETag: etag } },
        );
      }
      if (parsed.pathname === '/v1/weddings/w1/check-in/lists') {
        listRequests.push(path);
        const kind = parsed.searchParams.get('kind');
        const cursor = parsed.searchParams.get('cursor');
        if (kind === 'arrived' && !cursor) {
          return Response.json({
            data: [
              {
                guestId: 'g1',
                partyId: 'p1',
                name: 'Célia Moreira',
                partyName: 'Família Moreira',
                rsvpStatus: 'confirmed',
                tableName: 'Mesa 7',
                checkedInAt: '2026-11-14T21:00:00Z',
              },
            ],
            nextCursor: 'cursor-page-2',
          });
        }
        if (kind === 'arrived' && cursor === 'cursor-page-2') {
          return Response.json({
            data: [
              {
                guestId: 'g2',
                partyId: 'p2',
                name: 'Luiz Moreira',
                partyName: 'Família Moreira',
                rsvpStatus: 'pending',
                tableName: null,
                checkedInAt: '2026-11-14T21:05:00Z',
              },
            ],
            nextCursor: null,
          });
        }
        if (kind === 'missing') {
          return Response.json({
            data: [
              {
                guestId: 'g3',
                partyId: 'p3',
                name: 'Roberto Silva',
                partyName: 'Família Silva',
                rsvpStatus: 'confirmed',
                tableName: 'Mesa 2',
                checkedInAt: null,
              },
            ],
            nextCursor: null,
          });
        }
      }
      if (path === '/v1/weddings/w1/check-in/parties/p3') {
        return Response.json({
          partyId: 'p3',
          partyName: 'Família Silva',
          guests: [
            {
              guestId: 'g3',
              name: 'Roberto Silva',
              isPlusOne: false,
              rsvpStatus: 'confirmed',
              table: { id: 't2', name: 'Mesa 2' },
              checkedInAt: null,
              checkedInBy: null,
            },
          ],
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderCheckIn();
    await user.click(await screen.findByRole('radio', { name: 'Chegaram e faltam' }));

    expect(await screen.findByText('1 de 12 confirmados chegou')).toBeInTheDocument();
    expect(screen.getByText('Mais 2 chegaram sem confirmar')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Chegaram (3)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Faltam (11)' })).toBeInTheDocument();
    expect(await screen.findByText('Célia Moreira · Família Moreira · Mesa 7')).toBeInTheDocument();
    expect(screen.getByText('Roberto Silva · Família Silva · Mesa 2')).toBeInTheDocument();

    // Paginação por cursor carrega a segunda página de Chegaram.
    await user.click(screen.getByRole('button', { name: 'Carregar mais' }));
    expect(
      await screen.findByText('Luiz Moreira · Família Moreira · Sem mesa'),
    ).toBeInTheDocument();
    expect(
      listRequests.some(
        (r) => r === '/v1/weddings/w1/check-in/lists?kind=arrived&cursor=cursor-page-2',
      ),
    ).toBe(true);

    // 1º polling (8s): envia If-None-Match e recebe 304 sem erro e sem reler listas.
    const listsBeforePoll = listRequests.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS);
    });
    expect(ifNoneMatches).toContain('"etag-1"');
    expect(screen.queryByText('A lista mudou.')).toBeNull();
    expect(listRequests.length).toBe(listsBeforePoll);

    // 2º polling (8s): outro celular marcou alguém -> nova revision -> "A lista mudou." sem reler sozinho.
    revision = 'rev-2';
    confirmedArrived = 2;
    etag = '"etag-2"';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS);
    });
    expect(await screen.findByText('2 de 12 confirmados chegaram')).toBeInTheDocument();
    expect(await screen.findByText('A lista mudou.')).toBeInTheDocument();
    expect(listRequests.length).toBe(listsBeforePoll);

    // Clicar em "Atualizar" relê as listas e limpa o aviso.
    await user.click(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(screen.queryByText('A lista mudou.')).toBeNull());
    expect(listRequests.length).toBeGreaterThan(listsBeforePoll);

    // Clicar num convidado de Faltam abre o cartão do grupo.
    await user.click(await screen.findByRole('button', { name: /Roberto Silva · Família Silva/ }));
    expect(await screen.findByRole('heading', { name: 'Família Silva' })).toBeInTheDocument();
  });

  it('exibe vazios de Chegaram e Faltam e passa no axe-core (Pena 70)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(
          baseBoard({ confirmedArrived: 0, confirmedTotal: 0, unconfirmedArrived: 0 }),
        );
      }
      if (path.startsWith('/v1/weddings/w1/check-in/lists')) {
        return Response.json({ data: [], nextCursor: null });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container } = renderCheckIn();
    await user.click(await screen.findByRole('radio', { name: 'Chegaram e faltam' }));

    const arrivedSection = await screen.findByRole('region', { name: 'Chegaram (0)' });
    const missingSection = screen.getByRole('region', { name: 'Faltam (0)' });
    expect(within(arrivedSection).getByText('Ninguém chegou ainda.')).toBeInTheDocument();
    expect(
      within(missingSection).getByText('Todo mundo que confirmou já chegou.'),
    ).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('lista congelada vazia sob um título acima de zero aponta o Atualizar, só com o aviso na tela (decisão 482)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    let board = baseBoard({
      confirmedArrived: 0,
      confirmedTotal: 3,
      unconfirmedArrived: 0,
      revision: 'rev-1',
    });
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') return Response.json(board);
      if (path.startsWith('/v1/weddings/w1/check-in/lists')) {
        return Response.json({ data: [], nextCursor: null });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    await user.click(await screen.findByRole('radio', { name: 'Chegaram e faltam' }));

    // Sem o aviso "A lista mudou.", valem os vazios de sempre, mesmo com Faltam acima de zero.
    const missing = await screen.findByRole('region', { name: 'Faltam (3)' });
    expect(
      await within(missing).findByText('Todo mundo que confirmou já chegou.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('A lista nova aparece depois de atualizar.')).toBeNull();

    board = { ...board, confirmedArrived: 1, revision: 'rev-2' };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS);
    });
    expect(await screen.findByText('A lista mudou.')).toBeInTheDocument();
    for (const name of ['Chegaram (1)', 'Faltam (2)']) {
      const section = screen.getByRole('region', { name });
      expect(
        within(section).getByText('A lista nova aparece depois de atualizar.'),
      ).toBeInTheDocument();
    }

    // Com o título em zero, o vazio de Chegaram fica, mesmo com o aviso na tela.
    board = { ...board, confirmedArrived: 0, revision: 'rev-3' };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS);
    });
    const arrived = await screen.findByRole('region', { name: 'Chegaram (0)' });
    expect(within(arrived).getByText('Ninguém chegou ainda.')).toBeInTheDocument();
  });

  it.each([
    [1, '1 pessoa chegou sem confirmar'],
    [2, '2 pessoas chegaram sem confirmar'],
  ])(
    'placar sem confirmados com %i chegada não usa "Mais" (decisão 482)',
    async (unconfirmedArrived, expected) => {
      const user = userEvent.setup();
      mockApi(({ path }) => {
        if (path === '/v1/me') return Response.json(baseMe());
        if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
        if (path === '/v1/weddings/w1/check-in') {
          return Response.json(
            baseBoard({ confirmedArrived: 0, confirmedTotal: 0, unconfirmedArrived }),
          );
        }
        if (path.startsWith('/v1/weddings/w1/check-in/lists')) {
          return Response.json({ data: [], nextCursor: null });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      });

      renderCheckIn();
      await user.click(await screen.findByRole('radio', { name: 'Chegaram e faltam' }));

      expect(await screen.findByText('Ninguém confirmou presença')).toBeInTheDocument();
      expect(screen.getByText(expected)).toBeInTheDocument();
      expect(screen.queryByText(/^Mais /)).toBeNull();
    },
  );

  it('mostra chave do QR (fuso do casamento + sem duplo clique 430) e lembrete da portaria ao casal/cerimonialista, e NUNCA à equipe (Pena 31, 75, 89)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    const user = userEvent.setup();
    const patchCalls: unknown[] = [];
    const exportCalls: string[] = [];
    let showQr = false;
    let resolvePatch!: (response: Response) => void;
    let resolveExport!: (response: Response) => void;
    const clickedDownloads: string[] = [];
    const createObjectUrlSpy = vi.fn(() => 'blob:kore/door-list');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: createObjectUrlSpy,
        revokeObjectURL: revokeObjectUrlSpy,
      }),
    );
    const anchorSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clickedDownloads.push(this.download);
    });

    mockApi(({ method, path, body }) => {
      if (path === '/v1/me') {
        return Response.json(
          baseMe({
            memberships: [
              {
                weddingId: 'w1',
                role: 'owner',
                weddingNames: 'Ana & Marcos',
                timezone: 'America/Manaus',
                lifecycle: { blocked: false, deletionScheduledFor: null },
              },
            ],
          }),
        );
      }
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating(showQr));
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(
          baseBoard({
            // 19/12 00:00 e 21/12 12:00 em America/Manaus (UTC-4).
            window: { start: '2026-12-19T04:00:00Z', end: '2026-12-21T16:00:00Z' },
          }),
        );
      }
      if (path.startsWith('/v1/weddings/w1/guests/export')) {
        exportCalls.push(path);
        return new Promise<Response>((resolve) => {
          resolveExport = resolve;
        });
      }
      if (method === 'PATCH' && path === '/v1/weddings/w1/event-day-settings') {
        patchCalls.push(body);
        showQr = Boolean((body as { showQrOnSite?: boolean })?.showQrOnSite);
        return new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { unmount } = renderCheckIn();
    const qrSwitch = await screen.findByRole('switch', { name: 'Mostrar o QR no site' });
    expect(
      screen.getByText(
        'O QR aparece só de 19 de dez., 0h a 21 de dez., 12h, para grupos com alguém confirmado. Os convidados não são avisados.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Baixem a Lista da portaria antes da festa. Ela é o plano B se faltar sinal.',
      ),
    ).toBeInTheDocument();
    // Decisão 459(8) e 466: botão baixa o PDF direto sem who/columns, com proteção contra duplo clique (430).
    const doorBtn = screen.getByRole('button', { name: 'Baixar a Lista da portaria' });
    expect(doorBtn).toBeEnabled();
    act(() => {
      doorBtn.click();
      doorBtn.click();
    });
    await waitFor(() => expect(resolveExport).toBeDefined());
    expect(exportCalls).toEqual(['/v1/weddings/w1/guests/export?format=door_list']);
    resolveExport(
      new Response(new Blob(['%PDF-1.4']), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition':
            'attachment; filename="lista-da-portaria-ana-e-marcos-2026-12-20.pdf"',
        },
      }),
    );
    await waitFor(() =>
      expect(clickedDownloads).toEqual(['lista-da-portaria-ana-e-marcos-2026-12-20.pdf']),
    );
    anchorSpy.mockRestore();

    // Duplo clique síncrono no Switch envia apenas 1 PATCH (decisão 430).
    await waitFor(() => expect(qrSwitch).toBeEnabled());
    act(() => {
      qrSwitch.click();
      qrSwitch.click();
    });
    await waitFor(() => expect(resolvePatch).toBeDefined());
    expect(patchCalls).toEqual([{ showQrOnSite: true }]);
    resolvePatch(Response.json({ showTableOnSite: true, showQrOnSite: true }));
    await waitFor(() => expect(qrSwitch).toBeChecked());
    unmount();

    // Equipe do evento NUNCA vê a chave do QR nem o lembrete da Lista da portaria nem chama GET /seating.
    let seatingCalledForStaff = false;
    mockApi(({ path }) => {
      if (path === '/v1/me') {
        return Response.json(
          baseMe({
            activeProfile: null,
            memberships: [],
            profiles: [],
            eventStaffAccesses: [
              {
                weddingId: 'w1',
                state: 'open',
                windowStart: '2026-12-19T04:00:00Z',
                windowEnd: '2026-12-21T16:00:00Z',
                wedding: {
                  names: 'Ana & Marcos',
                  eventDate: '2026-12-20',
                  timezone: 'America/Manaus',
                  city: 'Manaus',
                  state: 'AM',
                },
              },
            ],
          }),
        );
      }
      if (path === '/v1/weddings/w1/seating') {
        seatingCalledForStaff = true;
        return Response.json(baseSeating());
      }
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const staffRender = renderCheckIn({ staffMode: true });
    await screen.findByRole('heading', { name: 'Ler o QR do convite' });
    expect(screen.queryByRole('switch', { name: 'Mostrar o QR no site' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Baixar a Lista da portaria' })).toBeNull();
    expect(seatingCalledForStaff).toBe(false);
    staffRender.unmount();

    // Casamento bloqueado: Switch do QR fechado, mas Lista da portaria segue liberada (CI RN14, Exportação RN13).
    mockApi(({ path }) => {
      if (path === '/v1/me') {
        return Response.json(
          baseMe({
            memberships: [
              {
                weddingId: 'w1',
                role: 'owner',
                weddingNames: 'Ana & Marcos',
                timezone: 'America/Sao_Paulo',
                lifecycle: { blocked: true, deletionScheduledFor: null },
              },
            ],
          }),
        );
      }
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(baseBoard({ mode: 'read_only', reason: 'blocked' }));
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    const blockedRender = renderCheckIn();
    expect(await screen.findByRole('switch', { name: 'Mostrar o QR no site' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Baixar a Lista da portaria' })).toBeEnabled();
    blockedRender.unmount();

    // Casamento sem data + Ver como o casal: texto sem data + Switch e Lista da portaria desabilitados.
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/site') return Response.json({ timezone: 'America/Sao_Paulo' });
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(baseBoard({ mode: 'read_only', reason: 'support', window: null }));
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn({
      area: { base: '/admin/ver-como/w1', weddingId: 'w1', kind: 'planner', support: true },
    });
    expect(
      await screen.findByText('Sem a data do casamento, o QR não aparece.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Mostrar o QR no site' })).toBeDisabled();
    expect(screen.getByText('Somente leitura no Ver como o casal.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Baixe a Lista da portaria antes da festa. Ela é o plano B se faltar sinal.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Baixar a Lista da portaria' })).toBeDisabled();
    void user;
  });

  it('dispara onSupportSessionEnded (max_duration) e onWeddingBlocked ao receber erro no placar (httpClientWithEtag)', async () => {
    const supportEnded = vi.fn();
    const blocked = vi.fn();
    const offSupport = onSupportSessionEnded(supportEnded);
    const offBlocked = onWeddingBlocked(blocked);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    try {
      let mode: 'support_ended' | 'blocked' = 'support_ended';
      mockApi(({ path }) => {
        if (path === '/v1/weddings/w1/check-in') {
          if (mode === 'support_ended') {
            return apiError({
              status: 403,
              body: { error: 'SUPPORT_SESSION_ENDED', reason: 'max_duration' },
            });
          }
          return apiError({ status: 403, body: { error: 'WEDDING_BLOCKED' } });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      });

      const first = renderHook(() => useCheckInBoard({ weddingId: 'w1', poll: false }), {
        wrapper,
      });
      await waitFor(() => expect(first.result.current.isError).toBe(true));
      expect(supportEnded).toHaveBeenCalledTimes(1);
      expect(supportEnded).toHaveBeenCalledWith('max_duration');
      first.unmount();

      mode = 'blocked';
      queryClient.clear();
      const second = renderHook(() => useCheckInBoard({ weddingId: 'w1', poll: false }), {
        wrapper,
      });
      await waitFor(() => expect(second.result.current.isError).toBe(true));
      expect(blocked).toHaveBeenCalledTimes(1);
      second.unmount();
    } finally {
      offSupport();
      offBlocked();
    }
  });

  it('no Ver como o casal, carrega o placar uma vez sem polling (decisão 478)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let boardCalls = 0;

    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/site') return Response.json({ timezone: 'America/Sao_Paulo' });
      if (path === '/v1/weddings/w1/seating') return Response.json(baseSeating());
      if (path === '/v1/weddings/w1/check-in') {
        boardCalls += 1;
        return Response.json(baseBoard({ mode: 'read_only', reason: 'support' }));
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn({
      area: { base: '/admin/ver-como/w1', weddingId: 'w1', kind: 'planner', support: true },
    });
    expect(await screen.findByText('Somente leitura no Ver como o casal.')).toBeInTheDocument();
    expect(boardCalls).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS * 3);
    });
    expect(boardCalls).toBe(1);
  });

  it('não reutiliza ETag ao trocar de casamento e pausa o polling com a aba oculta (CI RN10)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const requests: { path: string; ifNoneMatch: string | null }[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(rawUrl, 'http://localhost');
      const headers = new Headers(init?.headers);
      if (url.pathname.endsWith('/check-in')) {
        requests.push({ path: url.pathname, ifNoneMatch: headers.get('if-none-match') });
        const etag = url.pathname.includes('/w1/') ? '"etag-w1"' : '"etag-w2"';
        return new Response(JSON.stringify(baseBoard()), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ETag: etag },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result, rerender, unmount } = renderHook(
      ({ weddingId }: { weddingId: string }) => useCheckInBoard({ weddingId }),
      { initialProps: { weddingId: 'w1' }, wrapper },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests).toEqual([{ path: '/v1/weddings/w1/check-in', ifNoneMatch: null }]);

    // Troca para w2: não pode mandar o If-None-Match de w1.
    rerender({ weddingId: 'w2' });
    await waitFor(() =>
      expect(requests.some((r) => r.path === '/v1/weddings/w2/check-in')).toBe(true),
    );
    expect(requests.find((r) => r.path === '/v1/weddings/w2/check-in')?.ifNoneMatch).toBeNull();

    // Oculta a aba: polling para (refetchIntervalInBackground: false).
    const beforeHidden = requests.length;
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));

    try {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CHECK_IN_BOARD_POLL_MS * 3);
      });
      expect(requests.length).toBe(beforeHidden);
    } finally {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      unmount();
    }
  });
});
