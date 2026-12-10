import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SeatingResponse } from '../../../shared/api/generated/model';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

afterEach(() => {
  vi.unstubAllGlobals();
});

const lifecycleOf = (overrides: Record<string, unknown> = {}) => ({
  status: 'published',
  endDate: '2027-02-14',
  graceUntil: null,
  expiredAt: null,
  paidThrough: '2027-02-14',
  deletionScheduledFor: null,
  blocked: false,
  ...overrides,
});

const coupleMe = (lifecycle: Record<string, unknown> = {}) => ({
  user: {
    id: 'u1',
    name: 'Ana Beatriz',
    email: 'ana@exemplo.com',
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
      timezone: 'America/Sao_Paulo',
      lifecycle: lifecycleOf(lifecycle),
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const plannerMe = (lifecycle: Record<string, unknown> = {}) => ({
  user: {
    id: 'u2',
    name: 'Juliana Prado',
    email: 'juliana@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: 'planner',
  authenticatedAt: '2026-11-05T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      role: 'collaborator',
      weddingName: 'Ana & Marcos',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
      timezone: 'America/Sao_Paulo',
      lifecycle: lifecycleOf(lifecycle),
    },
  ],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
  referrer: null,
  plannerSignupEnabled: true,
});

const baseSeating = (overrides: Partial<SeatingResponse> = {}): SeatingResponse => ({
  tables: [
    { id: 't1', name: 'Mesa 1', seats: 2, occupied: 2, version: 1 },
    { id: 't2', name: 'Padrinhos', seats: 4, occupied: 5, version: 2 },
  ],
  guests: [
    {
      guestId: 'g1',
      partyId: 'p1',
      partyName: 'Família Moreira',
      name: 'Sandra Moreira',
      rsvpStatus: 'confirmed',
      isPlusOne: false,
      ageGroup: 'adult',
      tableId: 't1',
    },
    {
      guestId: 'g2',
      partyId: 'p1',
      partyName: 'Família Moreira',
      name: 'Bento Moreira',
      rsvpStatus: 'pending',
      isPlusOne: false,
      ageGroup: 'baby',
      tableId: 't1',
    },
    {
      guestId: 'g3',
      partyId: 'p2',
      partyName: 'Família Silva',
      name: 'Carlos Silva',
      rsvpStatus: 'confirmed',
      isPlusOne: false,
      ageGroup: 'adult',
      tableId: null,
    },
    {
      guestId: 'g4',
      partyId: 'p2',
      partyName: 'Família Silva',
      name: null,
      rsvpStatus: 'pending',
      isPlusOne: true,
      ageGroup: null,
      tableId: null,
    },
  ],
  attention: [],
  totals: { seated: 2, unseated: 2, freeSeats: 0 },
  settings: { showTableOnSite: false, showQrOnSite: false },
  ...overrides,
});

function setupApi({
  me = coupleMe(),
  seating = baseSeating(),
  songsEnabled = true,
  onRequest,
}: {
  me?: object;
  seating?: SeatingResponse | (() => Response | Promise<Response>);
  songsEnabled?: boolean;
  onRequest?: (call: {
    method: string;
    path: string;
    body: unknown;
  }) => Response | Promise<Response> | undefined;
} = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    calls.push({ method, path, body });
    const custom = onRequest?.({ method, path, body });
    if (custom) return custom;
    if (path === '/v1/me') return Response.json(me);
    if (path.startsWith('/v1/me/notifications/unread-count')) {
      return Response.json({ unreadCount: 0 });
    }
    if (path === '/v1/weddings/w1/site') {
      return Response.json({
        status: 'published',
        eventDate: '2026-11-14',
        timezone: 'America/Sao_Paulo',
        songQuestion: { enabled: songsEnabled },
      });
    }
    if (path === '/v1/weddings/w1/seating' && method === 'GET') {
      return typeof seating === 'function' ? seating() : Response.json(seating);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Dia do evento › Mapa de mesas (W1; MM RN01 a RN10; decisões 410, 459 e 460)', () => {
  it('mostra Skeleton enquanto carrega (463(2)) e cartões de mesa que abrem e fecham no celular (407 e 463(1))', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      media: '(min-width: 64rem)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    let resolveSeating!: (response: Response) => void;
    setupApi({
      seating: () =>
        new Promise<Response>((resolve) => {
          resolveSeating = resolve;
        }),
    });

    const { container } = renderRoute({ url: '/app/dia-do-evento/mapa' });
    expect(await screen.findByRole('status', { name: 'Carregando as mesas' })).toBeInTheDocument();

    resolveSeating(Response.json(baseSeating()));
    const toggle = await screen.findByRole('button', { name: 'Mesa 1' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Sandra Moreira')).toBeNull();

    // Abre o cartão da mesa no celular e mostra os sentados + nota dos bebês.
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Sandra Moreira')).toBeInTheDocument();
    expect(screen.getByText('Bebês não contam nos lugares.')).toBeInTheDocument();
    await expectNoA11yViolations({ container });

    // Fecha de novo.
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Sandra Moreira')).toBeNull();

    // Busca por convidado sentado abre a mesa que casa.
    await user.type(screen.getByRole('searchbox', { name: 'Buscar convidado ou mesa' }), 'Sandra');
    expect(screen.getByText('Sandra Moreira')).toBeInTheDocument();
  });

  it('mostra Dia do evento entre Presentes e Músicas na Sidebar, redireciona /dia-do-evento para /mapa e passa no axe', async () => {
    setupApi({ songsEnabled: true });
    const { router, container } = renderRoute({ url: '/app/dia-do-evento' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/dia-do-evento/mapa'));

    const nav = screen.getAllByRole('navigation', { name: 'Menu principal' })[0] as HTMLElement;
    await within(nav).findByRole('link', { name: 'Músicas' });
    const labels = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels.indexOf('Dia do evento')).toBe(labels.indexOf('Presentes') + 1);
    expect(labels.indexOf('Músicas')).toBe(labels.indexOf('Dia do evento') + 1);

    const tabs = screen.getByRole('navigation', { name: 'Dia do evento' });
    expect(within(tabs).getByRole('link', { name: 'Mapa de mesas' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: 'Check-in' })).toHaveAttribute(
      'href',
      '/app/dia-do-evento/check-in',
    );

    // Mesas, ocupação, selos (Pendente, Bebê), nota de bebê e acompanhante sem nome.
    expect(await screen.findByText('2 de 2 lugares')).toBeInTheDocument();
    expect(screen.getByText('Mesa cheia')).toBeInTheDocument();
    expect(screen.getByText('1 pessoa a mais do que os lugares')).toBeInTheDocument();
    expect(screen.getByText('Bebês não contam nos lugares.')).toBeInTheDocument();
    expect(screen.getAllByText('Pendente').length).toBeGreaterThan(0);
    expect(screen.getByText('Acompanhante')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ações de Mesa 1' })).toBeInTheDocument();

    // 460 #3: Sem mesa tem só busca, sem filtro de resposta.
    expect(screen.getByRole('searchbox', { name: 'Buscar convidado ou mesa' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('mostra os estados vazios corretos para casal e cerimonialista (Pena 3, 4 e 5)', async () => {
    const user = userEvent.setup();
    setupApi({
      seating: baseSeating({
        tables: [],
        guests: [],
        totals: { seated: 0, unseated: 0, freeSeats: 0 },
      }),
    });
    const { router } = renderRoute({ url: '/app/dia-do-evento/mapa' });
    expect(
      await screen.findByText('Vocês ainda não têm convidados para sentar.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Quem recusou a presença não entra nas mesas.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ir para Convidados' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/convidados'));
  });

  it('sem mesas com convidados, mostra vazio de mesas na versão da cerimonialista; todos sentados mostra Todo mundo já tem mesa.', async () => {
    setupApi({
      me: plannerMe(),
      seating: baseSeating({
        tables: [],
        guests: [
          {
            guestId: 'g3',
            partyId: 'p2',
            partyName: 'Família Silva',
            name: 'Carlos Silva',
            rsvpStatus: 'confirmed',
            isPlusOne: false,
            ageGroup: 'adult',
            tableId: null,
          },
        ],
        totals: { seated: 0, unseated: 1, freeSeats: 0 },
      }),
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/dia-do-evento/mapa' });
    expect(await screen.findByText('Este casamento ainda não tem mesas.')).toBeInTheDocument();

    setupApi({
      seating: baseSeating({
        guests: [
          {
            guestId: 'g1',
            partyId: 'p1',
            partyName: 'Família Moreira',
            name: 'Sandra Moreira',
            rsvpStatus: 'confirmed',
            isPlusOne: false,
            ageGroup: 'adult',
            tableId: 't1',
          },
        ],
        totals: { seated: 1, unseated: 0, freeSeats: 5 },
      }),
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    expect(await screen.findByText('Todo mundo já tem mesa.')).toBeInTheDocument();
  });

  it('liga a chave Mostrar a mesa no site (sem aviso de rascunho; 460 #5) e evita duplo clique (430)', async () => {
    let showTableOnSite = false;
    let resolvePatch!: (response: Response) => void;
    const calls = setupApi({
      seating: () =>
        Response.json(baseSeating({ settings: { showTableOnSite, showQrOnSite: false } })),
      onRequest: ({ method, path }) => {
        if (method === 'PATCH' && path === '/v1/weddings/w1/event-day-settings') {
          return new Promise<Response>((resolve) => {
            resolvePatch = (response) => {
              showTableOnSite = true;
              resolve(response);
            };
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    const toggle = await screen.findByRole('switch', { name: 'Mostrar a mesa no site' });
    expect(screen.getByText(/Os convidados não são avisados\./)).toBeInTheDocument();
    expect(screen.queryByText(/rascunho/i)).not.toBeInTheDocument();

    // Dois cliques no mesmo tick (antes do disabled no redesenho): 1 PATCH só (430).
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(
        calls.filter((call) => call.path === '/v1/weddings/w1/event-day-settings'),
      ).toHaveLength(1),
    );
    resolvePatch(Response.json({ showTableOnSite: true, showQrOnSite: false }));
    await waitFor(() => expect(toggle).toBeChecked());
    expect(calls.filter((call) => call.path === '/v1/weddings/w1/event-day-settings')).toHaveLength(
      1,
    );
  });

  it('cria mesa com validação local, trata TABLE_NAME_TAKEN e bloqueia clique duplo (430)', async () => {
    const user = userEvent.setup();
    let attempt = 0;
    let resolveCreate!: (response: Response) => void;
    const calls = setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/seating-tables') {
          attempt += 1;
          if (attempt === 1) {
            return apiError({ status: 409, body: { error: 'TABLE_NAME_TAKEN' } });
          }
          return new Promise<Response>((resolve) => {
            resolveCreate = resolve;
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Nova mesa' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova mesa' });

    const nameInput = within(dialog).getByLabelText('Nome da mesa');
    const seatsInput = within(dialog).getByLabelText('Lugares');
    await user.clear(seatsInput);
    await user.type(seatsInput, '0');
    await user.click(within(dialog).getByRole('button', { name: 'Criar mesa' }));
    expect(within(dialog).getByText('Deem um nome à mesa.')).toBeInTheDocument();
    expect(within(dialog).getByText('Informem de 1 a 50 lugares.')).toBeInTheDocument();

    await user.type(nameInput, 'Mesa 1');
    await user.clear(seatsInput);
    await user.type(seatsInput, '8');
    await user.click(within(dialog).getByRole('button', { name: 'Criar mesa' }));
    expect(
      await within(dialog).findByText('Já existe uma mesa com este nome.'),
    ).toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, 'Mesa 3');
    const submit = within(dialog).getByRole('button', { name: 'Criar mesa' });
    await user.click(submit);
    await user.click(submit);
    expect(
      calls.filter((call) => call.method === 'POST' && call.path.endsWith('/seating-tables')),
    ).toHaveLength(2);

    resolveCreate(Response.json({ id: 't3', name: 'Mesa 3', seats: 8, occupied: 0, version: 1 }));
    expect(await screen.findByText('Mesa criada.')).toBeInTheDocument();
  });

  it('edita mesa, trata 409 SEATING_TABLE_VERSION_CONFLICT e bloqueia clique duplo (Pena 19 e 430)', async () => {
    const user = userEvent.setup();
    let getCount = 0;
    const versionsSent: number[] = [];
    let resolveSecondPatch!: (response: Response) => void;
    setupApi({
      seating: () => {
        getCount += 1;
        return Response.json(
          baseSeating({
            tables: [
              {
                id: 't1',
                name: getCount === 1 ? 'Mesa 1' : 'Mesa 1 atualizada',
                seats: getCount === 1 ? 2 : 6,
                occupied: 2,
                version: getCount === 1 ? 1 : 2,
              },
            ],
          }),
        );
      },
      onRequest: ({ method, path, body }) => {
        if (method === 'PATCH' && path === '/v1/weddings/w1/seating-tables/t1') {
          const payload = body as { version: number };
          versionsSent.push(payload.version);
          if (payload.version === 1) {
            return apiError({ status: 409, body: { error: 'SEATING_TABLE_VERSION_CONFLICT' } });
          }
          return new Promise<Response>((resolve) => {
            resolveSecondPatch = resolve;
          });
        }
        return undefined;
      },
    });

    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Mesa 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Editar mesa' }));

    const dialog = await screen.findByRole('dialog', { name: 'Editar mesa' });
    await user.click(within(dialog).getByRole('button', { name: 'Salvar alterações' }));

    expect(
      await within(dialog).findByText(
        'Outra pessoa mudou esta mesa. Confiram os dados e salvem de novo.',
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByLabelText('Nome da mesa')).toHaveValue('Mesa 1 atualizada'),
    );

    await user.clear(within(dialog).getByLabelText('Nome da mesa'));
    await user.type(within(dialog).getByLabelText('Nome da mesa'), 'Mesa 1 final');
    const saveButton = within(dialog).getByRole('button', { name: 'Salvar alterações' });
    await user.click(saveButton);
    await user.click(saveButton);
    expect(versionsSent).toEqual([1, 2]);

    resolveSecondPatch(
      Response.json({
        id: 't1',
        name: 'Mesa 1 final',
        seats: 6,
        occupied: 2,
        version: 3,
      }),
    );
    expect(await screen.findByText('Alterações salvas.')).toBeInTheDocument();
  });

  it('remove mesa com contagem de pessoas e bloqueia duplo clique (Pena 17, 430 e 463(3))', async () => {
    const user = userEvent.setup();
    let resolveRemove!: (response: Response) => void;
    const calls = setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'DELETE' && path === '/v1/weddings/w1/seating-tables/t1') {
          return new Promise<Response>((resolve) => {
            resolveRemove = resolve;
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Mesa 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remover mesa' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Remover Mesa 1?' });
    expect(
      within(dialog).getByText(
        'As 2 pessoas sentadas nela voltam para “sem mesa”. Não dá para desfazer.',
      ),
    ).toBeInTheDocument();

    const confirm = within(dialog).getByRole('button', { name: 'Remover mesa' });
    await user.click(confirm);
    await user.click(confirm);
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(1);
    resolveRemove(new Response(null, { status: 204 }));
    expect(await screen.findByText('Mesa removida.')).toBeInTheDocument();
  });

  it('senta um convidado (aviso de excesso + clique duplo) e senta em lote com skipped e clique duplo (Pena 11, 12, 18, 20; 430 e 463(3))', async () => {
    const user = userEvent.setup();
    let resolveSeat!: (response: Response) => void;
    let resolveBatch!: (response: Response) => void;
    const calls = setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'PUT' && path === '/v1/weddings/w1/guests/g3/seat') {
          return new Promise<Response>((resolve) => {
            resolveSeat = resolve;
          });
        }
        if (method === 'POST' && path === '/v1/weddings/w1/seating/assignments') {
          return new Promise<Response>((resolve) => {
            resolveBatch = resolve;
          });
        }
        return undefined;
      },
    });

    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Sentar Carlos Silva na mesa…' }));

    const dialog = await screen.findByRole('dialog', { name: 'Escolher a mesa' });
    await user.click(within(dialog).getByRole('radio', { name: 'Mesa 1 · 2 de 2 lugares' }));
    expect(
      within(dialog).getByText('Mesa 1 passa de 2 lugares. Dá para sentar mesmo assim.'),
    ).toBeInTheDocument();
    const confirmSingle = within(dialog).getByRole('button', { name: 'Sentar' });
    fireEvent.click(confirmSingle);
    fireEvent.click(confirmSingle);
    await waitFor(() => expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1));
    resolveSeat(Response.json({ guestId: 'g3', tableId: 't1' }));
    expect(await screen.findByText('Carlos Silva foi para Mesa 1.')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(1);

    // Seleção múltipla do grupo inteiro pela caixa do grupo (460 #2) + trava de duplo clique (430)
    await user.click(screen.getByRole('checkbox', { name: 'Selecionar Família Silva' }));
    expect(screen.getByText('2 pessoas selecionadas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sentar na mesa…' }));

    const batchDialog = await screen.findByRole('dialog', { name: 'Escolher a mesa' });
    await user.click(
      within(batchDialog).getByRole('radio', { name: 'Padrinhos · 5 de 4 lugares' }),
    );
    const confirmBatch = within(batchDialog).getByRole('button', { name: 'Sentar' });
    await user.click(confirmBatch);
    await user.click(confirmBatch);
    expect(
      calls.filter((call) => call.path === '/v1/weddings/w1/seating/assignments'),
    ).toHaveLength(1);
    resolveBatch(
      Response.json({
        seated: ['g3'],
        skipped: [{ guestId: 'g4', reason: 'declined' }],
      }),
    );
    expect(
      await screen.findByText('1 pessoa foi para Padrinhos. 1 ficou de fora: recusou a presença.'),
    ).toBeInTheDocument();
  });

  it('divide o sentar em lote acima de 200 pessoas em mais de um pedido sem perder ninguém', async () => {
    const user = userEvent.setup();
    const guests = Array.from({ length: 230 }, (_, index) => ({
      guestId: `g-${index + 1}`,
      partyId: 'p-big',
      partyName: 'Grande Grupo',
      name: `Pessoa ${index + 1}`,
      rsvpStatus: 'confirmed' as const,
      isPlusOne: false,
      ageGroup: 'adult' as const,
      tableId: null,
    }));
    const batchSizes: number[] = [];
    setupApi({
      seating: baseSeating({
        guests,
        totals: { seated: 0, unseated: 230, freeSeats: 6 },
      }),
      onRequest: ({ method, path, body }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/seating/assignments') {
          const payload = body as { guestIds: string[] };
          batchSizes.push(payload.guestIds.length);
          return Response.json({ seated: payload.guestIds, skipped: [] });
        }
        return undefined;
      },
    });

    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('checkbox', { name: 'Selecionar Grande Grupo' }));
    expect(screen.getByText('230 pessoas selecionadas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sentar na mesa…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Escolher a mesa' });
    await user.click(within(dialog).getByRole('radio', { name: 'Padrinhos · 5 de 4 lugares' }));
    await user.click(within(dialog).getByRole('button', { name: 'Sentar' }));

    expect(await screen.findByText('230 pessoas foram para Padrinhos.')).toBeInTheDocument();
    expect(batchSizes).toEqual([200, 30]);
  });

  it('mostra Precisa de atenção provando RN07 (recusado e lixeira só têm Tirar da mesa; restaurado tem as 3) e trava duplo clique no Ok (430)', async () => {
    const user = userEvent.setup();
    let resolveAck!: (response: Response) => void;
    const calls = setupApi({
      seating: baseSeating({
        attention: [
          {
            guestId: 'g10',
            partyId: 'p10',
            partyName: 'Família A',
            name: 'Otávio',
            isPlusOne: false,
            reason: 'declined',
            tableId: 't1',
          },
          {
            guestId: 'g12',
            partyId: 'p12',
            partyName: 'Família C',
            name: 'Paulo',
            isPlusOne: false,
            reason: 'trashed',
            tableId: 't1',
          },
          {
            guestId: 'g11',
            partyId: 'p11',
            partyName: 'Família B',
            name: 'Marina',
            isPlusOne: false,
            reason: 'restored',
            tableId: 't2',
          },
        ],
      }),
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/guests/g11/seat/acknowledge') {
          return new Promise<Response>((resolve) => {
            resolveAck = resolve;
          });
        }
        if (method === 'PUT' && path === '/v1/weddings/w1/guests/g10/seat') {
          return Response.json({ guestId: 'g10', tableId: null });
        }
        return undefined;
      },
    });

    renderRoute({ url: '/app/dia-do-evento/mapa' });
    expect(await screen.findByRole('heading', { name: 'Precisa de atenção' })).toBeInTheDocument();

    // RN07: recusado e lixeira têm APENAS "Tirar da mesa" (sem "Mudar de mesa" nem "Ok").
    const declinedRow = screen.getByText('Otávio · Mesa 1').closest('li') as HTMLElement;
    expect(within(declinedRow).getByText('Recusou a presença')).toBeInTheDocument();
    expect(
      within(declinedRow).getByRole('button', { name: 'Tirar Otávio da mesa' }),
    ).toBeInTheDocument();
    expect(within(declinedRow).queryByRole('button', { name: /Mudar/ })).toBeNull();
    expect(within(declinedRow).queryByRole('button', { name: /^Ok/ })).toBeNull();

    const trashedRow = screen.getByText('Paulo · Mesa 1').closest('li') as HTMLElement;
    expect(within(trashedRow).getByText('Está na lixeira')).toBeInTheDocument();
    expect(
      within(trashedRow).getByRole('button', { name: 'Tirar Paulo da mesa' }),
    ).toBeInTheDocument();
    expect(within(trashedRow).queryByRole('button', { name: /Mudar/ })).toBeNull();
    expect(within(trashedRow).queryByRole('button', { name: /^Ok/ })).toBeNull();

    // RN07 + 410(3): restaurado tem Mudar de mesa, Tirar da mesa e Ok (com trava de duplo clique).
    const restoredRow = screen.getByText('Marina · Padrinhos').closest('li') as HTMLElement;
    expect(within(restoredRow).getByText('Voltou da lixeira')).toBeInTheDocument();
    expect(
      within(restoredRow).getByRole('button', { name: 'Mudar Marina de mesa' }),
    ).toBeInTheDocument();
    expect(
      within(restoredRow).getByRole('button', { name: 'Tirar Marina da mesa' }),
    ).toBeInTheDocument();
    const okButton = within(restoredRow).getByRole('button', {
      name: 'Ok, Marina continua nesta mesa',
    });
    fireEvent.click(okButton);
    fireEvent.click(okButton);
    await waitFor(() =>
      expect(
        calls.filter(
          (call) =>
            call.method === 'POST' && call.path === '/v1/weddings/w1/guests/g11/seat/acknowledge',
        ),
      ).toHaveLength(1),
    );
    resolveAck(new Response(null, { status: 204 }));
    await waitFor(() =>
      expect(
        calls.filter(
          (call) =>
            call.method === 'POST' && call.path === '/v1/weddings/w1/guests/g11/seat/acknowledge',
        ),
      ).toHaveLength(1),
    );

    await user.click(within(declinedRow).getByRole('button', { name: 'Tirar Otávio da mesa' }));
    expect(await screen.findByText('Otávio saiu de Mesa 1.')).toBeInTheDocument();
  });

  it('trava Nova mesa ao atingir 100 mesas (MM RN03; Pena 16)', async () => {
    const hundredTables = Array.from({ length: 100 }, (_, index) => ({
      id: `t-${index + 1}`,
      name: `Mesa ${index + 1}`,
      seats: 8,
      occupied: 0,
      version: 1,
    }));
    setupApi({ seating: baseSeating({ tables: hundredTables }) });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    const button = await screen.findByRole('button', { name: 'Nova mesa' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(
      'Vocês já têm 100 mesas, o limite. Removam uma para criar outra.',
    );
  });

  it('mantém a leitura e trava toda escrita no casamento bloqueado e com exclusão agendada (RN14)', async () => {
    setupApi({ me: coupleMe({ blocked: true }) });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    const newButton = await screen.findByRole('button', { name: 'Nova mesa' });
    expect(newButton).toBeDisabled();
    expect(newButton).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
    expect(screen.getByRole('switch', { name: 'Mostrar a mesa no site' })).toBeDisabled();

    cleanup();
    setupApi({ me: coupleMe({ deletionScheduledFor: '2026-12-30' }) });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    const deletionLockedButton = await screen.findByRole('button', { name: 'Nova mesa' });
    expect(deletionLockedButton).toBeDisabled();
    expect(deletionLockedButton).toHaveAccessibleDescription(
      'Indisponível enquanto a exclusão está agendada.',
    );
  });

  it('no Ver como o casal, lê o Mapa de mesas e trava toda escrita com o motivo de suporte (Backoffice RN08)', async () => {
    setupApi({
      me: {
        user: { id: 's1', name: 'Bruno', email: 'bruno@kore.com.br', platformRole: 'support' },
        activeProfile: null,
        authenticatedAt: '2026-11-05T12:00:00Z',
        memberships: [],
        profiles: [],
        lastProfileOnDevice: null,
        planner: null,
        referrer: null,
        plannerSignupEnabled: true,
        supportSession: {
          supportSessionId: 'ss1',
          weddingId: 'w1',
          coupleNames: 'Ana & Marcos',
          partnerNames: ['Ana', 'Marcos'],
          lifecycle: lifecycleOf(),
        },
      },
    });
    renderRoute({ url: '/admin/ver-como/w1/dia-do-evento/mapa' });
    const newButton = await screen.findByRole('button', { name: 'Nova mesa' });
    expect(newButton).toBeDisabled();
    expect(newButton).toHaveAccessibleDescription('Somente leitura no Ver como o casal.');
    expect(screen.getByRole('switch', { name: 'Mostrar a mesa no site' })).toBeDisabled();
  });

  it('muda convidado sentado de mesa ou tira para Sem mesa (410(3)) e trata 409 GUEST_DECLINED (Pena 21)', async () => {
    const user = userEvent.setup();
    let seatCalls = 0;
    const bodies: unknown[] = [];
    setupApi({
      onRequest: ({ method, path, body }) => {
        if (method === 'PUT' && path === '/v1/weddings/w1/guests/g1/seat') {
          seatCalls += 1;
          bodies.push(body);
          if (seatCalls === 1) {
            return Response.json({ guestId: 'g1', tableId: null });
          }
          return apiError({ status: 409, body: { error: 'GUEST_DECLINED' } });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Sandra Moreira' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mudar de mesa' }));

    const dialog = await screen.findByRole('dialog', { name: 'Escolher a mesa' });
    await user.click(within(dialog).getByRole('radio', { name: 'Sem mesa' }));
    await user.click(within(dialog).getByRole('button', { name: 'Mudar de mesa' }));
    expect(await screen.findByText('Sandra Moreira saiu de Mesa 1.')).toBeInTheDocument();
    expect(bodies[0]).toEqual({ tableId: null });

    await user.click(screen.getByRole('button', { name: 'Ações de Sandra Moreira' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Mudar de mesa' }));
    const dialog2 = await screen.findByRole('dialog', { name: 'Escolher a mesa' });
    await user.click(within(dialog2).getByRole('radio', { name: 'Padrinhos · 5 de 4 lugares' }));
    await user.click(within(dialog2).getByRole('button', { name: 'Mudar de mesa' }));
    expect(
      await screen.findByText('Quem recusou a presença não pode ser sentado.'),
    ).toBeInTheDocument();
  });

  it('mostra erro de carregamento com Tentar de novo e relê ao clicar', async () => {
    const user = userEvent.setup();
    let calls = 0;
    setupApi({
      seating: () => {
        calls += 1;
        return calls === 1
          ? apiError({ status: 503, body: { error: 'UNAVAILABLE' } })
          : Response.json(baseSeating());
      },
    });
    renderRoute({ url: '/app/dia-do-evento/mapa' });
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Mesa 1')).toBeInTheDocument();
  });
});
