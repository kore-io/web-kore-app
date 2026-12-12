import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminSearchReferrerResponse } from '../../../shared/api/generated/model';
import { weddingRow } from '../weddings/weddings-fixtures';

/* A busca global da Topbar (Backoffice - acesso RN03; Voz, página 01; decisão 415(1) e (2)). */

afterEach(() => vi.unstubAllGlobals());

const me = {
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole: 'admin' },
  activeProfile: null,
  authenticatedAt: '2026-11-14T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

const referrer = (
  overrides: Partial<AdminSearchReferrerResponse>,
): AdminSearchReferrerResponse => ({
  id: 'r1',
  kind: 'planner',
  status: 'active',
  name: 'Carla Nunes',
  email: 'carla@exemplo.com',
  accountDeleted: false,
  referralCode: 'CARLA',
  ...overrides,
});

const found = {
  weddings: [
    weddingRow({ id: 'w1', coupleNames: 'Carla & Davi', slug: 'carla-e-davi' }),
    weddingRow({ id: 'w2', coupleNames: 'Carla & Enzo', slug: null, displayStatus: 'blocked' }),
    weddingRow({ id: 'w3', coupleNames: 'Carla & Ícaro' }),
    weddingRow({ id: 'w4', coupleNames: 'Carla & Otto' }),
  ],
  referrers: [
    referrer({ id: 's1', kind: 'seller', name: 'Carlos Vendas' }),
    referrer({}),
    referrer({ id: 'r2', name: 'Carla Reis', status: 'inactive' }),
    referrer({ id: 'r3', name: 'Carla Sousa', status: 'blocked' }),
    referrer({ id: 'r4', name: 'Carla Teles' }),
  ],
};

function api({ result = () => Response.json(found) }: { result?: () => Response } = {}) {
  const searches: string[] = [];
  mockApi(({ path }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me);
    if (url.pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 50, total: 0, openCount: 0 });
    }
    if (url.pathname === '/v1/admin/search') {
      searches.push(url.search);
      return result();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return searches;
}

const open = async () => {
  const view = renderRoute({ url: '/admin' });
  await screen.findByRole('navigation', { name: 'Menu principal' });
  return view;
};
// O campo largo e o curto são o mesmo: o CSS mostra um por largura.
const field = () => screen.getAllByRole('searchbox')[0] as HTMLElement;
const search = () => screen.getByRole('search');
const results = (group: string) =>
  within(within(search()).getByRole('region', { name: group }))
    .getAllByRole('link')
    .map((link) => [...link.querySelectorAll(':scope > span')].map((part) => part.textContent));

