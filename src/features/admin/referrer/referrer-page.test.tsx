import { act as domAct, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { commissionParts, twelveParts } from '../../../../tests/commission-parts';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type {
  AdminReferrerHeaderResponse,
  AdminReferrerStatementEntryResponse,
} from '../../../shared/api/generated/model';
import { weddingRow } from '../weddings/weddings-fixtures';
import {
  entry,
  REFERRER_ID,
  referrerDetail,
  referrerHeader,
} from '../referrers/referrers-fixtures';
import { parseAdjustment } from './adjustment-amount';

/*
 * O detalhe de quem indica (Backoffice - cobrança RN08; Voz, página 11; decisões 69, 74,
 * 284(3), 318(26), 423 e 430).
 */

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

function api({
  role = 'admin',
  referrer = referrerHeader(),
  entries = [entry()],
  weddings = [weddingRow()],
  act,
  missing = false,
  failing,
  header,
  stalled,
}: {
  role?: 'admin' | 'support';
  referrer?: AdminReferrerHeaderResponse;
  entries?: AdminReferrerStatementEntryResponse[];
  weddings?: ReturnType<typeof weddingRow>[];
  act?: () => Response | Promise<Response>;
  missing?: boolean;
  /** A aba que responde com falha. */
  failing?: string;
  /** O cabeçalho que muda com uma ação. */
  header?: () => AdminReferrerHeaderResponse;
  /** A leitura que não responde mais. */
  stalled?: (search: string) => boolean;
} = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const reads: string[] = [];
  mockApi(({ method, path, body }) => {
    const { pathname, search } = new URL(path, 'http://api.test');
    if (pathname === '/v1/me') return Response.json(me(role));
    if (pathname === '/v1/admin/alerts') {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 0, openCount: 0 });
    }
    if (method !== 'GET') {
      writes.push({ method, path: pathname, body });
      return act ? act() : Response.json({ status: 'blocked', heldPayoutIds: [] });
    }
    if (pathname === `/v1/admin/referrers/${REFERRER_ID}` && !missing) {
      reads.push(search);
      if (stalled?.(search)) return new Promise<Response>(() => {});
      if (failing && search.includes(failing)) {
        return apiError({ status: 500, body: { error: 'INTERNAL' } });
      }
      const current = header ? header() : referrer;
      const detail = referrerDetail({ referrer: current, entries });
      return Response.json(
        search.includes('commissions')
          ? { tab: 'commissions', referrer: current, statement: detail.statement }
          : {
              tab: 'weddings',
              referrer: current,
              weddings: { items: weddings, page: 1, pageSize: 25, total: weddings.length },
            },
      );
    }
    return apiError({ status: 404, body: { error: 'REFERRER_NOT_FOUND' } });
  });
  return { writes, reads };
}

const url = `/admin/cerimonialistas/${REFERRER_ID}`;
const commissions = `${url}?tab=commissions`;
const open = async (address = url) => {
  const view = renderRoute({ url: address });
  await screen.findByRole('heading', { level: 1, name: 'Juliana Prado' });
  return view;
};
const plain = (element: Element) => (element.textContent ?? '').replaceAll(' ', ' ');
const rows = async () =>
  [
    ...(await screen.findByRole('table', { name: 'Comissões' })).querySelectorAll('[role="row"]'),
  ].slice(1) as HTMLElement[];
const button = (name: string) => screen.getByRole('button', { name });
const dialog = () => screen.getByRole('dialog');
const inDialog = (name: string) => within(dialog()).getByRole('button', { name });
const reason = () => within(dialog()).getByRole('textbox', { name: 'Motivo' });
const base = `/v1/admin/referrers/${REFERRER_ID}`;
const reauth = () => apiError({ status: 403, body: { error: 'REAUTH_REQUIRED' } });
/** Dois cliques sem o redesenho entre eles (430). */
const twice = (name: string) => {
  const target = inDialog(name);
  fireEvent.click(target);
  fireEvent.click(target);
};

