import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { weddingRows, weddingsPage } from './weddings-fixtures';

/*
 * Casamentos no Backoffice (Backoffice - acesso RN05; Voz, Backoffice, página 05; decisões
 * 251, 258 e 388): a lista, os filtros e as 25 por página.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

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
  list = () => Response.json(weddingsPage()),
}: {
  role?: 'admin' | 'support';
  list?: (query: URLSearchParams) => Response | Promise<Response>;
} = {}) {
  /** A query de cada leitura da lista, na ordem. */
  const reads: string[] = [];
  mockApi(({ method, path }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 3, openCount: 3 });
    }
    if (method === 'GET' && url.pathname === '/v1/admin/weddings') {
      reads.push(url.search);
      return list(url.searchParams);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads };
}

const open = async (url = '/admin/casamentos') => {
  const view = renderRoute({ url });
  await screen.findByRole('table', { name: 'Casamentos' });
  return view;
};

const plain = (text: string | null | undefined) => (text ?? '').replaceAll(' ', ' ');

/** O que a tabela do computador mostra em cada linha, sem a coluna das ações. */
const rows = () =>
  within(screen.getByRole('table', { name: 'Casamentos' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('.kore-data-table__cell-value')]
        .slice(0, 7)
        .map((cell) => plain(cell.textContent)),
    );

const cards = () =>
  [...document.querySelectorAll('.kore-data-table__card-text')].map((text) =>
    plain(text.textContent),
  );

const openMenu = async (user: ReturnType<typeof userEvent.setup>, couple: string) => {
  await user.click(screen.getByRole('button', { name: `Ações de ${couple}` }));
};

describe('a lista de Casamentos (RN05)', () => {
  it('o título, o total, as colunas e cada linha, com "—" sem dado', async () => {
    api();
    const { container } = await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Casamentos' })).toBeInTheDocument();
    expect(screen.getByText('148 casamentos')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Casamentos · Backoffice do Kore'));
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Casal',
      'Slug',
      'Data',
      'Status',
      'Origem',
      'RSVP',
      'Saída do ar',
      'Ações',
    ]);
    // A taxa inteira pela função única (258): 66,67 vira 67% e 0,4 vira 1%.
    expect(rows()).toEqual([
      [
        'Ana & Marcos',
        'ana-e-marcos',
        '14/11/2026',
        'Publicado',
        'Cerimonialista',
        '67%',
        '14/02/2027',
      ],
      [
        'Yasmin & Ricardo',
        'yasmin-e-ricardo',
        '06/03/2027',
        'Bloqueado',
        'Casal',
        '1%',
        '06/06/2027',
      ],
      ['Helena & Murilo', '—', '—', 'Aguardando o casal', 'Vendedor', '—', '—'],
    ]);
    expect(cards()).toEqual([
      'ana-e-marcos · 14/11/2026',
      'Cerimonialista · RSVP 67% · Sai do ar em 14/02/2027',
      'yasmin-e-ricardo · 06/03/2027',
      'Casal · RSVP 1% · Sai do ar em 06/06/2027',
      '— · —',
      'Vendedor · RSVP — · Sai do ar em —',
    ]);
    await expectNoA11yViolations({ container });
  });

  it.each([
    [1, '1 casamento'],
    [1234, '1.234 casamentos'],
  ])('com %i, o subtítulo é "%s"', async (total, text) => {
    api({ list: () => Response.json(weddingsPage({ total })) });
    await open();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('carregando; a falha mostra o aviso, e Tentar de novo carrega', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    let count = 0;
    api({
      list: () => {
        count += 1;
        if (count > 1) return Response.json(weddingsPage());
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      },
    });
    renderRoute({ url: '/admin/casamentos' });
    expect(await screen.findByText('Carregando os casamentos')).toBeInTheDocument();
    release(apiError({ status: 503, body: { error: 'UNAVAILABLE' } }));
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table', { name: 'Casamentos' })).toBeInTheDocument();
  });

  it('sem nenhum casamento: o aviso, sem botão e sem subtítulo', async () => {
    api({ list: () => Response.json(weddingsPage({ items: [], total: 0 })) });
    renderRoute({ url: '/admin/casamentos' });
    expect(await screen.findByText('Nenhum casamento ainda.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
    expect(screen.queryByText('0 casamentos')).not.toBeInTheDocument();
  });

  it('os filtros vão à API, ficam no endereço e voltam à 1ª página', async () => {
    const user = userEvent.setup();
    const { reads } = api();
    const { router } = await open('/admin/casamentos?page=3');
    expect(reads[0]).toBe('?page=3');
    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(
      within(status)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Todos',
      'Aguardando o casal',
      'Rascunho',
      'Aguardando pagamento',
      'Publicado',
      'Em carência',
      'Pós-evento',
      'Expirado',
      'Bloqueado',
    ]);
    await user.selectOptions(status, 'Bloqueado');
    await waitFor(() => expect(reads.at(-1)).toBe('?page=1&status=blocked'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'RSVP' }), 'Abaixo de 50%');
    await waitFor(() => expect(reads.at(-1)).toBe('?page=1&status=blocked&rsvp=below_50'));
    // O dia exato: o começo e o fim do período (decisão 388(2)).
    await user.type(screen.getByLabelText('Data do evento'), '2026-11-14');
    await waitFor(() =>
      expect(reads.at(-1)).toBe(
        '?page=1&status=blocked&rsvp=below_50&eventFrom=2026-11-14&eventTo=2026-11-14',
      ),
    );
    expect(router.state.location.search).toBe('?status=blocked&rsvp=below_50&eventDate=2026-11-14');
    // Limpar o campo tira o filtro.
    await user.clear(screen.getByLabelText('Data do evento'));
    await waitFor(() => expect(router.state.location.search).toBe('?status=blocked&rsvp=below_50'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Todos');
    await waitFor(() => expect(router.state.location.search).toBe('?rsvp=below_50'));
  });

  it('o endereço preenche os filtros; o que não vale não vai à API', async () => {
    const { reads } = api();
    await open(
      '/admin/casamentos?status=published&rsvp=from_50&eventDate=2026-11-14&page=2&referrerId=x',
    );
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('published');
    expect(screen.getByRole('combobox', { name: 'RSVP' })).toHaveValue('from_50');
    expect(screen.getByLabelText('Data do evento')).toHaveValue('2026-11-14');
    expect(reads).toEqual([
      '?page=2&status=published&rsvp=from_50&eventFrom=2026-11-14&eventTo=2026-11-14',
    ]);
  });

  it.each(['status=outro&rsvp=none&eventDate=14/11/2026&page=0', 'eventDate=0002-11-14&page=x'])(
    'endereço inválido (%s): a lista inteira',
    async (search) => {
      const { reads } = api();
      await open(`/admin/casamentos?${search}`);
      expect(reads).toEqual(['?page=1']);
    },
  );

  it('filtro sem resultado: o aviso e Limpar filtros', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      list: (query) =>
        Response.json(query.has('status') ? weddingsPage({ items: [], total: 0 }) : weddingsPage()),
    });
    const { router } = renderRoute({ url: '/admin/casamentos?status=expired' });
    expect(await screen.findByText('Nenhum casamento com esses filtros.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(await screen.findByRole('table', { name: 'Casamentos' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(reads.at(-1)).toBe('?page=1');
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('');
  });

  it('25 por página: o intervalo, a próxima e a anterior', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      list: (query) => Response.json(weddingsPage({ page: Number(query.get('page')) })),
    });
    const { router } = await open();
    const pages = screen.getByRole('navigation', { name: 'Páginas dos casamentos' });
    expect(within(pages).getByText('Mostrando 1 a 25 de 148')).toBeInTheDocument();
    expect(within(pages).getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    await user.click(within(pages).getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByText('Mostrando 26 a 50 de 148')).toBeInTheDocument();
    expect(reads.at(-1)).toBe('?page=2');
    expect(router.state.location.search).toBe('?page=2');
  });

  it('a página além do fim volta à última', async () => {
    const { reads } = api({
      list: (query) => {
        const page = Number(query.get('page'));
        return Response.json(weddingsPage({ page, total: 30, items: page > 2 ? [] : weddingRows }));
      },
    });
    const { router } = renderRoute({ url: '/admin/casamentos?status=published&page=9' });
    await waitFor(() => expect(reads.at(-1)).toBe('?page=2&status=published'));
    expect(router.state.location.search).toBe('?status=published&page=2');
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.getByText('Mostrando 26 a 30 de 30')).toBeInTheDocument();
  });

  it('o menu: Ver detalhes leva ao casamento', async () => {
    const user = userEvent.setup();
    api();
    const { router } = await open();
    await openMenu(user, 'Ana & Marcos');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Ver detalhes',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Ver detalhes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casamentos/w1'));
  });
});
