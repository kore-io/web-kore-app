import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminWeddingDetailResponse } from '../../../shared/api/generated/model';
import { weddingsPage } from '../weddings/weddings-fixtures';
import { generalDetail, WEDDING_ID } from './wedding-fixtures';

/*
 * O detalhe de um casamento no Backoffice (Backoffice - acesso RN06; Voz, página 07;
 * decisões 316(2) e (11), 320, 337 e 395).
 */

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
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
  detail = () => Response.json(generalDetail()),
  act = () => Response.json({ blocked: true }),
}: {
  role?: 'admin' | 'support';
  detail?: (query: URLSearchParams) => Response | Promise<Response>;
  act?: (path: string, body: unknown) => Response | Promise<Response>;
} = {}) {
  const reads: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 3, openCount: 3 });
    }
    if (method === 'GET' && url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(url.search);
      return detail(url.searchParams);
    }
    if (method === 'GET' && url.pathname === '/v1/admin/weddings') {
      return Response.json(weddingsPage());
    }
    if (method === 'POST') {
      posts.push({ path, body });
      return act(path, body);
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, posts };
}

const URL_ = `/admin/casamentos/${WEDDING_ID}`;
const open = async (url = URL_) => {
  const view = renderRoute({ url });
  await screen.findByRole('heading', { level: 1 });
  return view;
};

/** O texto com o espaço sem quebra do "R$" como espaço comum. */
const plain = (text: string | null | undefined) => (text ?? '').replaceAll('\u00a0', ' ');
const block = (name: string) => screen.getByRole('region', { name });
const lines = (name: string) =>
  [...block(name).querySelectorAll('li, dl > div, p')].map((item) =>
    [...item.querySelectorAll('*')].length
      ? [...item.querySelectorAll('*')].map((part) => plain(part.textContent))
      : [plain(item.textContent)],
  );
const serving = (overrides: Parameters<typeof generalDetail>[0]) => () =>
  Response.json(generalDetail(overrides));

