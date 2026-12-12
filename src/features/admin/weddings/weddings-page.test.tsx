import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import { weddingRow, weddingRows, weddingsPage } from './weddings-fixtures';

/*
 * Casamentos no Backoffice (Backoffice - acesso RN05; Voz, Backoffice, página 05; decisões
 * 251, 258 e 388): a lista, os filtros, as 25 por página e o Bloquear e Desbloquear.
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

const juliana = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'planner',
  name: 'Juliana Prado',
  creditName: 'Prado Assessoria',
  email: 'juliana@pradoassessoria.com.br',
  cities: ['Campinas'],
  status: 'active',
  couplesCount: 4,
  balances: { availableCents: 0, pendingCents: 0, receivedCents: 0, inPayoutCents: 0 },
};

const referrersPage = (items: (typeof juliana)[], total = items.length) =>
  Response.json({ items, page: 1, pageSize: 25, total });

function api({
  role = 'admin',
  list = () => Response.json(weddingsPage()),
  referrers = () => referrersPage([juliana]),
  act = () => Response.json({ blocked: true }),
}: {
  role?: 'admin' | 'support';
  list?: (query: URLSearchParams) => Response | Promise<Response>;
  referrers?: (query: URLSearchParams) => Response | Promise<Response>;
  act?: () => Response | Promise<Response>;
} = {}) {
  /** A query de cada leitura da lista, na ordem. */
  const reads: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  const searches: string[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 3, openCount: 3 });
    }
    if (method === 'GET' && url.pathname === '/v1/admin/weddings') {
      reads.push(url.search);
      return list(url.searchParams);
    }
    if (method === 'GET' && url.pathname === '/v1/admin/referrers') {
      searches.push(url.search);
      return referrers(url.searchParams);
    }
    if (method === 'POST') {
      posts.push({ path, body });
      return act();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, posts, searches };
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

const dialog = () => screen.getByRole('dialog');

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

  it.each([
    'status=outro&rsvp=none&eventDate=14/11/2026&page=0',
    'eventDate=0002-11-14&page=x',
    'eventDate=2027-02-30',
    'eventDate=2027-13-01',
  ])('endereço inválido (%s): a lista inteira', async (search) => {
    const { reads } = api();
    await open(`/admin/casamentos?${search}`);
    expect(reads).toEqual(['?page=1']);
  });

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

  it('o menu: Ver como o casal abre o Dialog com o casal; sem dono, desabilitado (RN08)', async () => {
    const user = userEvent.setup();
    api();
    await open();
    await openMenu(user, 'Helena & Murilo');
    const closed = screen.getByRole('menuitem', { name: 'Ver como o casal' });
    expect(closed).toHaveAttribute('aria-disabled', 'true');
    expect(closed).toHaveAccessibleDescription('O casal ainda não aceitou o convite.');
    await user.keyboard('{Escape}');
    await openMenu(user, 'Ana & Marcos');
    await user.click(screen.getByRole('menuitem', { name: 'Ver como o casal' }));
    expect(screen.getByRole('dialog', { name: 'Ver como Ana e Marcos' })).toBeInTheDocument();
  });

  it('o menu: Ver detalhes leva ao casamento', async () => {
    const user = userEvent.setup();
    api();
    const { router } = await open();
    await openMenu(user, 'Ana & Marcos');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Ver detalhes',
      'Ver como o casal',
      'Bloquear',
    ]);
    await user.click(screen.getByRole('menuitem', { name: 'Ver detalhes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casamentos/w1'));
  });
});

