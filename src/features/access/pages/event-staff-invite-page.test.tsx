import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { EventStaffInvitationResponse } from '../../../shared/api/generated/model';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { destinationAfterLogin } from '../login-navigation';

afterEach(() => {
  vi.unstubAllGlobals();
});

const signedInMe = {
  user: {
    id: 'u9',
    name: 'Carla Dias',
    email: 'carla@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: null,
  authenticatedAt: '2026-11-10T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

const baseInvitation = (
  overrides: Partial<EventStaffInvitationResponse> = {},
): EventStaffInvitationResponse => ({
  wedding: {
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    timezone: 'America/Sao_Paulo',
    city: 'Campinas',
    state: 'SP',
  },
  invitedBy: 'Juliana',
  invitedByAccountDeleted: false,
  window: { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' },
  terms: {
    termsVersion: '2026-09',
    termsAccepted: false,
    confidentialityVersion: '2026-12',
    confidentialityAccepted: false,
  },
  needsName: false,
  sessionEmailMismatch: false,
  ...overrides,
});

describe('Convite da equipe do evento (/convite-equipe/:token; W2; EE RN04; decisões 459 e 460)', () => {
  it('destinationAfterLogin volta a /convite-equipe/:token independentemente do perfil', () => {
    expect(
      destinationAfterLogin({ next: 'couple_signup', returnPath: '/convite-equipe/tok-123' }),
    ).toEqual({ kind: 'route', path: '/convite-equipe/tok-123' });
    expect(
      destinationAfterLogin({ next: 'invite', returnPath: '/convite-equipe/tok-123' }),
    ).toEqual({ kind: 'route', path: '/convite-equipe/tok-123' });
  });

  it('mostra o Spinner Carregando o convite (460 #6) e abre o convite sem sessão (sem Recusar; 460 #8)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });

    let resolveInvite: ((response: Response) => void) | undefined;
    mockApi(({ path }) => {
      if (path === '/v1/me') return apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
      if (path === '/v1/event-staff-invitations/tok1') {
        return new Promise<Response>((resolve) => {
          resolveInvite = resolve;
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container } = renderRoute({ url: '/convite-equipe/tok1' });
    expect(await screen.findByText('Carregando o convite')).toBeInTheDocument();
    await waitFor(() => expect(resolveInvite).toBeDefined());

    resolveInvite?.(Response.json(baseInvitation()));
    expect(
      await screen.findByRole('heading', { name: 'Juliana convidou você para o dia do evento' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Ana & Marcos')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Você vai fazer o check-in e mudar convidados de mesa, só neste casamento e de 13 de nov., 0h a 15 de nov., 12h.',
      ),
    ).toBeInTheDocument();
    // 460 #8: não existe botão de recusa.
    expect(screen.queryByRole('button', { name: /Recusar/i })).not.toBeInTheDocument();

    await expectNoA11yViolations({ container });
  });

  it('formata a janela no fuso do casamento fora de São Paulo (America/Manaus → 0h a 12h; EE RN05, decisão 468)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });

    mockApi(({ path }) => {
      if (path === '/v1/me') return apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
      if (path === '/v1/event-staff-invitations/tok-manaus') {
        return Response.json(
          baseInvitation({
            wedding: {
              names: 'Ana & Marcos',
              eventDate: '2026-12-20',
              timezone: 'America/Manaus',
              city: 'Manaus',
              state: 'AM',
            },
            // 19/12 00:00 e 21/12 12:00 em America/Manaus (UTC-4).
            window: { start: '2026-12-19T04:00:00Z', end: '2026-12-21T16:00:00Z' },
          }),
        );
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok-manaus' });
    expect(
      await screen.findByText(
        'Você vai fazer o check-in e mudar convidados de mesa, só neste casamento e de 19 de dez., 0h a 21 de dez., 12h.',
      ),
    ).toBeInTheDocument();
  });

  it('com sessão, exige nome (se pedido), Termos e compromisso, abre o compromisso sem marcas [ADV], evita duplo clique (430) e aceita sem Toast (Pena 58)', async () => {
    const user = userEvent.setup();
    let resolveAccept!: (response: Response) => void;
    const acceptCalls: unknown[] = [];
    mockApi(({ method, path, body }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok2') {
        return Response.json(baseInvitation({ needsName: true }));
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok2/accept') {
        acceptCalls.push(body);
        return new Promise<Response>((resolve) => {
          resolveAccept = resolve;
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router, container } = renderRoute({ url: '/convite-equipe/tok2' });
    const acceptButton = await screen.findByRole('button', { name: 'Aceitar convite' });
    expect(acceptButton).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Recusar/i })).not.toBeInTheDocument();

    // Abre o painel do compromisso e confere ausência de marcas [ADV] (459(10)).
    await user.click(screen.getByRole('button', { name: 'Ler o compromisso' }));
    const commitment = await screen.findByRole('dialog', {
      name: 'Compromisso de confidencialidade da equipe do evento',
    });
    expect(commitment.textContent).not.toContain('[ADV');
    expect(commitment.textContent).toContain('em relação ao casamento de Ana e Marcos:');
    await user.click(within(commitment).getByRole('button', { name: 'Fechar' }));

    await user.click(screen.getByRole('checkbox', { name: /Termos de uso/i }));
    expect(acceptButton).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /compromisso de confidencialidade/i }));
    expect(acceptButton).toBeEnabled();

    // Sem nome preenchido: erro no campo.
    await user.click(acceptButton);
    expect(screen.getByText('Informe seu nome.')).toBeInTheDocument();
    expect(acceptCalls).toHaveLength(0);

    await user.type(screen.getByLabelText('Seu nome'), 'Carla Dias');
    await expectNoA11yViolations({ container });

    // Clique duplo no mesmo frame manda apenas 1 POST (decisão 430).
    act(() => {
      acceptButton.click();
      acceptButton.click();
    });
    await waitFor(() =>
      expect(acceptCalls).toEqual([
        {
          name: 'Carla Dias',
          termsVersion: '2026-09',
          confidentialityVersion: '2026-12',
        },
      ]),
    );

    resolveAccept(
      Response.json({
        weddingId: 'w1',
        window: { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' },
      }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/perfis'));
    // Pena 58: sem Toast ao aceitar (falha se qualquer Toast entrar no viewport).
    const toastRegion = screen.getByRole('region', { name: /^Avisos/ });
    expect(toastRegion.querySelectorAll('li')).toHaveLength(0);
    expect(document.querySelectorAll('.kore-toast__message')).toHaveLength(0);
  });

  it('trata 403 EVENT_STAFF_EMAIL_MISMATCH exibindo o e-mail mascarado da API e só Entrar com outra conta (410(6), 459(5))', async () => {
    const user = userEvent.setup();
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok3') {
        return Response.json(
          baseInvitation({
            terms: {
              termsVersion: '2026-09',
              termsAccepted: true,
              confidentialityVersion: '2026-12',
              confidentialityAccepted: true,
            },
          }),
        );
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok3/accept') {
        return apiError({
          status: 403,
          body: {
            statusCode: 403,
            error: 'EVENT_STAFF_EMAIL_MISMATCH',
            message: 'Outro e-mail',
            emailMasked: 'm***@gmail.com',
          },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok3' });
    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }));
    expect(
      await screen.findByRole('heading', { name: /Este convite é para outro e-.*mail/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /O convite foi enviado para m\*\*\*@gmail\.com, mas você entrou como carla@exemplo\.com\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entrar com outra conta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sim, usar/i })).not.toBeInTheDocument();
  });

  it('quando o GET já indica sessionEmailMismatch, mostra Este convite é para outro e-mail de imediato sem exigir marcações', async () => {
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok3b') {
        return Response.json(baseInvitation({ sessionEmailMismatch: true }));
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok3b/accept') {
        return apiError({
          status: 403,
          body: {
            statusCode: 403,
            error: 'EVENT_STAFF_EMAIL_MISMATCH',
            message: 'Outro e-mail',
            emailMasked: 'c***@gmail.com',
          },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok3b' });
    expect(
      await screen.findByRole('heading', { name: /Este convite é para outro e-.*mail/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /O convite foi enviado para c\*\*\*@gmail\.com, mas você entrou como carla@exemplo\.com\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('mostra Não dá para aceitar o convite agora no casamento bloqueado ou em exclusão agendada sem vazar motivo (Pena 48)', async () => {
    const user = userEvent.setup();
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok4') {
        return Response.json(
          baseInvitation({
            terms: {
              termsVersion: '2026-09',
              termsAccepted: true,
              confidentialityVersion: '2026-12',
              confidentialityAccepted: true,
            },
          }),
        );
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok4/accept') {
        return apiError({ status: 403, body: { error: 'WEDDING_BLOCKED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok4' });
    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }));
    expect(
      await screen.findByRole('heading', { name: 'Não dá para aceitar o convite agora' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Tente de novo mais tarde ou fale com quem convidou você.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/bloquead/i)).not.toBeInTheDocument();
  });

  it('mostra Não dá para aceitar o convite agora na exclusão agendada sem vazar motivo (Pena 48)', async () => {
    const user = userEvent.setup();
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok4b') {
        return Response.json(
          baseInvitation({
            terms: {
              termsVersion: '2026-09',
              termsAccepted: true,
              confidentialityVersion: '2026-12',
              confidentialityAccepted: true,
            },
          }),
        );
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok4b/accept') {
        return apiError({ status: 409, body: { error: 'WEDDING_DELETION_SCHEDULED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok4b' });
    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }));
    expect(
      await screen.findByRole('heading', { name: 'Não dá para aceitar o convite agora' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/exclus/i)).not.toBeInTheDocument();
  });

  it('convite inválido (410) abre Este convite não vale mais sem dados do casamento (Pena 58)', async () => {
    mockApi(({ path }) => {
      if (path === '/v1/me') return apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
      if (path === '/v1/event-staff-invitations/tok5') {
        return apiError({ status: 410, body: { error: 'INVITATION_INVALID' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok5' });
    expect(
      await screen.findByRole('heading', { name: 'Este convite não vale mais' }),
    ).toBeInTheDocument();
  });

  it('trata 409 TERMS_VERSION_OUTDATED relendo o convite e exigindo nova marcação', async () => {
    const user = userEvent.setup();
    let reads = 0;
    mockApi(({ method, path }) => {
      if (path === '/v1/me') return Response.json(signedInMe);
      if (path === '/v1/event-staff-invitations/tok6') {
        reads += 1;
        return Response.json(
          baseInvitation({
            terms: {
              termsVersion: reads === 1 ? '2026-09' : '2026-10',
              termsAccepted: false,
              confidentialityVersion: '2026-12',
              confidentialityAccepted: false,
            },
          }),
        );
      }
      if (method === 'POST' && path === '/v1/event-staff-invitations/tok6/accept') {
        return apiError({ status: 409, body: { error: 'TERMS_VERSION_OUTDATED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/convite-equipe/tok6' });
    const terms = await screen.findByRole('checkbox', { name: /Termos de uso/i });
    const conf = screen.getByRole('checkbox', { name: /compromisso de confidencialidade/i });
    await user.click(terms);
    await user.click(conf);
    await user.click(screen.getByRole('button', { name: 'Aceitar convite' }));

    expect(
      await screen.findByText('Os termos mudaram. Leia e aceite a versão nova para continuar.'),
    ).toBeInTheDocument();
    expect(terms).not.toBeChecked();
    expect(conf).not.toBeChecked();
    await waitFor(() => expect(reads).toBe(2));
  });
});

describe('Convite da equipe de quem excluiu a conta (Conta RN11)', () => {
  it('"Conta excluída convidou você", pela marca', async () => {
    mockApi(({ path }) =>
      path === '/v1/me'
        ? apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } })
        : Response.json(baseInvitation({ invitedBy: '', invitedByAccountDeleted: true })),
    );
    renderRoute({ url: '/convite-equipe/tok-excluida' });
    expect(
      await screen.findByRole('heading', {
        name: 'Conta excluída convidou você para o dia do evento',
      }),
    ).toBeInTheDocument();
  });
});
