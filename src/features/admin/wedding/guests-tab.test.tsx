import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminWeddingGuestResponse } from '../../../shared/api/generated/model';
import { generalDetail, WEDDING_ID } from './wedding-fixtures';

/*
 * A aba Convidados do detalhe e o Remover dados a pedido do titular (Backoffice - acesso RN06
 * e RN10; decisões 125(b), 256(2), 264(A) e 395(8)).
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

const guest = (overrides: Partial<AdminWeddingGuestResponse> = {}): AdminWeddingGuestResponse => ({
  guestId: 'g1',
  partyId: 'p1',
  partyName: 'Família Moreira',
  name: 'Carla Moreira',
  inTrash: false,
  ...overrides,
});

const people = [
  guest(),
  guest({ guestId: 'g2', name: 'Davi Moreira', inTrash: true }),
  guest({ guestId: 'g3', name: null, partyName: 'Grupo removido' }),
];

function api({
  role = 'admin',
  list = (page: number) =>
    Response.json({ tab: 'guests', guests: { items: people, page, pageSize: 100, total: 3 } }),
  act = () => Response.json({ status: 'erased' }),
}: {
  role?: 'admin' | 'support';
  list?: (page: number) => Response;
  act?: () => Response | Promise<Response>;
} = {}) {
  const reads: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method === 'GET' && url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(url.search);
      return url.searchParams.get('tab') === 'guests'
        ? list(Number(url.searchParams.get('page')))
        : Response.json(generalDetail());
    }
    if (method === 'POST') {
      posts.push({ path, body });
      return act();
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, posts };
}

const open = async (search = '?tab=guests') => {
  const view = renderRoute({ url: `/admin/casamentos/${WEDDING_ID}${search}` });
  await screen.findByRole('table', { name: 'Convidados' });
  return view;
};

const rows = () =>
  within(screen.getByRole('table', { name: 'Convidados' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('.kore-data-table__cell-value')]
        .slice(0, 2)
        .map((cell) => cell.textContent),
    );

/** O "e-mail" não quebra no hífen (o U+2060 do app). */
const EMAIL = 'E-\u2060mail';

const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';

const openErase = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Ações de Carla Moreira' }));
  await user.click(screen.getByRole('menuitem', { name: 'Remover dados a pedido do titular' }));
  return screen.getByRole('dialog', { name: 'Remover os dados de Carla Moreira?' });
};

