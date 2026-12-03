import { focusManager } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { redirectTo } from '../../../shared/browser/redirect';

vi.mock('../../../shared/browser/redirect', () => ({ redirectTo: vi.fn() }));

/*
 * O acesso ao Backoffice (Backoffice - acesso RN01; Voz, Backoffice, página 01): o Entrar pelo
 * Google da empresa, o Sem acesso que não diz o motivo e o guard de /admin.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  focusManager.setFocused(undefined);
  vi.mocked(redirectTo).mockClear();
});

const me = (platformRole: string) => ({
  user: { id: 'u1', name: 'Rafael Lima', email: 'rafael@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-11-28T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

const alerts = { items: [], page: 1, pageSize: 25, total: 0, openCount: 0 };

function api({
  meResponse = () => Response.json(me('admin')),
  alertsResponse = () => Response.json(alerts),
}: { meResponse?: () => Response; alertsResponse?: () => Response } = {}) {
  const posts: string[] = [];
  mockApi(({ method, path }) => {
    if (path === '/v1/me') return meResponse();
    if (path.startsWith('/v1/admin/alerts')) return alertsResponse();
    if (path.startsWith('/v1/admin/logs')) {
      return Response.json({ items: [], page: 1, pageSize: 50, total: 0 });
    }
    if (method === 'POST') {
      posts.push(path);
      return new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return posts;
}

describe('o acesso ao Backoffice (RN01)', () => {
  it('sem sessão, /admin leva ao Entrar com a tela pedida no next; o botão começa o Google', async () => {
    const user = userEvent.setup();
    api({ meResponse: () => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }) });
    const { router, container } = renderRoute({ url: '/admin' });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Backoffice do Kore' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/entrar');
    expect(router.state.location.search).toBe('?next=%2Fadmin');
    expect(screen.getByText('Entre com a conta Google da empresa.')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Backoffice do Kore'));
    await user.click(screen.getByRole('button', { name: 'Entrar com o Google' }));
    expect(redirectTo).toHaveBeenCalledWith({
      url: 'http://api.test/v1/auth/google?next=%2Fadmin',
    });
    await expectNoA11yViolations({ container });
  });

  it.each(['%2Fapp', '%2Fadmin%2F..%2Fapp'])(
    'o Entrar não aceita um next fora do Backoffice (%s)',
    async (next) => {
      const user = userEvent.setup();
      api({ meResponse: () => apiError({ status: 401, body: { error: 'SESSION_EXPIRED' } }) });
      renderRoute({ url: `/admin/entrar?next=${next}` });
      await user.click(await screen.findByRole('button', { name: 'Entrar com o Google' }));
      expect(redirectTo).toHaveBeenCalledWith({
        url: 'http://api.test/v1/auth/google?next=%2Fadmin',
      });
    },
  );

  it('o staff que já entrou e abre o Entrar vai direto ao Backoffice (sugestão do Crivo no E22)', async () => {
    api();
    const { router } = renderRoute({ url: '/admin/entrar?next=%2Fadmin%2Flog' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/log'));
  });

  it('sem papel de plataforma: o Sem acesso, que não diz o motivo; Entrar com outra conta sai e volta ao Entrar', async () => {
    const user = userEvent.setup();
    const posts = api({ meResponse: () => Response.json(me('none')) });
    const { router, container } = renderRoute({ url: '/admin' });
    expect(await screen.findByText('Esta conta não tem acesso ao Backoffice.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/sem-acesso');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Backoffice do Kore' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Use a conta Google da empresa. Se o problema continuar, escreva para suporte@kore.com.br.',
      ),
    ).toBeInTheDocument();
    await expectNoA11yViolations({ container });
    await user.click(screen.getByRole('button', { name: 'Entrar com outra conta' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(posts).toEqual(['/v1/auth/logout']);
  });

  it('com papel, mas a API recusa com 403 STAFF_ONLY (sem o Google da empresa): o Sem acesso', async () => {
    api({
      alertsResponse: () => apiError({ status: 403, body: { error: 'STAFF_ONLY' } }),
    });
    const { router } = renderRoute({ url: '/admin' });
    expect(await screen.findByText('Esta conta não tem acesso ao Backoffice.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/sem-acesso');
  });

  it('o staff entra: a área do Backoffice, sem o Sem acesso', async () => {
    api({ meResponse: () => Response.json(me('support')) });
    const { router } = renderRoute({ url: '/admin' });
    expect(await screen.findByRole('navigation', { name: 'Menu principal' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('a falha por rede ou 5xx: o aviso com o Tentar de novo', async () => {
    api({ alertsResponse: () => apiError({ status: 503, body: { error: 'UNAVAILABLE' } }) });
    renderRoute({ url: '/admin' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it.each([
    ['dos alertas', 'alertsResponse', alerts],
    ['do /me', 'meResponse', me('admin')],
  ] as const)('uma releitura %s que falha não derruba o Backoffice', async (_, source, body) => {
    let reads = 0;
    api({
      [source]: () => {
        reads += 1;
        return reads === 1
          ? Response.json(body)
          : apiError({ status: 503, body: { error: 'UNAVAILABLE' } });
      },
    });
    renderRoute({ url: '/admin/log' });
    await screen.findByRole('navigation', { name: 'Menu principal' });
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    // Dá tempo de a resposta com erro chegar à tela.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByRole('navigation', { name: 'Menu principal' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});
