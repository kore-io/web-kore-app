import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { adminOverview, supportOverview } from '../overview/overview-fixtures';

/*
 * A moldura do Backoffice (Backoffice - acesso RN02 e RN03; Voz, Backoffice): a Sidebar por
 * papel, a Topbar com a busca e os Alertas, e o Menu do usuário com o papel e Sair.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

const me = (platformRole: 'admin' | 'support') => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-11-28T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

function api({ role = 'admin' as 'admin' | 'support', openCount = 3 } = {}) {
  const posts: string[] = [];
  mockApi(({ method, path }) => {
    if (path === '/v1/me') return Response.json(me(role));
    if (path === '/v1/admin/overview') {
      return Response.json(role === 'admin' ? adminOverview : supportOverview);
    }
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: openCount, openCount });
    }
    if (method === 'POST') {
      posts.push(path);
      return new Response(null, { status: 204 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return posts;
}

const navItems = () =>
  within(screen.getAllByRole('navigation', { name: 'Menu principal' })[0] as HTMLElement)
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('a moldura do Backoffice (RN02, RN03)', () => {
  it('o Admin: os 8 itens, "Backoffice", a busca e os Alertas abertos', async () => {
    api();
    const { container } = renderRoute({ url: '/admin' });
    expect(await screen.findAllByRole('navigation', { name: 'Menu principal' })).not.toHaveLength(
      0,
    );
    expect(navItems()).toEqual([
      'Visão geral',
      'Casamentos',
      'Cerimonialistas',
      'Cobrança',
      'Log da aplicação',
      'Alertas',
      'Pedidos do titular',
      'Configurações',
    ]);
    expect(screen.getAllByText('Backoffice').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('searchbox', { name: 'Buscar' })[0]).toHaveAttribute(
      'placeholder',
      'Buscar casal, slug, e-\u2060mail, cerimonialista ou código de indicação',
    );
    expect(await screen.findByRole('button', { name: 'Alertas (3)' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('o suporte: 5 itens, sem Cobrança e sem Configurações', async () => {
    api({ role: 'support' });
    renderRoute({ url: '/admin' });
    await screen.findAllByRole('navigation', { name: 'Menu principal' });
    expect(navItems()).toEqual([
      'Visão geral',
      'Casamentos',
      'Cerimonialistas',
      'Log da aplicação',
      'Alertas',
    ]);
  });

  it('o item da tela aberta fica marcado; os Alertas da Topbar levam a Alertas', async () => {
    const user = userEvent.setup();
    api();
    const { router } = renderRoute({ url: '/admin/casamentos/w1' });
    const nav = (
      await screen.findAllByRole('navigation', { name: 'Menu principal' })
    )[0] as HTMLElement;
    expect(within(nav).getByRole('link', { name: 'Casamentos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await user.click(await screen.findByRole('button', { name: 'Alertas (3)' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/alertas'));
  });

  it('sem alertas abertos, o botão sem número', async () => {
    api({ openCount: 0 });
    renderRoute({ url: '/admin' });
    expect(await screen.findByRole('button', { name: 'Alertas' })).toBeInTheDocument();
  });

  it.each([
    ['/admin/cobranca', 'Cobrança', 'Só o admin acessa a cobrança.'],
    ['/admin/cobranca/p1', 'Cobrança', 'Só o admin acessa a cobrança.'],
    ['/admin/cerimonialistas/repasses', 'Repasses', 'Só o admin acessa os repasses.'],
    ['/admin/configuracoes', 'Configurações', 'Só o admin acessa as configurações.'],
  ])('o suporte em %s pela URL: o título e o "Só o admin acessa…"', async (url, title, text) => {
    api({ role: 'support' });
    const { container } = renderRoute({ url });
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(`${title} · Backoffice do Kore`));
    await expectNoA11yViolations({ container });
  });

  it.each(['/admin/cobranca', '/admin/cerimonialistas/repasses', '/admin/configuracoes'])(
    'o Admin em %s não vê o aviso',
    async (url) => {
      api();
      renderRoute({ url });
      await screen.findByRole('navigation', { name: 'Menu principal' });
      expect(screen.queryByText(/Só o admin acessa/)).not.toBeInTheDocument();
    },
  );

  it('um endereço que não existe dentro de /admin volta à Visão geral (369)', async () => {
    api({ role: 'support' });
    const { router } = renderRoute({ url: '/admin/nao-existe/aqui' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Visão geral' }),
    ).toBeInTheDocument();
  });

  it('o título da aba é o da tela e volta a "Kore" fora do Backoffice (decisão 370)', async () => {
    api();
    const { router } = renderRoute({ url: '/admin' });
    await waitFor(() => expect(document.title).toBe('Visão geral · Backoffice do Kore'));
    await act(() => router.navigate('/privacidade'));
    await waitFor(() => expect(document.title).toBe('Kore'));
  });

  it('o Menu do usuário com o papel e Sair, que volta ao Entrar do Backoffice', async () => {
    const user = userEvent.setup();
    const posts = api({ role: 'support' });
    const { router } = renderRoute({ url: '/admin' });
    await user.click(await screen.findByRole('button', { name: 'Menu do usuário' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByText('Suporte')).toBeInTheDocument();
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Sair']);
    await user.click(within(menu).getByRole('menuitem', { name: 'Sair' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(posts).toEqual(['/v1/auth/logout']);
  });
});
