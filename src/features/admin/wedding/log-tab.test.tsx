import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminWeddingLogEntryResponse } from '../../../shared/api/generated/model';
import admin from '../../../shared/i18n/locales/pt-BR/admin.json';
import { generalDetail, WEDDING_ID } from './wedding-fixtures';

/*
 * A aba Log do detalhe (Backoffice - acesso RN06 e RN11; decisões 320, 337, 338(8), 340 e
 * 395(9)): quem agiu, o rótulo de cada ação, o motivo e o IP em hash.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

const me = {
  user: { id: 'u1', name: 'Renata Lima', email: 'renata.lima@kore.com.br', platformRole: 'admin' },
  activeProfile: null,
  authenticatedAt: '2026-09-26T12:00:00Z',
  memberships: [],
  profiles: [],
  lastProfileOnDevice: null,
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
};

const entry = (overrides: Partial<AdminWeddingLogEntryResponse>): AdminWeddingLogEntryResponse => ({
  id: 'l1',
  createdAt: '2026-09-22T17:03:00.000Z',
  action: 'wedding.blocked',
  actorKind: 'admin',
  actorUserId: 'u1',
  actor: { name: 'Renata Lima', role: 'admin', accountDeleted: false },
  entityType: 'wedding',
  entityId: WEDDING_ID,
  data: { reason: 'Denúncia de conteúdo' },
  ipHashShort: 'a3f9c1d2',
  ...overrides,
});

function api(items: AdminWeddingLogEntryResponse[], total = items.length) {
  const reads: string[] = [];
  mockApi(({ path }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me);
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (url.pathname === `/v1/admin/weddings/${WEDDING_ID}`) {
      reads.push(url.search);
      if (url.searchParams.get('tab') !== 'log') return Response.json(generalDetail());
      const page = Number(url.searchParams.get('page'));
      return Response.json({ tab: 'log', log: { items, page, pageSize: 50, total } });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return reads;
}

const rows = () =>
  within(screen.getByRole('table', { name: 'Log' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      // Sem a coluna do "Ver mais".
      [...row.querySelectorAll('.kore-data-table__cell-value')].slice(0, 5).map((cell) => {
        const parts = cell.querySelectorAll('.kore-admin-log__who > span');
        return parts.length > 0
          ? [...parts].map((part) => part.textContent).join(' / ')
          : cell.textContent;
      }),
    );

/** Os pares rótulo e valor da linha aberta. */
const details = () =>
  [...document.querySelectorAll('.kore-admin-log__expanded-item')].map((item) => [
    item.querySelector('dt')?.textContent,
    item.querySelector('dd')?.textContent,
  ]);

const url = `/admin/casamentos/${WEDDING_ID}?tab=log`;

