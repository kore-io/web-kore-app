import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminReferrerRowResponse } from '../../../shared/api/generated/model';
import { referrerRow } from './referrers-fixtures';

/*
 * A lista de Cerimonialistas (Backoffice - cobrança RN08; Voz, página 11; decisões 69, 266(1),
 * 318(27) e 423).
 */

afterEach(() => vi.unstubAllGlobals());

const me = (platformRole: 'admin' | 'support') => ({
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

function api({
  role = 'admin',
  items = [referrerRow()],
  total = items.length,
  fail = false,
}: {
  role?: 'admin' | 'support';
  items?: AdminReferrerRowResponse[];
  total?: number;
  fail?: boolean;
} = {}) {
  const reads: string[] = [];
  const paths: string[] = [];
  mockApi(({ path }) => {
    const { pathname, search } = new URL(path, 'http://api.test');
    paths.push(pathname);
    if (pathname === '/v1/me') return Response.json(me(role));
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (pathname === '/v1/admin/referrers') {
      reads.push(search);
      if (fail) return apiError({ status: 503, body: { error: 'UNAVAILABLE' } });
      return Response.json({ items, page: 1, pageSize: 25, total });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, paths };
}

const table = () => screen.findByRole('table', { name: 'Cerimonialistas' });
const plain = (element: Element) => (element.textContent ?? '').replaceAll(' ', ' ');

describe('a lista de Cerimonialistas (RN08)', () => {
  it('as colunas, a tag e o valor em repasse; o nome leva ao detalhe', async () => {
    const { reads } = api();
    const { container } = renderRoute({ url: '/admin/cerimonialistas' });
    const row = plain(await table());
    for (const text of [
      'Juliana Prado',
      'Repasse pedido',
      'juliana@pradoassessoria.com.br',
      'São Paulo, Campinas',
      'R$ 0,00',
      '(R$ 158,04 em repasse)',
      'R$ 120,80',
      'Ativo',
    ]) {
      expect(row).toContain(text);
    }
    expect(screen.getByText('1 cerimonialista')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Juliana Prado' })).toHaveAttribute(
      'href',
      '/admin/cerimonialistas/5d1f0c9a-7b2e-4c3d-8a6f-1e9b4d7c2a10',
    );
    expect(reads).toEqual(['?kind=planner&page=1']);
    await expectNoA11yViolations({ container });
  });

  it('o suporte não tem o filtro de repasse nem o manda pelo endereço', async () => {
    // Para o suporte a API omite a tag e o valor em repasse (decisões 69 e 423(1)).
    const bare = referrerRow({
      cities: [],
      status: 'inactive',
      balances: { availableCents: 0, pendingCents: 0, receivedCents: 0 },
    });
    delete bare.payoutRequested;
    const { reads, paths } = api({ role: 'support', items: [bare] });
    renderRoute({ url: '/admin/cerimonialistas?hasPayout=true' });
    const row = plain(await table());
    expect(row).toContain('Inativo');
    expect(row).toContain('—');
    expect(row).not.toContain('repasse');
    expect(screen.queryByLabelText('Com repasse pedido')).not.toBeInTheDocument();
    expect(reads).toEqual(['?kind=planner&page=1']);
    // Nem as abas da área, nem a leitura da fila (424).
    expect(screen.queryByRole('link', { name: /^Repasses/ })).not.toBeInTheDocument();
    expect(paths).not.toContain('/v1/admin/payouts');
  });

  it('a busca filtra de 2 letras em diante; a cidade, no Enter; tudo no endereço', async () => {
    const { reads } = api();
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cerimonialistas' });
    await table();
    await user.type(screen.getByLabelText(/^Nome ou e-.?mail$/), 'j');
    await user.type(screen.getByLabelText('Cidade'), 'Campinas{Enter}');
    await waitFor(() => expect(router.state.location.search).toBe('?city=Campinas'));
    await user.type(screen.getByLabelText(/^Nome ou e-.?mail$/), 'u');
    await waitFor(() => expect(router.state.location.search).toBe('?q=ju&city=Campinas'));
    await user.selectOptions(screen.getByLabelText('Status'), 'blocked');
    await user.click(screen.getByLabelText('Com repasse pedido'));
    await waitFor(() =>
      expect(router.state.location.search).toBe(
        '?q=ju&status=blocked&hasPayout=true&city=Campinas',
      ),
    );
    await waitFor(() =>
      expect(reads.at(-1)).toBe(
        '?kind=planner&page=1&q=ju&status=blocked&hasPayout=true&city=Campinas',
      ),
    );
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('sem resultado com filtro, o Limpar filtros; sem filtro, o vazio', async () => {
    api({ items: [] });
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/cerimonialistas?status=active' });
    expect(await screen.findByText('Nenhuma pessoa com esses filtros.')).toBeInTheDocument();
    expect(
      screen.getByText('Mude ou limpe os filtros para ver quem faz o cerimonial.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(await screen.findByText('Nenhum cadastro ainda.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('a paginação só quando há mais de uma página; além do fim, volta à última', async () => {
    api({ total: 30 });
    const { router } = renderRoute({ url: '/admin/cerimonialistas?page=9' });
    await table();
    expect(screen.getByRole('navigation', { name: 'Páginas dos cadastros' })).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe('?page=2'));
  });

  it('a falha, com Tentar de novo', async () => {
    api({ fail: true });
    renderRoute({ url: '/admin/cerimonialistas' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    expect(within(document.body).queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('Cerimonialistas com conta excluída (Conta RN11; W3)', () => {
  it('o nome vira "Conta excluída" pela marca, mesmo com o nome da assessoria antigo', async () => {
    api({ items: [referrerRow({ accountDeleted: true, name: '', email: null })] });
    renderRoute({ url: '/admin/cerimonialistas' });
    const list = await table();
    expect(within(list).getByRole('link', { name: 'Conta excluída' })).toBeInTheDocument();
  });
});
