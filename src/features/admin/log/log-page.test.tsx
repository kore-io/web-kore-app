import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminLogRowResponse } from '../../../shared/api/generated/model';
import { weddingRow } from '../weddings/weddings-fixtures';

/*
 * O Log da aplicação (Backoffice - acesso RN11; Voz, páginas 17 e 18; decisões 340, 399(3) e
 * 415(3) a (7)).
 */

const WEDDING = '0b8f6c1e-2a4d-4f6a-9c1b-3d5e7f9a1b2c';
const USER = '7c2d9e40-5b1a-4c3d-8e6f-0a1b2c3d4e5f';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-09-26T15:00:00Z'), toFake: ['Date'] }));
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

const entry = (overrides: Partial<AdminLogRowResponse> = {}): AdminLogRowResponse => ({
  id: 'l1',
  createdAt: '2026-09-22T17:03:00.000Z',
  action: 'wedding.blocked',
  actorKind: 'admin',
  actorUserId: USER,
  actor: { name: 'Renata Lima', role: 'admin', accountDeleted: false },
  supportSessionId: null,
  entityType: 'wedding',
  entityId: WEDDING,
  weddingId: WEDDING,
  coupleNames: 'Ana & Marcos',
  data: { reason: 'Denúncia de conteúdo', previousStatus: 'published' },
  ipHashShort: 'a3f9c1',
  ...overrides,
});

function api({
  role = 'admin',
  items = [entry()],
  total,
  list,
  actorsTotal = 1,
  weddingsFound = 1,
  actors = [{ userId: USER, name: 'Bruno Tavares', email: 'bruno@kore.com.br' }],
}: {
  actors?: object[];
  role?: 'admin' | 'support';
  items?: AdminLogRowResponse[];
  total?: number;
  list?: () => Response;
  actorsTotal?: number;
  weddingsFound?: number;
} = {}) {
  const reads: string[] = [];
  const searches: string[] = [];
  mockApi(({ path }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me(role));
    if (url.pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 50, total: 0, openCount: 0 });
    }
    if (url.pathname === '/v1/admin/logs') {
      reads.push(url.search);
      if (list) return list();
      const page = Number(url.searchParams.get('page'));
      return Response.json({ items, page, pageSize: 50, total: total ?? items.length });
    }
    if (url.pathname === '/v1/admin/logs/actors') {
      searches.push(path);
      return Response.json({
        items: actors,
        total: actorsTotal,
      });
    }
    if (url.pathname === '/v1/admin/search') {
      searches.push(path);
      const weddings = Array.from({ length: weddingsFound }, (_, position) =>
        weddingRow({ id: position === 0 ? WEDDING : `w${position}` }),
      );
      return Response.json({ weddings, referrers: [] });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  /** Os parâmetros da última leitura do Log. */
  const last = () => Object.fromEntries(new URLSearchParams(reads.at(-1)));
  return { reads, searches, last };
}

const open = async (url = '/admin/log') => {
  const view = renderRoute({ url });
  await screen.findByRole('table', { name: 'Log da aplicação' });
  return view;
};