describe('o detalhe (RN08)', () => {
  it('o cabeçalho, o Perfil e os Casamentos', async () => {
    api();
    const { container } = await open();
    expect(plain(container)).toContain('Prado Assessoria · São Paulo, Campinas');
    const profile = plain(screen.getByRole('region', { name: 'Perfil' }));
    for (const text of [
      'juliana@pradoassessoria.com.br',
      'Cerimonialista desde02/03/2026',
      '***.456.789-**',
      '20% · padrão das Configurações',
    ]) {
      expect(profile).toContain(text);
    }
    const table = await screen.findByRole('table', { name: 'Casamentos' });
    expect(plain(table)).toContain('Link de indicação');
    expect(within(table).getByRole('link', { name: 'Ana & Marcos' })).toHaveAttribute(
      'href',
      '/admin/casamentos/w1',
    );
    expect(button('Ajustar comissão')).toBeEnabled();
    expect(button('Bloquear')).toBeEnabled();
    await expectNoA11yViolations({ container });
  });

  it('bloqueado: o aviso com quem e o motivo; o percentual próprio e sem documento', async () => {
    api({
      referrer: referrerHeader({
        status: 'blocked',
        rateIsDefault: false,
        ratePercent: 15,
        taxIdMasked: null,
        creditName: null,
        block: {
          blockedAt: '2026-09-20T13:00:00.000Z',
          blockedBy: { id: 'u1', name: 'Renata Lima' } as never,
          reason: 'Autoindicação em análise.',
        },
      }),
      weddings: [],
    });
    await open();
    expect(screen.getByText('Bloqueio de 20/09/2026 por Renata Lima')).toBeInTheDocument();
    expect(screen.getByText('Motivo: Autoindicação em análise.')).toBeInTheDocument();
    const profile = plain(screen.getByRole('region', { name: 'Perfil' }));
    expect(profile).toContain('CPF ou CNPJ—');
    expect(profile).toContain('Percentual15%');
    expect(profile).not.toContain('Nome para a assinatura');
    expect(await screen.findByText('Nenhum casamento ainda.')).toBeInTheDocument();
    expect(button('Desbloquear')).toBeEnabled();
  });

  it('o que não existe: "Cadastro não encontrado."', async () => {
    api({ missing: true });
    renderRoute({ url });
    expect(await screen.findByText('Cadastro não encontrado.')).toBeInTheDocument();
  });

  it('o suporte lê, sem nenhum botão de ação, e vê o código do pagamento só como texto (423(2))', async () => {
    api({ role: 'support', entries: [entry()] });
    await open(commissions);
    const [row] = await rows();
    expect(plain(row as HTMLElement)).toContain('Publicação');
    expect(plain(row as HTMLElement)).toContain('P-0402');
    for (const name of ['Ajustar comissão', 'Bloquear', 'Bloquear comissão']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Corrigir CPF ou CNPJ' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'P-0402' })).not.toBeInTheDocument();
  });
});

describe('a aba Comissões (423(9) e (10))', () => {
  it('os saldos, as legendas de cada status e os ajustes', async () => {
    api({
      entries: [
        entry(),
        entry({ id: 'c2', status: 'paid', paidAt: '2026-09-09T13:00:00.000Z' }),
        entry({ id: 'c3', status: 'blocked', blockReason: 'self_referral' }),
        entry({ id: 'c4', status: 'held' }),
        entry({
          kind: 'adjustment',
          id: 'a1',
          amountCents: 5000,
          weddingId: null,
          coupleNames: null,
          paymentKind: null,
          paymentId: null,
          paymentCode: null,
          baseAmountCents: null,
          ratePercent: null,
          status: null,
          adjustmentReason: 'manual',
          note: 'Acerto combinado.',
          createdBy: { id: 'u1', name: 'Renata Lima' } as never,
        }),
        entry({
          kind: 'adjustment',
          id: 'a2',
          amountCents: -6742,
          paymentKind: null,
          paymentId: null,
          baseAmountCents: null,
          ratePercent: null,
          status: null,
          adjustmentReason: 'chargeback',
        }),
      ],
    });
    const { container } = await open(commissions);
    const lines = (await rows()).map(plain);
    expect(plain(container)).toContain('Aguardando liberaçãoR$ 67,42');
    expect(plain(container)).toContain('Já recebidoR$ 120,80');
    expect(lines[0]).toContain('R$ 67,42 (20%)');
    expect(lines[0]).toContain('R$ 337,10');
    expect(lines[0]).toContain('Prevista para 09/10');
    expect(lines[1]).toContain('Paga em 09/09');
    expect(lines[2]).toContain('Autoindicação');
    expect(lines[3]).toContain('Retida');
    expect(lines[3]).not.toContain('Bloquear comissão');
    expect(lines[4]).toContain('Ajuste manual');
    expect(lines[4]).toContain('Acerto combinado.');
    expect(lines[4]).toContain('por Renata Lima');
    expect(lines[4]).toContain('Soma no próximo repasse');
    expect(lines[5]).toContain('Ajuste (estorno)');
    expect(lines[5]).toContain('Desconta no próximo repasse');
    expect(screen.getAllByRole('link', { name: 'P-0402' })[0]).toHaveAttribute(
      'href',
      '/admin/cobranca/p1',
    );
    await expectNoA11yViolations({ container });
  });

  it('em partes: o selo, uma parte por linha e o atraso sem data (524)', async () => {
    api({
      entries: [
        entry({ parts: twelveParts({ late: true, nextReleaseAt: null }) }),
        entry({
          id: 'c2',
          status: 'paid',
          paidAt: '2026-09-09T13:00:00.000Z',
          parts: twelveParts({ received: 12 }),
        }),
        entry({
          id: 'c3',
          status: 'blocked',
          blockReason: 'self_referral',
          parts: twelveParts({ paidCents: 561 }),
        }),
        entry({ id: 'c4', parts: commissionParts({ late: true }) }),
      ],
    });
    const { container } = await open(commissions);
    const lines = (await rows()).map(plain);
    expect(lines[0]).toContain(
      'Liberando em partesDisponível: R$ 16,83Falta liberar: R$ 50,59Parte atrasada, sem data3 de 12 partes já entraram',
    );
    expect(lines[0]).not.toContain('prevista');
    expect(lines[1]).toContain('PagaAs 12 partes já foram pagas');
    expect(lines[1]).not.toContain('Paga em');
    expect(lines[2]).toContain('BloqueadaAutoindicaçãoJá recebido: R$ 5,61');
    expect(lines[2]).not.toContain('Falta liberar');
    expect(lines[3]).toContain('Aguardando liberaçãoO valor atrasou e ainda não chegou ao Kore');
    expect(lines[3]).not.toContain('Prevista para');
    await expectNoA11yViolations({ container });
  });

  it('Bloquear em partes: a soma das em aberto, e o repasse pedido pelas partes (524)', async () => {
    const parts = twelveParts({ inPayoutCents: 561, paidCents: 561, pendingCents: 3937 });
    // A parte que representa a linha aguarda: o repasse é de outra, e o payoutId vem nulo.
    api({ entries: [entry({ parts, payoutId: null })] });
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(button('Bloquear comissão'));
    expect(
      screen.getByRole('dialog', { name: /^Bloquear a comissão de R\$\s61,81\?$/ }),
    ).toHaveAccessibleDescription(
      'Vale para todas as partes em aberto deste pagamento. Elas saem do saldo e não entram em repasse até o desbloqueio. As partes já pagas não mudam. Há partes desta comissão num repasse pedido, e ele fica retido até ser liberado ou recusado.',
    );
  });

  it('Desbloquear em partes: sem valor, que a API não traz (524)', async () => {
    api({ entries: [entry({ status: 'blocked', blockReason: 'admin', parts: twelveParts() })] });
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(button('Desbloquear comissão'));
    expect(
      screen.getByRole('dialog', { name: 'Desbloquear as partes em aberto da comissão?' }),
    ).toHaveAccessibleDescription(
      'Vale para todas as partes em aberto deste pagamento. Cada uma volta a seguir a própria liberação. As partes já pagas não mudam.',
    );
  });

  it('vazia', async () => {
    api({ entries: [] });
    await open(commissions);
    expect(
      await screen.findByText(
        'Nenhuma comissão ainda. Elas aparecem aqui quando um casal indicado por esta pessoa pagar.',
      ),
    ).toBeInTheDocument();
  });

  it('Bloquear comissão: o motivo, um pedido só e a releitura', async () => {
    const { writes, reads } = api();
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(button('Bloquear comissão'));
    expect(
      screen.getByRole('dialog', { name: /Bloquear a comissão de R\$\s67,42\?/ }),
    ).toHaveAccessibleDescription(
      'A comissão sai do saldo e não entra em repasse até o desbloqueio.',
    );
    expect(inDialog('Bloquear')).toBeDisabled();
    await user.type(reason(), 'Pagamento em análise.');
    const before = reads.length;
    twice('Bloquear');
    expect(await screen.findByText('Comissão bloqueada.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        method: 'POST',
        path: '/v1/admin/commissions/c1/block',
        body: { reason: 'Pagamento em análise.' },
      },
    ]);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it('Bloquear a comissão que está num repasse: o Dialog avisa que ele fica retido (438(3))', async () => {
    api({ entries: [entry({ payoutId: 'po1' })] });
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(button('Bloquear comissão'));
    expect(dialog()).toHaveAccessibleDescription(
      'A comissão sai do saldo e não entra em repasse até o desbloqueio. Esta comissão está num repasse pedido, e ele fica retido até ser liberado ou recusado.',
    );
  });

  it('Desbloquear com o casamento bloqueado avisa antes; sem sessão recente, reentra', async () => {
    api({
      entries: [entry({ status: 'blocked', blockReason: 'admin', weddingBlocked: true })],
      act: reauth,
    });
    const user = userEvent.setup();
    const { router } = await open(commissions);
    await rows();
    await user.click(button('Desbloquear comissão'));
    expect(dialog()).toHaveAccessibleDescription(
      'O casamento continua bloqueado. A comissão volta a seguir o prazo de liberação.',
    );
    await user.type(reason(), 'Autoindicação descartada.');
    await user.click(inDialog('Desbloquear'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
    expect(
      await screen.findByText('Por segurança, entre de novo para continuar.'),
    ).toBeInTheDocument();
  });

  it('409: o texto próprio e o Dialog fecha', async () => {
    api({ act: () => apiError({ status: 409, body: { error: 'COMMISSION_NOT_BLOCKABLE' } }) });
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(button('Bloquear comissão'));
    await user.type(reason(), 'Pagamento em análise.');
    await user.click(inDialog('Bloquear'));
    expect(
      await screen.findByText('Esta comissão não pode mais ser bloqueada. Atualize a tela.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('as ações do cabeçalho e do Perfil', () => {
  it('Bloquear o cadastro: o texto da RN08 e um pedido só', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await user.click(button('Bloquear'));
    expect(
      screen.getByRole('dialog', { name: 'Bloquear Juliana Prado?' }),
    ).toHaveAccessibleDescription(
      'Juliana Prado perde o acesso ao Kore até o desbloqueio. O link de indicação para de funcionar, os pagamentos feitos durante o bloqueio geram comissão bloqueada, e o repasse pedido fica retido.',
    );
    expect(reason()).toHaveAccessibleDescription(
      'Fica no log da aplicação. Por exemplo: autoindicação em análise.',
    );
    await user.type(reason(), 'Autoindicação em análise.');
    twice('Bloquear');
    expect(await screen.findByText('Acesso bloqueado.')).toBeInTheDocument();
    expect(writes.map((write) => write.path)).toEqual([`${base}/block`]);
  });

  it('Ajustar: somar ou descontar, a faixa e um pedido só', async () => {
    const { writes } = api();
    const user = userEvent.setup();
    await open();
    await user.click(button('Ajustar comissão'));
    expect(
      screen.getByRole('dialog', { name: 'Ajustar a comissão de Juliana Prado' }),
    ).toHaveAccessibleDescription('O ajuste entra no extrato e no próximo repasse.');
    expect(screen.getByRole('radio', { name: 'Somar (+)' })).toBeChecked();
    await user.type(screen.getByLabelText('Valor'), '100001');
    await user.type(reason(), 'Acerto combinado.');
    await user.click(inDialog('Ajustar'));
    expect(screen.getByText('Informe um valor de R$ 0,01 a R$ 100.000,00.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    await user.clear(screen.getByLabelText('Valor'));
    await user.type(screen.getByLabelText('Valor'), '1.050,5');
    await user.click(screen.getByRole('radio', { name: 'Descontar (−)' }));
    twice('Ajustar');
    expect(await screen.findByText('Comissão ajustada.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        method: 'POST',
        path: `${base}/adjustments`,
        body: { amountCents: -105050, reason: 'Acerto combinado.' },
      },
    ]);
  });

  it.each([
    ['0,01', 1],
    ['R$ 100.000,00', 10_000_000],
    ['50,4', 5040],
    ['0', null],
    ['100.000,01', null],
    ['1,234', null],
    ['-5', null],
  ])('o valor "%s" vira %s', (text, cents) => {
    expect(parseAdjustment(text)).toBe(cents);
  });

  it('Corrigir o documento: o tipo sai do número, os erros no campo e um pedido só', async () => {
    let answer = () => apiError({ status: 409, body: { error: 'TAX_ID_IN_USE' } });
    const { writes } = api({ act: () => answer() });
    const user = userEvent.setup();
    await open();
    await user.click(button('Corrigir CPF ou CNPJ'));
    expect(
      screen.getByRole('dialog', { name: 'Corrigir o CPF ou CNPJ de Juliana Prado' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'A checagem de autoindicação roda de novo em todos os casamentos de Juliana Prado.',
      ),
    ).toBeInTheDocument();
    const field = within(dialog()).getByRole('textbox', { name: 'CPF ou CNPJ' });
    await user.type(field, '11111111111');
    await user.type(reason(), 'Erro de digitação.');
    await user.click(inDialog('Salvar'));
    expect(
      screen.getByText('Este CPF ou CNPJ não é válido. Confira os números.'),
    ).toBeInTheDocument();
    expect(writes).toHaveLength(0);
    await user.clear(field);
    await user.type(field, '52998224725');
    expect(field).toHaveValue('529.982.247-25');
    await user.click(inDialog('Salvar'));
    expect(
      await screen.findByText('Este CPF ou CNPJ já é de outro indicador. Confira os números.'),
    ).toBeInTheDocument();
    // O documento que a API recusa fica no campo, e não no aviso genérico.
    answer = () =>
      apiError({
        status: 400,
        body: { error: 'Bad Request', errors: [{ path: 'taxId', code: 'IS_TAX_ID', params: {} }] },
      });
    await waitFor(() => expect(inDialog('Salvar')).toBeEnabled());
    await user.click(inDialog('Salvar'));
    expect(
      await screen.findByText('Este CPF ou CNPJ não é válido. Confira os números.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Não foi possível continuar. Confira sua conexão e tente de novo.'),
    ).not.toBeInTheDocument();
    answer = () => Response.json({ taxIdType: 'cpf', taxIdMasked: '***.982.247-**' });
    await waitFor(() => expect(inDialog('Salvar')).toBeEnabled());
    twice('Salvar');
    expect(await screen.findByText('CPF ou CNPJ corrigido.')).toBeInTheDocument();
    expect(writes).toHaveLength(3);
    expect(writes[2]).toEqual({
      method: 'PUT',
      path: `${base}/document`,
      body: { taxIdType: 'cpf', taxId: '52998224725', reason: 'Erro de digitação.' },
    });
  });
});

describe('as travas das ações (Crivo no E32)', () => {
  const generic = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
  const failure = () => apiError({ status: 500, body: { error: 'INTERNAL' } });
  const blocked = referrerHeader({
    status: 'blocked',
    block: {
      blockedAt: '2026-09-20T15:00:00.000Z',
      blockedBy: { userId: 'u1', name: 'Renata Lima' },
      reason: 'Autoindicação em análise.',
    },
  });

  it('Desbloquear o cadastro chama o unblock; o motivo conta 10 sem os espaços das pontas', async () => {
    const { writes } = api({ referrer: blocked });
    const user = userEvent.setup();
    await open();
    await user.click(button('Desbloquear'));
    await user.type(reason(), '  123456789  ');
    expect(inDialog('Desbloquear')).toBeDisabled();
    await user.type(reason(), '{ArrowLeft}{ArrowLeft}0');
    await user.click(inDialog('Desbloquear'));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({
      method: 'POST',
      path: `${base}/unblock`,
      body: { reason: '1234567890' },
    });
  });

  it.each([
    ['o cadastro', url, 'Bloquear', 'Bloquear'],
    ['a comissão', commissions, 'Bloquear comissão', 'Bloquear'],
  ])('%s: depois da falha, a trava solta e o pedido sai de novo', async (_, address, from, to) => {
    const { writes } = api({ act: failure });
    const user = userEvent.setup();
    await open(address);
    if (address === commissions) await rows();
    await user.click(button(from));
    await user.type(reason(), 'Pagamento em análise.');
    await user.click(inDialog(to));
    expect(await screen.findByText(generic)).toBeInTheDocument();
    await waitFor(() => expect(inDialog(to)).toBeEnabled());
    await user.click(inDialog(to));
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  const adjust = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button('Ajustar comissão'));
    await user.type(screen.getByLabelText('Valor'), '50');
    await user.type(reason(), 'Acerto combinado.');
    await user.click(inDialog('Ajustar'));
  };
  const correct = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button('Corrigir CPF ou CNPJ'));
    await user.type(within(dialog()).getByRole('textbox', { name: 'CPF ou CNPJ' }), '52998224725');
    await user.type(reason(), 'Erro de digitação.');
    await user.click(inDialog('Salvar'));
  };

  it.each([
    ['Ajustar', adjust, 'Ajustar'],
    ['Corrigir o documento', correct, 'Salvar'],
  ])('%s: depois da falha, o pedido sai de novo', async (_, act, confirm) => {
    const { writes } = api({ act: failure });
    const user = userEvent.setup();
    await open();
    await act(user);
    expect(await screen.findByText(generic)).toBeInTheDocument();
    await waitFor(() => expect(inDialog(confirm)).toBeEnabled());
    await user.click(inDialog(confirm));
    await waitFor(() => expect(writes).toHaveLength(2));
  });

  it.each([
    ['Ajustar', adjust],
    ['Corrigir o documento', correct],
  ])('%s sem a sessão recente: o Entrar do Backoffice', async (_, act) => {
    api({ act: reauth });
    const user = userEvent.setup();
    const { router } = await open();
    await act(user);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
  });

  it.each([
    ['pending', 1],
    ['available', 1],
    ['paid', 0],
    ['reversed', 0],
    ['held', 0],
  ] as const)('a comissão %s tem %i Bloquear', async (status, count) => {
    api({ entries: [entry({ status })] });
    await open(commissions);
    await rows();
    expect(screen.queryAllByRole('button', { name: 'Bloquear comissão' })).toHaveLength(count);
    expect(screen.queryByRole('button', { name: 'Desbloquear comissão' })).not.toBeInTheDocument();
  });
});

describe('uma leitura por visita a cada aba (435(2))', () => {
  const tabLink = (name: string) =>
    within(screen.getByRole('navigation', { name: 'Seção' })).getByRole('link', { name });

  it.each([
    [url, ['?tab=weddings']],
    [commissions, ['?tab=commissions']],
  ])('%s: um pedido só', async (address, expected) => {
    const { reads } = api();
    await open(address);
    await screen.findByRole('table');
    expect(reads).toEqual(expected);
  });

  it('trocar de aba lê só a nova, com o cabeçalho no lugar', async () => {
    const { reads } = api();
    const user = userEvent.setup();
    await open();
    await screen.findByRole('table', { name: 'Casamentos' });
    await user.click(tabLink('Comissões'));
    expect(screen.getByRole('heading', { level: 1, name: 'Juliana Prado' })).toBeInTheDocument();
    await rows();
    expect(reads).toEqual(['?tab=weddings', '?tab=commissions']);
  });

  it('a aba que falha: o cabeçalho fica, e o Tentar de novo lê a aba', async () => {
    const { reads } = api({ failing: 'commissions' });
    const user = userEvent.setup();
    await open();
    await screen.findByRole('table', { name: 'Casamentos' });
    await user.click(tabLink('Comissões'));
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Juliana Prado' })).toBeInTheDocument();
    await waitFor(() =>
      expect(reads.filter((read) => read === '?tab=commissions').length).toBeGreaterThan(1),
    );
    expect(reads.filter((read) => read === '?tab=weddings')).toHaveLength(1);
  });

  it('depois de uma ação, a aba fechada não volta com o cabeçalho de antes', async () => {
    let status: 'active' | 'blocked' = 'active';
    api({
      header: () => referrerHeader({ status }),
      // Depois da ação, as Comissões demoram: o que vier do cache seria o cabeçalho antigo.
      stalled: (search) => status === 'blocked' && search.includes('commissions'),
      act: () => {
        status = 'blocked';
        return Response.json({ status: 'blocked', heldPayoutIds: [] });
      },
    });
    const user = userEvent.setup();
    await open(commissions);
    await rows();
    await user.click(tabLink('Casamentos'));
    await screen.findByRole('table', { name: 'Casamentos' });
    await user.click(button('Bloquear'));
    await user.type(reason(), 'Autoindicação em análise.');
    await user.click(inDialog('Bloquear'));
    expect(await screen.findByRole('button', { name: 'Desbloquear' })).toBeInTheDocument();
    await user.click(tabLink('Comissões'));
    expect(button('Desbloquear')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bloquear' })).not.toBeInTheDocument();
  });
});

describe('o indicador com a conta excluída (Conta RN11; W3)', () => {
  it('o título e o nome dizem "Conta excluída"', async () => {
    api({ referrer: referrerHeader({ accountDeleted: true, name: '', email: null }) });
    renderRoute({ url });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Conta excluída' }),
    ).toBeInTheDocument();
  });
});

describe('o nome nas ações do indicador com a conta excluída (Conta RN11)', () => {
  const gone = () => referrerHeader({ accountDeleted: true, name: '', email: null });

  it.each([['Ajustar comissão', 'Ajustar a comissão de Conta excluída']])(
    '%s: o título do Dialog e o da aba',
    async (action, title) => {
      api({ referrer: gone() });
      const user = userEvent.setup();
      renderRoute({ url });
      await screen.findByRole('heading', { level: 1, name: 'Conta excluída' });
      expect(document.title).toContain('Conta excluída');
      await user.click(button(action));
      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    },
  );
});

describe('a conta excluída sem o Bloquear e o Corrigir (499(5))', () => {
  const GENERIC = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
  const gone = () => referrerHeader({ accountDeleted: true, name: '', email: null });
  const actions = ['Bloquear', 'Desbloquear', 'Corrigir CPF ou CNPJ'];

  it.each(['inactive', 'blocked'] as const)('%s: os dois somem; o Ajustar fica', async (status) => {
    api({ referrer: { ...gone(), status } });
    renderRoute({ url });
    expect(await screen.findByRole('button', { name: 'Ajustar comissão' })).toBeEnabled();
    for (const name of actions) expect(screen.queryByRole('button', { name })).toBeNull();
  });

  it.each([
    ['Bloquear', 'Bloquear'],
    ['Corrigir CPF ou CNPJ', 'Salvar'],
  ])('%s na corrida: o aviso genérico, fecha, e a ficha relida', async (action, confirm) => {
    let deleted = false;
    api({
      header: () => (deleted ? gone() : referrerHeader()),
      act: () => {
        deleted = true;
        return apiError({ status: 403, body: { error: 'ACTION_NOT_ALLOWED' } });
      },
    });
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: action }));
    if (confirm === 'Salvar') {
      await user.type(within(dialog()).getByLabelText('CPF ou CNPJ'), '52998224725');
    }
    await user.type(reason(), 'Motivo com dez letras.');
    await user.click(inDialog(confirm));
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await screen.findByRole('heading', { level: 1, name: 'Conta excluída' });
    for (const name of actions) expect(screen.queryByRole('button', { name })).toBeNull();
  });
});

describe('o Perfil do indicador sem e-mail (Conta RN11)', () => {
  it('a conta excluída mostra o traço no E-mail', async () => {
    api({ referrer: referrerHeader({ accountDeleted: true, name: '', email: null }) });
    renderRoute({ url });
    const profile = await screen.findByRole('region', { name: 'Perfil' });
    expect(profile).toHaveTextContent(/E-.?mail\s*—/);
  });
});

describe('o Repasse de encerramento na ficha (Conta RN15; decisões 493 e 494)', () => {
  const closing = (overrides: object = {}) => ({
    state: 'no_pix_key' as const,
    reason: null,
    since: '2026-09-20T12:00:00.000Z',
    stalledSince: null,
    balanceCents: 6742,
    expectedDate: null as string | null,
    firstPayoutPaid: false,
    ...overrides,
  });
  const start = async ({
    state = closing(),
    act,
  }: { state?: ReturnType<typeof closing>; act?: () => Response | Promise<Response> } = {}) => {
    const sent = api({
      referrer: referrerHeader({ closing: state }),
      ...(act && { act }),
    });
    const user = userEvent.setup();
    await open();
    const panel = await screen.findByRole('region', { name: 'Repasse de encerramento' });
    return { ...sent, user, panel };
  };
  const BUTTON = 'Cadastrar chave Pix';
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(button(BUTTON));
    await user.selectOptions(
      within(dialog()).getByRole('combobox', { name: 'Tipo de chave' }),
      'E-\u2060mail',
    );
    await user.type(within(dialog()).getByRole('textbox', { name: 'Chave' }), 'ju@exemplo.com');
    await user.type(within(dialog()).getByLabelText('CPF ou CNPJ'), '52998224725');
    await user.type(reason(), 'Chave informada por telefone.');
  };

  it.each([
    ['waiting_commissions', null, 'Esperando as comissões serem liberadas', false],
    ['checking', 'open_payout', 'Resolva o repasse para o encerramento seguir.', false],
    ['checking', 'recent_pix_key', 'foi cadastrada perto de uma troca de e-', true],
    ['checking', 'rejected_payout', 'o repasse foi recusado.', true],
    ['checking', null, 'Encerramento em conferência', true],
    ['no_pix_key', null, 'Sem chave Pix. Cadastre a chave informada pela pessoa.', true],
    ['created', null, 'Repasse criado. Pague em Repasses.', false],
    ['paid', null, 'Pago', false],
  ] as const)('%s %s: o texto e o botão', async (state, why, text, hasButton) => {
    const { panel } = await start({ state: closing({ state, reason: why }) });
    expect(panel).toHaveTextContent(text);
    expect(plain(panel)).toContain('R$ 67,42');
    expect(within(panel).queryByRole('button', { name: BUTTON }) !== null).toBe(hasButton);
  });

  it.each([
    [
      true,
      '2027-09-15T12:00:00.000Z',
      'Primeiro repasse pago. O final sai quando a última parcela entrar ou cair, com previsão para 15/09/2027.',
    ],
    [
      true,
      null,
      'Primeiro repasse pago. O final sai quando a última parcela entrar ou cair. Há parcela atrasada, por isso ainda não há data.',
    ],
    [
      false,
      '2027-09-15T12:00:00.000Z',
      'Nada disponível ainda. O repasse único sai quando a última parcela entrar ou cair, com previsão para 15/09/2027.',
    ],
    [
      false,
      null,
      'Nada disponível ainda. O repasse único sai quando a última parcela entrar ou cair. Há parcela atrasada, por isso ainda não há data.',
    ],
  ])(
    'esperando parcelas, primeiro repasse pago %s e previsão %s (524(4))',
    async (firstPayoutPaid, expectedDate, text) => {
      const { panel } = await start({
        state: closing({ state: 'waiting_installments', firstPayoutPaid, expectedDate }),
      });
      expect(within(panel).getByText('Esperando parcelas')).toBeInTheDocument();
      expect(within(panel).getByText(text)).toBeInTheDocument();
      expect(within(panel).queryByRole('button', { name: BUTTON })).toBeNull();
    },
  );

  it('desde quando e, parado há 30 dias, o "Parado desde"', async () => {
    const { panel } = await start();
    expect(panel).toHaveTextContent('Desde 20/09/2026');
    cleanup();
    const stalled = closing({ stalledSince: '2026-08-01T12:00:00.000Z' });
    const second = await start({ state: stalled });
    expect(second.panel).toHaveTextContent('Parado desde 01/08/2026');
  });

  it('o suporte não vê o painel nem o botão', async () => {
    api({ role: 'support', referrer: referrerHeader({ closing: closing() }) });
    await open();
    expect(screen.queryByRole('region', { name: 'Repasse de encerramento' })).toBeNull();
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull();
  });

  it('o Dialog da conta excluída diz "Conta excluída" no lugar do nome', async () => {
    api({
      referrer: referrerHeader({
        accountDeleted: true,
        name: '',
        email: null,
        closing: closing(),
      }),
    });
    const user = userEvent.setup();
    renderRoute({ url });
    await user.click(await screen.findByRole('button', { name: BUTTON }));
    expect(
      screen.getByRole('dialog', { name: 'Cadastrar a chave Pix de Conta excluída' }),
    ).toBeInTheDocument();
  });

  it('quem não está em encerramento não tem o painel', async () => {
    api();
    await open();
    expect(screen.queryByRole('region', { name: 'Repasse de encerramento' })).toBeNull();
  });

  it('cadastra uma vez, com o documento mascarado, e o Toast', async () => {
    const { user, writes } = await start({
      act: () => Response.json({ pixKeyMasked: 'j***@exemplo.com' }, { status: 201 }),
    });
    await fill(user);
    twice('Cadastrar chave');
    expect(await screen.findByText('Chave Pix cadastrada.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        method: 'POST',
        path: `${base}/closing-pix-key`,
        body: {
          keyType: 'email',
          key: 'ju@exemplo.com',
          taxId: '529.982.247-25',
          reason: 'Chave informada por telefone.',
        },
      },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    [409, 'CHECKS_REQUIRED', /não tem CPF ou CNPJ cadastrado/],
    [409, 'CHECKS_FAILED', /O CPF ou CNPJ não confere/],
    [409, 'NOT_CLOSING', /não está em encerramento/],
    [409, 'PAYOUT_OPEN', /Há um repasse aberto\. Resolva o repasse antes/],
  ])('%i %s: o texto no Dialog', async (status, error, text) => {
    const { user } = await start({ act: () => apiError({ status, body: { error } }) });
    await fill(user);
    await user.click(inDialog('Cadastrar chave'));
    expect(await within(dialog()).findByText(text)).toBeInTheDocument();
  });
});

describe('as travas do Cadastrar chave Pix do encerramento (Crivo no W4)', () => {
  const BUTTON = 'Cadastrar chave Pix';
  const CONFIRM = 'Cadastrar chave';
  const GENERIC = 'Não foi possível continuar. Confira sua conexão e tente de novo.';
  const INVALID_EMAIL = 'Este e-\u2060mail não é válido. Confira o endereço.';
  const MISMATCH = /O CPF ou CNPJ não confere/;
  const closing = {
    state: 'no_pix_key' as const,
    reason: null,
    since: '2026-09-20T12:00:00.000Z',
    stalledSince: null,
    balanceCents: 6742,
    expectedDate: null,
    firstPayoutPaid: false,
  };
  const failed = (status: number, error: string) => () => apiError({ status, body: { error } });
  const created = () => Response.json({ pixKeyMasked: 'j***@exemplo.com' }, { status: 201 });
  const pending = () => new Promise<Response>(() => {});

  const key = () => within(dialog()).getByRole('textbox', { name: 'Chave' });
  const taxId = () => within(dialog()).getByLabelText('CPF ou CNPJ');

  const start = async ({
    act = created,
    after,
  }: {
    act?: () => Response | Promise<Response>;
    /** O cabeçalho depois do cadastro. */
    after?: AdminReferrerHeaderResponse;
  } = {}) => {
    const before = referrerHeader({ closing });
    let sent = false;
    const mock = api({
      header: () => (sent && after ? after : before),
      act: () => {
        sent = true;
        return act();
      },
    });
    const user = userEvent.setup();
    const view = await open();
    await user.click(await screen.findByRole('button', { name: BUTTON }));
    return { ...mock, ...view, user };
  };
  const fill = async (
    user: ReturnType<typeof userEvent.setup>,
    { why = 'Chave informada por telefone.' } = {},
  ) => {
    await user.selectOptions(
      within(dialog()).getByRole('combobox', { name: 'Tipo de chave' }),
      'E-\u2060mail',
    );
    await user.type(key(), 'ju@exemplo.com');
    await user.type(taxId(), '52998224725');
    await user.type(reason(), why);
  };
  const send = (user: ReturnType<typeof userEvent.setup>) => user.click(inDialog(CONFIRM));

  it.each([
    ['sem a chave', { chave: '', documento: '52998224725', motivo: 'Chave informada.' }],
    ['sem o documento', { chave: 'ju@exemplo.com', documento: '', motivo: 'Chave informada.' }],
    [
      'com o motivo curto, sem contar os espaços das pontas',
      { chave: 'ju@exemplo.com', documento: '52998224725', motivo: '  123456789  ' },
    ],
  ])('%s o botão fica desligado', async (_, { chave, documento, motivo }) => {
    const { user } = await start();
    if (chave) await user.type(key(), chave);
    if (documento) await user.type(taxId(), documento);
    await user.type(reason(), motivo);
    expect(inDialog(CONFIRM)).toBeDisabled();
  });

  it('a ajuda do motivo, ligada ao campo (501(3))', async () => {
    await start();
    expect(reason()).toHaveAccessibleDescription(
      'O motivo fica no Log. Não escreva nome, e-\u2060mail nem documento.',
    );
  });

  it('a chave inválida para o tipo mostra o erro, não é enviada, e o erro some ao digitar', async () => {
    const { user, writes } = await start();
    const invalid = 'Esta chave não é um CPF válido. Confira os números.';
    await user.type(key(), '123');
    await user.type(taxId(), '52998224725');
    await user.type(reason(), 'Chave informada por telefone.');
    await send(user);
    expect(within(dialog()).getByText(invalid)).toBeInTheDocument();
    expect(writes).toEqual([]);
    await user.type(key(), '4');
    expect(within(dialog()).queryByText(invalid)).toBeNull();
  });

  it('dois envios seguidos viram um pedido (430)', async () => {
    const { user, writes } = await start({ act: pending });
    await fill(user);
    const form = dialog().querySelector('form');
    if (!form) throw new Error('O Dialog sem formulário.');
    // Sem redesenho entre os dois, o botão ainda não desligou.
    domAct(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    await waitFor(() => expect(writes).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(writes).toHaveLength(1);
  });

  it('enviando, o Dialog não fecha e o Cancelar fica travado', async () => {
    const { user, writes } = await start({ act: pending });
    await fill(user);
    await send(user);
    await waitFor(() => expect(writes).toHaveLength(1));
    await waitFor(() => expect(inDialog('Cancelar')).toBeDisabled());
    await user.keyboard('{Escape}');
    expect(dialog()).toBeInTheDocument();
  });

  it('a recusa solta a trava, some ao reenviar e ao corrigir o documento', async () => {
    let answer: () => Response | Promise<Response> = failed(409, 'CHECKS_FAILED');
    const { user, writes, reads } = await start({ act: () => answer() });
    await fill(user);
    const before = reads.length;
    await send(user);
    expect(await within(dialog()).findByText(MISMATCH)).toBeInTheDocument();
    expect(reads).toHaveLength(before);
    await user.type(taxId(), '{Backspace}5');
    expect(within(dialog()).queryByText(MISMATCH)).toBeNull();

    await send(user);
    await waitFor(() => expect(writes).toHaveLength(2));
    expect(await within(dialog()).findByText(MISMATCH)).toBeInTheDocument();
    answer = pending;
    await waitFor(() => expect(inDialog(CONFIRM)).toBeEnabled());
    await send(user);
    await waitFor(() => expect(writes).toHaveLength(3));
    expect(within(dialog()).queryByText(MISMATCH)).toBeNull();
  });

  it.each(['NOT_CLOSING', 'PAYOUT_OPEN'])('%s: recarrega a ficha', async (error) => {
    const { user, reads } = await start({ act: failed(409, error) });
    await fill(user);
    const before = reads.length;
    await send(user);
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
  });

  it.each([400, 422])(
    '%i: a chave que a API não aceita, no campo, sem o aviso genérico',
    async (status) => {
      const { user } = await start({ act: failed(status, 'Bad Request') });
      await fill(user);
      await send(user);
      expect(await within(dialog()).findByText(INVALID_EMAIL)).toBeInTheDocument();
      expect(screen.queryByText(GENERIC)).toBeNull();
    },
  );

  it('a falha sem texto próprio: o aviso genérico', async () => {
    const { user } = await start({ act: failed(500, 'INTERNAL') });
    await fill(user);
    await send(user);
    expect(await screen.findByText(GENERIC)).toBeInTheDocument();
  });

  it('sem a sessão recente: o Entrar do Backoffice', async () => {
    const { user, router } = await start({ act: reauth });
    await fill(user);
    await send(user);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/entrar'));
  });

  it('o motivo vai sem os espaços; depois, a ficha recarrega e o documento sai da memória', async () => {
    const { user, writes, reads, queryClient } = await start();
    await fill(user, { why: '  Chave informada por telefone.  ' });
    const before = reads.length;
    await send(user);
    expect(await screen.findByText('Chave Pix cadastrada.')).toBeInTheDocument();
    expect(writes[0]?.body).toMatchObject({ reason: 'Chave informada por telefone.' });
    await waitFor(() => expect(reads.length).toBeGreaterThan(before));
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toEqual([]));
  });

  it('quando o botão some, o foco fica no painel', async () => {
    const after = referrerHeader({ closing: { ...closing, state: 'created' } });
    const { user } = await start({ after });
    await fill(user);
    await send(user);
    const panel = screen.getByRole('region', { name: 'Repasse de encerramento' });
    await waitFor(() => expect(within(panel).queryByRole('button', { name: BUTTON })).toBeNull());
    expect(panel.querySelector('.kore-admin-referrer__closing')).toHaveFocus();
  });
});

describe('o Repasse de encerramento pago (Conta RN15)', () => {
  it('sem a linha de desde quando', async () => {
    api({
      referrer: referrerHeader({
        closing: {
          state: 'paid',
          reason: null,
          since: '2026-09-20T12:00:00.000Z',
          stalledSince: null,
          balanceCents: 6742,
          expectedDate: null,
          firstPayoutPaid: false,
        },
      }),
    });
    await open();
    const panel = await screen.findByRole('region', { name: 'Repasse de encerramento' });
    expect(panel).not.toHaveTextContent(/desde/i);
  });
});
