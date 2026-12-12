import { expectFrozen, withDeletion } from '../../../../tests/account-freeze';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import {
  clearPendingPixKeyConfirm,
  peekPendingPixKeyConfirm,
  savePendingPixKeyConfirm,
} from './pix-key-link-fragment';

const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const coupleMe = (overrides: Record<string, unknown> = {}) => ({
  user: {
    id: 'u-ana',
    name: 'Ana Moreira',
    email: 'ana@exemplo.com',
    platformRole: 'none',
  },
  activeProfile: 'couple',
  authenticatedAt: '2026-09-27T12:00:00Z',
  memberships: [
    {
      weddingId: 'w1',
      weddingName: 'Ana & Marcos',
      role: 'owner',
      eventDate: '2026-11-14',
      city: 'Campinas',
      state: 'SP',
      timezone: 'America/Sao_Paulo',
      lifecycle: {
        status: 'published',
        blocked: false,
        deletionScheduledFor: null,
        endDate: '2026-12-31',
        paidThrough: '2026-12-31',
        graceUntil: null,
        expiredAt: null,
        purgeAt: null,
      },
    },
  ],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
  ...overrides,
});

const siteStub = {
  id: 'w1',
  status: 'published',
  slug: 'ana-e-marcos',
  timezone: 'America/Sao_Paulo',
  siteUpdatedAt: '2026-09-20T12:00:00Z',
  songQuestion: { enabled: false, prompt: '' },
  sections: [],
};

const pendingFirst = {
  id: 'pk-1',
  kind: 'first',
  status: 'pending_confirmation',
  keyType: 'email',
  keyMasked: 'ana***@gmail.com',
  holderName: 'Ana Moreira',
  city: 'Campinas',
  requestedAt: '2026-09-27T14:00:00Z',
  confirmExpiresAt: '2026-09-27T14:30:00Z',
  activeFrom: null,
  requestedBy: { isMe: true, firstName: 'Ana', emailMasked: 'ana***@gmail.com' },
};