describe('o filtro Indicador (388(1) e 393)', () => {
  const field = () => screen.getByRole('combobox', { name: 'Indicador' });
  const heard = () =>
    within(field().closest('.kore-form-field') as HTMLElement).getByRole('status');
  const FILTER = `referrerId=${juliana.id}`;
  // O "e-mail" não quebra no hífen (o U+2060 do app).
  const HINT = 'Digite 2 letras ou mais do nome ou do e-\u2060mail.';

  it('busca com 2 letras ou mais, pelo nome e o e-mail, e filtra a lista', async () => {
    const user = userEvent.setup();
    const { reads, searches } = api();
    const { router, container } = await open('/admin/casamentos?page=2&status=published');
    expect(field()).toHaveAttribute('placeholder', 'Todos');
    expect(field()).toHaveAttribute('maxlength', '100');
    await user.click(field());
    expect(heard()).toHaveTextContent(HINT);
    await user.type(field(), 'j');
    expect(heard()).toHaveTextContent(HINT);
    await user.type(field(), 'ul ');
    const option = await screen.findByRole('option', { name: /Juliana Prado/ });
    expect(option).toHaveTextContent('juliana@pradoassessoria.com.br');
    expect(heard()).toHaveTextContent(/^1 indicador$/);
    // Uma busca só, sem os espaços das pontas.
    expect(searches).toEqual(['?q=jul']);
    await expectNoA11yViolations({ container });
    await user.click(option);
    expect(field()).toHaveValue('Juliana Prado');
    await waitFor(() => expect(reads.at(-1)).toBe(`?page=1&status=published&${FILTER}`));
    expect(router.state.location.search).toBe(`?status=published&${FILTER}`);
    // O nome segue no campo quando outro filtro muda.
    await user.selectOptions(screen.getByRole('combobox', { name: 'RSVP' }), 'A partir de 50%');
    await waitFor(() => expect(reads.at(-1)).toContain('rsvp=from_50'));
    expect(reads.at(-1)).toContain(FILTER);
    expect(field()).toHaveValue('Juliana Prado');
  });

  it('acima das 25 opções, o rodapé diz o total; com a lista inteira, não há rodapé (398(2))', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 25 }, (_, position) => ({
      ...juliana,
      id: `r${position}`,
      email: `juliana${position}@exemplo.com.br`,
    }));
    api({ referrers: () => referrersPage(many, 1204) });
    await open();
    await user.type(field(), 'juli');
    const footer =
      'Mostrando 25 de 1.204 indicadores. Digite mais do nome ou do e-\u2060mail para achar os outros.';
    expect(await screen.findAllByText(footer, { normalizer: (text) => text })).toHaveLength(2);
    const list = screen.getByRole('listbox', { name: 'Indicador' });
    expect(within(list).getAllByRole('option')).toHaveLength(25);
    expect(heard()).toHaveTextContent(/^Mostrando 25 de 1\.204 indicadores/);
  });

  it('apagar o texto tira o filtro; sair sem escolher devolve o nome', async () => {
    const user = userEvent.setup();
    const { reads } = api();
    const { router } = await open();
    await user.type(field(), 'juli');
    await user.click(
      await screen.findByRole('option', { name: /Juliana Prado/ }, { timeout: 5000 }),
    );
    await waitFor(() => expect(router.state.location.search).toBe(`?${FILTER}`));
    await waitFor(() => expect(reads.at(-1)).toBe(`?page=1&${FILTER}`));
    await user.clear(field());
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() => expect(reads.at(-1)).toBe('?page=1'));
    await user.type(field(), 'juli');
    await user.click(
      await screen.findByRole('option', { name: /Juliana Prado/ }, { timeout: 5000 }),
    );
    await waitFor(() => expect(router.state.location.search).toBe(`?${FILTER}`));
    await waitFor(() => expect(reads.at(-1)).toBe(`?page=1&${FILTER}`));
    expect(field()).toHaveValue('Juliana Prado');
    await user.type(field(), 'xx', { initialSelectionStart: 0, initialSelectionEnd: 99 });
    await user.tab();
    await waitFor(() => expect(field()).toHaveValue('Juliana Prado'));
    expect(router.state.location.search).toBe(`?${FILTER}`);
  });

  it('carregando só para o leitor de tela; sem resultado; a falha', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const { searches } = api({
      referrers: (query) => {
        if (query.get('q') === 'zz') return apiError({ status: 503, body: { error: 'X' } });
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      },
    });
    await open();
    await user.type(field(), 'carla');
    await waitFor(() => expect(heard()).toHaveTextContent('Carregando os indicadores'));
    expect(screen.getAllByText('Carregando os indicadores')).toHaveLength(1);
    await waitFor(() => expect(searches).toEqual(['?q=carla']));
    release(referrersPage([]));
    await waitFor(() => expect(heard()).toHaveTextContent('Nenhum resultado para "carla".'));
    // À vista e para o leitor de tela.
    expect(screen.getAllByText('Nenhum resultado para "carla".')).toHaveLength(2);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.clear(field());
    await user.type(field(), 'zz');
    await waitFor(() =>
      expect(heard()).toHaveTextContent(
        'Não foi possível continuar. Confira sua conexão e tente de novo.',
      ),
    );
  });

  it('enquanto a busca é a de antes, não há opção para o Enter escolher', async () => {
    const user = userEvent.setup();
    const { reads } = api();
    const { router } = await open();
    await user.type(field(), 'juli');
    expect(await screen.findByRole('option', { name: /Juliana Prado/ })).toBeInTheDocument();
    // Mais uma letra: antes de a nova busca sair, a opção antiga já não vale.
    await user.type(field(), 'x');
    expect(screen.queryByRole('option', { name: /Juliana Prado/ })).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(router.state.location.search).toBe('');
    expect(reads).toHaveLength(1);
  });

  it('o total passa dos 25 mostrados', async () => {
    const user = userEvent.setup();
    api({ referrers: () => referrersPage([juliana], 1758) });
    await open();
    await user.type(field(), 'ana');
    await waitFor(() => expect(heard()).toHaveTextContent('1.758 indicadores'));
  });

  it('o endereço aberto de fora: o nome vem das linhas, e o sem resultado limpa', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      list: (query) =>
        Response.json(
          query.get('status') === 'expired'
            ? weddingsPage({ items: [], total: 0 })
            : weddingsPage({
                items: [
                  weddingRow({
                    referrer: {
                      id: juliana.id,
                      kind: 'planner',
                      name: 'Juliana Prado',
                      accountDeleted: false,
                    },
                  }),
                ],
              }),
        ),
    });
    const { router } = await open(`/admin/casamentos?${FILTER}`);
    expect(reads[0]).toBe(`?page=1&${FILTER}`);
    expect(field()).toHaveValue('Juliana Prado');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Expirado');
    expect(await screen.findByText('Nenhum casamento com esses filtros.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(field()).toHaveValue('');
  });
});