const plain = (text: string | null | undefined) => (text ?? '').replaceAll('\u00a0', ' ');
const rows = () =>
  within(screen.getByRole('table', { name: 'Log da aplicação' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('.kore-data-table__cell-value')].slice(0, 5).map((cell) => {
        const parts = cell.querySelectorAll('.kore-admin-log__who > span');
        return parts.length > 0
          ? [...parts].map((part) => part.textContent).join(' / ')
          : plain(cell.textContent);
      }),
    );
const cards = () =>
  [...document.querySelectorAll('.kore-data-table__card-text')].map((card) =>
    plain(card.textContent),
  );
const filter = (name: string) => screen.getByRole('combobox', { name });

const ACCOUNT_ACTIONS = [
  ['payout.closing_created', 'Repasse de encerramento criado'],
  ['referrer.closing_adjustment_written_off', 'Saldo negativo baixado'],
  ['referrer.closing_pix_key_set', 'Cadastrar chave Pix no encerramento'],
  ['referrer.closing_pix_key_checks_failed', 'Conferência da chave Pix no encerramento falhou'],
  ['referrer.pix_key_canceled_by_deletion', 'Troca de chave Pix cancelada pela exclusão da conta'],
  ['user.deletion_checks_failed', 'Conferência da exclusão da conta falhou'],
  ['organization.owner_succeeded', 'Assessoria passou à pessoa indicada'],
  ['organization.ownerless', 'Assessoria ficou sem responsável'],
  ['organization.owner_assigned', 'Indicar responsável pela assessoria'],
  ['user.data_export_requested', 'Pedir a exportação dos dados'],
  ['user.data_export_downloaded', 'Baixar os dados da conta'],
  ['user.email_issue_marked', 'E-\u2060mail da conta marcado com problema'],
] as const;

describe('o Log da aplicação (RN11)', () => {
  it('o título, o apoio, as colunas, cada linha e o texto do cartão', async () => {
    api({
      items: [
        entry(),
        entry({
          id: 'l2',
          action: 'wedding.expired',
          actorKind: 'system',
          actor: null,
          actorUserId: null,
          coupleNames: null,
          data: null,
        }),
        entry({
          id: 'l3',
          action: 'guest.response_changed',
          actorKind: 'party',
          actor: null,
          actorUserId: null,
          weddingId: null,
          coupleNames: null,
          data: null,
        }),
      ],
    });
    const { container } = await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Log da aplicação');
    expect(screen.getByText('Os registros ficam 5 anos.')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Log da aplicação · Backoffice do Kore'));
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Data e hora',
      'Quem',
      'Ação',
      'Casamento',
      'Detalhe',
      'Ações',
    ]);
    const at = '22/09/2026 às 14h03';
    expect(rows()).toEqual([
      [at, `Renata Lima / Admin`, 'Bloquear casamento', expect.any(String), 'Denúncia de conteúdo'],
      [at, 'Kore / Automático', 'Casamento expirado', expect.any(String), '—'],
      [at, 'Convidado / Site do casal', 'Alterar resposta do convidado', '—', '—'],
    ]);
    expect(cards()).toEqual([
      `Renata Lima · ${at}`,
      'Ana & Marcos · Denúncia de conteúdo',
      `Kore (automático) · ${at}`,
      'Casamento apagado',
      `Convidado · ${at}`,
      '—',
    ]);
    await expectNoA11yViolations({ container });
  });

  it('o "Ver mais" abre o registro com o casamento e o motivo inteiro', async () => {
    api();
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Ver mais' }));
    expect(
      [...document.querySelectorAll('.kore-admin-log__expanded-item')].map((item) => [
        item.querySelector('dt')?.textContent,
        item.querySelector('dd')?.textContent,
      ]),
    ).toEqual([
      ['Quem', 'Renata Lima'],
      ['Papel', 'Admin'],
      ['Quando', '22/09/2026 às 14h03'],
      ['Casamento', 'Ana & Marcos'],
      ['Motivo', 'Denúncia de conteúdo'],
      ['Status antes do bloqueio', 'Publicado'],
      ['IP', '#a3f9c1'],
    ]);
  });

  it('as ações da F7 com o rótulo; o motivo do pedido de chave cancelado sai do código (437(7) e (8))', async () => {
    const pix = (id: string, action: string, data: Record<string, unknown> | null = null) =>
      entry({ id, action, data });
    api({
      items: [
        pix('l1', 'pix_key.requested'),
        pix('l2', 'pix_key.changed'),
        pix('l3', 'pix_key.holder_change_requested'),
        pix('l4', 'pix_key.holder_changed'),
        pix('l5', 'pix_key.canceled', { reason: 'link', keyMasked: 'a***@exemplo.com' }),
        pix('l6', 'pix_key.canceled', { reason: 'expired', keyMasked: 'a***@exemplo.com' }),
        pix('l7', 'gift.deleted'),
        pix('l8', 'gift.restored'),
        pix('l9', 'gift_declaration.hidden'),
        pix('l10', 'gift_declaration.unhidden'),
      ],
    });
    const user = userEvent.setup();
    await open();
    expect(rows().map(([, , action, , detail]) => [action, detail])).toEqual([
      ['Pedir cadastro ou troca de chave Pix', '—'],
      ['Troca de chave Pix', '—'],
      ['Pedir mudança de nome ou cidade da chave Pix', '—'],
      ['Mudar nome ou cidade da chave Pix', '—'],
      ['Pedido de chave Pix cancelado', 'Pelo link do e-\u2060mail'],
      ['Pedido de chave Pix cancelado', '—'],
      ['Excluir presente', '—'],
      ['Restaurar presente', '—'],
      ['Ocultar presente informado', '—'],
      ['Reexibir presente informado', '—'],
    ]);
    const more = screen.getAllByRole('button', { name: 'Ver mais' });
    await user.click(more[4] as HTMLElement);
    await user.click(more[5] as HTMLElement);
    const [known, unknown] = [...document.querySelectorAll('.kore-admin-log__expanded')];
    expect(known).toHaveTextContent('Motivo');
    expect(known).toHaveTextContent('Pelo link do e-');
    expect(unknown).not.toHaveTextContent('Motivo');
    expect(unknown).not.toHaveTextContent('expired');
    expect(document.body).not.toHaveTextContent('a***@exemplo.com');
  });

  it.each([
    ['user', 'Pelo app'],
    ['blocked', 'Casamento bloqueado'],
    ['deletion_scheduled', 'Exclusão agendada'],
    ['requester_removed', 'Quem pediu saiu do casamento'],
    ['access_email_changed', 'E-\u2060mail de acesso trocado'],
  ])('o cancelamento por %s: %s', async (reason, label) => {
    api({ items: [entry({ action: 'pix_key.canceled', data: { reason } })] });
    await open();
    expect(rows()[0]?.[4]).toBe(label);
  });

  it('a cobrança recusada pelo Asaas tem rótulo na linha e no filtro Ação do Admin (519(4))', async () => {
    api({
      items: [entry({ action: 'payment.charge_refused', data: { codes: ['invalid_value'] } })],
    });
    await open();
    expect(rows()[0]?.[2]).toBe('Cobrança recusada pelo Asaas');
    expect(
      screen.getByRole('option', { name: 'Cobrança recusada pelo Asaas', hidden: true }),
    ).toHaveValue('payment.charge_refused');
  });

  it('sem filtro, só a página vai à API; o filtro Ação filtra, volta à página 1 e fica no endereço', async () => {
    const { last } = api({ total: 120 });
    const user = userEvent.setup();
    const { router } = await open('/admin/log?page=2');
    expect(last()).toEqual({ page: '2' });
    await user.selectOptions(filter('Ação'), 'wedding.blocked');
    await waitFor(() => expect(last()).toEqual({ page: '1', action: 'wedding.blocked' }));
    expect(router.state.location.search).toBe('?action=wedding.blocked');
  });

  it('as ações agrupadas; o suporte não vê as de dinheiro, de chave Pix e de configurações', async () => {
    const groups = () =>
      [...(filter('Ação') as HTMLSelectElement).querySelectorAll('optgroup')].map(
        (group) => group.label,
      );
    api();
    const first = await open();
    await waitFor(() =>
      expect(groups()).toEqual([
        'Casamento',
        'Pagamento',
        'Repasse',
        'Comissão',
        'Convidados',
        'Dia do evento',
        'Indicador',
        'Acesso e conta',
        'Sistema',
        'Presentes',
      ]),
    );
    expect((filter('Ação') as HTMLSelectElement).options).toHaveLength(139);
    // Os textos da Conta, um a um (Voz): a contagem não pega um rótulo errado.
    const labels = new Map(
      [...(filter('Ação') as HTMLSelectElement).options].map((item) => [
        item.value,
        item.textContent,
      ]),
    );
    expect(Object.fromEntries(ACCOUNT_ACTIONS.map(([code]) => [code, labels.get(code)]))).toEqual(
      Object.fromEntries(ACCOUNT_ACTIONS),
    );
    first.unmount();
    api({ role: 'support' });
    await open();
    expect(groups()).toEqual([
      'Casamento',
      'Comissão',
      'Convidados',
      'Dia do evento',
      'Indicador',
      'Acesso e conta',
      'Sistema',
      'Presentes',
    ]);
    const codes = [...(filter('Ação') as HTMLSelectElement).options].map((option) => option.value);
    expect(
      codes.filter((code) =>
        /^(payment|payments|payout|pix_key|settings|integration)\./.test(code),
      ),
    ).toEqual([]);
  });

  it('as ações do Agradecimento têm rótulo na linha e no filtro Ação, para os dois papéis (RN11 e RN12; Voz)', async () => {
    const user = userEvent.setup();
    for (const role of ['admin', 'support'] as const) {
      api({
        role,
        items: [
          entry({ id: 'p1', action: 'site.pix_like_text_confirmed', data: { fields: ['title'] } }),
          entry({ id: 'p2', action: 'wedding.reopened', data: {} }),
        ],
      });
      const view = await open();
      const rows = within(screen.getByRole('table', { name: 'Log da aplicação' })).getAllByRole(
        'row',
      );
      expect(rows[1]).toHaveTextContent('Salvar texto que parece chave Pix');
      expect(rows[2]).toHaveTextContent('Site reaberto por data nova');
      // Nada de código técnico na tabela.
      expect(view.container.querySelector('.kore-admin-log__code')).toBeNull();
      const codes = [...(filter('Ação') as HTMLSelectElement).options].map((o) => o.value);
      expect(codes).toEqual(
        expect.arrayContaining(['site.pix_like_text_confirmed', 'wedding.reopened']),
      );
      // Os dois ficam no grupo Casamento.
      const group = filter('Ação').querySelector('optgroup[label="Casamento"]') as HTMLElement;
      expect([...group.querySelectorAll('option')].map((option) => option.textContent)).toEqual(
        expect.arrayContaining([
          'Salvar texto que parece chave Pix',
          'Site reaberto por data nova',
        ]),
      );
      await user.selectOptions(filter('Ação'), 'site.pix_like_text_confirmed');
      expect(filter('Ação')).toHaveValue('site.pix_like_text_confirmed');
      view.unmount();
    }
  });

  it('o Usuário: "Kore (automático)" vai como actorKind; uma pessoa, pelo userId', async () => {
    const { last, searches } = api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(filter('Usuário'));
    expect(screen.getAllByText(/^Digite 2 letras ou mais do nome/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('option', { name: 'Kore (automático)' }));
    await waitFor(() => expect(last()).toEqual({ page: '1', actorKind: 'system' }));
    expect(filter('Usuário')).toHaveValue('Kore (automático)');
    await user.clear(filter('Usuário'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await user.type(filter('Usuário'), 'bru');
    await user.click(await screen.findByRole('option', { name: /Bruno Tavares/ }));
    await waitFor(() => expect(last()).toEqual({ page: '1', userId: USER }));
    expect(filter('Usuário')).toHaveValue('Bruno Tavares');
    expect(searches).toEqual(['/v1/admin/logs/actors?q=bru']);
  });

  it('a lista cortada diz isso no rodapé: o Usuário pelo total, o Casamento nos 10 (422(2))', async () => {
    api({ actorsTotal: 40, weddingsFound: 10 });
    const user = userEvent.setup();
    await open();
    await user.type(filter('Usuário'), 'bru');
    expect(
      (await screen.findAllByText(/^Mostrando 1 de 40 usuários\. Digite mais do nome/)).length,
    ).toBeGreaterThan(0);
    await user.type(filter('Casamento'), 'ana');
    expect(
      (await screen.findAllByText(/^Mostrando até 10 casamentos\. Se não achar/)).length,
    ).toBeGreaterThan(0);
  });

  it('o Casamento, pela busca do Backoffice', async () => {
    const { last, searches } = api();
    const user = userEvent.setup();
    await open();
    await user.type(filter('Casamento'), 'ana');
    await user.click(await screen.findByRole('option', { name: /Ana & Marcos/ }));
    await waitFor(() => expect(last()).toEqual({ page: '1', weddingId: WEDDING }));
    expect(filter('Casamento')).toHaveValue('Ana & Marcos');
    expect(searches).toEqual(['/v1/admin/search?q=ana']);
  });

  it('o período em dias de Brasília inteiros; só com o "Até", os 30 dias que terminam nele', async () => {
    const { last } = api();
    await open();
    expect(screen.getByLabelText('De')).toHaveAccessibleDescription(
      'Sem datas, os últimos 30 dias.',
    );
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-08-31' } });
    await waitFor(() =>
      expect(last()).toEqual({
        page: '1',
        from: '2026-08-02T03:00:00.000Z',
        to: '2026-09-01T02:59:59.999Z',
      }),
    );
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-08-01' } });
    await waitFor(() => expect(last().from).toBe('2026-08-01T03:00:00.000Z'));
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '' } });
    await waitFor(() => expect(last()).toEqual({ page: '1', from: '2026-08-01T03:00:00.000Z' }));
  });

  it('o "De" depois do "Até" não faz o pedido e diz no campo; datas iguais valem', async () => {
    const { reads, last } = api();
    await open();
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-08-10' } });
    await waitFor(() => expect(last().to).toBe('2026-08-11T02:59:59.999Z'));
    const before = reads.length;
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-08-11' } });
    expect(
      await screen.findByText('A data De não pode ser depois da data Até. Troque uma das duas.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('De')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('De')).toHaveAccessibleDescription(
      'A data De não pode ser depois da data Até. Troque uma das duas. Sem datas, os últimos 30 dias.',
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(reads).toHaveLength(before);
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-08-10' } });
    await waitFor(() => expect(last().from).toBe('2026-08-10T03:00:00.000Z'));
    expect(
      screen.queryByText('A data De não pode ser depois da data Até. Troque uma das duas.'),
    ).not.toBeInTheDocument();
  });

  it('um ano ainda pela metade não troca o período aplicado', async () => {
    api();
    const { router } = await open();
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-08-01' } });
    await waitFor(() => expect(router.state.location.search).toBe('?from=2026-08-01'));
    fireEvent.change(screen.getByLabelText('De'), { target: { value: '0202-08-01' } });
    expect(router.state.location.search).toBe('?from=2026-08-01');
  });

  it.each([
    ['userId', 'Usuário', 'Usuário não encontrado'],
    ['weddingId', 'Casamento', 'Casamento não encontrado'],
  ])('aberto com um %s sem linha, o campo mostra o filtro e o limpa', async (key, field, text) => {
    const { last } = api({ items: [] });
    const user = userEvent.setup();
    const { router } = renderRoute({ url: `/admin/log?${key}=${USER}` });
    await waitFor(() => expect(filter(field)).toHaveValue(text));
    await user.clear(filter(field));
    await waitFor(() => expect(last()).toEqual({ page: '1' }));
    expect(router.state.location.search).toBe('');
  });

  it('o casamento apagado, filtrado pelo endereço, aparece como apagado', async () => {
    api({ items: [entry({ coupleNames: null })] });
    renderRoute({ url: `/admin/log?weddingId=${WEDDING}` });
    await waitFor(() => expect(filter('Casamento')).toHaveValue('Casamento apagado'));
  });

  it('aberto de fora, os nomes dos filtros vêm das linhas; o que não é válido não vai à API', async () => {
    const { last } = api();
    await open(`/admin/log?weddingId=${WEDDING}&userId=${USER}&action=x.y&from=2026-13-01&page=0`);
    expect(last()).toEqual({ page: '1', weddingId: WEDDING, userId: USER });
    expect(filter('Casamento')).toHaveValue('Ana & Marcos');
    expect(filter('Usuário')).toHaveValue('Renata Lima');
  });

  it('50 por página', async () => {
    const { last } = api({ total: 120 });
    const user = userEvent.setup();
    await open();
    const pages = screen.getByRole('navigation', { name: 'Páginas do log' });
    expect(within(pages).getByText('Mostrando 1 a 50 de 120')).toBeInTheDocument();
    await user.click(within(pages).getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(last()).toEqual({ page: '2' }));
  });

  it('sem registro, sem filtro: só o título do vazio', async () => {
    api({ items: [] });
    const { container } = renderRoute({ url: '/admin/log' });
    expect(await screen.findByText('Nenhum registro neste período.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('o filtro sem resultado: o apoio e o "Limpar filtros", que limpa tudo', async () => {
    const { last } = api({ items: [] });
    const user = userEvent.setup();
    const { router } = renderRoute({ url: '/admin/log?actorKind=system&from=2026-09-01' });
    expect(
      await screen.findByText('Mude ou limpe os filtros para ver os registros.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    await waitFor(() => expect(last()).toEqual({ page: '1' }));
    expect(router.state.location.search).toBe('');
    expect(screen.getByLabelText('De')).toHaveValue('');
    expect(filter('Usuário')).toHaveValue('');
  });

  it('na falha, o aviso com o Tentar de novo', async () => {
    api({ list: () => apiError({ status: 500, body: { error: 'INTERNAL_ERROR' } }) });
    renderRoute({ url: '/admin/log' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('as 13 ações da F9 no grupo Dia do evento, o papel Equipe do evento e os detalhes fechados (W8; Pena 56 e 86; 410(4))', async () => {
    const f9 = (
      id: string,
      action: string,
      data: Record<string, unknown> | null = null,
      overrides: Partial<AdminLogRowResponse> = {},
    ) => entry({ id, action, data, ...overrides });

    api({
      items: [
        f9('f1', 'seating_table.created'),
        f9('f2', 'seating_table.updated'),
        f9('f3', 'seating_table.removed'),
        f9('f4', 'guest.seated', null, {
          actor: { name: 'Carla Dias', role: 'event_staff', accountDeleted: false },
        }),
        f9('f5', 'guest.unseated'),
        f9('f6', 'event_day.settings_updated'),
        f9(
          'f7',
          'guest.checked_in',
          { via: 'qr' },
          {
            actor: { name: 'Carla Dias', role: 'event_staff', accountDeleted: false },
          },
        ),
        f9('f8', 'guest.checked_in', { via: 'search' }),
        f9('f9', 'guest.check_in_undone', { via: 'search' }),
        f9('f10', 'event_staff.invited'),
        f9('f11', 'event_staff.invite_resent'),
        f9('f12', 'event_staff.accepted', null, {
          actor: { name: 'Carla Dias', role: 'event_staff', accountDeleted: false },
        }),
        f9('f13', 'event_staff.removed', { pending: true }),
        f9('f14', 'event_staff.removed', { pending: false }),
        f9(
          'f15',
          'event_staff.revoked',
          { reason: 'collaborator_left' },
          {
            actorKind: 'user',
            actor: { name: 'Ana Beatriz', role: 'owner', accountDeleted: false },
          },
        ),
        f9(
          'f16',
          'event_staff.revoked',
          { reason: 'became_member' },
          {
            actorKind: 'user',
            actor: { name: 'Carla Dias', role: 'collaborator', accountDeleted: false },
          },
        ),
        f9(
          'f17',
          'event_staff.revoked',
          { reason: 'replaced_by_new_invite' },
          {
            actorKind: 'user',
            actor: { name: 'Carla Dias', role: 'event_staff', accountDeleted: false },
          },
        ),
      ],
    });

    const user = userEvent.setup();
    const { unmount } = await open();

    expect(rows().map(([, who, action, , detail]) => [who, action, detail])).toEqual([
      ['Renata Lima / Admin', 'Criar mesa', '—'],
      ['Renata Lima / Admin', 'Editar mesa', '—'],
      ['Renata Lima / Admin', 'Remover mesa', '—'],
      ['Carla Dias / Equipe do evento', 'Sentar convidado', '—'],
      ['Renata Lima / Admin', 'Tirar convidado da mesa', '—'],
      ['Renata Lima / Admin', 'Alterar mesa e QR no site', '—'],
      ['Carla Dias / Equipe do evento', 'Marcar chegada', 'Pelo QR'],
      ['Renata Lima / Admin', 'Marcar chegada', 'Pela busca'],
      ['Renata Lima / Admin', 'Desfazer chegada', 'Pela busca'],
      ['Renata Lima / Admin', 'Convidar para a equipe do evento', '—'],
      ['Renata Lima / Admin', 'Reenviar convite da equipe do evento', '—'],
      ['Carla Dias / Equipe do evento', 'Aceitar convite da equipe do evento', '—'],
      ['Renata Lima / Admin', 'Remover da equipe do evento', 'Convite cancelado'],
      ['Renata Lima / Admin', 'Remover da equipe do evento', '—'],
      ['Ana Beatriz / Casal', 'Acesso da equipe encerrado', 'Quem convidou saiu do casamento'],
      [
        'Carla Dias / Cerimonialista (colaboração)',
        'Acesso da equipe encerrado',
        'Passou a colaborar no casamento',
      ],
      ['Carla Dias / Equipe do evento', 'Acesso da equipe encerrado', 'Aceitou um convite novo'],
    ]);

    // Linha expandida de quem é Equipe do evento mostra Papel = Equipe do evento e Motivo = Pelo QR.
    const moreButtons = screen.getAllByRole('button', { name: 'Ver mais' });
    await user.click(moreButtons[6] as HTMLElement);
    const expanded = document.querySelector('.kore-admin-log__expanded');
    expect(expanded).toHaveTextContent('Equipe do evento');
    expect(expanded).toHaveTextContent('Pelo QR');

    // Grupo "Dia do evento" no filtro Ação tem as 13 ações; "Convidados" mantém as demais guest.*.
    const actionSelect = filter('Ação');
    const eventDayGroup = actionSelect.querySelector('optgroup[label="Dia do evento"]');
    expect(eventDayGroup).not.toBeNull();
    const eventDayCodes = [...(eventDayGroup?.querySelectorAll('option') ?? [])]
      .map((opt) => opt.getAttribute('value'))
      .sort();
    expect(eventDayCodes).toEqual([
      'event_day.settings_updated',
      'event_staff.accepted',
      'event_staff.invite_resent',
      'event_staff.invited',
      'event_staff.removed',
      'event_staff.revoked',
      'guest.check_in_undone',
      'guest.checked_in',
      'guest.seated',
      'guest.unseated',
      'seating_table.created',
      'seating_table.removed',
      'seating_table.updated',
    ]);
    const guestsGroup = actionSelect.querySelector('optgroup[label="Convidados"]');
    const guestsCodes = [...(guestsGroup?.querySelectorAll('option') ?? [])].map((opt) =>
      opt.getAttribute('value'),
    );
    expect(guestsCodes).toContain('guest.deleted');
    expect(guestsCodes).not.toContain('guest.seated');
    expect(guestsCodes).not.toContain('guest.checked_in');
    unmount();

    // Suporte também vê o grupo Dia do evento com todas as 13 ações (Backoffice RN11).
    api({ role: 'support' });
    await open();
    const supportGroup = filter('Ação').querySelector('optgroup[label="Dia do evento"]');
    expect(supportGroup?.querySelectorAll('option')).toHaveLength(13);
  });
});

describe('o e-mail marcado com problema (decisão 509(7))', () => {
  const marked = (issue: string) =>
    entry({
      action: 'user.email_issue_marked',
      actorKind: 'system',
      actor: null,
      actorUserId: null,
      weddingId: null,
      coupleNames: null,
      data: { issue },
    });

  it.each([
    ['bounce', 'E-\u2060mail devolvido'],
    ['complaint', 'Marcado como spam'],
    ['outro', '—'],
  ])('o detalhe de %s é "%s"', async (issue, detail) => {
    api({ items: [marked(issue)] });
    await open();
    expect(rows()[0]?.slice(2, 5)).toEqual([
      'E-\u2060mail da conta marcado com problema',
      '—',
      detail,
    ]);
  });
});

describe('o Log com conta excluída (Conta RN11; W3)', () => {
  const gone = { name: null, role: 'owner' as const, accountDeleted: true };

  it('na linha, "Conta excluída" no lugar do nome', async () => {
    api({ items: [entry({ actorKind: 'user', actor: gone })] });
    await open();
    expect(rows()[0]?.[1]).toMatch(/^Conta excluída/);
  });

  it('no filtro, mais de uma conta excluída é numerada; uma só, sem número', async () => {
    const actor = (userId: string) => ({ userId, name: null, email: null, accountDeleted: true });
    api({ actors: [actor('u1'), actor('u2')], actorsTotal: 2 });
    const user = userEvent.setup();
    await open();
    await user.type(filter('Usuário'), 'exc');
    expect(await screen.findByRole('option', { name: 'Conta excluída · 1' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Conta excluída · 2' })).toBeInTheDocument();
  });
});

describe('o filtro de usuário de um endereço com a conta excluída (Conta RN11)', () => {
  it('o campo diz "Conta excluída"', async () => {
    const actor = { name: null, role: 'owner' as const, accountDeleted: true };
    api({ items: [entry({ actorKind: 'user', actor })] });
    await open(`/admin/log?userId=${USER}`);
    expect(filter('Usuário')).toHaveValue('Conta excluída');
  });
});

describe('o filtro de usuário com uma conta excluída só (Conta RN11)', () => {
  it('a opção é "Conta excluída", sem número', async () => {
    api({ actors: [{ userId: 'u9', name: null, email: null, accountDeleted: true }] });
    const user = userEvent.setup();
    await open();
    await user.type(filter('Usuário'), 'exc');
    // O seletor de Ação também tem "Conta excluída": a busca é na lista do Usuário.
    const list = await screen.findByRole('listbox');
    expect(await within(list).findByRole('option', { name: 'Conta excluída' })).toBeInTheDocument();
  });
});
