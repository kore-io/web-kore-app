import { ToastProvider } from '@kore-io/design';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AreaProvider, type Area } from '../../../app/area';
import type {
  CheckInBoardResponse,
  CheckInGuestResponse,
  CheckInPartyResponse,
} from '../../../shared/api/generated/model';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi } from '../../../../tests/render-route';
import { CheckInPage } from './check-in-page';
import type { QrFrameDecoder } from './qr-decoder';

const SITE_URL = 'https://kore.com.br';
const VALID_TOKEN = 'AbCdEfGhIjKlMnOpQrSt12';

const baseBoard = (overrides: Partial<CheckInBoardResponse> = {}): CheckInBoardResponse => ({
  slug: 'ana-e-marcos',
  mode: 'live',
  reason: null,
  window: { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' },
  confirmedArrived: 1,
  confirmedTotal: 12,
  unconfirmedArrived: 0,
  revision: 'rev-1',
  ...overrides,
});

const baseParty = (overrides: Partial<CheckInPartyResponse> = {}): CheckInPartyResponse => ({
  partyId: 'p1',
  partyName: 'Família Moreira',
  guests: [
    {
      guestId: 'g1',
      name: 'Célia Moreira',
      isPlusOne: false,
      rsvpStatus: 'confirmed',
      table: { id: 't1', name: 'Mesa 7' },
      checkedInAt: null,
      checkedInBy: null,
    },
    {
      guestId: 'g2',
      name: 'Luiz Moreira',
      isPlusOne: false,
      rsvpStatus: 'confirmed',
      table: { id: 't1', name: 'Mesa 7' },
      checkedInAt: '2026-11-14T21:42:00Z',
      checkedInBy: { name: null },
    },
    {
      guestId: 'g3',
      name: null,
      isPlusOne: true,
      rsvpStatus: 'pending',
      table: null,
      checkedInAt: null,
      checkedInBy: null,
    },
  ],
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

function createMockMediaStream({ torch = false }: { torch?: boolean } = {}) {
  const stop = vi.fn();
  const applyConstraints = vi.fn().mockResolvedValue(undefined);
  const track = {
    stop,
    getCapabilities: () => (torch ? { torch: true } : {}),
    applyConstraints,
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, stop, applyConstraints };
}

function stubGetUserMedia(fn: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: fn },
  });
}

