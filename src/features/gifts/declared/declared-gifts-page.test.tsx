import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderAreaScreen, renderRoute } from '../../../../tests/render-route';
import { intersectionObservers } from '../../../../tests/setup';
import type { DeclaredGiftResponse } from '../../../shared/api/generated/model';
import { coupleMe, plannerMe, siteStub } from '../list/gifts-test-fixtures';

beforeEach(() => {
  intersectionObservers.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const plain = (text: string | null) => (text ?? '').replaceAll(' ', ' ');
const BASE = '/v1/weddings/w1/declared-gifts';

const declared = (over: Partial<DeclaredGiftResponse> & { id: string }): DeclaredGiftResponse => ({
  giftId: 'g1',
  partyName: 'Família Rocha',
  createdAt: '2026-09-28T01:30:00Z',
  signerName: 'Carla Rocha',
  amountCents: 20000,
  message: 'Aproveitem muito!',
  giftTitle: 'Jogo de panelas',
  ...over,
});

const rocha = declared({ id: 'd1' });
const removed = declared({
  id: 'd2',
  giftId: null,
  partyName: null,
  signerName: null,
  message: null,
  giftTitle: 'Cafeteira',
});
const alone = declared({ id: 'd3', partyName: 'Família Lima', signerName: null, message: null });

/** O que o servidor manda à colaboradora: sem valor, mensagem nem quem assinou (RN08). */
const forPlanner = ({ id, giftId, partyName, createdAt, giftTitle }: DeclaredGiftResponse) => ({
  id,
  giftId,
  partyName,
  createdAt,
  giftTitle,
});

interface Setup {
  me?: Record<string, unknown>;
  active?: DeclaredGiftResponse[];
  hidden?: DeclaredGiftResponse[];
  nextCursor?: string;
  list?: () => Response | Promise<Response> | undefined;
  hide?: () => Response | Promise<Response> | undefined;
  download?: () => Response | Promise<Response>;
}

function mockDeclared({
  me = coupleMe(),
  active = [rocha, removed, alone],
  hidden = [],
  nextCursor,
  list,
  hide,
  download = () => new Response('xlsx'),
}: Setup = {}) {
  const state = { active: [...active], hidden: [...hidden] };
  const writes: string[] = [];
  const reads: string[] = [];
  const planner = JSON.stringify(me).includes('"collaborator"');
  mockApi(({ method, path }) => {
    const url = new URL(path, 'http://api.test');
    if (url.pathname === '/v1/me') return Response.json(me);
    if (url.pathname.startsWith('/v1/me/notifications')) return Response.json({ unreadCount: 0 });
    if (url.pathname === '/v1/weddings/w1/site') return Response.json(siteStub);
    if (url.pathname === `${BASE}/export`) {
      writes.push('export');
      return download();
    }
    const change = new RegExp(`^${BASE}/(\\w+)/(hide|unhide)$`).exec(url.pathname);
    if (change && method === 'POST') {
      const [, id, verb] = change;
      writes.push(`${verb} ${id}`);
      const refused = hide?.();
      if (refused) return refused;
      const [from, to] =
        verb === 'hide' ? [state.active, state.hidden] : [state.hidden, state.active];
      const index = from.findIndex((item) => item.id === id);
      to.push(...from.splice(index, 1));
      return new Response(null, { status: 204 });
    }
    if (url.pathname === BASE) {
      reads.push(url.search);
      const answer = list?.();
      if (answer) return answer;
      const view = url.searchParams.get('hidden') === 'true' ? state.hidden : state.active;
      const options = [
        ...new Map(
          view
            .filter((item) => item.giftId)
            .map((item) => [item.giftId, { giftId: item.giftId, title: item.giftTitle }]),
        ).values(),
      ];
      const giftId = url.searchParams.get('giftId');
      const cursor = url.searchParams.get('cursor');
      const data = cursor
        ? [declared({ id: 'd9', partyName: 'Família Antiga' })]
        : view.filter((item) => !giftId || item.giftId === giftId);
      return Response.json({
        data: planner ? data.map(forPlanner) : data,
        nextCursor: cursor ? null : (nextCursor ?? null),
        giftOptions: options,
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { writes, reads };
}

async function open(setup: Setup = {}) {
  const api = mockDeclared(setup);
  const user = userEvent.setup();
  const view = renderRoute({ url: '/app/presentes/informados' });
  await screen.findByRole('heading', { level: 2, name: 'Informados' });
  return { api, user, ...view };
}

const rows = async () => {
  const table = await screen.findByRole('table', { name: 'Informados' });
  return within(table).getAllByRole('row').slice(1);
};
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole('cell')
    .map((cell) => plain(cell.textContent));
const menu = (party: string) =>
  screen.getByRole('button', { name: `Ações do presente informado por ${party}` });
const exportButton = () => screen.getByRole('button', { name: 'Exportar' });

describe('Presentes › Informados (Presentes informados RN06 a RN09 e RN13)', () => {
  it('o casal vê tudo, com o selo, o fuso do casamento, os apagados e nenhum total', async () => {
    const { container } = await open();
    const [first, second, third] = await rows();
    expect(screen.getByRole('link', { name: 'Informados' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByText('O Kore não confirma o Pix. Confiram os valores no extrato.'),
    ).toBeInTheDocument();
    expect(cells(first as HTMLElement).slice(0, 6)).toEqual([
      'Família Rocha',
      'Quem assinou: Carla Rocha',
      'Presente: Jogo de panelasinformado — confira no extrato',
      'Valor informado: R$ 200',
      'Mensagem: Aproveitem muito!',
      'Data: 27/09 às 22h30',
    ]);
    // Grupo expurgado e convidado expurgado sozinho mostram "Pessoa removida" em Quem assinou (RN13; 383; 455(2)).
    expect(cells(second as HTMLElement).slice(0, 5)).toEqual([
      'Grupo removido',
      'Quem assinou: Pessoa removida',
      'Presente: Cafeteirainformado — confira no extrato',
      'Valor informado: R$ 200',
      '—',
    ]);
    expect(cells(third as HTMLElement)[1]).toBe('Quem assinou: Pessoa removida');
    expect(
      screen.getByRole('button', { name: 'Ações do presente informado por um grupo removido' }),
    ).toBeInTheDocument();
    expect(plain(container.textContent)).not.toContain('R$ 600');
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await expectNoA11yViolations({ container });
  });

  it('a colaboradora vê grupo, presente e data, sem valor, mensagem, Ocultos nem Exportar (RN08)', async () => {
    mockDeclared({ me: plannerMe() });
    const { container } = renderRoute({
      url: '/cerimonialista/casamentos/w1/presentes/informados',
    });
    const [first] = await rows();
    expect(screen.getByText('O Kore não confirma o Pix.')).toBeInTheDocument();
    expect(cells(first as HTMLElement)).toEqual([
      'Família Rocha',
      'Presente: Jogo de panelasinformado — confira no extrato',
      'Data: 27/09 às 22h30',
    ]);
    expect(screen.queryByRole('button', { name: 'Exportar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Ocultos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ações do presente/ })).not.toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('o filtro Presente usa as opções dos avisos; sem resultado, Limpar filtros', async () => {
    let none = false;
    const view = await open({
      list: () =>
        none ? Response.json({ data: [], nextCursor: null, giftOptions: [] }) : undefined,
    });
    await rows();
    const select = screen.getByRole('combobox', { name: 'Presente' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Todos os presentes', 'Jogo de panelas']);
    none = true;
    await view.user.selectOptions(select, 'g1');
    expect(
      await screen.findByText('Nenhum presente informado com esse filtro.'),
    ).toBeInTheDocument();
    expect(view.api.reads).toContain('?giftId=g1');
    expect(select).toHaveValue('g1');
    none = false;
    await view.user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(await rows()).toHaveLength(3);
    expect(select).toHaveValue('');
  });

  it('sem avisos: o vazio, e o Exportar desabilitado com o motivo', async () => {
    const { container } = await open({ active: [] });
    expect(await screen.findByText('Ainda não há presentes informados.')).toBeInTheDocument();
    expect(
      screen.getByText('Eles aparecem aqui quando um grupo avisar que fez o Pix.'),
    ).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
    expect(exportButton()).toHaveAccessibleDescription(
      'Não há presentes informados para exportar.',
    );
    await expectNoA11yViolations({ container });
  });

  it('ocultar, ver em Ocultos e reexibir, com os Toasts e o foco no título', async () => {
    const view = await open();
    await rows();
    await view.user.click(menu('Família Rocha'));
    await view.user.click(screen.getByRole('menuitem', { name: 'Ocultar' }));
    expect(
      await screen.findByText('Presente informado ocultado. Ele fica em Ocultos.'),
    ).toBeInTheDocument();
    expect(await rows()).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Informados' })).toHaveFocus();

    await view.user.click(screen.getByRole('switch', { name: 'Ocultos' }));
    await waitFor(async () => expect(await rows()).toHaveLength(1));
    expect(view.api.reads).toContain('?hidden=true');
    await view.user.click(menu('Família Rocha'));
    await view.user.click(screen.getByRole('menuitem', { name: 'Reexibir' }));
    expect(await screen.findByText('Presente informado de volta à lista.')).toBeInTheDocument();
    expect(await screen.findByText('Nenhum presente informado oculto.')).toBeInTheDocument();
    expect(view.api.writes).toEqual(['hide d1', 'unhide d1']);
  });

  it('o aviso desfeito em corrida: o texto do 404 e a lista relida', async () => {
    const view = await open({
      hide: () => apiError({ status: 404, body: { error: 'DECLARATION_NOT_FOUND' } }),
    });
    await rows();
    const before = view.api.reads.length;
    await view.user.click(menu('Família Rocha'));
    await view.user.click(screen.getByRole('menuitem', { name: 'Ocultar' }));
    expect(
      await screen.findByText('Este presente informado não está mais na lista. Atualizem a tela.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(view.api.reads.length).toBeGreaterThan(before));
  });

  it('um pedido só por aviso enquanto o primeiro não volta (430)', async () => {
    const view = await open({ hide: () => new Promise<Response>(() => undefined) });
    await rows();
    for (let click = 0; click < 2; click += 1) {
      await view.user.click(menu('Família Rocha'));
      await view.user.click(screen.getByRole('menuitem', { name: 'Ocultar' }));
    }
    expect(view.api.writes).toEqual(['hide d1']);
  });

  it('exporta o .xlsx com o Toast, um pedido só no duplo clique', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const view = await open();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    const button = exportButton();
    act(() => {
      button.click();
      button.click();
    });
    expect(await screen.findByText('Lista exportada.')).toBeInTheDocument();
    expect(view.api.writes).toEqual(['export']);
  });

  it.each([
    [429, 'RATE_LIMITED', 'Muitas exportações seguidas. Esperem um pouco e tentem de novo.'],
    [409, 'NOTHING_TO_EXPORT', 'Não há presentes informados para exportar.'],
  ])('a exportação recusada com %i avisa', async (status, error, text) => {
    const view = await open({ download: () => apiError({ status, body: { error } }) });
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await view.user.click(exportButton());
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('bloqueado: Ocultar desabilitado com o motivo, e Exportar liberado (RN15)', async () => {
    const view = await open({ me: coupleMe({ blocked: true }) });
    await rows();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    expect(screen.getByText('Indisponível enquanto o site está bloqueado.')).toBeInTheDocument();
    await view.user.click(menu('Família Rocha'));
    expect(screen.getByRole('menuitem', { name: /Ocultar/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await view.user.click(screen.getByRole('menuitem', { name: /Ocultar/ }));
    expect(view.api.writes).toEqual([]);
  });

  it('exclusão agendada: Ocultar desabilitado com o motivo, e Exportar liberado (RN15)', async () => {
    const view = await open({ me: coupleMe({ deletionScheduledFor: '2027-02-25' }) });
    await rows();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    expect(screen.getByText('Indisponível enquanto a exclusão está agendada.')).toBeInTheDocument();
    await view.user.click(menu('Família Rocha'));
    expect(screen.getByRole('menuitem', { name: /Ocultar/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await view.user.click(screen.getByRole('menuitem', { name: /Ocultar/ }));
    expect(view.api.writes).toEqual([]);
  });

  it('carrega mais pelo cursor ao rolar', async () => {
    const view = await open({ nextCursor: 'c2' });
    await rows();
    await act(async () => {
      intersectionObservers
        .at(-1)
        ?.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
    });
    expect(await screen.findByText('Família Antiga')).toBeInTheDocument();
    expect(view.api.reads).toContain('?cursor=c2');
  });

  it('a falha da leitura com Tentar de novo; carregando, o texto para o leitor de tela', async () => {
    let fail = true;
    mockDeclared({
      list: () => (fail ? apiError({ status: 500, body: { error: 'X' } }) : undefined),
    });
    const user = userEvent.setup();
    renderAreaScreen({ url: '/app/presentes/informados' });
    expect(await screen.findByText('Carregando os presentes informados')).toBeInTheDocument();
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' }, { timeout: 5000 });
    fail = false;
    await user.click(retry);
    expect(await rows()).toHaveLength(3);
  });
});

describe('Presentes › Informados: bordas', () => {
  const download = () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  };

  it('terminada a exportação, o Exportar manda de novo', async () => {
    download();
    const view = await open();
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await view.user.click(exportButton());
    await screen.findByText('Lista exportada.');
    await waitFor(() => expect(exportButton()).toBeEnabled());
    await view.user.click(exportButton());
    await waitFor(() => expect(view.api.writes).toEqual(['export', 'export']));
  });

  it('a colaboradora de um casamento bloqueado não vê o motivo das escritas que não tem', async () => {
    mockDeclared({ me: plannerMe({ blocked: true }) });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes/informados' });
    await rows();
    expect(document.querySelector('.kore-declared__help')).toBeNull();
  });
});
