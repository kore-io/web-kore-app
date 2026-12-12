import {
  expectFrozen,
  FROZEN_TOAST,
  frozenError,
  withDeletion,
} from '../../../../tests/account-freeze';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventStaffListResponse } from '../../../shared/api/generated/model';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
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

const membersBody = {
  members: [
    {
      id: 'm1',
      userId: 'u1',
      role: 'owner',
      kind: 'couple',
      name: 'Ana Beatriz',
      since: '2026-08-05T12:00:00Z',
      isMe: false,
    },
    {
      id: 'm2',
      userId: 'u2',
      role: 'collaborator',
      kind: 'planner',
      name: 'Juliana Prado',
      since: '2026-08-10T12:00:00Z',
      isMe: true,
    },
  ],
  pendingInvitations: [],
};

const baseEventStaff = (
  overrides: Partial<EventStaffListResponse> = {},
): EventStaffListResponse => ({
  data: [
    {
      id: 'es1',
      email: 'carla@exemplo.com',
      name: 'Carla Dias',
      status: 'accepted',
      invitedBy: 'Ana Beatriz',
      invitedByAccountDeleted: false,
      invitedByMembershipId: 'm1',
      expiresAt: null,
      acceptedAt: '2026-11-06T12:00:00Z',
    },
    {
      id: 'es2',
      email: 'pedro@exemplo.com',
      name: null,
      status: 'pending',
      invitedBy: 'Juliana Prado',
      invitedByAccountDeleted: false,
      invitedByMembershipId: 'm2',
      expiresAt: '2026-11-14T23:59:00Z',
      acceptedAt: null,
    },
    {
      id: 'es3',
      email: 'antigo@exemplo.com',
      name: null,
      status: 'expired',
      invitedBy: 'Ana Beatriz',
      invitedByAccountDeleted: false,
      invitedByMembershipId: 'm1',
      expiresAt: '2026-10-01T12:00:00Z',
      acceptedAt: null,
    },
  ],
  window: { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' },
  count: 2,
  limit: 10,
  suggestions: ['rec@exemplo.com'],
  ...overrides,
});

function setupApi({
  me = coupleMe(),
  eventStaff = baseEventStaff(),
  onRequest,
}: {
  me?: object;
  eventStaff?: EventStaffListResponse | (() => Response | Promise<Response>);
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
        songQuestion: { enabled: false },
      });
    }
    if (path === '/v1/weddings/w1/memberships') return Response.json(membersBody);
    if (path === '/v1/me/weddings/w1') {
      return Response.json({ partnerNames: ['Ana', 'Marcos'], status: 'published' });
    }
    if (path === '/v1/weddings/w1/event-staff' && method === 'GET') {
      return typeof eventStaff === 'function' ? eventStaff() : Response.json(eventStaff);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Colaboradores › Equipe do evento (W2; EE RN01–RN03, RN09–RN11; decisões 459 e 460)', () => {
  it('mostra Skeleton enquanto carrega (460 #6), depois lista aceitos/pendentes/vencidos e passa no axe', async () => {
    let resolveList!: (response: Response) => void;
    setupApi({
      eventStaff: () =>
        new Promise<Response>((resolve) => {
          resolveList = resolve;
        }),
    });
    const { container } = renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByRole('status', { name: 'Carregando a equipe' })).toBeInTheDocument();

    resolveList(Response.json(baseEventStaff()));
    expect(await screen.findByText('Carla Dias')).toBeInTheDocument();
    expect(screen.getByText('Aceitou o convite · Convite de Ana Beatriz')).toBeInTheDocument();
    expect(screen.getByText('pedro@exemplo.com')).toBeInTheDocument();
    expect(screen.getByText('O convite venceu · Convite de Ana Beatriz')).toBeInTheDocument();
    expect(
      screen.getByText('O acesso vale de 13 de nov., às 0h, até 15 de nov., às 12h.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover Carla Dias' })).toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('permite convidar mesmo sem data definida (aviso visível, botão habilitado; spec EE RN03)', async () => {
    const user = userEvent.setup();
    const calls = setupApi({
      eventStaff: baseEventStaff({ data: [], window: null, count: 0 }),
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/event-staff') {
          return Response.json({ id: 'es9', email: 'rec@exemplo.com' });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    expect(
      await screen.findByText(
        'O acesso da equipe só vale com a data do casamento. Informem a data em Dados básicos.',
      ),
    ).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Convidar para o dia do evento' });
    expect(button).toBeEnabled();
    await user.click(button);

    const dialog = await screen.findByRole('dialog', { name: 'Convidar para o dia do evento' });
    // Sugestão preenche o campo de e-mail (Pena 36).
    await user.click(within(dialog).getByRole('button', { name: 'rec@exemplo.com' }));
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(await screen.findByText('Convite enviado para rec@exemplo.com.')).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'POST' && call.path.endsWith('/event-staff'))).toBe(
      true,
    );
  });

  it('valida erros do convite (inválido, já membro, já convidado, 20/dia) e trava duplo clique (430)', async () => {
    const user = userEvent.setup();
    let step = 0;
    let resolveCreate!: (response: Response) => void;
    const calls = setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/event-staff') {
          step += 1;
          if (step === 1) return apiError({ status: 409, body: { error: 'ALREADY_MEMBER' } });
          if (step === 2) {
            return apiError({ status: 409, body: { error: 'EVENT_STAFF_ALREADY_INVITED' } });
          }
          if (step === 3) return apiError({ status: 429, body: { error: 'RATE_LIMITED' } });
          return new Promise<Response>((resolve) => {
            resolveCreate = resolve;
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Convidar para o dia do evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Convidar para o dia do evento' });
    const input = within(dialog).getByLabelText(/E-.*mail da pessoa/i);
    const submit = within(dialog).getByRole('button', { name: 'Enviar convite' });

    await user.type(input, 'invalido');
    await user.click(submit);
    expect(within(dialog).getByText(/Informe um e-.*mail válido\./i)).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'ana@exemplo.com');
    await user.click(submit);
    expect(
      await within(dialog).findByText(
        /já tem acesso a este casamento como casal ou cerimonialista\./i,
      ),
    ).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'pedro@exemplo.com');
    await user.click(submit);
    expect(
      await within(dialog).findByText(/já tem um convite ou acesso à equipe\. Veja a lista/i),
    ).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'novo@exemplo.com');
    await user.click(submit);
    expect(
      await within(dialog).findByText(
        'Vocês chegaram ao limite de 20 convites por dia. Cada reenvio conta. Tentem de novo amanhã.',
      ),
    ).toBeInTheDocument();

    // 4ª tentativa com clique duplo no mesmo frame: apenas 1 POST a mais (total 4; decisão 430).
    act(() => {
      submit.click();
      submit.click();
    });
    await waitFor(() =>
      expect(
        calls.filter((call) => call.method === 'POST' && call.path.endsWith('/event-staff')),
      ).toHaveLength(4),
    );
    resolveCreate(Response.json({ id: 'es10', email: 'novo@exemplo.com' }));
    expect(await screen.findByText('Convite enviado para novo@exemplo.com.')).toBeInTheDocument();
    expect(
      calls.filter((call) => call.method === 'POST' && call.path.endsWith('/event-staff')),
    ).toHaveLength(4);
  });

  it('trava clique duplo síncrono em Reenviar, Cancelar e Remover (decisão 430)', async () => {
    const user = userEvent.setup();
    let resolveResend!: (response: Response) => void;
    let resolveCancel!: (response: Response) => void;
    let resolveRemove!: (response: Response) => void;
    const calls = setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path === '/v1/weddings/w1/event-staff/es2/resend') {
          return new Promise<Response>((resolve) => {
            resolveResend = resolve;
          });
        }
        if (method === 'DELETE' && path === '/v1/weddings/w1/event-staff/es2') {
          return new Promise<Response>((resolve) => {
            resolveCancel = resolve;
          });
        }
        if (method === 'DELETE' && path === '/v1/weddings/w1/event-staff/es1') {
          return new Promise<Response>((resolve) => {
            resolveRemove = resolve;
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    await screen.findByText('Carla Dias');

    // Reenviar com clique duplo no mesmo frame -> 1 POST.
    const [firstResend] = screen.getAllByRole('button', { name: 'Reenviar convite' });
    act(() => {
      (firstResend as HTMLElement).click();
      (firstResend as HTMLElement).click();
    });
    await waitFor(() =>
      expect(calls.filter((call) => call.path.endsWith('/es2/resend'))).toHaveLength(1),
    );
    resolveResend(Response.json({ id: 'es2', email: 'pedro@exemplo.com' }));
    expect(
      await screen.findByText('Convite reenviado para pedro@exemplo.com.'),
    ).toBeInTheDocument();
    expect(calls.filter((call) => call.path.endsWith('/es2/resend'))).toHaveLength(1);

    // Cancelar convite com clique duplo no mesmo frame -> 1 DELETE.
    const cancelButton = screen.getByRole('button', { name: 'Cancelar convite' });
    act(() => {
      cancelButton.click();
      cancelButton.click();
    });
    await waitFor(() =>
      expect(
        calls.filter((call) => call.method === 'DELETE' && call.path.endsWith('/es2')),
      ).toHaveLength(1),
    );
    resolveCancel(new Response(null, { status: 204 }));
    expect(await screen.findByText('Convite cancelado.')).toBeInTheDocument();
    expect(
      calls.filter((call) => call.method === 'DELETE' && call.path.endsWith('/es2')),
    ).toHaveLength(1);

    // Remover aceito com clique duplo no mesmo frame -> 1 DELETE.
    await user.click(screen.getByRole('button', { name: 'Remover Carla Dias' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remover Carla Dias?' });
    const confirm = within(dialog).getByRole('button', { name: 'Remover' });
    act(() => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() =>
      expect(
        calls.filter((call) => call.method === 'DELETE' && call.path.endsWith('/es1')),
      ).toHaveLength(1),
    );
    resolveRemove(new Response(null, { status: 204 }));
    expect(
      await screen.findByText('Carla Dias não tem mais acesso ao casamento.'),
    ).toBeInTheDocument();
    expect(
      calls.filter((call) => call.method === 'DELETE' && call.path.endsWith('/es1')),
    ).toHaveLength(1);
  });

  it('cerimonialista colaboradora remove qualquer pessoa da equipe (EE RN09), reenvia e cancela pendente', async () => {
    const user = userEvent.setup();
    const calls = setupApi({
      me: plannerMe(),
      onRequest: ({ method, path }) => {
        if (method === 'DELETE' && path.startsWith('/v1/weddings/w1/event-staff/')) {
          return new Response(null, { status: 204 });
        }
        if (method === 'POST' && path.endsWith('/resend')) {
          return Response.json({ id: 'es2', email: 'pedro@exemplo.com' });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    // Carla foi convidada por Ana (casal), mas Juliana (cerimonialista) pode removê-la (RN09).
    await user.click(await screen.findByRole('button', { name: 'Remover Carla Dias' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remover Carla Dias?' });
    expect(
      within(dialog).getByText(
        'Carla Dias perde o acesso na hora. As chegadas que marcou continuam registradas.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Remover' }));
    expect(
      await screen.findByText('Carla Dias não tem mais acesso ao casamento.'),
    ).toBeInTheDocument();

    const [firstResend] = screen.getAllByRole('button', { name: 'Reenviar convite' });
    await user.click(firstResend as HTMLElement);
    expect(
      await screen.findByText('Convite reenviado para pedro@exemplo.com.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar convite' }));
    expect(await screen.findByText('Convite cancelado.')).toBeInTheDocument();
    expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(2);
  });

  it('trava Convidar no limite de 10 e depois da janela (Pena 39 e 41)', async () => {
    setupApi({ eventStaff: baseEventStaff({ count: 10, limit: 10 }) });
    renderRoute({ url: '/app/colaboradores' });
    const limitButton = await screen.findByRole('button', {
      name: 'Convidar para o dia do evento',
    });
    expect(limitButton).toBeDisabled();
    expect(limitButton).toHaveAccessibleDescription(
      'A equipe já tem 10 pessoas, o limite. Removam alguém para convidar outra.',
    );

    cleanup();
    vi.setSystemTime(new Date('2026-11-16T12:00:00Z'));
    setupApi({ eventStaff: baseEventStaff({ count: 1, limit: 10 }) });
    renderRoute({ url: '/app/colaboradores' });
    const endedButton = await screen.findByRole('button', {
      name: 'Convidar para o dia do evento',
    });
    expect(endedButton).toBeDisabled();
    expect(endedButton).toHaveAccessibleDescription(
      'O dia do evento já passou. Não dá mais para convidar.',
    );
    // Sugestão do Crivo (Pena 41): Reenviar também trava depois da janela.
    for (const resendButton of screen.getAllByRole('button', { name: 'Reenviar convite' })) {
      expect(resendButton).toBeDisabled();
      expect(resendButton).toHaveAccessibleDescription(
        'O dia do evento já passou. Não dá mais para convidar.',
      );
    }
  });

  it('mostra o aviso de 20 convites por dia (429 RATE_LIMITED) ao reenviar convite (Pena 40)', async () => {
    const user = userEvent.setup();
    setupApi({
      onRequest: ({ method, path }) => {
        if (method === 'POST' && path.endsWith('/resend')) {
          return apiError({ status: 429, body: { error: 'RATE_LIMITED' } });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    await screen.findByText('pedro@exemplo.com');
    const [firstResend] = screen.getAllByRole('button', { name: 'Reenviar convite' });
    await user.click(firstResend as HTMLElement);
    expect(
      await screen.findByText(
        'Vocês chegaram ao limite de 20 convites por dia. Cada reenvio conta. Tentem de novo amanhã.',
      ),
    ).toBeInTheDocument();
  });

  it('acrescenta a frase de queda da equipe nos Dialogs de Remover/Sair da cerimonialista (EE RN10; Pena 43)', async () => {
    const user = userEvent.setup();
    setupApi();
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Remover Juliana Prado' }));
    const coupleDialog = await screen.findByRole('alertdialog', { name: 'Remover Juliana Prado?' });
    expect(
      within(coupleDialog).getByText(
        /A equipe do evento convidada por Juliana Prado perde o acesso junto\./,
      ),
    ).toBeInTheDocument();

    cleanup();
    setupApi({ me: plannerMe() });
    renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Sair deste casamento' }));
    const plannerDialog = await screen.findByRole('alertdialog', {
      name: /Sair de Ana e Marcos\?/,
    });
    expect(
      within(plannerDialog).getByText(
        /A equipe do evento que você convidou perde o acesso junto\./,
      ),
    ).toBeInTheDocument();

    // Mesmo nome ("Juliana Prado"), mas invitedByMembershipId de outro vínculo (480(5)): sem frase de queda.
    cleanup();
    setupApi({
      eventStaff: baseEventStaff({
        data: [
          {
            id: 'es1',
            email: 'carla@exemplo.com',
            name: 'Carla Dias',
            status: 'accepted',
            invitedBy: 'Juliana Prado',
            invitedByAccountDeleted: false,
            invitedByMembershipId: 'm-outro-vinculo',
            expiresAt: null,
            acceptedAt: '2026-11-06T12:00:00Z',
          },
        ],
        count: 1,
      }),
    });
    renderRoute({ url: '/app/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Remover Juliana Prado' }));
    const plainDialog = await screen.findByRole('alertdialog', { name: 'Remover Juliana Prado?' });
    expect(
      within(plainDialog).queryByText(
        /A equipe do evento convidada por Juliana Prado perde o acesso junto\./,
      ),
    ).toBeNull();

    // Sem equipe ativa/pendente convidada pela cerimonialista, o Sair dela também fica sem a frase (RN10).
    cleanup();
    setupApi({
      me: plannerMe(),
      eventStaff: baseEventStaff({
        data: [
          {
            id: 'es1',
            email: 'carla@exemplo.com',
            name: 'Carla Dias',
            status: 'accepted',
            invitedBy: 'Ana Beatriz',
            invitedByAccountDeleted: false,
            invitedByMembershipId: 'm1',
            expiresAt: null,
            acceptedAt: '2026-11-06T12:00:00Z',
          },
        ],
        count: 1,
      }),
      onRequest: ({ path }) => {
        if (path === '/v1/me/weddings/w1') {
          return Response.json({
            partnerNames: ['Ana', 'Marcos'],
            status: 'published',
            hasInvitedEventStaff: false,
          });
        }
        return undefined;
      },
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    await user.click(await screen.findByRole('button', { name: 'Sair deste casamento' }));
    const plainPlannerDialog = await screen.findByRole('alertdialog', {
      name: /Sair de Ana e Marcos\?/,
    });
    expect(
      within(plainPlannerDialog).queryByText(
        /A equipe do evento que você convidou perde o acesso junto\./,
      ),
    ).toBeNull();
  });

  it('mantém a leitura e trava escrita no casamento bloqueado', async () => {
    setupApi({ me: coupleMe({ blocked: true }) });
    renderRoute({ url: '/app/colaboradores' });
    const inviteButton = await screen.findByRole('button', {
      name: 'Convidar para o dia do evento',
    });
    expect(inviteButton).toBeDisabled();
    expect(inviteButton).toHaveAccessibleDescription(
      'Indisponível enquanto o site está bloqueado.',
    );
    expect(screen.getByRole('button', { name: 'Remover Carla Dias' })).toBeDisabled();
  });

  it('mostra aviso de erro de carga e recupera ao tentar de novo', async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    setupApi({
      eventStaff: () => {
        if (shouldFail) return apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } });
        return Response.json(baseEventStaff());
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    const section = (await screen.findByRole('heading', { name: 'Equipe do evento' })).closest(
      'section',
    ) as HTMLElement;
    const retry = await within(section).findByRole('button', { name: 'Tentar de novo' });
    shouldFail = false;
    await user.click(retry);
    expect(await within(section).findByText('Carla Dias')).toBeInTheDocument();
  });

  it('mantém a leitura e trava escrita na exclusão agendada (EE RN11)', async () => {
    setupApi({ me: coupleMe({ deletionScheduledFor: '2026-12-10' }) });
    renderRoute({ url: '/app/colaboradores' });
    const inviteButton = await screen.findByRole('button', {
      name: 'Convidar para o dia do evento',
    });
    expect(inviteButton).toBeDisabled();
    expect(inviteButton).toHaveAccessibleDescription(
      'Indisponível enquanto a exclusão está agendada.',
    );
    expect(screen.getByRole('button', { name: 'Remover Carla Dias' })).toBeDisabled();
    for (const button of screen.getAllByRole('button', { name: 'Reenviar convite' })) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: 'Cancelar convite' })).toBeDisabled();
  });

  it('mantém a leitura e trava escrita no Ver como o casal (support; EE RN11)', async () => {
    setupApi({
      me: {
        user: { id: 's1', name: 'Bruno', email: 'bruno@kore.com.br', platformRole: 'support' },
        activeProfile: null,
        authenticatedAt: '2026-11-05T12:00:00Z',
        memberships: [],
        profiles: [],
        lastProfileOnDevice: null,
        planner: null,
        referrer: { id: 'r1', kind: 'seller', status: 'active' },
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
    renderRoute({ url: '/admin/ver-como/w1/colaboradores' });
    const inviteButton = await screen.findByRole('button', {
      name: 'Convidar para o dia do evento',
    });
    expect(inviteButton).toBeDisabled();
    expect(inviteButton).toHaveAccessibleDescription('Somente leitura no Ver como o casal.');
    expect(screen.getByText('Carla Dias')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover Carla Dias' })).toBeDisabled();
    for (const button of screen.getAllByRole('button', { name: 'Reenviar convite' })) {
      expect(button).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: 'Cancelar convite' })).toBeDisabled();
  });

  it('oculta Equipe do evento para vendedor colaborador sem disparar GET, mas mantém para vendedor dono (EE RN03/RN14)', async () => {
    const sellerCollaboratorCalls = setupApi({
      me: {
        ...plannerMe(),
        referrer: { id: 'r1', kind: 'seller', status: 'active' },
      },
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/colaboradores' });
    expect(await screen.findByText('Ana Beatriz')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Equipe do evento' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Convidar para o dia do evento' }),
    ).not.toBeInTheDocument();
    expect(sellerCollaboratorCalls.some((call) => call.path.endsWith('/event-staff'))).toBe(false);

    // Dono do próprio casamento que também é vendedor continua vendo Equipe do evento.
    cleanup();
    setupApi({
      me: {
        ...coupleMe(),
        referrer: { id: 'r1', kind: 'seller', status: 'active' },
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByRole('heading', { name: 'Equipe do evento' })).toBeInTheDocument();
  });
});

describe('Equipe do evento com a exclusão da conta agendada (Conta RN09)', () => {
  it('o convidar e o reenviar ficam congelados; o remover segue', async () => {
    const calls = setupApi({ me: withDeletion(coupleMe()) });
    renderRoute({ url: '/app/colaboradores' });
    await screen.findByText('Carla Dias');
    expectFrozen(screen.getByRole('button', { name: 'Convidar para o dia do evento' }));
    for (const resend of screen.getAllByRole('button', { name: /^Reenviar/ })) expectFrozen(resend);
    expect(screen.getByRole('button', { name: 'Remover Carla Dias' })).not.toHaveAttribute(
      'aria-disabled',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(calls.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});

describe('O convite ou a chave com a exclusão pedida em outro aparelho (409 em corrida)', () => {
  it('o convite da equipe fecha o Dialog e mostra o Toast', async () => {
    const user = userEvent.setup();
    setupApi({
      onRequest: ({ method, path }) =>
        method === 'POST' && path === '/v1/weddings/w1/event-staff' ? frozenError() : undefined,
    });
    renderRoute({ url: '/app/colaboradores' });
    await screen.findByText('Carla Dias');
    await user.click(screen.getByRole('button', { name: 'Convidar para o dia do evento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Convidar para o dia do evento' });
    await user.click(within(dialog).getByRole('button', { name: 'rec@exemplo.com' }));
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }));
    expect(await screen.findByText(FROZEN_TOAST)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('a equipe com conta excluída (Conta RN11)', () => {
  it('o convite sai como "Convite de Conta excluída"', async () => {
    const base = baseEventStaff();
    setupApi({
      eventStaff: {
        ...base,
        data: base.data
          .slice(0, 1)
          .map((person) => ({ ...person, invitedBy: '', invitedByAccountDeleted: true })),
      },
    });
    renderRoute({ url: '/app/colaboradores' });
    expect(await screen.findByText(/Convite de Conta excluída/)).toBeInTheDocument();
  });
});