describe('o detalhe: o cabeçalho e o Geral (RN06)', () => {
  it('o casal, "slug · data", o selo, as datas, o indicador e as pessoas', async () => {
    const { reads } = api();
    const { container } = await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Ana & Marcos' })).toBeInTheDocument();
    expect(screen.getByText('ana-e-marcos · 14/11/2026')).toBeInTheDocument();
    expect(screen.getByText('Publicado')).toBeInTheDocument();
    expect(reads).toEqual(['?tab=general']);
    await waitFor(() => expect(document.title).toBe('Ana & Marcos · Backoffice do Kore'));
    // Cada pessoa do casal, com a ajuda para recuperar o acesso (access-email.test).
    expect(
      within(block('Casal'))
        .getAllByRole('listitem')
        .map((item) => [...item.querySelectorAll(':scope > span')].map((part) => part.textContent)),
    ).toEqual([
      ['Ana Moreira', 'ana@exemplo.com'],
      ['—', 'marcos@exemplo.com'],
    ]);
    // A publicação às 23h30 de 10/08 em Brasília.
    expect(lines('Datas')).toEqual([
      ['Publicação', '10/08/2026'],
      ['Saída do ar', '14/02/2027'],
      ['Carência até', '—'],
      ['Expurgo previsto', '14/08/2028'],
    ]);
    expect(block('Indicador')).toHaveTextContent('Juliana Prado · Link de indicação');
    // O ano só aparece fora do corrente (395(10)).
    expect(lines('Pessoas com acesso')).toEqual([
      ['Ana Moreira', 'Casal · desde 05/08'],
      ['marcos@exemplo.com', 'Casal · desde 31/12/2025'],
      ['Juliana Prado', 'Cerimonialista (colaboração) · desde 05/08'],
    ]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/aguardando pagamento|em análise/)).not.toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('sem dono, sem pessoas, sem indicador e sem datas', async () => {
    api({
      detail: serving({
        people: [],
        referrer: null,
        referralSource: null,
        publishedAt: null,
        endDate: null,
        purgeAt: null,
        slug: null,
        eventDate: null,
        displayStatus: 'awaiting_couple',
        status: 'awaiting_couple',
      }),
    });
    await open();
    expect(screen.getByText('— · —')).toBeInTheDocument();
    expect(block('Casal')).toHaveTextContent('—');
    expect(block('Pessoas com acesso')).toHaveTextContent('—');
    expect(block('Indicador')).toHaveTextContent('Sem indicador · Casal');
    expect(lines('Datas').map(([, value]) => value)).toEqual(['—', '—', '—', '—']);
  });

  it.each([
    ['referral_link', 'Link de indicação'],
    ['admin_reassigned', 'Indicação alterada'],
    ['invited_before_payment', 'Convite do casal'],
    ['created_by_planner', 'Criado pelo indicador'],
    ['created_by_seller', 'Criado pelo indicador'],
  ])('a origem %s é "%s"', async (referralSource, label) => {
    api({ detail: serving({ referralSource }) });
    await open();
    expect(block('Indicador')).toHaveTextContent(`Juliana Prado · ${label}`);
  });

  it.each([
    ['pix' as const, 'Pix de R$ 308,10 gerado em 25/09, aguardando pagamento.'],
    ['card' as const, 'Cartão de R$ 308,10 em 25/09, em análise.'],
  ])('o pagamento pendente por %s', async (method, text) => {
    api({
      detail: serving({
        displayStatus: 'awaiting_payment',
        status: 'draft',
        pendingPayment: {
          paymentId: 'p1',
          method,
          amountCents: 30_810,
          createdAt: '2026-09-25T18:00:00.000Z',
        },
      }),
    });
    await open();
    expect(plain(document.querySelector('.kore-alert')?.textContent)).toBe(text);
  });

  it.each([
    ['Renata Lima', 'Casamento bloqueado em 22/09/2026 às 14h03 por Renata Lima.'],
    [null, 'Casamento bloqueado em 22/09/2026 às 14h03.'],
  ])('bloqueado por %s: o aviso, o motivo e o status antes', async (name, title) => {
    api({
      detail: serving({
        blocked: true,
        displayStatus: 'blocked',
        block: {
          blockedAt: '2026-09-22T17:03:00.000Z',
          blockedByName: name,
          reason: 'Denúncia de conteúdo',
        },
      }),
    });
    await open();
    const alert = screen.getByText(title).closest('.kore-alert') as HTMLElement;
    expect(alert).toHaveTextContent('Motivo: Denúncia de conteúdo');
    expect(alert).toHaveTextContent('Status antes do bloqueio: Publicado');
    expect(screen.getByRole('button', { name: 'Desbloquear' })).toBeInTheDocument();
  });

  it.each(['admin', 'support'] as const)(
    '%s bloqueia pelo cabeçalho, e o detalhe é relido',
    async (role) => {
      const user = userEvent.setup();
      let blocked = false;
      const { reads, posts } = api({
        role,
        detail: () =>
          Response.json(generalDetail(blocked ? { blocked, displayStatus: 'blocked' } : {})),
        act: () => {
          blocked = true;
          return Response.json({ blocked });
        },
      });
      await open();
      await user.click(screen.getByRole('button', { name: 'Bloquear' }));
      const dialog = screen.getByRole('dialog', {
        name: 'Bloquear o casamento de Ana & Marcos?',
      });
      await user.type(
        within(dialog).getByRole('textbox', { name: 'Motivo' }),
        'Denúncia de conteúdo',
      );
      await user.click(within(dialog).getByRole('button', { name: 'Bloquear' }));
      expect(await screen.findByText('Casamento bloqueado.')).toBeInTheDocument();
      expect(posts[0]?.path).toBe(`/v1/admin/weddings/${WEDDING_ID}/block`);
      const unblock = await screen.findByRole('button', { name: 'Desbloquear' });
      await waitFor(() => expect(unblock).toHaveFocus());
      expect(reads).toHaveLength(2);
    },
  );

  it('dois toques seguidos no Bloquear mandam um pedido só (430)', async () => {
    const user = userEvent.setup();
    let blocked = false;
    const { posts } = api({
      role: 'admin',
      detail: () =>
        Response.json(generalDetail(blocked ? { blocked, displayStatus: 'blocked' } : {})),
      act: () => {
        blocked = true;
        return Response.json({ blocked });
      },
    });
    await open();
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));
    const dialog = screen.getByRole('dialog', { name: 'Bloquear o casamento de Ana & Marcos?' });
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Motivo' }),
      'Denúncia de conteúdo',
    );
    const confirm = within(dialog).getByRole('button', { name: 'Bloquear' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(await screen.findByText('Casamento bloqueado.')).toBeInTheDocument();
    expect(posts).toHaveLength(1);
  });

  it('a lápide: o título e a frase, sem abas nem ações', async () => {
    const tombstone: AdminWeddingDetailResponse = {
      tab: 'general',
      general: {
        id: WEDDING_ID,
        status: 'purged',
        // 23/08/2027 em Brasília.
        purgedAt: '2027-08-24T01:00:00.000Z',
        referrer: null,
        referralSource: null,
        createdAt: '2026-08-01T12:00:00.000Z',
      },
    };
    api({ detail: () => Response.json(tombstone) });
    const { container } = await open();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Casamento apagado' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Casamento apagado em 23/08/2027. Ficam só os pagamentos e as comissões.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Casamento apagado · Backoffice do Kore'));
    const main = screen.getByRole('main');
    expect(within(main).queryByRole('button')).not.toBeInTheDocument();
    expect(within(main).getAllByRole('link')).toHaveLength(1);
    await expectNoA11yViolations({ container });
  });

  it.each([
    [404, 'WEDDING_NOT_FOUND'],
    [400, 'VALIDATION'],
  ])('%i: "Casamento não encontrado.", sem Tentar de novo', async (status, error) => {
    api({ detail: () => apiError({ status, body: { error } }) });
    renderRoute({ url: URL_ });
    expect(await screen.findByText('Casamento não encontrado.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar a Casamentos' })).toBeInTheDocument();
  });

  it('carregando; a falha mostra o aviso, e Tentar de novo carrega', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    let count = 0;
    api({
      detail: () => {
        count += 1;
        if (count > 1) return Response.json(generalDetail());
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      },
    });
    renderRoute({ url: URL_ });
    expect(await screen.findByText('Carregando o casamento')).toBeInTheDocument();
    release(apiError({ status: 503, body: { error: 'UNAVAILABLE' } }));
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Ana & Marcos');
  });

  it('o Ver detalhes da lista e o Voltar a Casamentos com os filtros', async () => {
    const user = userEvent.setup();
    api({ detail: () => Response.json(generalDetail()) });
    const { router } = renderRoute({ url: '/admin/casamentos?status=published' });
    await screen.findByRole('table', { name: 'Casamentos' });
    // A 1ª linha da lista de exemplo é "w1": o detalhe responde pelo endereço dela.
    await user.click(screen.getByRole('button', { name: 'Ações de Ana & Marcos' }));
    await user.click(screen.getByRole('menuitem', { name: 'Ver detalhes' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casamentos/w1'));
    expect(router.state.location.state).toEqual({ list: '?status=published' });
    await user.click(screen.getByRole('link', { name: 'Voltar a Casamentos' }));
    await waitFor(() => expect(router.state.location.search).toBe('?status=published'));
  });
});

const numbers: AdminWeddingDetailResponse = {
  tab: 'numbers',
  numbers: {
    rsvpPercent: 80,
    guestsTotal: 1420,
    confirmed: 96,
    declined: 18,
    pending: 28,
    adultsConfirmed: 80,
    childrenConfirmed: 14,
    babiesConfirmed: 2,
    partiesPending: 9,
  },
};

const byTab =
  (answers: Partial<Record<string, () => Response | Promise<Response>>>) =>
  (query: URLSearchParams) =>
    answers[query.get('tab') ?? '']?.() ?? Response.json(generalDetail());

const tabLinks = () =>
  within(screen.getByRole('navigation', { name: 'Seção' })).getAllByRole('link');

describe('o detalhe: as abas e os Números', () => {
  it('as abas pelo ?tab=, cada uma lida só quando aberta', async () => {
    const user = userEvent.setup();
    const { reads } = api({ detail: byTab({ numbers: () => Response.json(numbers) }) });
    const { router, container } = await open();
    expect(tabLinks().map((link) => link.textContent)).toEqual([
      'Geral',
      'Números',
      'Convidados',
      'Cobrança',
      'Log',
    ]);
    expect(tabLinks()[0]).toHaveAttribute('aria-current', 'page');
    expect(reads).toEqual(['?tab=general']);
    await user.click(screen.getByRole('link', { name: 'Números' }));
    expect(router.state.location.search).toBe('?tab=numbers');
    expect(router.state.historyAction).toBe('REPLACE');
    await screen.findByText('Para ver os convidados, use Ver como o casal.');
    expect(reads).toEqual(['?tab=general', '?tab=numbers']);
    expect(
      [...container.querySelectorAll('.kore-stat-card')].map((card) =>
        [...card.querySelectorAll('*')]
          .filter((element) => element.children.length === 0)
          .map((element) => element.textContent),
      ),
    ).toEqual([
      ['Convidados', '1.420'],
      ['Confirmados', '96'],
      ['Recusados', '18'],
      ['Pendentes', '28'],
    ]);
    expect(screen.queryByRole('region', { name: 'Datas' })).not.toBeInTheDocument();
    await expectNoA11yViolations({ container });
    // O Select do celular troca a aba também.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Seção' }), 'Geral');
    expect(router.state.location.search).toBe('');
    expect(screen.getByRole('region', { name: 'Datas' })).toBeInTheDocument();
  });

  it('trocar de aba guarda os filtros da lista para o Voltar a Casamentos', async () => {
    const user = userEvent.setup();
    api({ detail: byTab({ numbers: () => Response.json(numbers) }) });
    const { router } = renderRoute({ url: URL_, state: { list: '?status=published' } });
    await screen.findByRole('heading', { level: 1 });
    await user.click(screen.getByRole('link', { name: 'Números' }));
    await screen.findByText('Para ver os convidados, use Ver como o casal.');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Seção' }), 'Geral');
    expect(router.state.location.state).toEqual({ list: '?status=published' });
    await user.click(screen.getByRole('link', { name: 'Voltar a Casamentos' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/casamentos'));
    expect(router.state.location.search).toBe('?status=published');
  });

  it('uma aba que não existe é o Geral', async () => {
    api();
    await open(`${URL_}?tab=nada`);
    expect(screen.getByRole('region', { name: 'Datas' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Seção' })).toHaveValue('general');
  });

  it('a falha da aba mostra o aviso dentro da página, e Tentar de novo carrega', async () => {
    const user = userEvent.setup();
    let count = 0;
    api({
      detail: byTab({
        numbers: () => {
          count += 1;
          return count > 1
            ? Response.json(numbers)
            : apiError({ status: 503, body: { error: 'UNAVAILABLE' } });
        },
      }),
    });
    await open(`${URL_}?tab=numbers`);
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('1.420')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ana & Marcos');
  });
});

describe('o Geral: a Chave Pix (Chave Pix do casal RN12; decisões 379(a) e 437(1) a (3))', () => {
  const shown = {
    keyType: 'email' as const,
    keyMasked: 'a***@exemplo.com',
    holderName: 'Ana Moreira',
    city: 'Campinas',
    activeFrom: '2026-09-01T12:00:00.000Z',
  };
  const item = (id: string, over: object = {}) => ({
    ...shown,
    id,
    requestedAt: '2026-09-01T12:00:00.000Z',
    requestedByName: 'Ana Moreira',
    requestedByNameAccountDeleted: false,
    kind: 'first' as const,
    status: 'active' as const,
    previousKeyMasked: null,
    canceledAt: null,
    cancelReason: null,
    ...over,
  });
  // 23h30 de 28/09 em Brasília.
  const until = '2026-09-29T02:30:00.000Z';
  const changing = 'Troca da chave Pix em andamento até 28/09';

  it('o Admin vê a chave mascarada, o titular, a cidade, a troca em andamento e o histórico', async () => {
    api({
      detail: serving({
        pixKey: {
          current: shown,
          history: [
            item('k3', {
              kind: 'change',
              status: 'canceled',
              previousKeyMasked: 'a***@exemplo.com',
              keyMasked: '***.456.789-**',
              keyType: 'cpf',
              cancelReason: 'link',
            }),
            item('k2', { kind: 'holder', status: 'replaced', holderName: 'Ana B. Moreira' }),
            item('k1'),
          ],
        },
        pixKeyChangeInProgressUntil: until,
      }),
    });
    const { container } = await open();
    const panel = block('Chave Pix');
    expect(panel).toHaveTextContent('a***@exemplo.com');
    expect(panel).toHaveTextContent(/E-.?mail · Ana Moreira · Campinas/u);
    expect(within(panel).getByText(changing, { exact: false })).toBeInTheDocument();
    expect(
      within(panel).getByRole('heading', { level: 3, name: 'Histórico de trocas' }),
    ).toBeInTheDocument();
    const table = within(panel).getByRole('table', { name: 'Histórico de trocas' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(table).toHaveTextContent('Mesma chave');
    expect(table).toHaveTextContent('Nome ou cidade: Ana B. Moreira · Campinas');
    expect(panel).not.toHaveTextContent('Só o casal vê e troca a chave Pix.');
    await expectNoA11yViolations({ container });
  });

  it('o Admin sem chave: a frase e o histórico vazio', async () => {
    api({ detail: serving({ pixKey: { current: null, history: [] } }) });
    await open();
    const panel = block('Chave Pix');
    expect(panel).toHaveTextContent('O casal ainda não cadastrou a chave Pix.');
    expect(panel).toHaveTextContent('Nenhuma troca registrada.');
    expect(panel).not.toHaveTextContent('Troca da chave Pix em andamento');
  });

  it('o suporte vê só a troca em andamento', async () => {
    api({ role: 'support', detail: serving({ pixKey: null, pixKeyChangeInProgressUntil: until }) });
    await open();
    const panel = block('Chave Pix');
    expect(panel.textContent).toBe(`Chave Pix${changing}`);
  });

  it('o suporte sem troca em andamento não vê o bloco (437(3))', async () => {
    api({ role: 'support', detail: serving({ pixKey: null, pixKeyChangeInProgressUntil: null }) });
    await open();
    expect(screen.getByRole('region', { name: 'Datas' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Chave Pix' })).not.toBeInTheDocument();
  });
});

describe('Equipe do evento no Geral (F9 W8; EE RN15; Pena 55 e 10/12 item 13)', () => {
  it('mostra aceitos e pendentes no fuso do casamento (inclusive fora de SP) para Admin e suporte', async () => {
    const eventStaff = [
      {
        id: 'es1',
        name: 'Carla Dias',
        emailMasked: 'car***@gmail.com',
        situation: 'accepted' as const,
        // 13/11 0h a 15/11 12h em America/Manaus (UTC-4).
        windowStart: '2026-11-13T04:00:00.000Z',
        windowEnd: '2026-11-15T16:00:00.000Z',
        timezone: 'America/Manaus',
        invitedBy: 'Juliana Prado',
        invitedByAccountDeleted: false,
      },
      {
        id: 'es2',
        name: null,
        emailMasked: 'bru***@gmail.com',
        situation: 'pending' as const,
        windowStart: '2026-11-13T03:00:00.000Z',
        windowEnd: '2026-11-15T15:00:00.000Z',
        timezone: 'America/Sao_Paulo',
        invitedBy: 'Ana Moreira',
        invitedByAccountDeleted: false,
      },
      {
        id: 'es3',
        name: null,
        emailMasked: 'sem***@gmail.com',
        situation: 'pending' as const,
        windowStart: null,
        windowEnd: null,
        timezone: 'America/Sao_Paulo',
        invitedBy: 'Ana Moreira',
        invitedByAccountDeleted: false,
      },
    ];

    api({ detail: serving({ eventStaff }) });
    const { container, unmount } = await open();
    expect(lines('Equipe do evento')).toEqual([
      ['Carla Dias · car***@gmail.com · 13/11 0h a 15/11 12h · Convite de Juliana Prado'],
      ['bru***@gmail.com · Convite pendente · 13/11 0h a 15/11 12h · Convite de Ana Moreira'],
      ['sem***@gmail.com · Convite pendente · Convite de Ana Moreira'],
    ]);
    await expectNoA11yViolations({ container });
    unmount();

    // Suporte também vê o painel (EE RN15).
    api({ role: 'support', detail: serving({ eventStaff }) });
    await open();
    expect(lines('Equipe do evento')).toEqual([
      ['Carla Dias · car***@gmail.com · 13/11 0h a 15/11 12h · Convite de Juliana Prado'],
      ['bru***@gmail.com · Convite pendente · 13/11 0h a 15/11 12h · Convite de Ana Moreira'],
      ['sem***@gmail.com · Convite pendente · Convite de Ana Moreira'],
    ]);
  });

  it('vazio mostra "—"', async () => {
    api({ detail: serving({ eventStaff: [] }) });
    await open();
    expect(lines('Equipe do evento')).toEqual([['—']]);
  });
});

describe('o Geral com conta excluída (Conta RN11)', () => {
  it('o indicador, o anterior e quem convidou a equipe saem como "Conta excluída"', async () => {
    api({
      detail: serving({
        referrer: { id: 'r9', kind: 'planner', name: '', accountDeleted: true },
        referralSource: null,
        reassignment: {
          at: '2026-09-26T13:00:00.000Z',
          previousName: null,
          previousNameAccountDeleted: true,
        },
        eventStaff: [
          {
            id: 'e9',
            name: 'Carla Dias',
            emailMasked: 'car***@gmail.com',
            situation: 'accepted',
            windowStart: null,
            windowEnd: null,
            timezone: 'America/Sao_Paulo',
            invitedBy: '',
            invitedByAccountDeleted: true,
          },
        ],
      }),
    });
    await open();
    expect(block('Indicador')).toHaveTextContent(/^Indicador\s*Conta excluída/);
    expect(block('Indicador')).toHaveTextContent(/26\/09.*Conta excluída/);
    expect(block('Equipe do evento')).toHaveTextContent('Convite de Conta excluída');
  });
});

describe('o indicador excluído com a origem (Conta RN11)', () => {
  it('"Conta excluída · {origem}"', async () => {
    const referrer = { id: 'r9', kind: 'planner' as const, name: '', accountDeleted: true };
    api({ detail: serving({ referrer, referralSource: 'referral_link' }) });
    await open();
    expect(block('Indicador')).toHaveTextContent('Conta excluída · Link de indicação');
  });
});