describe('CouplePixKeyConfirmPage (/chave-pix/confirmar)', () => {
  beforeEach(() => {
    clearPendingPixKeyConfirm();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-09-27T14:05:00Z'));
  });

  afterEach(() => {
    clearPendingPixKeyConfirm();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('não confirma no GET, limpa o fragmento e confirma primeira chave no clique sob StrictMode (RN06, 382(3))', async () => {
    const user = userEvent.setup();
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      calls.push(req);
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return Response.json({
          id: 'pk-1',
          status: 'active',
          activeFrom: '2026-09-27T14:05:00Z',
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container, router } = renderRoute({
      url: '/chave-pix/confirmar#w=w1&t=tok-first-123',
      strict: true,
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confirmar a chave Pix' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ana***@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(`${em('E-mail')} · Ana Moreira · Campinas`)).toBeInTheDocument();

    // Fragmento limpo da navegação e nenhum POST disparado no GET.
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Confirmar chave Pix' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
    const confirmCall = calls.find(
      (call) => call.method === 'POST' && call.path === '/v1/weddings/w1/pix-key/confirm',
    );
    expect(confirmCall?.body).toEqual({ token: 'tok-first-123' });
    expect(await screen.findByText('Chave Pix confirmada.')).toBeInTheDocument();
  });

  it('confirma troca de chave e mostra data da carência no fuso do casamento (RN07)', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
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
            ...pendingFirst,
            id: 'pk-2',
            kind: 'change',
            keyType: 'phone',
            keyMasked: '(19) 9****-3310',
          },
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return Response.json({
          id: 'pk-2',
          status: 'pending_activation',
          // 17:00Z = 14h em America/Sao_Paulo (-03:00).
          activeFrom: '2026-09-29T17:00:00Z',
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({
      url: '/chave-pix/confirmar#w=w1&t=tok-change',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confirmar a troca da chave Pix' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar a troca' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
    expect(
      await screen.findByText(
        'Troca confirmada. A nova chave vale a partir de 29 de set. às 14h. Até lá, o site usa a chave atual.',
      ),
    ).toBeInTheDocument();
  });

  it.each([
    {
      name: 'com chave atual',
      current: true,
      kind: 'change',
      activeFrom: '2026-09-29T17:00:00Z',
      toast:
        'Um e-\u2060mail de acesso foi trocado há pouco. Por segurança, a chave nova vale a partir de 29 de set. às 14h. Até lá, o site usa a chave atual.',
    },
    {
      name: 'primeira chave, sem chave atual',
      current: false,
      kind: 'first',
      activeFrom: '2026-09-29T17:00:00Z',
      toast:
        'Um e-\u2060mail de acesso foi trocado há pouco. Por segurança, a chave vale a partir de 29 de set. às 14h. Até lá, o site fica sem chave Pix.',
    },
    {
      name: 'sem activeFrom',
      current: true,
      kind: 'change',
      activeFrom: null,
      toast:
        'Um e-\u2060mail de acesso foi trocado há pouco. Mesmo depois de confirmada, a chave pode demorar alguns dias para valer.',
    },
  ])(
    'na janela da troca do e-mail ($name): o Toast tem a data do Cancelar, sem as 48 h (Conta RN04)',
    async ({ current, kind, activeFrom, toast }) => {
      const user = userEvent.setup();
      mockApi((req) => {
        if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
        if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
          return Response.json({ unreadCount: 0 });
        }
        if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
          return Response.json(siteStub);
        }
        if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
          return Response.json({
            restricted: false,
            current: current
              ? {
                  id: 'pk-0',
                  keyType: 'email',
                  keyMasked: 'ana***@gmail.com',
                  holderName: 'Ana Moreira',
                  city: 'Campinas',
                  activeFrom: '2026-09-01T14:00:00Z',
                }
              : null,
            pending: {
              ...pendingFirst,
              id: 'pk-2',
              kind,
              cause: 'email_change',
              activeFrom: null,
              keyType: 'phone',
              keyMasked: '(19) 9****-3310',
            },
            changeInProgressUntil: null,
            history: [],
            recentAccessChangeUntil: null,
            recentAccessChangeCause: null,
          });
        }
        if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
          return Response.json({ id: 'pk-2', status: 'pending_activation', activeFrom });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      });
      renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-window' });
      await user.click(
        await screen.findByRole('button', { name: /Confirmar (a troca|chave Pix)/ }),
      );
      // O Toast fica na região de avisos; a tela da chave repete o texto no aviso da pendente.
      const region = await screen.findByRole('region', { name: /^Avisos/ });
      expect(await within(region).findByText(toast)).toBeInTheDocument();
      expect(screen.queryByText(/Troca confirmada\./)).toBeNull();
    },
  );

  it('confirma mudança de nome ou cidade com Toast próprio (RN08)', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: {
            id: 'pk-0',
            keyType: 'email',
            keyMasked: 'ana***@gmail.com',
            holderName: 'Ana B. Moreira',
            city: 'Campinas',
            activeFrom: '2026-09-01T14:00:00Z',
          },
          pending: {
            ...pendingFirst,
            id: 'pk-3',
            kind: 'holder',
            holderName: 'Ana Beatriz Moreira',
            city: 'São Paulo',
          },
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return Response.json({
          id: 'pk-3',
          status: 'active',
          activeFrom: '2026-09-27T14:05:00Z',
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({
      url: '/chave-pix/confirmar#w=w1&t=tok-holder',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confirmar a mudança na chave Pix' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Novo: Ana Beatriz Moreira · São Paulo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar a mudança' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
    expect(await screen.findByText('Mudança confirmada.')).toBeInTheDocument();
  });

  it('sem pedido pendente no GET mostra botão genérico e separa 410 de 404 no POST (decisão 396(8))', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: null,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return apiError({ status: 410, body: { error: 'PIX_KEY_LINK_EXPIRED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-expired' });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Confirmar a chave Pix' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar chave Pix' }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Este link venceu. Façam o pedido de novo em Chave Pix.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ir para Chave Pix' })).toBeInTheDocument();
  });

  it.each([
    [
      'o pedido é da outra pessoa',
      { requestedBy: { isMe: false, firstName: 'Marcos', emailMasked: 'm***@x.com' } },
    ],
    [
      'o pedido já está em carência',
      { status: 'pending_activation', activeFrom: '2099-09-29T17:00:00Z' },
    ],
  ])(
    'quando %s, o link mostra o título e o botão genéricos, sem a prévia do pedido (396(8))',
    async (_label, override) => {
      mockApi((req) => {
        if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
        if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
          return Response.json({
            restricted: false,
            current: null,
            pending: {
              ...pendingFirst,
              kind: 'change',
              keyMasked: 'xx***@alheio.com',
              ...override,
            },
            changeInProgressUntil: null,
            history: [],
            recentAccessChangeUntil: null,
            recentAccessChangeCause: null,
          });
        }
        return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
      });
      renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-alheio' });

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Confirmar a chave Pix' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Confirmar chave Pix' })).toBeInTheDocument();
      expect(screen.queryByText('xx***@alheio.com')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Confirmar a troca' })).not.toBeInTheDocument();
    },
  );

  it('trata 404 PIX_KEY_NOT_FOUND no POST', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return apiError({ status: 404, body: { error: 'PIX_KEY_NOT_FOUND' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-other' });

    await user.click(await screen.findByRole('button', { name: 'Confirmar chave Pix' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Este link não confirma nenhum pedido',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Ele pode já ter sido usado ou cancelado, ou o pedido é da outra pessoa do casal. Vejam a situação em Chave Pix.',
      ),
    ).toBeInTheDocument();
  });

  it('com a sessão nova, sem perfil ativo, ativa o casal e fica na Chave Pix depois de confirmar (RN07)', async () => {
    const user = userEvent.setup();
    const choices: unknown[] = [];
    let activeProfile: string | null = null;
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') {
        return Response.json(coupleMe({ activeProfile }));
      }
      if (req.method === 'POST' && req.path === '/v1/me/active-profile') {
        choices.push(req.body);
        activeProfile = 'couple';
        return Response.json({ activeProfile, home: '/app' });
      }
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return Response.json({ id: 'pk-1', status: 'active', activeFrom: '2026-09-27T14:05:00Z' });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-new-session' });

    await user.click(await screen.findByRole('button', { name: 'Confirmar chave Pix' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Presentes' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/presentes/chave-pix');
    expect(choices).toEqual([{ profile: 'couple' }]);
  });

  it('trava de 48 h no POST (409 RECENT_ACCESS_CHANGE) mostra o motivo e a data, sem o botão de confirmar (RN05)', async () => {
    const user = userEvent.setup();
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: { ...pendingFirst, kind: 'change' },
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return apiError({
          status: 409,
          body: { error: 'RECENT_ACCESS_CHANGE', availableAt: '2026-09-29T17:00:00Z' },
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-locked' });

    await user.click(await screen.findByRole('button', { name: 'Confirmar a troca' }));

    expect(await screen.findByText('Não dá para trocar a chave Pix agora')).toBeInTheDocument();
    expect(screen.getByText(/Disponível a partir de 29 de set\. às 14h\./)).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Confirmar a troca da chave Pix' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar a troca' })).not.toBeInTheDocument();
  });

  it('o link de outra conta (404 na leitura) não confirma nada e Ir para Chave Pix leva à tela', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];
    mockApi((req) => {
      calls.push(`${req.method} ${req.path}`);
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      return apiError({ status: 404, body: { error: 'WEDDING_NOT_FOUND' } });
    });

    const { router } = renderRoute({ url: '/chave-pix/confirmar#w=w2&t=tok-foreign' });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Este link não confirma nenhum pedido',
      }),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.startsWith('POST'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Ir para Chave Pix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
  });

  it('sem sessão guarda destino em sessionStorage (sem token na URL) e leva ao Entrar', async () => {
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') {
        return apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({
      url: '/chave-pix/confirmar#w=w1&t=tok-secret-999',
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toBe('?next=%2Fchave-pix%2Fconfirmar');
    expect(router.state.location.search).not.toContain('tok-secret-999');
    expect(router.state.location.hash).toBe('');
  });

  it('retoma { weddingId, token } do sessionStorage ao voltar autenticado do Entrar', async () => {
    const user = userEvent.setup();
    savePendingPixKeyConfirm({ weddingId: 'w1', token: 'tok-from-storage' });
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      calls.push(req);
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        return Response.json({
          id: 'pk-1',
          status: 'active',
          activeFrom: '2026-09-27T14:05:00Z',
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { router } = renderRoute({ url: '/chave-pix/confirmar', strict: true });

    await user.click(await screen.findByRole('button', { name: 'Confirmar chave Pix' }));
    // Autenticado, o token guardado já foi apagado do aparelho (não fica depois do login).
    expect(peekPendingPixKeyConfirm()).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/chave-pix'));
    const confirmCall = calls.find(
      (call) => call.method === 'POST' && call.path === '/v1/weddings/w1/pix-key/confirm',
    );
    expect(confirmCall?.body).toEqual({ token: 'tok-from-storage' });
  });

  it('dois cliques no confirmar pelo link mandam um POST só', async () => {
    const confirms: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe());
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      if (req.method === 'POST' && req.path === '/v1/weddings/w1/pix-key/confirm') {
        confirms.push(req);
        return new Promise<Response>(() => undefined);
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-double' });

    const confirm = await screen.findByRole('button', { name: 'Confirmar chave Pix' });
    act(() => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() => expect(confirms).toHaveLength(1));
    expect(confirms).toHaveLength(1);
  });
});

describe('Confirmar a chave com a exclusão da conta agendada (Conta RN09)', () => {
  it('o Confirmar chave Pix fica congelado', async () => {
    const posts: string[] = [];
    mockApi((req) => {
      if (req.method !== 'GET') posts.push(req.path);
      if (req.path === '/v1/me') return Response.json(withDeletion(coupleMe()));
      if (req.path === '/v1/weddings/w1/pix-key') {
        return Response.json({
          restricted: false,
          current: null,
          pending: pendingFirst,
          changeInProgressUntil: null,
          history: [],
          recentAccessChangeUntil: null,
          recentAccessChangeCause: null,
        });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    renderRoute({ url: '/chave-pix/confirmar#w=w1&t=tok-frozen' });
    const button = await screen.findByRole('button', { name: 'Confirmar chave Pix' });
    await waitFor(() => expect(button).toHaveAttribute('aria-disabled', 'true'));
    expectFrozen(button);
    expect(posts).toEqual([]);
  });
});