describe('Bloquear e Desbloquear (RN05)', () => {
  it.each(['admin', 'support'] as const)(
    '%s bloqueia com o motivo: o botão só com 10 caracteres, o Toast e a lista relida',
    async (role) => {
      const user = userEvent.setup();
      let blocked = false;
      const { reads, posts } = api({
        role,
        list: () =>
          Response.json(
            weddingsPage({
              items: [weddingRow(blocked ? { blocked, displayStatus: 'blocked' } : {})],
            }),
          ),
        act: () => {
          blocked = true;
          return Response.json({ blocked });
        },
      });
      await open();
      await openMenu(user, 'Ana & Marcos');
      await user.click(screen.getByRole('menuitem', { name: 'Bloquear' }));
      expect(
        screen.getByRole('dialog', { name: 'Bloquear o casamento de Ana & Marcos?' }),
      ).toHaveAccessibleDescription(
        'O site sai do ar e mostra uma página neutra. O casal entra no app e não consegue editar. Rotinas de expurgo e avisos param; a data de saída do ar continua correndo.',
      );
      const reason = within(dialog()).getByRole('textbox', { name: 'Motivo' });
      expect(reason).toHaveAccessibleDescription('Fica no log da aplicação.');
      expect(reason).toHaveAttribute('maxlength', '500');
      await expectNoA11yViolations({ container: dialog() });
      const confirm = within(dialog()).getByRole('button', { name: 'Bloquear' });
      expect(confirm).toBeDisabled();
      await user.type(reason, 'spam');
      expect(confirm).toBeDisabled();
      // Os espaços das pontas não contam, como na API.
      await user.type(reason, '          ');
      expect(confirm).toBeDisabled();
      await user.clear(reason);
      await user.type(reason, '  Denúncia de conteúdo ');
      await user.click(confirm);
      expect(await screen.findByText('Casamento bloqueado.')).toBeInTheDocument();
      expect(posts).toEqual([
        { path: '/v1/admin/weddings/w1/block', body: { reason: 'Denúncia de conteúdo' } },
      ]);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(rows()[0]).toContain('Bloqueado'));
      expect(reads).toHaveLength(2);
    },
  );

  it('desbloqueia: diz para qual status volta', async () => {
    const user = userEvent.setup();
    const { posts } = api({ act: () => Response.json({ blocked: false }) });
    await open();
    await openMenu(user, 'Yasmin & Ricardo');
    await user.click(screen.getByRole('menuitem', { name: 'Desbloquear' }));
    expect(
      screen.getByRole('dialog', { name: 'Desbloquear o casamento de Yasmin & Ricardo?' }),
    ).toHaveAccessibleDescription(
      'O site volta ao status anterior (Publicado) e o casal volta a editar.',
    );
    await user.type(
      within(dialog()).getByRole('textbox', { name: 'Motivo' }),
      'Fraude descartada pelo telefone.',
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Desbloquear' }));
    expect(await screen.findByText('Casamento desbloqueado.')).toBeInTheDocument();
    expect(posts).toEqual([
      {
        path: '/v1/admin/weddings/w2/unblock',
        body: { reason: 'Fraude descartada pelo telefone.' },
      },
    ]);
  });

  it('Cancelar fecha sem chamar a API, e o foco volta ao ⋮', async () => {
    const user = userEvent.setup();
    const { posts } = api();
    await open();
    await openMenu(user, 'Ana & Marcos');
    await user.click(screen.getByRole('menuitem', { name: 'Bloquear' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ações de Ana & Marcos' })).toHaveFocus(),
    );
    expect(posts).toEqual([]);
  });

  const confirmBlock = async (user: ReturnType<typeof userEvent.setup>) => {
    await openMenu(user, 'Ana & Marcos');
    await user.click(screen.getByRole('menuitem', { name: 'Bloquear' }));
    await user.type(
      within(dialog()).getByRole('textbox', { name: 'Motivo' }),
      'Denúncia de conteúdo',
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Bloquear' }));
  };

  const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';

  it.each([
    [409, 'ALREADY_BLOCKED'],
    [404, 'WEDDING_NOT_FOUND'],
  ])('%i %s: o aviso genérico, o Dialog fecha e a lista é relida', async (status, error) => {
    const user = userEvent.setup();
    const { reads } = api({ act: () => apiError({ status, body: { error } }) });
    await open();
    await confirmBlock(user);
    expect((await screen.findAllByText(generic)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(reads).toHaveLength(2));
  });

  it('a falha da API: o aviso, e o Dialog fica com o motivo para tentar de novo', async () => {
    const user = userEvent.setup();
    const { reads, posts } = api({
      act: () => apiError({ status: 503, body: { error: 'UNAVAILABLE' } }),
    });
    await open();
    await confirmBlock(user);
    expect((await screen.findAllByText(generic)).length).toBeGreaterThan(0);
    expect(within(dialog()).getByRole('textbox', { name: 'Motivo' })).toHaveValue(
      'Denúncia de conteúdo',
    );
    await waitFor(() =>
      expect(within(dialog()).getByRole('button', { name: 'Bloquear' })).toBeEnabled(),
    );
    await user.click(within(dialog()).getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(reads).toHaveLength(1);
  });

  it('enquanto envia, o botão não envia de novo e o Dialog não fecha', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const { posts } = api({
      act: () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    await open();
    await confirmBlock(user);
    await waitFor(() =>
      expect(within(dialog()).getByRole('button', { name: 'Bloquear' })).toBeDisabled(),
    );
    expect(within(dialog()).getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(posts).toHaveLength(1);
    release(Response.json({ blocked: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('o filtro Indicador com conta excluída (Conta RN11)', () => {
  it('a opção diz "Conta excluída"', async () => {
    const gone = { ...juliana, name: '', accountDeleted: true };
    api({ referrers: () => referrersPage([gone]) });
    const user = userEvent.setup();
    await open();
    await user.type(screen.getByRole('combobox', { name: 'Indicador' }), 'jul');
    expect(await screen.findByRole('option', { name: /Conta excluída/ })).toBeInTheDocument();
  });
});