describe('a aba Log (RN06, RN11)', () => {
  it('a data em Brasília, quem agiu, o rótulo, o motivo e o IP', async () => {
    api([
      entry({}),
      entry({
        id: 'l2',
        action: 'party.link_regenerated',
        actorKind: 'user',
        actor: { name: 'Juliana Prado', role: 'collaborator', accountDeleted: false },
        data: null,
        ipHashShort: null,
      }),
      entry({
        id: 'l3',
        action: 'wedding.expired',
        actorKind: 'system',
        actorUserId: null,
        actor: null,
        data: { reason: 3 },
      }),
      entry({ id: 'l4', actorKind: 'party', actor: null, action: 'guest.response_changed' }),
      entry({ id: 'l5', actorKind: 'user', actor: null, data: { reason: '' } }),
      entry({
        id: 'l6',
        actorKind: 'user',
        actor: { name: 'Ana Moreira', role: null, accountDeleted: false },
        action: 'gift.reserved',
        data: {},
      }),
    ]);
    const { container } = renderRoute({ url });
    await screen.findByRole('table', { name: 'Log' });
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Data e hora',
      'Quem',
      'Ação',
      'Detalhe',
      'IP',
      'Ações',
    ]);
    const at = '22/09/2026 às 14h03';
    expect(rows()).toEqual([
      [at, 'Renata Lima / Admin', 'Bloquear casamento', 'Denúncia de conteúdo', '#a3f9c1d2'],
      [at, 'Juliana Prado / Cerimonialista (colaboração)', 'Regenerar link do grupo', '—', '—'],
      [at, 'Kore / Automático', 'Casamento expirado', '—', '#a3f9c1d2'],
      [
        at,
        'Convidado / Site do casal',
        'Alterar resposta do convidado',
        'Denúncia de conteúdo',
        '#a3f9c1d2',
      ],
      [at, '—', 'Bloquear casamento', '—', '#a3f9c1d2'],
      // Fora da lista, o código (340(8)); sem papel, só o nome.
      [at, 'Ana Moreira', 'gift.reserved', '—', '#a3f9c1d2'],
    ]);
    expect(screen.getByText('gift.reserved').tagName).toBe('CODE');
    // Cortado na coluna estreita, o código inteiro fica na dica.
    expect(screen.getByText('gift.reserved')).toHaveAttribute('title', 'gift.reserved');
    expect(screen.getAllByTitle('Denúncia de conteúdo').length).toBeGreaterThan(0);
    await expectNoA11yViolations({ container });
  });

  it.each([
    ['support', 'Suporte'],
    ['owner', 'Casal'],
    ['planner', 'Cerimonialista'],
    ['seller', 'Vendedor'],
    ['event_staff', 'Equipe do evento'],
  ] as const)('o papel %s é "%s"', async (role, label) => {
    api([entry({ actor: { name: 'Alguém', role, accountDeleted: false } })]);
    renderRoute({ url });
    await screen.findByRole('table', { name: 'Log' });
    expect(rows()[0]?.[1]).toBe(`Alguém / ${label}`);
  });

  it('a tabela fechada tem as 138 ações da spec (a última da decisão 519(4))', () => {
    const count = Object.values(admin.logActions).reduce(
      (sum, group) => sum + Object.keys(group).length,
      0,
    );
    expect(count).toBe(138);
    expect(admin.logActions.payment.refund_requested).toBe('Reembolso pedido');
  });

  it('50 por página', async () => {
    const user = userEvent.setup();
    const reads = api([entry({})], 120);
    renderRoute({ url });
    const pages = await screen.findByRole('navigation', { name: 'Páginas do log' });
    expect(within(pages).getByText('Mostrando 1 a 50 de 120')).toBeInTheDocument();
    await user.click(within(pages).getByRole('button', { name: 'Próxima página' }));
    expect(await screen.findByText('Mostrando 51 a 100 de 120')).toBeInTheDocument();
    expect(reads.at(-1)).toBe('?tab=log&page=2');
  });

  it('o "Ver mais" abre o registro, com o motivo inteiro e sem o casamento (415(7))', async () => {
    const reason = 'Várias denúncias de conteúdo no site, conferidas por duas pessoas do time.';
    api([entry({ data: { reason, previousStatus: 'published' } })]);
    const user = userEvent.setup();
    const { container } = renderRoute({ url });
    await screen.findByRole('table', { name: 'Log' });
    const more = screen.getByRole('button', { name: 'Ver mais' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(details()).toEqual([]);
    await user.click(more);
    expect(screen.getByRole('button', { name: 'Ver menos' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(details()).toEqual([
      ['Quem', 'Renata Lima'],
      ['Papel', 'Admin'],
      ['Quando', '22/09/2026 às 14h03'],
      ['Motivo', reason],
      ['Status antes do bloqueio', 'Publicado'],
      ['IP', '#a3f9c1d2'],
    ]);
    await expectNoA11yViolations({ container });
    await user.click(screen.getByRole('button', { name: 'Ver menos' }));
    expect(details()).toEqual([]);
  });

  it('cada registro abre sozinho; sem dado, sem a linha; o status antes só no bloqueio', async () => {
    api([
      entry({
        action: 'payment.refunded',
        actorKind: 'system',
        actor: null,
        data: { previousStatus: 'published' },
        ipHashShort: null,
      }),
      entry({ id: 'l2', actorKind: 'party', actor: null, data: null, ipHashShort: null }),
    ]);
    const user = userEvent.setup();
    renderRoute({ url });
    await screen.findByRole('table', { name: 'Log' });
    const [first, second] = screen.getAllByRole('button', { name: 'Ver mais' });
    await user.click(first as HTMLElement);
    expect(details()).toEqual([
      ['Quem', 'Kore'],
      ['Papel', 'Automático'],
      ['Quando', '22/09/2026 às 14h03'],
    ]);
    await user.click(first as HTMLElement);
    await user.click(second as HTMLElement);
    expect(details()).toEqual([
      ['Quem', 'Convidado'],
      ['Quando', '22/09/2026 às 14h03'],
    ]);
  });

  it('voltar à página 1 tira o ?page= do endereço', async () => {
    const user = userEvent.setup();
    api([entry({})], 120);
    const { router } = renderRoute({ url: `${url}&page=2` });
    await screen.findByText('Mostrando 51 a 100 de 120');
    await user.click(screen.getByRole('button', { name: 'Página anterior' }));
    await screen.findByText('Mostrando 1 a 50 de 120');
    expect(router.state.location.search).toBe('?tab=log');
  });

  it('sem registro', async () => {
    api([]);
    renderRoute({ url });
    expect(await screen.findByText('Nenhum registro ainda.')).toBeInTheDocument();
  });
});