describe('a aba Convidados (RN06)', () => {
  it('só o grupo e o nome, com a lixeira marcada e sem menu na vaga sem nome', async () => {
    const { reads } = api();
    const { container } = await open();
    expect(rows()).toEqual([
      ['Família Moreira', 'Carla Moreira'],
      ['Família Moreira', 'Davi MoreiraNa lixeira'],
      ['Grupo removido', '—'],
    ]);
    expect(screen.getAllByRole('button', { name: /^Ações de / })).toHaveLength(2);
    expect(screen.queryByRole('navigation', { name: 'Páginas dos convidados' })).toBeNull();
    expect(reads).toContain('?tab=guests&page=1');
    await expectNoA11yViolations({ container });
  });

  it('sem convidados', async () => {
    api({
      list: () =>
        Response.json({ tab: 'guests', guests: { items: [], page: 1, pageSize: 100, total: 0 } }),
    });
    renderRoute({ url: `/admin/casamentos/${WEDDING_ID}?tab=guests` });
    expect(await screen.findByText('Nenhum convidado ainda.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('100 por página; trocar de aba volta à 1ª página', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      list: (page) =>
        Response.json({
          tab: 'guests',
          guests: { items: people, page, pageSize: 100, total: 1420 },
        }),
    });
    const { router } = await open();
    const pages = screen.getByRole('navigation', { name: 'Páginas dos convidados' });
    expect(within(pages).getByText('Mostrando 1 a 100 de 1.420')).toBeInTheDocument();
    await user.click(within(pages).getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByText('Mostrando 101 a 200 de 1.420')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?tab=guests&page=2');
    expect(reads.at(-1)).toBe('?tab=guests&page=2');
    await user.click(screen.getByRole('link', { name: 'Geral' }));
    expect(router.state.location.search).toBe('');
  });

  it('a página além do fim volta à última', async () => {
    api({
      list: (page) =>
        Response.json({
          tab: 'guests',
          guests: { items: page > 2 ? [] : people, page, pageSize: 100, total: 150 },
        }),
    });
    const { router } = renderRoute({
      url: `/admin/casamentos/${WEDDING_ID}?tab=guests&page=9`,
    });
    await waitFor(() => expect(router.state.location.search).toBe('?tab=guests&page=2'));
  });
});

describe('Remover dados a pedido do titular (RN10)', () => {
  it.each(['admin', 'support'] as const)(
    '%s escolhe como o pedido chegou, remove, e a lista é relida',
    async (role) => {
      const user = userEvent.setup();
      let erased = false;
      const { posts } = api({
        role,
        list: () =>
          Response.json({
            tab: 'guests',
            guests: {
              items: erased ? people.slice(1) : people,
              page: 1,
              pageSize: 100,
              total: erased ? 2 : 3,
            },
          }),
        act: () => {
          erased = true;
          return Response.json({ status: 'erased' });
        },
      });
      await open();
      const dialog = await openErase(user);
      expect(dialog).toHaveAccessibleDescription(
        'Apagamos nome, telefone, respostas, recados e os presentes informados que esta pessoa assinou. O casal deixa de vê-la na lista. Não dá para desfazer.',
      );
      const channel = within(dialog).getByRole('combobox', { name: 'Como o pedido chegou' });
      expect(
        within(channel)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['', EMAIL, 'WhatsApp', 'Telefone', 'Repassado pelo casal', 'Outro meio']);
      await expectNoA11yViolations({ container: dialog });
      const confirm = within(dialog).getByRole('button', { name: 'Remover dados' });
      await user.click(confirm);
      expect(channel).toHaveAccessibleDescription('Escolha como o pedido chegou.');
      expect(channel).toHaveAttribute('aria-invalid', 'true');
      expect(posts).toEqual([]);
      await user.selectOptions(channel, 'Repassado pelo casal');
      expect(within(dialog).queryByText('Escolha como o pedido chegou.')).not.toBeInTheDocument();
      await user.click(confirm);
      expect(await screen.findByText('Dados removidos.')).toBeInTheDocument();
      expect(posts).toEqual([
        {
          path: `/v1/admin/weddings/${WEDDING_ID}/guests/g1/erase`,
          body: { requestChannel: 'couple' },
        },
      ]);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(rows()).toHaveLength(2));
    },
  );

  it('dois toques seguidos no Remover dados mandam um pedido só (430)', async () => {
    const user = userEvent.setup();
    const { posts } = api();
    await open();
    const dialog = await openErase(user);
    await user.selectOptions(within(dialog).getByRole('combobox'), EMAIL);
    const confirm = within(dialog).getByRole('button', { name: 'Remover dados' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(await screen.findByText('Dados removidos.')).toBeInTheDocument();
    expect(posts).toHaveLength(1);
  });

  it('Cancelar não chama a API, e o foco volta ao ⋮', async () => {
    const user = userEvent.setup();
    const { posts } = api();
    await open();
    const dialog = await openErase(user);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ações de Carla Moreira' })).toHaveFocus(),
    );
    expect(posts).toEqual([]);
  });

  it('404: o aviso genérico, o Dialog fecha e a lista é relida', async () => {
    const user = userEvent.setup();
    const { reads } = api({
      act: () => apiError({ status: 404, body: { error: 'GUEST_NOT_FOUND' } }),
    });
    await open();
    const dialog = await openErase(user);
    await user.selectOptions(within(dialog).getByRole('combobox'), EMAIL);
    await user.click(within(dialog).getByRole('button', { name: 'Remover dados' }));
    expect((await screen.findAllByText(generic)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(reads.filter((read) => read.startsWith('?tab=guests'))).toHaveLength(2),
    );
  });

  it('a falha da API: o aviso, e o Dialog fica com a escolha; enviando, não fecha', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    const { posts } = api({
      act: () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    await open();
    const dialog = await openErase(user);
    await user.selectOptions(within(dialog).getByRole('combobox'), 'Telefone');
    await user.click(within(dialog).getByRole('button', { name: 'Remover dados' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Remover dados' })).toBeDisabled(),
    );
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    release(apiError({ status: 503, body: { error: 'UNAVAILABLE' } }));
    expect((await screen.findAllByText(generic)).length).toBeGreaterThan(0);
    expect(within(dialog).getByRole('combobox')).toHaveValue('phone');
    expect(posts).toHaveLength(1);
  });
});
