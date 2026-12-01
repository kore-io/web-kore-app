import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { plannerMe } from '../../gifts/list/gifts-test-fixtures';

const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const coupleMe = {
  user: {
    id: 'u-ana',
    name: 'Ana Moreira',
    email: 'ana@exemplo.com',
    platformRole: 'none',
  },
  identities: [{ provider: 'email' }, { provider: 'google' }],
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
};

const siteStub = {
  id: 'w1',
  status: 'published',
  slug: 'ana-e-marcos',
  timezone: 'America/Sao_Paulo',
  siteUpdatedAt: '2026-09-20T12:00:00Z',
  songQuestion: { enabled: false, prompt: '' },
  sections: [],
};

describe('CoupleAccessSettingsPage (/app/configuracoes/acesso)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mostra as abas de Configurações, Formas de entrar e confirma Sair de todos os aparelhos (decisão 396(3))', async () => {
    const user = userEvent.setup();
    const calls: Array<{ method: string; path: string; body: unknown }> = [];
    mockApi((req) => {
      calls.push(req);
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(coupleMe);
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications/unread-count')) {
        return Response.json({ unreadCount: 0 });
      }
      if (req.method === 'GET' && req.path === '/v1/weddings/w1/site') {
        return Response.json(siteStub);
      }
      if (req.method === 'POST' && req.path === '/v1/auth/logout-all') {
        return new Response(null, { status: 204 });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });

    const { container, router } = renderRoute({
      url: '/app/configuracoes/acesso',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Configurações' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notificações' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Casamento' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Acesso' })).toHaveAttribute('aria-current', 'page');

    expect(screen.getByText('Formas de entrar')).toBeInTheDocument();
    expect(screen.getByText('Google')).toBeInTheDocument();
    expect(screen.getByText(em('E-mail com código'))).toBeInTheDocument();
    await expectNoA11yViolations({ container });

    await user.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Sair de todos os aparelhos?' }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sair de todos' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(calls.some((call) => call.path === '/v1/auth/logout-all')).toBe(true);
  });

  it('na área da cerimonialista, o caminho do casal leva às Configurações dela, não à tela do casal', async () => {
    mockApi((req) => {
      if (req.method === 'GET' && req.path === '/v1/me') return Response.json(plannerMe());
      if (req.method === 'GET' && req.path.startsWith('/v1/me/notifications')) {
        return Response.json({ unreadCount: 0 });
      }
      return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
    });
    const { router } = renderRoute({ url: '/cerimonialista/casamentos/w1/configuracoes/acesso' });
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/cerimonialista/configuracoes/acesso'),
    );
    expect(screen.queryByRole('link', { name: 'Casamento' })).not.toBeInTheDocument();
  });
});