describe('a busca global (RN03)', () => {
  it('com menos de 2 letras, nada abre e nada é buscado', async () => {
    const searches = api();
    const user = userEvent.setup();
    await open();
    await user.type(field(), ' c ');
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searches).toEqual([]);
    expect(document.querySelector('.kore-admin-search__panel')).toBeNull();
  });

  it('os grupos, até 3 de cada, sem vendedor; o slug e o status; o e-mail e os selos', async () => {
    const searches = api();
    const user = userEvent.setup();
    const { container } = await open();
    await user.type(field(), 'carla');
    expect(await within(search()).findByRole('region', { name: 'Casamentos' })).toBeInTheDocument();
    expect(searches).toEqual(['?q=carla']);
    expect(results('Casamentos')).toEqual([
      ['Carla & Davi', 'carla-e-davi · Publicado'],
      ['Carla & Enzo', 'Bloqueado'],
      ['Carla & Ícaro', 'ana-e-marcos · Publicado'],
    ]);
    expect(results('Cerimonialistas')).toEqual([
      ['Carla Nunes', 'carla@exemplo.com'],
      ['Carla ReisInativo', 'carla@exemplo.com'],
      ['Carla SousaBloqueado', 'carla@exemplo.com'],
    ]);
    expect(within(search()).getByRole('status')).toHaveTextContent('6 resultados');
    await expectNoA11yViolations({ container });
  });

  it.each([
    ['o casamento', /Carla & Davi/, '/admin/casamentos/w1'],
    ['a cerimonialista', /Carla Nunes/, '/admin/cerimonialistas/r1'],
  ])('escolher %s abre a tela, fecha o quadro e esvazia o campo', async (_, name, path) => {
    api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.type(field(), 'carla');
    await user.click(await within(search()).findByRole('link', { name }));
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    expect(field()).toHaveValue('');
    expect(document.querySelector('.kore-admin-search__panel')).toBeNull();
  });

  it('as setas andam pelos resultados; o Esc fecha e volta ao campo; sair fecha', async () => {
    api();
    const user = userEvent.setup();
    await open();
    await user.type(field(), 'carla');
    await within(search()).findByRole('region', { name: 'Casamentos' });
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveTextContent('Carla & Davi');
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowUp}');
    expect(field()).toHaveFocus();
    await user.keyboard('{ArrowDown}{Escape}');
    expect(field()).toHaveFocus();
    expect(document.querySelector('.kore-admin-search__panel')).toBeNull();
    await user.click(field());
    expect(document.querySelector('.kore-admin-search__panel')).not.toBeNull();
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(document.querySelector('.kore-admin-search__panel')).toBeNull();
  });

  it('enquanto o termo muda, o resultado do anterior sai', async () => {
    api();
    const user = userEvent.setup();
    await open();
    await user.type(field(), 'carla');
    await within(search()).findByRole('region', { name: 'Casamentos' });
    await user.type(field(), ' n');
    expect(within(search()).queryByRole('region', { name: 'Casamentos' })).not.toBeInTheDocument();
  });

  it('sem resultado', async () => {
    api({ result: () => Response.json({ weddings: [], referrers: [] }) });
    const user = userEvent.setup();
    await open();
    await user.type(field(), 'carla');
    await waitFor(() =>
      expect(within(search()).getByRole('status')).toHaveTextContent(
        'Nenhum resultado para "carla".',
      ),
    );
    expect(document.querySelector('.kore-admin-search__panel')).toHaveTextContent(
      'Nenhum resultado para "carla".',
    );
  });

  it('na falha, o aviso genérico no quadro', async () => {
    api({ result: () => apiError({ status: 500, body: { error: 'X' } }) });
    const user = userEvent.setup();
    await open();
    await user.type(field(), 'carla');
    await waitFor(() =>
      expect(document.querySelector('.kore-admin-search__panel')).toHaveTextContent(
        'Não foi possível continuar. Confira sua conexão e tente de novo.',
      ),
    );
  });

  it('no celular, a tela cheia com o "Buscar" e o "Fechar busca"', async () => {
    api();
    const user = userEvent.setup();
    const { router } = await open();
    const button = screen.getByRole('button', { name: 'Buscar' });
    await user.click(button);
    const screenDialog = screen.getByRole('dialog', { name: 'Buscar' });
    const input = within(screenDialog).getByRole('searchbox', { name: 'Buscar' });
    expect(input).toHaveFocus();
    await expectNoA11yViolations({ container: screenDialog });
    await user.click(within(screenDialog).getByRole('button', { name: 'Fechar busca' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'carla');
    await user.click(await screen.findByRole('link', { name: /Carla & Davi/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casamentos/w1'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('a busca com conta excluída (Conta RN11; W3)', () => {
  it('o indicador aparece como "Conta excluída"', async () => {
    api({
      result: () =>
        Response.json({
          weddings: [],
          referrers: [referrer({ accountDeleted: true, name: '', email: null })],
        }),
    });
    const user = userEvent.setup();
    await open();
    await user.type(field(), 'carla');
    expect(
      await within(search()).findByRole('link', { name: /Conta excluída/ }),
    ).toBeInTheDocument();
  });
});