function renderCheckIn({
  area = { base: '/app', kind: 'couple' },
  staffMode = false,
  decoderFactory,
}: {
  area?: Area;
  staffMode?: boolean;
  decoderFactory?: () => Promise<QrFrameDecoder>;
} = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const initialPath = staffMode ? '/equipe/w1' : `${area.base}/dia-do-evento/check-in`;
  const router = createMemoryRouter(
    [
      {
        path: staffMode ? '/equipe/:weddingId' : `${area.base}/dia-do-evento/check-in`,
        element: (
          <CheckInPage
            staffMode={staffMode}
            siteUrl={SITE_URL}
            {...(decoderFactory && { decoderFactory })}
          />
        ),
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
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Check-in (W4; CI RN01–RN09, RN11–RN13, RN15–RN17; decisões 405–408, 430, 459, 462)', () => {
  it('não pede câmera ao montar, exibe aviso de privacidade, liga câmera com lanterna e desliga ao ocultar aba/trocar subaba/desmontar', async () => {
    const user = userEvent.setup();
    const { stream, stop, applyConstraints } = createMockMediaStream({ torch: true });
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    stubGetUserMedia(getUserMedia);

    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container, unmount } = renderCheckIn({
      decoderFactory: async () => ({ decode: async () => null }),
    });

    expect(await screen.findByRole('heading', { name: 'Ler o QR do convite' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'O Kore usa a câmera só para ler o QR. A imagem não sai do aparelho nem é guardada.',
      ),
    ).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }));
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    expect(await screen.findByLabelText('Câmera traseira lendo o QR')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Leiam o QR por aqui, não pela câmera do celular. A câmera comum abre o site do grupo neste aparelho.',
      ),
    ).toBeInTheDocument();

    // Lanterna
    await user.click(screen.getByRole('button', { name: 'Ligar a lanterna' }));
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
    expect(await screen.findByRole('button', { name: 'Desligar a lanterna' })).toBeInTheDocument();

    // Ocultar a aba desliga a câmera automaticamente (CI RN05).
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Ligar a câmera' })).toBeInTheDocument();

    // Religa e troca para "Chegaram e faltam": também desliga a câmera.
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }));
    expect(await screen.findByLabelText('Câmera traseira lendo o QR')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Chegaram e faltam' }));
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(2));
    expect(screen.getByText('1 de 12 confirmados chegou')).toBeInTheDocument();

    // Volta e desmonta com câmera ligada: também desliga.
    await user.click(screen.getByRole('radio', { name: 'Check-in' }));
    await user.click(screen.getByRole('button', { name: 'Ligar a câmera' }));
    expect(await screen.findByLabelText('Câmera traseira lendo o QR')).toBeInTheDocument();
    unmount();
    expect(stop).toHaveBeenCalledTimes(3);
  });

  it('trata permissão negada (Pena 62) e aparelho sem câmera (Pena 63) mantendo busca visível', async () => {
    const user = userEvent.setup();
    const getUserMedia = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
      .mockRejectedValueOnce(new DOMException('Missing', 'NotFoundError'));
    stubGetUserMedia(getUserMedia);

    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    await user.click(await screen.findByRole('button', { name: 'Ligar a câmera' }));
    expect(await screen.findByText('A câmera está bloqueada')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Buscar convidado ou grupo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Este aparelho não tem câmera disponível')).toBeInTheDocument();
    expect(screen.getByText('Busquem o convidado pelo nome.')).toBeInTheDocument();
  });

  it('rejeita QR inválido no aparelho sem chamar /lookup, foca busca e nunca diz acesso negado (CI RN05 e RN07)', async () => {
    const user = userEvent.setup();
    const { stream, stop } = createMockMediaStream();
    stubGetUserMedia(vi.fn().mockResolvedValue(stream));

    const lookupCalls: unknown[] = [];
    mockApi(({ path, body }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      if (path === '/v1/weddings/w1/check-in/lookup') {
        lookupCalls.push(body);
        return apiError({ status: 404, body: { error: 'CHECK_IN_QR_INVALID' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    let emitted = false;
    renderCheckIn({
      decoderFactory: async () => ({
        decode: async () => {
          if (emitted) return null;
          emitted = true;
          return `https://kore.com.br/outro-casal/grupo/${VALID_TOKEN}`;
        },
      }),
    });

    await user.click(await screen.findByRole('button', { name: 'Ligar a câmera' }));
    expect(await screen.findByText('Este QR não vale aqui')).toBeInTheDocument();
    expect(stop).toHaveBeenCalled();
    expect(lookupCalls).toHaveLength(0);
    expect(screen.queryByText(/acesso negado/i)).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByPlaceholderText('Buscar convidado ou grupo')),
    );
    expect(screen.getByRole('button', { name: 'Ler outro QR' })).toBeInTheDocument();
  });

  it('lê QR válido, marca/desfaz com via=qr (462), evita duplo clique (430), formata hora no fuso de Manaus e permite lote para a equipe (462)', async () => {
    const user = userEvent.setup();
    const { stream } = createMockMediaStream();
    stubGetUserMedia(vi.fn().mockResolvedValue(stream));

    let currentParty = baseParty();
    const calls: { method: string; path: string; body?: unknown }[] = [];
    let resolveArrive!: (response: Response) => void;
    let resolveBatch!: (response: Response) => void;

    mockApi(({ method, path, body }) => {
      calls.push({ method, path, body });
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
                windowStart: '2026-11-13T04:00:00Z',
                windowEnd: '2026-11-15T16:00:00Z',
                wedding: {
                  names: 'Ana & Marcos',
                  eventDate: '2026-11-14',
                  timezone: 'America/Manaus',
                  city: 'Manaus',
                  state: 'AM',
                },
              },
            ],
          }),
        );
      }
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      if (method === 'POST' && path === '/v1/weddings/w1/check-in/lookup') {
        return Response.json({
          ...currentParty,
          mode: 'live',
          reason: null,
        });
      }
      if (method === 'GET' && path === '/v1/weddings/w1/check-in/parties/p1') {
        return Response.json(currentParty);
      }
      if (method === 'PUT' && path === '/v1/weddings/w1/guests/g1/check-in') {
        return new Promise<Response>((resolve) => {
          resolveArrive = resolve;
        });
      }
      if (method === 'DELETE' && path.startsWith('/v1/weddings/w1/guests/g1/check-in')) {
        return new Response(null, { status: 204 });
      }
      if (method === 'POST' && path === '/v1/weddings/w1/check-in/arrivals') {
        return new Promise<Response>((resolve) => {
          resolveBatch = resolve;
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    let emitted = false;
    const { container } = renderCheckIn({
      staffMode: true,
      decoderFactory: async () => ({
        decode: async () => {
          if (emitted) return null;
          emitted = true;
          return `https://kore.com.br/ana-e-marcos/grupo/${VALID_TOKEN}`;
        },
      }),
    });

    await user.click(await screen.findByRole('button', { name: 'Ligar a câmera' }));
    const partyHeading = await screen.findByRole('heading', { name: 'Família Moreira' });
    expect(partyHeading).toBeInTheDocument();
    // Telas (Grupo lido): foco vai para o nome do grupo ao abrir o cartão.
    expect(partyHeading).toHaveFocus();
    // 21:42Z em America/Manaus (UTC-4) = 17h42 + Equipe (conta excluída) (RN17).
    expect(screen.getByText('Chegou às 17h42 · Equipe (conta excluída)')).toBeInTheDocument();
    expect(screen.getByText('Acompanhante')).toBeInTheDocument();
    expect(screen.getByText('Sem mesa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ler o próximo QR' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });

    // Duplo clique síncrono em Chegou (decisão 430): só 1 PUT com { via: 'qr' } (462).
    const celiaBtn = screen.getByRole('button', { name: 'Chegou: Célia Moreira' });
    act(() => {
      celiaBtn.click();
      celiaBtn.click();
    });
    await waitFor(() => expect(resolveArrive).toBeDefined());
    const arriveCalls = calls.filter(
      (c) => c.method === 'PUT' && c.path === '/v1/weddings/w1/guests/g1/check-in',
    );
    expect(arriveCalls).toHaveLength(1);
    expect(arriveCalls[0]?.body).toEqual({ via: 'qr' });

    resolveArrive(
      Response.json({
        guestId: 'g1',
        checkedInAt: '2026-11-14T22:10:00Z',
        checkedInBy: { name: 'Carla Dias' },
      }),
    );

    expect(await screen.findByText('Chegou às 18h10 · Carla Dias')).toBeInTheDocument();
    expect(celiaBtn).toHaveAttribute('aria-pressed', 'true');
    // Anúncio via aria-live e SEM Toast (Pena 65).
    expect(screen.getByText('Célia Moreira: chegou às 18h10.')).toBeInTheDocument();
    const toastRegion = screen.getByRole('region', { name: /Avisos/ });
    expect(toastRegion.querySelectorAll('li')).toHaveLength(0);
    expect(toastRegion.querySelector('.kore-toast__message')).toBeNull();

    // Desfazer manda DELETE com ?via=qr (decisão 462).
    await user.click(celiaBtn);
    await waitFor(() => expect(celiaBtn).toHaveAttribute('aria-pressed', 'false'));
    expect(
      calls.some(
        (c) => c.method === 'DELETE' && c.path === '/v1/weddings/w1/guests/g1/check-in?via=qr',
      ),
    ).toBe(true);
    expect(screen.getByText('Célia Moreira: chegada desfeita.')).toBeInTheDocument();

    // Lote "Marcar todos os confirmados" para a equipe (462) + trava de duplo clique (430).
    const batchBtn = screen.getByRole('button', { name: 'Marcar todos os confirmados' });
    act(() => {
      batchBtn.click();
      batchBtn.click();
    });
    await waitFor(() => expect(resolveBatch).toBeDefined());
    const batchCalls = calls.filter(
      (c) => c.method === 'POST' && c.path === '/v1/weddings/w1/check-in/arrivals',
    );
    expect(batchCalls).toHaveLength(1);
    expect(batchCalls[0]?.body).toEqual({ guestIds: ['g1', 'g2'], via: 'qr' });

    currentParty = baseParty({
      guests: baseParty().guests.map((g) =>
        g.guestId === 'g1'
          ? { ...g, checkedInAt: '2026-11-14T22:15:00Z', checkedInBy: { name: 'Carla Dias' } }
          : g,
      ),
    });
    resolveBatch(
      Response.json({
        marked: ['g1'],
        skipped: [{ guestId: 'g2', reason: 'already_checked_in' }],
      }),
    );
    expect(await screen.findByText('1 chegada marcada. 1 já estava marcada.')).toBeInTheDocument();
  });

  it('busca por nome abre grupo com via=search, permite Mudar de mesa, trata recusado (Tirar da mesa) e sem mesas (Pena 76–78)', async () => {
    const user = userEvent.setup();
    const declinedGuest: CheckInGuestResponse = {
      guestId: 'g4',
      name: 'Otávio Silva',
      isPlusOne: false,
      rsvpStatus: 'declined',
      table: { id: 't1', name: 'Mesa 7' },
      checkedInAt: null,
      checkedInBy: null,
    };
    const firstGuest = baseParty().guests[0];
    if (!firstGuest) throw new Error('Expected fixture guest');
    const party = baseParty({ guests: [firstGuest, declinedGuest] });
    const calls: { method: string; path: string; body?: unknown }[] = [];
    let tablesResponse = [
      { id: 't1', name: 'Mesa 7', seats: 8, occupied: 4 },
      { id: 't2', name: 'Mesa 4', seats: 2, occupied: 2 },
    ];
    let resolveSeat!: (response: Response) => void;

    mockApi(({ method, path, body }) => {
      calls.push({ method, path, body });
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        if (path.includes('q=vazio')) return Response.json({ data: [] });
        return Response.json({
          data: [
            {
              guestId: 'g1',
              partyId: 'p1',
              name: 'Célia Moreira',
              partyName: 'Família Moreira',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p1') return Response.json(party);
      if (path === '/v1/weddings/w1/check-in/tables')
        return Response.json({ data: tablesResponse });
      if (method === 'PUT' && path === '/v1/weddings/w1/guests/g1/check-in') {
        return Response.json({
          guestId: 'g1',
          checkedInAt: '2026-11-14T21:00:00Z',
          checkedInBy: { name: 'Ana Beatriz' },
        });
      }
      if (method === 'PUT' && path.endsWith('/seat')) {
        return new Promise<Response>((resolve) => {
          resolveSeat = resolve;
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    const searchInput = await screen.findByPlaceholderText('Buscar convidado ou grupo');
    await user.type(searchInput, 'vazio');
    expect(await screen.findByText('Nenhum convidado ou grupo com esse nome.')).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, 'celia');
    const results = await screen.findByRole('list', { name: 'Resultados da busca' });
    await user.click(
      within(results).getByRole('button', { name: /Célia Moreira · Família Moreira · Mesa 7/ }),
    );

    const partyHeading = await screen.findByRole('heading', { name: 'Família Moreira' });
    expect(partyHeading).toBeInTheDocument();
    // Telas (Grupo lido): foco vai para o nome do grupo ao abrir o cartão.
    expect(partyHeading).toHaveFocus();

    // Chegou pela busca envia via: 'search'.
    await user.click(screen.getByRole('button', { name: 'Chegou: Célia Moreira' }));
    await waitFor(() =>
      expect(
        calls.some(
          (c) =>
            c.method === 'PUT' &&
            c.path === '/v1/weddings/w1/guests/g1/check-in' &&
            JSON.stringify(c.body) === JSON.stringify({ via: 'search' }),
        ),
      ).toBe(true),
    );

    // Recusado: Mudar de mesa desabilitado com motivo do casal + Tirar da mesa funciona (RN11).
    const declinedChange = screen.getByRole('button', { name: 'Mudar Otávio Silva de mesa' });
    expect(declinedChange).toBeDisabled();
    expect(
      screen.getByText(
        'Quem recusou a presença não pode ser sentado. Para mudar, alterem a resposta em Convidados.',
      ),
    ).toBeInTheDocument();

    const removeTableBtn = screen.getByRole('button', { name: 'Tirar Otávio Silva da mesa' });
    act(() => {
      removeTableBtn.click();
      removeTableBtn.click();
    });
    await waitFor(() => expect(resolveSeat).toBeDefined());
    expect(
      calls.filter((c) => c.method === 'PUT' && c.path === '/v1/weddings/w1/guests/g4/seat'),
    ).toHaveLength(1);
    resolveSeat(Response.json({ guestId: 'g4', tableId: null }));
    expect(await screen.findByText('Otávio Silva ficou sem mesa.')).toBeInTheDocument();

    // Mudar de mesa via Dialog (com botão desabilitado antes de escolher, aviso de excesso e trava de duplo clique).
    await user.click(screen.getByRole('button', { name: 'Mudar Célia Moreira de mesa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mudar Célia Moreira de mesa' });
    const confirmBtn = within(dialog).getByRole('button', { name: 'Mudar de mesa' });
    expect(confirmBtn).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: 'Mesa 4 · 2 de 2 lugares' }));
    expect(confirmBtn).toBeEnabled();
    expect(
      within(dialog).getByText('Mesa 4 passa de 2 lugares. Dá para sentar mesmo assim.'),
    ).toBeInTheDocument();
    act(() => {
      confirmBtn.click();
      confirmBtn.click();
    });
    await waitFor(() =>
      expect(
        calls.filter((c) => c.method === 'PUT' && c.path === '/v1/weddings/w1/guests/g1/seat'),
      ).toHaveLength(1),
    );
    resolveSeat(Response.json({ guestId: 'g1', tableId: 't2' }));
    expect(await screen.findByText('Célia Moreira foi para Mesa 4.')).toBeInTheDocument();

    // Sem mesas cadastradas mostra o vazio Pena 77.
    tablesResponse = [];
    await user.click(screen.getByRole('button', { name: 'Mudar Célia Moreira de mesa' }));
    const emptyDialog = await screen.findByRole('dialog', { name: 'Mudar Célia Moreira de mesa' });
    expect(await within(emptyDialog).findByText('Ainda não há mesas.')).toBeInTheDocument();
    expect(
      within(emptyDialog).getByText(
        'Quem monta o mapa cria as mesas. Por enquanto, só dá para deixar sem mesa.',
      ),
    ).toBeInTheDocument();
  });

  it('exibe modo de teste (sem data com link para Dados básicos) e trava bloqueado/exclusão/Ver como o casal (RN02, RN12)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(baseBoard({ mode: 'test', reason: 'no_date', window: null }));
      }
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        return Response.json({
          data: [
            {
              guestId: 'g1',
              partyId: 'p1',
              name: 'Célia Moreira',
              partyName: 'Família Moreira',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p1') return Response.json(baseParty());
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    expect(await screen.findByText('Modo de teste: nada é gravado.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'O casamento ainda não tem data. Informem a data em Dados básicos para gravar as chegadas.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Dados básicos' })).toHaveAttribute(
      'href',
      '/app/site',
    );

    await user.type(screen.getByPlaceholderText('Buscar convidado ou grupo'), 'celia');
    await user.click(await screen.findByRole('button', { name: /Célia Moreira/ }));
    expect(await screen.findByRole('button', { name: 'Chegou: Célia Moreira' })).toBeDisabled();
    expect(screen.getByText('Indisponível no modo de teste.')).toBeInTheDocument();
    // No modo de teste do casal, Mudar de mesa continua liberado.
    expect(screen.getByRole('button', { name: 'Mudar Célia Moreira de mesa' })).toBeEnabled();
  });

  it('no Ver como o casal (support), desabilita Chegou, Marcar todos e Mudar de mesa sem faixa de modo de teste (RN12)', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/site') return Response.json({ timezone: 'America/Sao_Paulo' });
      if (path === '/v1/weddings/w1/check-in') {
        return Response.json(baseBoard({ mode: 'read_only', reason: 'support' }));
      }
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        return Response.json({
          data: [
            {
              guestId: 'g1',
              partyId: 'p1',
              name: 'Célia Moreira',
              partyName: 'Família Moreira',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p1') {
        return Response.json(
          baseParty({
            guests: [
              ...baseParty().guests,
              {
                guestId: 'g4',
                name: 'Otávio Silva',
                isPlusOne: false,
                rsvpStatus: 'declined',
                table: { id: 't1', name: 'Mesa 7' },
                checkedInAt: null,
                checkedInBy: null,
              },
            ],
          }),
        );
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn({
      area: { base: '/admin/ver-como/w1', weddingId: 'w1', kind: 'planner', support: true },
    });
    await screen.findByPlaceholderText('Buscar convidado ou grupo');
    expect(screen.queryByText('Modo de teste: nada é gravado.')).toBeNull();

    await user.type(screen.getByPlaceholderText('Buscar convidado ou grupo'), 'celia');
    await user.click(await screen.findByRole('button', { name: /Célia Moreira/ }));
    expect(await screen.findByRole('button', { name: 'Chegou: Célia Moreira' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Marcar todos os confirmados' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mudar Célia Moreira de mesa' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tirar Otávio Silva da mesa' })).toBeDisabled();
    expect(screen.getAllByText('Somente leitura no Ver como o casal.').length).toBeGreaterThan(0);
  });

  it('em queda curta tenta 3 vezes em memória (5s, 15s, 40s) sem marcar otimisticamente e oferece Tentar de novo (CI RN13, Pena 74)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    let arriveAttempts = 0;
    let shouldSucceed = false;
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        return Response.json({
          data: [
            {
              guestId: 'g1',
              partyId: 'p1',
              name: 'Célia Moreira',
              partyName: 'Família Moreira',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p1') return Response.json(baseParty());
      if (method === 'PUT' && path === '/v1/weddings/w1/guests/g1/check-in') {
        arriveAttempts += 1;
        if (!shouldSucceed) {
          return Promise.reject(new TypeError('Failed to fetch'));
        }
        return Response.json({
          guestId: 'g1',
          checkedInAt: '2026-11-14T21:00:00Z',
          checkedInBy: { name: 'Ana Beatriz' },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    await user.type(await screen.findByPlaceholderText('Buscar convidado ou grupo'), 'celia');
    await user.click(await screen.findByRole('button', { name: /Célia Moreira/ }));

    const btn = await screen.findByRole('button', { name: 'Chegou: Célia Moreira' });
    // Simula aparelho realmente offline no navegador (onlineManager = false):
    // com networkMode: 'always', a mutação NÃO fica pausada no React Query.
    onlineManager.setOnline(false);
    await user.click(btn);

    expect(await screen.findByText('Sem conexão. Tentando de novo…')).toBeInTheDocument();
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    // 3 tentativas em memória: 5s + 15s + 40s (1 inicial + 3 retries = 4 pedidos).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      await vi.advanceTimersByTimeAsync(15_000);
      await vi.advanceTimersByTimeAsync(40_000);
    });

    expect(arriveAttempts).toBe(4);
    expect(await screen.findByText('Sem internet')).toBeInTheDocument();
    expect(
      screen.getByText(
        'A chegada não foi marcada e nada fica guardado neste aparelho. Usem a lista impressa e tentem de novo quando o sinal voltar.',
      ),
    ).toBeInTheDocument();
    expect(btn).toBeEnabled();
    expect(btn).not.toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    // Quando o sinal volta, nenhum PUT dispara sozinho; só ao clicar em "Tentar de novo".
    shouldSucceed = true;
    onlineManager.setOnline(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(arriveAttempts).toBe(4);
    expect(btn).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'true'));
  });

  it('ordena confirmados primeiro, foca o nome do grupo e usa o fuso do casamento (Manaus) na hora da chegada', async () => {
    const user = userEvent.setup();
    mockApi(({ path }) => {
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
      if (path === '/v1/weddings/w1/check-in') return Response.json(baseBoard());
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        return Response.json({
          data: [
            {
              guestId: 'g-conf-1',
              partyId: 'p-order',
              name: 'Célia Moreira',
              partyName: 'Família Ordem',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p-order') {
        return Response.json({
          partyId: 'p-order',
          partyName: 'Família Ordem',
          guests: [
            {
              guestId: 'g-pend',
              name: 'Pedro Pendente',
              isPlusOne: false,
              rsvpStatus: 'pending',
              table: null,
              checkedInAt: null,
              checkedInBy: null,
            },
            {
              guestId: 'g-decl',
              name: 'Otávio Recusado',
              isPlusOne: false,
              rsvpStatus: 'declined',
              table: null,
              checkedInAt: null,
              checkedInBy: null,
            },
            {
              guestId: 'g-conf-1',
              name: 'Célia Moreira',
              isPlusOne: false,
              rsvpStatus: 'confirmed',
              table: { id: 't1', name: 'Mesa 7' },
              // 21:42Z = 17h42 em America/Manaus (UTC-4), não 18h42 (SP).
              checkedInAt: '2026-11-14T21:42:00Z',
              checkedInBy: { name: 'Carla Dias' },
            },
            {
              guestId: 'g-conf-2',
              name: 'Luiz Moreira',
              isPlusOne: false,
              rsvpStatus: 'confirmed',
              table: { id: 't1', name: 'Mesa 7' },
              checkedInAt: null,
              checkedInBy: null,
            },
          ],
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    await user.type(await screen.findByPlaceholderText('Buscar convidado ou grupo'), 'celia');
    await user.click(await screen.findByRole('button', { name: /Célia Moreira/ }));

    const heading = await screen.findByRole('heading', { name: 'Família Ordem' });
    expect(heading).toHaveFocus();

    const names = [...document.querySelectorAll('.kore-check-in__guest-name')].map(
      (el) => el.textContent,
    );
    expect(names).toEqual(['Célia Moreira', 'Luiz Moreira', 'Pedro Pendente', 'Otávio Recusado']);
    expect(screen.getByText('Chegou às 17h42 · Carla Dias')).toBeInTheDocument();
  });

  it('mostra erro de carga do Check-in e 429 da busca/leitura e 409 CHECK_IN_CLOSED (Pena 79 e 2026-12-10 #11)', async () => {
    const user = userEvent.setup();
    let boardFail = true;
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(baseMe());
      if (path === '/v1/weddings/w1/check-in') {
        if (boardFail) return apiError({ status: 500, body: { error: 'INTERNAL' } });
        return Response.json(baseBoard());
      }
      if (path.startsWith('/v1/weddings/w1/check-in/search')) {
        if (path.includes('q=limite')) {
          return apiError({ status: 429, body: { error: 'RATE_LIMITED' } });
        }
        return Response.json({
          data: [
            {
              guestId: 'g1',
              partyId: 'p1',
              name: 'Célia Moreira',
              partyName: 'Família Moreira',
              rsvpStatus: 'confirmed',
              tableName: 'Mesa 7',
              checkedInAt: null,
            },
          ],
        });
      }
      if (path === '/v1/weddings/w1/check-in/parties/p1') {
        return Response.json(
          baseParty({
            guests: [
              {
                guestId: 'g3',
                name: 'Pedro Pendente',
                isPlusOne: false,
                rsvpStatus: 'pending',
                table: null,
                checkedInAt: null,
                checkedInBy: null,
              },
            ],
          }),
        );
      }
      if (method === 'PUT' && path === '/v1/weddings/w1/guests/g3/check-in') {
        return apiError({ status: 409, body: { error: 'CHECK_IN_CLOSED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderCheckIn();
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    boardFail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    const searchInput = await screen.findByPlaceholderText('Buscar convidado ou grupo');
    await user.type(searchInput, 'limite');
    expect(
      await screen.findByText(
        'Muitas buscas em pouco tempo. Esperem um instante e tentem de novo.',
      ),
    ).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, 'pedro');
    await user.click(await screen.findByRole('button', { name: /Célia Moreira/ }));
    // Grupo sem ninguém confirmado: botão desabilitado + motivo Pena 67.
    expect(
      await screen.findByRole('button', { name: 'Marcar todos os confirmados' }),
    ).toBeDisabled();
    expect(
      screen.getByText('Ninguém deste grupo confirmou. Marquem as pessoas uma a uma.'),
    ).toBeInTheDocument();

    // 409 CHECK_IN_CLOSED
    await user.click(screen.getByRole('button', { name: 'Chegou: Pedro Pendente' }));
    expect(
      await screen.findByText('O check-in não grava fora do dia do evento. Atualizem a tela.'),
    ).toBeInTheDocument();
  });
});
