import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminAlertResponse } from '../../../shared/api/generated/model';

/*
 * Os Alertas do Backoffice (Backoffice - acesso RN12; Voz, página 19; decisões 255, 316(17),
 * 338(9) e 415(8) a (11)).
 */

const WEDDING = '0b8f6c1e-2a4d-4f6a-9c1b-3d5e7f9a1b2c';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-11-14T15:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

const alert = (overrides: Partial<AdminAlertResponse> = {}): AdminAlertResponse => ({
  id: 'a1',
  type: 'access_email_locked',
  status: 'open',
  createdAt: '2026-11-12T17:03:00.000Z',
  weddingId: WEDDING,
  coupleNames: 'Ana & Marcos',
  weddingBlocked: false,
  entityType: 'wedding',
  entityId: WEDDING,
  userId: null,
  user: null,
  data: { failures: 3 },
  resolvedAt: null,
  resolvedByName: null,
  ...overrides,
});

/** Um alerta sem casamento. */
const loose = (overrides: Partial<AdminAlertResponse>) =>
  alert({ weddingId: null, coupleNames: null, ...overrides });

function api({
  items = [alert()],
  openCount = items.length,
  total = items.length,
  act = () => new Response(null, { status: 204 }),
}: {
  items?: AdminAlertResponse[];
  openCount?: number;
  total?: number;
  act?: () => Response;
} = {}) {
  const reads: string[] = [];
  const posts: { path: string; body: unknown }[] = [];
  mockApi(({ method, path, body }) => {
    const url = new URL(path, 'http://api.test');
    if (path === '/v1/me') return Response.json(me);
    if (method === 'POST') {
      posts.push({ path, body });
      return act();
    }
    if (url.pathname === '/v1/admin/alerts') {
      reads.push(url.search);
      const page = Number(url.searchParams.get('page') ?? '1');
      return Response.json({ items, page, pageSize: 50, total, openCount });
    }
    if (url.pathname === '/v1/admin/logs') {
      return Response.json({ items: [], page: 1, pageSize: 50, total: 0 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { reads, posts };
}

const open = async (url = '/admin/alertas') => {
  const view = renderRoute({ url });
  await screen.findByRole('table', { name: 'Alertas' });
  return view;
};

const plain = (text: string | null | undefined) =>
  (text ?? '').replaceAll('\u00a0', ' ').replaceAll('\u2060', '');
const lines = () =>
  within(screen.getByRole('table', { name: 'Alertas' }))
    .getAllByRole('row')
    .slice(1);
/** Tipo, Casamento ou usuário e Detalhe de cada linha. */
const rows = () =>
  lines().map((row) =>
    [...row.querySelectorAll('.kore-data-table__cell-value')]
      .slice(0, 3)
      .map((cell) => plain(cell.textContent)),
  );
const actions = (row: HTMLElement) =>
  [...row.querySelectorAll('.kore-admin-alerts__actions > *')].map((item) => item.textContent);

describe('os Alertas (RN12)', () => {
  it('o título, a contagem, as abas, as colunas, o selo e a data em Brasília', async () => {
    api({ openCount: 3 });
    const { container } = await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Alertas');
    expect(screen.getByText('3 alertas abertos')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Alertas · Backoffice do Kore'));
    const tabs = screen.getByRole('navigation', { name: 'Status' });
    expect(within(tabs).getByRole('link', { name: 'Abertos 3' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: 'Resolvidos' })).toBeInTheDocument();
    expect(
      [...(screen.getByRole('combobox', { name: 'Status' }) as HTMLSelectElement).options].map(
        (option) => option.text,
      ),
    ).toEqual(['Abertos (3)', 'Resolvidos']);
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Tipo',
      'Casamento ou usuário',
      'Detalhe',
      'Data',
      'Status',
      'Ações',
    ]);
    expect(within(lines()[0] as HTMLElement).getByText('Aberto')).toBeInTheDocument();
    expect(plain((lines()[0] as HTMLElement).textContent)).toContain('12/11 às 14h03');
    await expectNoA11yViolations({ container });
  });

  it('o tipo, o casal ou a pessoa e o detalhe de cada alerta', async () => {
    api({
      items: [
        alert({ type: 'orphan_payment', data: { shortCode: 405, reason: 'x' } }),
        alert({
          type: 'gateway_amount_mismatch',
          data: { shortCode: 406, chargedCents: 30000, amountCents: 33710 },
        }),
        alert({ type: 'refund_failed', data: { shortCode: 407, attempts: 3 } }),
        alert({
          type: 'payment_disputed',
          data: { shortCode: 402, disputeDeadline: '2026-11-16' },
        }),
        alert({ type: 'payment_disputed', data: { shortCode: 402, disputeDeadline: null } }),
        alert({ type: 'dispute_lost', data: { shortCode: 402 } }),
        alert({ type: 'repeated_refund', data: {} }),
        loose({
          type: 'payout_failed',
          data: { amountCents: 15804, referrerName: 'Fabiana Soares' },
        }),
        ...['gateway_unavailable', 'pix_key_unavailable', 'transfer_not_found', 'outro'].map(
          (reason) =>
            loose({
              type: 'payout_failed',
              data: { amountCents: 15804, referrerName: 'Fabiana Soares', reason },
            }),
        ),
        loose({
          type: 'manual_adjustment',
          data: { amountCents: 62000, referrerName: 'Juliana Prado', adminName: 'Renata Lima' },
        }),
        alert({ type: 'webhook_failure', data: { reason: 'state_mismatch', shortCode: 406 } }),
        alert({
          type: 'webhook_failure',
          data: { reason: 'refund_not_concluded', shortCode: 406 },
        }),
        alert({ type: 'webhook_failure', data: { reason: 'charge_not_found', shortCode: 406 } }),
        alert({
          type: 'webhook_failure',
          data: { reason: 'charge_without_payment', shortCode: null },
        }),
        alert({ type: 'webhook_failure', data: { reason: 'charge_refused', shortCode: 406 } }),
        ...['incomplete_event', 'webhook_interrupted', 'reconciliation_incomplete'].map((reason) =>
          loose({ type: 'webhook_failure', data: { reason } }),
        ),
        alert({ type: 'webhook_failure', data: { reason: 'outro', shortCode: 406 } }),
        loose({
          type: 'login_abuse',
          userId: 'u9',
          user: { name: 'Bruno Tavares', email: 'bruno@kore.com.br', accountDeleted: false },
          data: { failures: 11 },
        }),
        loose({ type: 'login_abuse', data: { emailMasked: 'b***@kore.com.br', failures: 1 } }),
        loose({ type: 'login_abuse', data: { ipHashShort: 'a3f9c1', failures: 11 } }),
        alert({ type: 'purge_failed', coupleNames: null, data: { error: 'Tempo esgotado' } }),
        alert({
          type: 'access_email_changed',
          data: { byRole: 'support', byName: 'Bruno Tavares', repeatWithin7Days: false },
        }),
        alert({
          type: 'access_email_changed',
          data: { byRole: 'admin', byName: null, repeatWithin7Days: true },
        }),
        alert(),
        alert({ type: 'access_email_unlocked', data: { byName: 'Renata Lima' } }),
        loose({
          type: 'pix_key_churn',
          data: { changes: 3, referrerId: 'r1', referrerName: 'Fabiana Soares' },
        }),
        loose({
          type: 'pix_key_churn',
          data: { changes: 1, referrerId: 'r1', referrerName: 'Fabiana Soares' },
        }),
      ].map((item, index) => ({ ...item, id: `a${index}` })),
    });
    await open();
    const couple = 'Ana & Marcos';
    const webhook = 'Falha no webhook de pagamento';
    const abuse = 'Muitos códigos de login errados';
    expect(rows()).toEqual([
      ['Pagamento sem destino', couple, 'P-0405 estornado automaticamente'],
      ['Valor diferente no gateway', couple, 'P-0406: R$ 300,00 no Asaas, R$ 337,10 no Kore'],
      ['Reembolso falhou', couple, 'P-0407: 3 tentativas recusadas pelo Asaas'],
      ['Pagamento contestado', couple, 'P-0402 · defesa até 16/11 no Asaas'],
      ['Pagamento contestado', couple, 'P-0402'],
      ['Contestação perdida', couple, 'P-0402: o valor voltou a quem pagou'],
      ['Segundo reembolso', couple, '2º reembolso de publicação deste casamento'],
      ['Repasse falhou', 'Fabiana Soares', 'R$ 158,04 a Fabiana Soares'],
      [
        'Repasse falhou',
        'Fabiana Soares',
        'R$ 158,04 a Fabiana Soares: Asaas sem resposta. O Pix pode ter saído; confira antes de tentar de novo',
      ],
      [
        'Repasse falhou',
        'Fabiana Soares',
        'R$ 158,04 a Fabiana Soares: a chave Pix não abriu e o Pix não foi enviado. Tente de novo',
      ],
      [
        'Repasse falhou',
        'Fabiana Soares',
        'R$ 158,04 a Fabiana Soares: Pix não encontrado no Asaas. Confira antes de tentar de novo',
      ],
      ['Repasse falhou', 'Fabiana Soares', 'R$ 158,04 a Fabiana Soares'],
      ['Ajuste manual alto', 'Juliana Prado', '+R$ 620,00 a Juliana Prado, por Renata Lima'],
      [webhook, couple, 'P-0406: o status no Asaas não bate com o do Kore'],
      [webhook, couple, 'P-0406: estorno pedido e não concluído'],
      [webhook, couple, 'P-0406: cobrança não encontrada no Asaas'],
      [webhook, couple, 'Cobrança no Asaas sem pagamento no Kore'],
      [webhook, couple, 'P-0406: o Asaas recusou criar a cobrança'],
      [webhook, '', 'Aviso do Asaas sem os dados da cobrança'],
      [
        webhook,
        '',
        'O Asaas parou de enviar os avisos de pagamento. Reative o envio no painel do Asaas',
      ],
      [
        webhook,
        '',
        'A conferência com o Asaas parou antes do fim. A próxima continua de onde parou',
      ],
      [webhook, couple, '—'],
      [abuse, 'Bruno Tavares', '11 códigos errados em 1 h'],
      [abuse, 'b***@kore.com.br', '1 código errado em 1 h'],
      [abuse, 'IP #a3f9c1', '11 códigos errados em 1 h'],
      ['Expurgo não rodou', 'Casamento apagado', 'Tempo esgotado'],
      ['E-mail de acesso trocado', couple, 'por Bruno Tavares (Suporte)'],
      ['E-mail de acesso trocado', couple, 'Admin · 2ª troca em 7 dias'],
      ['Troca de e-mail de acesso travada', couple, '3 conferências falharam em 24 h'],
      ['Trava da troca de e-mail liberada', couple, 'por Renata Lima (Admin)'],
      ['Várias trocas de chave Pix', 'Fabiana Soares', '3 trocas em 24 h'],
      ['Várias trocas de chave Pix', 'Fabiana Soares', '1 troca em 24 h'],
    ]);
  });

  it('os alertas da chave Pix: o tipo e o detalhe (Chave Pix do casal RN13; 398(2) e 437(4) e (5))', async () => {
    const shared = (data: Record<string, unknown>) => alert({ type: 'pix_key_shared', data });
    const canceled = (data: Record<string, unknown>) =>
      alert({ type: 'pix_key_change_canceled', data });
    const stuck = (data: Record<string, unknown>) => alert({ type: 'pix_key_notice_stuck', data });
    api({
      items: [
        canceled({ via: 'link', kind: 'change' }),
        canceled({ via: 'app', kind: 'change' }),
        canceled({ via: 'link', kind: 'first' }),
        canceled({ via: 'outro', kind: 'outro' }),
        shared({ source: 'wedding', otherWeddingId: 'w2', otherCoupleNames: 'Bia & Caio' }),
        shared({ source: 'wedding', otherWeddingId: 'w2', otherCoupleNames: null }),
        shared({ source: 'wedding', otherWeddingId: 'w2' }),
        shared({ source: 'referrer', referrerId: 'r1' }),
        shared({}),
        alert({ type: 'pix_code_flood', data: { codes: 412, day: '2026-11-12' } }),
        stuck({ pending: 1, since: '2026-09-22T17:03:00.000Z' }),
        stuck({ pending: 3, since: '2025-09-22T17:03:00.000Z' }),
        stuck({ pending: 3 }),
        alert({ type: 'pix_key_churn', data: { changes: 3 } }),
        alert({ type: 'pix_key_churn', data: {} }),
      ].map((item, index) => ({ ...item, id: `a${index}` })),
    });
    await open();
    const canceledType = 'Troca de chave Pix cancelada';
    const same = 'Mesma chave Pix em outra conta';
    const late = 'E-mail da chave Pix atrasado';
    const churn = 'Várias trocas de chave Pix';
    expect(rows().map(([type, , detail]) => [type, detail])).toEqual([
      [canceledType, 'pelo link do e-mail'],
      [canceledType, 'pelo app, por quem não pediu a troca'],
      ['Cadastro de chave Pix cancelado', 'pelo link do e-mail'],
      [canceledType, '—'],
      [same, 'também ativa em Bia & Caio'],
      [same, 'também ativa num casamento apagado'],
      [same, '—'],
      [same, 'também ativa numa chave de indicador'],
      [same, '—'],
      ['Muitos códigos Pix gerados', 'Mais de 300 códigos em um dia'],
      [late, '1 e-mail sem sair após 15 minutos, gerado em 22/09 às 14h03'],
      [late, '3 e-mails sem sair após 15 minutos, o primeiro gerado em 22/09/2025 às 14h03'],
      [late, '—'],
      [churn, '3 trocas em 24 h'],
      [churn, '—'],
    ]);
  });

  it('os alertas da troca do e-mail: o tipo e o detalhe, com e sem o que o Cancelar desfez (Conta RN03; Pena E2)', async () => {
    const canceled = (data: Record<string, unknown>) =>
      loose({ type: 'email_change_canceled', entityType: 'user', data });
    const blocked = (data: Record<string, unknown>) =>
      loose({ type: 'email_change_cancel_blocked', entityType: 'user', data });
    api({
      items: [
        canceled({
          changedAt: '2026-11-12T17:03:00.000Z',
          pixKeysCanceled: 0,
          adminChangeReverted: false,
        }),
        canceled({ pixKeysCanceled: 1, deletionCanceled: false, adminChangeReverted: true }),
        canceled({ pixKeysCanceled: 2, deletionCanceled: true, payoutHeldId: 'p1' }),
        blocked({ changedAt: '2026-11-12T17:03:00.000Z' }),
        blocked({}),
      ].map((item, index) => ({ ...item, id: `a${index}` })),
    });
    await open();
    expect(rows().map(([type, , detail]) => [type, detail])).toEqual([
      ['Troca de e-mail cancelada', 'Pelo link do e-mail antigo'],
      [
        'Troca de e-mail cancelada (sem mudança)',
        'Pelo link do e-mail antigo · troca do Admin desfeita · chave Pix cancelada',
      ],
      [
        'Troca de e-mail cancelada',
        'Pelo link do e-mail antigo · chave Pix cancelada · exclusão cancelada · repasse retido',
      ],
      [
        'Troca de e-mail não cancelada',
        'O e-mail antigo está em uso em outra conta · troca de 12/11 às 14h03',
      ],
      ['Troca de e-mail não cancelada', '—'],
    ]);
  });

  it('Bloquear nos de suspeita sobre a chave do casal; o e-mail atrasado não leva (437(6))', async () => {
    api({
      items: [
        alert({ id: 'a1', type: 'pix_key_change_canceled', data: { via: 'link' } }),
        alert({ id: 'a2', type: 'pix_key_shared', data: { source: 'referrer' } }),
        alert({ id: 'a3', type: 'pix_code_flood', data: {} }),
        alert({ id: 'a4', type: 'pix_key_churn', data: { changes: 3 } }),
        alert({ id: 'a5', type: 'pix_key_churn', weddingBlocked: true, data: { changes: 3 } }),
        loose({ id: 'a6', type: 'pix_key_churn', data: { changes: 3 } }),
        alert({ id: 'a7', type: 'pix_key_notice_stuck', data: {} }),
      ],
    });
    await open();
    const block = ['Abrir no log', 'Bloquear', 'Resolver'];
    const without = ['Abrir no log', 'Resolver'];
    expect(lines().map(actions)).toEqual([block, block, block, block, without, without, without]);
  });

  it('o pix_key_churn do indicador: o nome na coluna do assunto, com o link ao detalhe dele (441(1); 443)', async () => {
    api({
      items: [
        loose({
          id: 'a1',
          type: 'pix_key_churn',
          data: { changes: 3, referrerId: 'r1', referrerName: 'Fabiana Soares' },
        }),
        // Do casamento (443(3)): sem indicador, sem link e sem nome.
        alert({
          id: 'a2',
          type: 'pix_key_churn',
          data: { changes: 3, referrerId: 'r1', referrerName: null },
        }),
      ],
    });
    await open();
    const link = screen.getByRole('link', { name: 'Fabiana Soares' });
    expect(link).toHaveAttribute('href', '/admin/cerimonialistas/r1');
    expect(screen.getAllByRole('link', { name: 'Fabiana Soares' })).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Ana & Marcos' })).toBeNull();
    expect(rows()[1]).toEqual(['Várias trocas de chave Pix', 'Ana & Marcos', '3 trocas em 24 h']);
  });

  it('Bloquear só no alerta de um casamento não bloqueado, fora os de dinheiro', async () => {
    api({
      items: [
        alert(),
        alert({ id: 'a2', weddingBlocked: true }),
        alert({ id: 'a3', type: 'refund_failed', data: {} }),
        alert({ id: 'a4', coupleNames: null, type: 'purge_failed', data: {} }),
        loose({ id: 'a5', type: 'login_abuse', data: {} }),
      ],
    });
    await open();
    const without = ['Abrir no log', 'Resolver'];
    expect(lines().map(actions)).toEqual([
      ['Abrir no log', 'Bloquear', 'Resolver'],
      without,
      without,
      without,
      without,
    ]);
  });

  it('Abrir no log: pelo casamento ou pela ação, de 30 dias antes do alerta', async () => {
    api({
      items: [
        alert(),
        loose({ id: 'a2', type: 'login_abuse', data: {} }),
        loose({ id: 'a3', type: 'manual_adjustment', data: {} }),
      ],
    });
    const user = userEvent.setup();
    const { router } = await open();
    const links = screen.getAllByRole('link', { name: 'Abrir no log' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/admin/log?weddingId=${WEDDING}&from=2026-10-13`,
      '/admin/log?action=login.code_failed&from=2026-10-13',
      '/admin/log?action=commission.adjusted&from=2026-10-13',
    ]);
    await user.click(links[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/log'));
    expect(await screen.findByRole('combobox', { name: 'Casamento' })).toHaveValue('Ana & Marcos');
  });

  it('o possível retorno leva ao Log da conta anterior, desde 5 anos antes (499(4) e 502(1))', async () => {
    const previousUserId = '3f0c9a5d-7b2e-4c3d-8a6f-1e9b4d7c2a10';
    const type = 'referrer_possible_return' as const;
    api({
      items: [
        loose({ id: 'a1', type, data: { previousUserId, previousReferrerId: 'r0' } }),
        loose({ id: 'a2', type, data: {} }),
        // O id da conta anterior só vale neste tipo.
        loose({ id: 'a3', type: 'closing_payout_check', data: { previousUserId } }),
      ],
    });
    const user = userEvent.setup();
    const { router } = await open();
    const links = screen.getAllByRole('link', { name: 'Abrir no log' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/admin/log?userId=${previousUserId}&from=2021-11-12`,
      '/admin/log?from=2026-10-13',
      '/admin/log?from=2026-10-13',
    ]);
    await user.click(links[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/log'));
    expect(router.state.location.search).toContain(`userId=${previousUserId}`);
  });

  it('Resolver, sem motivo: o aviso, a lista relida e o foco nela', async () => {
    const { reads, posts } = api();
    const user = userEvent.setup();
    await open();
    const before = reads.length;
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    expect(await screen.findByText('Alerta resolvido.')).toBeInTheDocument();
    expect(posts).toEqual([{ path: '/v1/admin/alerts/a1/resolve', body: undefined }]);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
    expect(document.activeElement).toHaveClass('kore-admin-alerts__results');
  });

  it.each([
    [409, 'ALERT_ALREADY_RESOLVED', 'Este alerta já foi resolvido.'],
    [404, 'ALERT_NOT_FOUND', 'Não foi possível continuar. Confira sua conexão e tente de novo.'],
  ])('%i %s: o aviso e a lista relida', async (status, error, text) => {
    const { reads } = api({ act: () => apiError({ status, body: { error } }) });
    const user = userEvent.setup();
    await open();
    const before = reads.length;
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('dois cliques seguidos no Resolver mandam um POST só', async () => {
    const { posts } = api();
    await open();
    const resolve = screen.getByRole('button', { name: 'Resolver' });
    // Sem o redesenho entre eles, o botão ainda está habilitado no segundo.
    fireEvent.click(resolve);
    fireEvent.click(resolve);
    expect(await screen.findByText('Alerta resolvido.')).toBeInTheDocument();
    expect(posts).toHaveLength(1);
  });

  it('um tipo que o app não conhece é "Alerta do sistema", sem detalhe', async () => {
    api({ items: [alert({ type: 'brand_new_alert' as AdminAlertResponse['type'] })] });
    await open();
    expect(rows()).toEqual([['Alerta do sistema', 'Ana & Marcos', '—']]);
    expect(screen.getByRole('link', { name: 'Abrir no log' })).toHaveAttribute(
      'aria-description',
      'Alerta do sistema: Ana & Marcos',
    );
  });

  it('com casamento e ação, o Abrir no log filtra pelo casamento', async () => {
    api({ items: [alert({ type: 'payout_failed', data: {} })] });
    await open();
    expect(screen.getByRole('link', { name: 'Abrir no log' })).toHaveAttribute(
      'href',
      `/admin/log?weddingId=${WEDDING}&from=2026-10-13`,
    );
  });

  it('na outra falha, só o aviso: o Resolver volta a valer', async () => {
    const { reads, posts } = api({ act: () => apiError({ status: 500, body: { error: 'X' } }) });
    const user = userEvent.setup();
    await open();
    const before = reads.length;
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    await screen.findByText('Não foi possível continuar. Confira sua conexão e tente de novo.');
    expect(screen.getByRole('button', { name: 'Resolver' })).toBeEnabled();
    expect(reads).toHaveLength(before);
    // Habilitado não basta: o segundo clique manda outro POST (430).
    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    await waitFor(() => expect(posts).toHaveLength(2));
  });

  it('o Bloquear abre o Dialog do bloqueio, e depois a lista é relida', async () => {
    const { reads, posts } = api({ act: () => Response.json({ blocked: true }) });
    const user = userEvent.setup();
    await open();
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));
    const dialog = screen.getByRole('dialog', { name: 'Bloquear o casamento de Ana & Marcos?' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Motivo' }), 'Várias denúncias.');
    const before = reads.length;
    await user.click(within(dialog).getByRole('button', { name: 'Bloquear' }));
    expect(await screen.findByText('Casamento bloqueado.')).toBeInTheDocument();
    expect(posts).toEqual([
      { path: `/v1/admin/weddings/${WEDDING}/block`, body: { reason: 'Várias denúncias.' } },
    ]);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('os Resolvidos: a Resolução, sem ações', async () => {
    const resolved = {
      status: 'resolved' as const,
      resolvedAt: '2026-11-13T17:03:00.000Z',
    };
    const { reads } = api({
      items: [
        alert({ ...resolved, resolvedByName: 'Renata Lima' }),
        alert({ ...resolved, id: 'a2' }),
      ],
      openCount: 0,
    });
    await open('/admin/alertas?status=resolved');
    expect(reads).toContain('?status=resolved&page=1');
    expect(screen.getByText('0 alertas abertos')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').at(-1)).toHaveTextContent('Resolução');
    expect(
      lines().map((row) =>
        plain([...row.querySelectorAll('.kore-data-table__cell-value')].at(-1)?.textContent),
      ),
    ).toEqual(['Resolvido em 13/11 às 14h03 por Renata Lima', 'Resolvido em 13/11 às 14h03']);
    expect(screen.queryByRole('button', { name: 'Resolver' })).not.toBeInTheDocument();
  });

  it('o repasse resolvido pelo sistema mostra só a data (517(1))', async () => {
    api({
      items: [
        loose({
          type: 'payout_failed',
          status: 'resolved',
          resolvedAt: '2026-11-13T17:03:00.000Z',
          resolvedByName: null,
          data: {
            amountCents: 15804,
            referrerName: 'Fabiana Soares',
            reason: 'gateway_unavailable',
          },
        }),
      ],
      openCount: 0,
    });
    await open('/admin/alertas?status=resolved');
    const [row] = lines();
    expect(
      plain([...(row?.querySelectorAll('.kore-data-table__cell-value') ?? [])].at(-1)?.textContent),
    ).toBe('Resolvido em 13/11 às 14h03');
    expect(within(row as HTMLElement).queryByRole('link', { name: 'Ver repasse' })).toBeNull();
    expect(within(row as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('as abas e o Select trocam a lista', async () => {
    const { reads } = api();
    const user = userEvent.setup();
    const { router } = await open();
    await user.click(screen.getByRole('link', { name: 'Resolvidos' }));
    await waitFor(() => expect(reads).toContain('?status=resolved&page=1'));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'open');
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('50 por página', async () => {
    const { reads } = api({ total: 120 });
    const user = userEvent.setup();
    await open();
    const pages = screen.getByRole('navigation', { name: 'Páginas dos alertas' });
    await user.click(within(pages).getByRole('button', { name: 'Próxima página' }));
    await waitFor(() => expect(reads).toContain('?status=open&page=2'));
  });

  it.each([
    ['/admin/alertas', 'Nenhum alerta aberto.'],
    ['/admin/alertas?status=resolved', 'Nenhum alerta resolvido.'],
  ])('%s sem nada: o vazio, sem botão', async (url, title) => {
    api({ items: [] });
    renderRoute({ url });
    expect(await screen.findByText(title)).toBeInTheDocument();
  });
});

describe('o Ver pagamento dos alertas de dinheiro (RN11; decisão 420(8))', () => {
  it.each(['gateway_amount_mismatch', 'refund_failed'] as const)(
    '%s leva ao detalhe do pagamento',
    async (type) => {
      api({ items: [alert({ type, entityType: 'payment', entityId: 'p9', data: {} })] });
      await open();
      expect(screen.getByRole('link', { name: 'Ver pagamento' })).toHaveAttribute(
        'href',
        '/admin/cobranca/p9',
      );
    },
  );

  it.each(['orphan_payment', 'payment_disputed'] as const)(
    '%s, também de um pagamento, não tem o Ver pagamento',
    async (type) => {
      api({ items: [alert({ type, entityType: 'payment', entityId: 'p9', data: {} })] });
      await open();
      expect(screen.queryByRole('link', { name: 'Ver pagamento' })).not.toBeInTheDocument();
    },
  );

  it('a parcela atrasada: o pagamento do data, sem Bloquear (527)', async () => {
    const late = alert({
      type: 'installment_late',
      entityType: 'payment_installment',
      entityId: 'p9:3',
      data: {
        paymentId: 'p9',
        shortCode: 402,
        installment: 3,
        installments: 12,
        expectedOn: '2026-11-08',
      },
    });
    api({ items: [late, { ...late, id: 'a2', data: {} }] });
    await open();
    expect(rows()[0]).toEqual([
      'Parcela do cartão atrasada',
      'Ana & Marcos',
      'P-0402: a parcela 3 de 12, prevista para 08/11, não entrou. Confira no Asaas',
    ]);
    expect(lines().map(actions)).toEqual([
      ['Abrir no log', 'Ver pagamento', 'Resolver'],
      // Sem o pagamento no `data`, não há link: o id do alerta não serve.
      ['Abrir no log', 'Resolver'],
    ]);
    expect(screen.getByRole('link', { name: 'Ver pagamento' })).toHaveAttribute(
      'href',
      '/admin/cobranca/p9',
    );
  });

  it.each([
    [undefined, 'P-0402: o valor voltou a quem pagou'],
    [0, 'P-0402: o valor voltou a quem pagou'],
    [1, 'P-0402: o valor voltou a quem pagou'],
    [
      12,
      'P-0402: a comissão inteira foi estornada, mesmo que a contestação seja de uma parcela só. Confira no Asaas e, se for o caso, use Ajustar comissão',
    ],
  ])('contestação perdida com %s partes de comissão (524(3))', async (commissionParts, text) => {
    api({ items: [alert({ type: 'dispute_lost', data: { shortCode: 402, commissionParts } })] });
    await open();
    expect(rows()[0]?.[2]).toBe(text);
  });

  it('o repasse que falhou leva à fila pelo Ver repasse (424)', async () => {
    api({
      items: [alert({ type: 'payout_failed', entityType: 'payout', entityId: 'po1', data: {} })],
    });
    await open();
    expect(screen.getByRole('link', { name: 'Ver repasse' })).toHaveAttribute(
      'href',
      '/admin/cerimonialistas/repasses',
    );
  });
});

describe('Alertas de conta excluída (Conta RN11; W3)', () => {
  it('o alerta sem casamento diz "Conta excluída", e não o dado antigo', async () => {
    api({
      items: [
        loose({
          userId: 'u9',
          user: { name: null, email: null, accountDeleted: true },
          data: { emailMasked: 'ana***@exemplo.com' },
        }),
      ],
    });
    await open();
    expect(screen.getAllByText('Conta excluída').length).toBeGreaterThan(0);
    expect(screen.queryByText('ana***@exemplo.com')).toBeNull();
  });
});

describe('o alerta do casamento sem contato (decisão 488; W3)', () => {
  it('diz o tipo e a causa, com o casal no assunto', async () => {
    api({ items: [alert({ type: 'wedding_contact_missing', data: {} })] });
    await open();
    expect(screen.getAllByText('Casamento sem contato').length).toBeGreaterThan(0);
    expect(
      screen.getAllByText('Sem dono nem e-\u2060mail de contato, com pagamento em aberto').length,
    ).toBeGreaterThan(0);
  });
});

describe('os alertas do indicador com conta excluída (Conta RN11)', () => {
  it.each(['payout_failed', 'manual_adjustment'] as const)(
    '%s: "Conta excluída" no detalhe e na coluna de quem é',
    async (type) => {
      const data = { amountCents: 9062, referrerName: null, referrerNameAccountDeleted: true };
      api({ items: [loose({ type, data })] });
      await open();
      const [, who, detail] = rows()[0] as string[];
      expect(who).toBe('Conta excluída');
      expect(detail).toContain('Conta excluída');
    },
  );
});

describe('os alertas do encerramento (Conta RN15 e RN16)', () => {
  const name = { referrerName: 'Juliana Prado', referrerNameAccountDeleted: false };

  it.each([
    [
      'referrer_possible_return',
      // O documento nunca aparece no alerta.
      { taxId: '529.982.247-25' },
      'Possível retorno de indicador',
      'Mesmo CPF ou CNPJ de uma conta excluída',
    ],
    [
      'closing_adjustment_written_off',
      { amountCents: 1500 },
      'Saldo negativo baixado',
      'R$ 15,00, no encerramento da conta',
    ],
    [
      'closing_payout_check',
      { reason: 'rejected_payout', balanceCents: 6742 },
      'Encerramento em conferência',
      'Repasse recusado · R$ 67,42',
    ],
    [
      'closing_payout_stalled',
      { since: '2026-10-01T12:00:00.000Z', balanceCents: 6742 },
      'Encerramento parado',
      'R$ 67,42, parado desde 01/10/2026',
    ],
  ])('%s: o tipo e o detalhe', async (type, data, label, detail) => {
    api({
      items: [loose({ type: type as AdminAlertResponse['type'], data: { ...name, ...data } })],
    });
    await open();
    expect(rows()[0]).toEqual([label, 'Juliana Prado', detail]);
  });
});

describe('o alerta do encerramento com dados incompletos (Conta RN15)', () => {
  it.each([
    ['closing_adjustment_written_off', {}],
    ['closing_payout_check', { balanceCents: 6742, reason: 'outro' }],
    ['closing_payout_stalled', { balanceCents: 6742 }],
  ])('%s: o traço no lugar do detalhe', async (type, data) => {
    api({ items: [loose({ type: type as AdminAlertResponse['type'], data })] });
    await open();
    expect(rows()[0]?.[2]).toBe('—');
  });
});
