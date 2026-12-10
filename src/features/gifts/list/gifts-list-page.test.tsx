import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { GiftResponse } from '../../../shared/api/generated/model';
import {
  activePixKey,
  coupleMe,
  gift,
  noPixKey,
  pendingPixKey,
  plannerMe,
  siteStub,
} from './gifts-test-fixtures';

afterEach(() => {
  vi.unstubAllGlobals();
});

const plain = (text: string) => text.replaceAll('\u00a0', ' ');
/** A tipografia do app prende o "e-mail" com um junção de palavras. */
const em = (text: string) => text.replaceAll('-mail', '-\u2060mail');

const panelas = gift({
  id: 'g1',
  title: 'Jogo de panelas',
  description: 'Para a cozinha nova.',
  amountCents: 45000,
  position: 1,
});
const lua = gift({
  id: 'g2',
  title: 'Lua de mel em Lisboa',
  kind: 'fund',
  amountCents: null,
  suggestedAmountsCents: [10000, 20000, 50000],
  image: {
    id: 'i1',
    url: 'https://img/full.jpg',
    thumbUrl: 'https://img/thumb.jpg',
    width: 800,
    height: 600,
  },
  position: 2,
});
const cafeteira = gift({
  id: 'g3',
  title: 'Cafeteira',
  amountCents: 30050,
  closedAt: '2026-09-20T12:00:00Z',
  position: 3,
});

interface Setup {
  me?: Record<string, unknown>;
  list?: GiftResponse[];
  limit?: number;
  count?: number;
  pixKey?: Record<string, unknown>;
  listFails?: boolean;
  move?: (giftId: string, direction: unknown) => Response | Promise<Response>;
  close?: (giftId: string) => Response | Promise<Response>;
  reopen?: (giftId: string) => Response | Promise<Response>;
  remove?: (giftId: string) => Response | Promise<Response>;
  /** Segura as releituras da lista até a promessa resolver. */
  listGate?: () => Promise<void> | undefined;
}

function setup({
  me = coupleMe(),
  list = [panelas, lua, cafeteira],
  limit = 100,
  count,
  pixKey = activePixKey,
  listFails = false,
  move,
  close,
  reopen,
  remove,
  listGate,
}: Setup = {}) {
  let items = list;
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  mockApi((req) => {
    const { method, path, body } = req;
    if (path === '/v1/me') return Response.json(me);
    if (path.startsWith('/v1/me/notifications/unread-count')) {
      return Response.json({ unreadCount: 0 });
    }
    if (path === '/v1/weddings/w1/site') return Response.json(siteStub);
    if (path === '/v1/weddings/w1/pix-key') return Response.json(pixKey);
    if (path === '/v1/weddings/w1/gifts' && method === 'GET') {
      if (listFails) return apiError({ status: 500, body: { error: 'INTERNAL' } });
      const answer = () => Response.json({ data: items, limit, count: count ?? items.length });
      return listGate?.()?.then(answer) ?? answer();
    }
    const removal = /^\/v1\/weddings\/w1\/gifts\/([^/]+)$/.exec(path);
    if (removal && method === 'DELETE') {
      calls.push({ method, path, body });
      const [, giftId = ''] = removal;
      if (remove) return remove(giftId);
      items = items.filter((item) => item.id !== giftId);
      return new Response(null, { status: 204 });
    }
    const action = /^\/v1\/weddings\/w1\/gifts\/([^/]+)\/(move|close|reopen)$/.exec(path);
    if (action && method === 'POST') {
      calls.push({ method, path, body });
      const [, giftId = '', name] = action;
      if (name === 'move') {
        if (move) return move(giftId, body);
        // Troca a posição com o vizinho aberto, como o servidor (RN05).
        const open = items.filter((item) => item.closedAt === null);
        const at = open.findIndex((item) => item.id === giftId);
        const other = open[(body as { direction: string }).direction === 'up' ? at - 1 : at + 1];
        if (other) {
          const order = items.map((item) => item.id);
          const a = order.indexOf(giftId);
          const b = order.indexOf(other.id);
          [order[a], order[b]] = [order[b] as string, order[a] as string];
          items = order.map((id) => items.find((item) => item.id === id) as GiftResponse);
        }
        return Response.json({});
      }
      if (name === 'close') return close ? close(giftId) : Response.json({});
      return reopen ? reopen(giftId) : Response.json({});
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return { calls };
}

describe('Presentes › Lista de presentes (G2; decisões 375, 379, 380, 396 e 398)', () => {
  it('mostra os cartões na ordem, com imagem ou a padrão, valor, descrição e os Encerrados recolhidos', async () => {
    setup();
    const { container } = renderRoute({ url: '/app/presentes' });

    expect(
      await screen.findByRole('heading', { name: 'Jogo de panelas', level: 2 }),
    ).toBeInTheDocument();
    const titles = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual(['Jogo de panelas', 'Lua de mel em Lisboa', 'Cafeteira']);

    expect(screen.getByText('Para a cozinha nova.')).toBeInTheDocument();
    expect(plain(screen.getByText(/^R\$.450$/).textContent ?? '')).toBe('R$ 450');
    expect(plain(screen.getByText(/outro valor$/).textContent ?? '')).toBe(
      'R$ 100 · R$ 200 · R$ 500 · outro valor',
    );
    // Com foto: o texto alternativo da regra; sem foto: a imagem padrão, decorativa.
    expect(screen.getByRole('img', { name: 'Imagem de Lua de mel em Lisboa' })).toHaveAttribute(
      'src',
      'https://img/thumb.jpg',
    );
    expect(container.querySelectorAll('.kore-gifts-grid img')).toHaveLength(1);
    expect(container.querySelectorAll('svg[aria-hidden="true"].kore-gift-card__image').length).toBe(
      2,
    );

    // O encerrado fica na seção recolhida, com o Reabrir.
    const closed = screen.getByText('Encerrados (1)').closest('details') as HTMLElement;
    expect(closed).not.toHaveAttribute('open');
    expect(within(closed).getByRole('heading', { name: 'Cafeteira' })).toBeInTheDocument();
    expect(within(closed).getByRole('button', { name: 'Reabrir' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it('o aviso de carregamento e o erro de rede com o Tentar de novo', async () => {
    setup({ listFails: true });
    renderRoute({ url: '/app/presentes' });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('as abas: Lista de presentes na raiz e Chave Pix na outra tela', async () => {
    setup();
    const { router } = renderRoute({ url: '/app/presentes' });
    const tabs = await screen.findByRole('navigation', { name: 'Presentes' });
    expect(within(tabs).getByRole('link', { name: 'Lista de presentes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await router.navigate('/app/presentes/chave-pix');
    await waitFor(() =>
      expect(
        within(screen.getByRole('navigation', { name: 'Presentes' })).getByRole('link', {
          name: 'Chave Pix',
        }),
      ).toHaveAttribute('aria-current', 'page'),
    );
  });

  it('sem presentes: o vazio do casal e o da cerimonialista, cada um com Adicionar presente', async () => {
    const user = userEvent.setup();
    setup({ list: [] });
    const first = renderRoute({ url: '/app/presentes' });
    expect(await screen.findByText('Vocês ainda não adicionaram presentes.')).toBeInTheDocument();
    expect(
      screen.getByText('Criem itens com valor fixo ou cotas, como a da lua de mel.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Adicionar presente' }));
    await waitFor(() => expect(first.router.state.location.pathname).toBe('/app/presentes/novo'));
    first.unmount();

    setup({ me: plannerMe(), list: [] });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    expect(await screen.findByText('Este casamento ainda não tem presentes.')).toBeInTheDocument();
    expect(
      screen.getByText('Crie itens com valor fixo ou cotas, como a da lua de mel.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar presente' })).toBeInTheDocument();
  });

  it('no limite de 100, contando os encerrados, Adicionar presente fica desabilitado com o motivo', async () => {
    setup({ count: 100, limit: 100 });
    renderRoute({ url: '/app/presentes' });
    const add = await screen.findByRole('button', { name: 'Adicionar presente' });
    expect(add).toBeDisabled();
    const reason =
      'A lista chegou a 100 presentes, contando os encerrados. Removam um para adicionar outro.';
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(add).toHaveAccessibleDescription(reason);
  });

  it('o limite na voz da cerimonialista e com 99 presentes ainda adiciona', async () => {
    setup({ me: plannerMe(), count: 100 });
    const first = renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    expect(
      await screen.findByText(
        'A lista chegou a 100 presentes, contando os encerrados. Remova um para adicionar outro.',
      ),
    ).toBeInTheDocument();
    first.unmount();
    setup({ count: 99 });
    renderRoute({ url: '/app/presentes' });
    expect(await screen.findByRole('button', { name: 'Adicionar presente' })).toBeEnabled();
  });

  it('sem chave Pix: o Alert com o Cadastrar chave Pix (casal) ou só o texto (cerimonialista)', async () => {
    const user = userEvent.setup();
    setup({ pixKey: noPixKey });
    const first = renderRoute({ url: '/app/presentes' });
    expect(
      await screen.findByText(
        'Sem a chave Pix, o site não mostra os presentes. Cadastrem a chave Pix.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Cadastrar chave Pix' }));
    await waitFor(() =>
      expect(first.router.state.location.pathname).toBe('/app/presentes/chave-pix'),
    );
    first.unmount();

    setup({ me: plannerMe(), pixKey: noPixKey });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    expect(
      await screen.findByText(
        'Sem a chave Pix, o site não mostra os presentes. Só o casal pode cadastrar a chave Pix.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cadastrar chave Pix' })).not.toBeInTheDocument();
  });

  it('com a primeira chave esperando o link: o aviso e o Ver a chave Pix; com chave ativa, nenhum', async () => {
    setup({ pixKey: pendingPixKey });
    const first = renderRoute({ url: '/app/presentes' });
    expect(
      await screen.findByText(
        em(
          'A chave Pix ainda espera a confirmação pelo e-mail. Até lá, o site não mostra os presentes.',
        ),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver a chave Pix' })).toBeInTheDocument();
    first.unmount();

    setup();
    renderRoute({ url: '/app/presentes' });
    await screen.findByText('Jogo de panelas');
    expect(screen.queryByText(/Sem a chave Pix/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ainda espera a confirmação/)).not.toBeInTheDocument();
  });

  it('o ⋮ de cada presente tem o nome "Ações de {título}"; o aberto leva Editar, Subir, Descer, Encerrar e Remover', async () => {
    const user = userEvent.setup();
    setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Editar',
      'Subir',
      'Descer',
      'Encerrar',
      'Remover',
    ]);
    await user.keyboard('{Escape}');
    // O encerrado edita e remove; reabre pelo botão.
    await user.click(screen.getByRole('button', { name: 'Ações de Cafeteira' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Editar',
      'Remover',
    ]);
  });

  it('Editar leva ao formulário do presente', async () => {
    const user = userEvent.setup();
    setup();
    const { router } = renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Lua de mel em Lisboa' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/presentes/g2/editar'));
  });

  it('Descer e Subir trocam com o vizinho aberto, e o resultado é anunciado ("posição n de total")', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Descer' }));

    // Os encerrados não contam: são 2 abertos, e o "Jogo de panelas" passa a ser o 2º.
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
        'Jogo de panelas: posição 2 de 2',
      ),
    );
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/weddings/w1/gifts/g1/move', body: { direction: 'down' } },
    ]);
    await waitFor(() =>
      expect(
        screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
      ).toEqual(['Lua de mel em Lisboa', 'Jogo de panelas', 'Cafeteira']),
    );

    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Subir' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
        'Jogo de panelas: posição 1 de 2',
      ),
    );
    expect(calls[1]?.body).toEqual({ direction: 'up' });
  });

  it('Subir no primeiro: nada muda, e o aviso diz a posição 1', async () => {
    const user = userEvent.setup();
    setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Subir' }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
        'Jogo de panelas: posição 1 de 2',
      ),
    );
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Jogo de panelas', 'Lua de mel em Lisboa', 'Cafeteira']);
  });

  it('Encerrar pede a confirmação, grava e mostra o Toast; Cancelar não grava', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Encerrar' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Encerrar este presente?' });
    expect(dialog).toHaveAccessibleDescription(
      'Ele sai da lista do site, mas os presentes já informados continuam.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(calls).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Encerrar' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Encerrar' }),
    );
    expect(await screen.findByText('Presente encerrado.')).toBeInTheDocument();
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/weddings/w1/gifts/g1/close', body: undefined },
    ]);
  });

  it('Reabrir grava e mostra o Toast', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByText('Encerrados (1)'));
    await user.click(screen.getByRole('button', { name: 'Reabrir' }));
    expect(await screen.findByText('Presente reaberto.')).toBeInTheDocument();
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/weddings/w1/gifts/g3/reopen', body: undefined },
    ]);
  });

  it('o presente que sumiu (404) avisa com o texto da voz de quem usa a tela', async () => {
    const user = userEvent.setup();
    setup({
      close: () => apiError({ status: 404, body: { error: 'GIFT_NOT_FOUND' } }),
      me: plannerMe(),
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Encerrar' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Encerrar' }),
    );
    expect(
      await screen.findByText('Este presente não está mais na lista. Atualize a tela.'),
    ).toBeInTheDocument();
  });

  it('depois do 404, a lista é relida e o presente que sumiu sai da tela', async () => {
    const user = userEvent.setup();
    const list = [panelas, lua];
    setup({
      list,
      close: () => {
        list.shift();
        return apiError({ status: 404, body: { error: 'GIFT_NOT_FOUND' } });
      },
    });
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Encerrar' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Encerrar' }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Jogo de panelas' })).not.toBeInTheDocument(),
    );
  });

  it('casamento bloqueado: a lista abre em leitura, com os botões de escrita desabilitados e o motivo', async () => {
    const user = userEvent.setup();
    setup({ me: coupleMe({ blocked: true }) });
    renderRoute({ url: '/app/presentes' });
    const add = await screen.findByRole('button', { name: 'Adicionar presente' });
    const reopen = screen.getByRole('button', { name: 'Reabrir' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
    expect(reopen).toBeDisabled();
    expect(reopen).toHaveAccessibleDescription('Indisponível enquanto o site está bloqueado.');
    expect(screen.getByText('Indisponível enquanto o site está bloqueado.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    for (const name of ['Editar', 'Subir', 'Descer', 'Encerrar', 'Remover']) {
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    }
  });

  it('exclusão agendada: a lista abre em leitura, com os botões de escrita desabilitados e o motivo (RN09)', async () => {
    const user = userEvent.setup();
    setup({ me: coupleMe({ deletionScheduledFor: '2027-02-25' }) });
    renderRoute({ url: '/app/presentes' });
    const add = await screen.findByRole('button', { name: 'Adicionar presente' });
    const reopen = screen.getByRole('button', { name: 'Reabrir' });
    expect(add).toBeDisabled();
    expect(add).toHaveAccessibleDescription('Indisponível enquanto a exclusão está agendada.');
    expect(reopen).toBeDisabled();
    expect(reopen).toHaveAccessibleDescription('Indisponível enquanto a exclusão está agendada.');
    expect(screen.getByText('Indisponível enquanto a exclusão está agendada.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    for (const name of ['Editar', 'Subir', 'Descer', 'Encerrar', 'Remover']) {
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    }
  });

  const openRemove = async (user: ReturnType<typeof userEvent.setup>, title: string) => {
    await user.click(await screen.findByRole('button', { name: `Ações de ${title}` }));
    await user.click(screen.getByRole('menuitem', { name: 'Remover' }));
    return screen.findByRole('alertdialog', { name: `Remover o presente "${title}"?` });
  };

  it('Remover pede a confirmação, manda para a lixeira e leva o foco ao vizinho; Cancelar não grava', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderRoute({ url: '/app/presentes' });
    const dialog = await openRemove(user, 'Jogo de panelas');
    expect(dialog).toHaveAccessibleDescription(
      'O presente sai do site e fica 30 dias na lixeira. Os presentes já informados continuam em Informados.',
    );
    await expectNoA11yViolations({ container: dialog });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(calls).toEqual([]);
    expect(screen.getByRole('button', { name: 'Ações de Jogo de panelas' })).toHaveFocus();

    await user.click(
      within(await openRemove(user, 'Jogo de panelas')).getByRole('button', {
        name: 'Remover presente',
      }),
    );
    expect(await screen.findByText('Jogo de panelas foi para a lixeira.')).toBeInTheDocument();
    expect(calls).toEqual([
      { method: 'DELETE', path: '/v1/weddings/w1/gifts/g1', body: undefined },
    ]);
    expect(screen.queryByRole('heading', { name: 'Jogo de panelas' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ações de Lua de mel em Lisboa' })).toHaveFocus(),
    );
  });

  const fogao = gift({ id: 'g4', title: 'Fogão', amountCents: 90000, position: 4 });
  const confirmRemoval = async (user: ReturnType<typeof userEvent.setup>, title: string) =>
    user.click(
      within(await openRemove(user, title)).getByRole('button', { name: 'Remover presente' }),
    );
  const menuOf = (title: string) => screen.getByRole('button', { name: `Ações de ${title}` });

  it('o foco vai ao presente seguinte e, no último da seção, ao anterior', async () => {
    const user = userEvent.setup();
    setup({ list: [panelas, lua, fogao] });
    renderRoute({ url: '/app/presentes' });
    await confirmRemoval(user, 'Lua de mel em Lisboa');
    await waitFor(() => expect(menuOf('Fogão')).toHaveFocus());
    await confirmRemoval(user, 'Fogão');
    await waitFor(() => expect(menuOf('Jogo de panelas')).toHaveFocus());
  });

  it('o Dialog só fecha, e o foco só sai, com a lista relida', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const hold: { list?: Promise<void> } = {};
    setup({
      list: [panelas, lua],
      listGate: () => hold.list,
    });
    renderRoute({ url: '/app/presentes' });
    const dialog = await openRemove(user, 'Jogo de panelas');
    hold.list = new Promise<void>((resolve) => {
      release = resolve;
    });
    await user.click(within(dialog).getByRole('button', { name: 'Remover presente' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Remover presente' })).toBeDisabled(),
    );
    expect(screen.queryByText('Jogo de panelas foi para a lixeira.')).not.toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    release();
    await waitFor(() => expect(menuOf('Lua de mel em Lisboa')).toHaveFocus());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('remover manda um DELETE só, mesmo com dois cliques antes de o botão desabilitar', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ remove: () => new Promise<Response>(() => undefined) });
    renderRoute({ url: '/app/presentes' });
    const dialog = await openRemove(user, 'Jogo de panelas');
    const confirm = within(dialog).getByRole('button', { name: 'Remover presente' });
    act(() => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() => expect(confirm).toBeDisabled());
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(calls).toHaveLength(1);
  });

  it('encerrar manda um POST só, mesmo com dois cliques antes de o botão desabilitar', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ close: () => new Promise<Response>(() => undefined) });
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Encerrar' }));
    const confirm = within(await screen.findByRole('alertdialog')).getByRole('button', {
      name: 'Encerrar',
    });
    act(() => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls).toHaveLength(1);
  });

  it('subir ou descer manda um POST só enquanto o primeiro pedido está em andamento', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ move: () => new Promise<Response>(() => undefined) });
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Descer' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    await user.click(screen.getByRole('menuitem', { name: 'Descer' }));
    expect(calls).toHaveLength(1);
  });

  it('reabrir manda um POST só, mesmo com dois cliques antes de o primeiro terminar', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ reopen: () => new Promise<Response>(() => undefined) });
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByText('Encerrados (1)'));
    const reopen = screen.getByRole('button', { name: 'Reabrir' });
    act(() => {
      reopen.click();
      reopen.click();
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls).toHaveLength(1);
  });

  it('depois de uma falha, o Remover do mesmo presente manda de novo (a trava solta)', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      remove: () => apiError({ status: 500, body: { error: 'X' } }),
    });
    renderRoute({ url: '/app/presentes' });
    for (const times of [1, 2]) {
      const dialog = await openRemove(user, 'Jogo de panelas');
      await user.click(within(dialog).getByRole('button', { name: 'Remover presente' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(calls).toHaveLength(times);
    }
  });

  it('depois de um Remover, o Dialog do seguinte vem pronto; Cancelar devolve o foco a ele', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ list: [panelas, lua, fogao] });
    renderRoute({ url: '/app/presentes' });
    await confirmRemoval(user, 'Jogo de panelas');
    await waitFor(() => expect(menuOf('Lua de mel em Lisboa')).toHaveFocus());

    const dialog = await openRemove(user, 'Fogão');
    expect(within(dialog).getByRole('button', { name: 'Remover presente' })).toBeEnabled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(menuOf('Fogão')).toHaveFocus());

    await confirmRemoval(user, 'Fogão');
    await waitFor(() => expect(calls).toHaveLength(2));
  });

  it('depois de remover, a Lixeira é relida', async () => {
    const user = userEvent.setup();
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    setup();
    renderRoute({ url: '/app/presentes' });
    await confirmRemoval(user, 'Jogo de panelas');
    await screen.findByText('Jogo de panelas foi para a lixeira.');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['/v1/weddings/w1/trash'] });
    invalidate.mockRestore();
  });

  it('com o casamento bloqueado, o motivo do Remover é o da trava, e não o dos informados', async () => {
    const user = userEvent.setup();
    setup({
      me: {
        ...plannerMe(),
        memberships: coupleMe({ blocked: true }).memberships.map((item) => ({
          ...item,
          role: 'collaborator',
        })),
      },
      list: [{ ...panelas, hasDeclarations: true }],
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    await screen.findByRole('button', { name: 'Adicionar presente' });
    await user.click(menuOf('Jogo de panelas'));
    const item = screen.getByRole('menuitem', { name: /^Remover/ });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    expect(item).not.toHaveTextContent('Só o casal pode remover um presente já informado.');
  });

  it('remover o encerrado, o único da seção: o foco vai para Adicionar presente', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderRoute({ url: '/app/presentes' });
    await user.click(await screen.findByText('Encerrados (1)'));
    await user.click(
      within(await openRemove(user, 'Cafeteira')).getByRole('button', { name: 'Remover presente' }),
    );
    expect(await screen.findByText('Cafeteira foi para a lixeira.')).toBeInTheDocument();
    expect(calls[0]?.path).toBe('/v1/weddings/w1/gifts/g3');
    expect(screen.queryByText(/^Encerrados/)).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Adicionar presente' })).toHaveFocus(),
    );
  });

  it('remover o último presente: o vazio aparece com o foco em Adicionar presente', async () => {
    const user = userEvent.setup();
    setup({ list: [panelas] });
    renderRoute({ url: '/app/presentes' });
    await user.click(
      within(await openRemove(user, 'Jogo de panelas')).getByRole('button', {
        name: 'Remover presente',
      }),
    );
    expect(await screen.findByText('Vocês ainda não adicionaram presentes.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Adicionar presente' })).toHaveFocus(),
    );
  });

  it('o casal remove o presente com informados', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ list: [{ ...panelas, hasDeclarations: true }] });
    renderRoute({ url: '/app/presentes' });
    await user.click(
      within(await openRemove(user, 'Jogo de panelas')).getByRole('button', {
        name: 'Remover presente',
      }),
    );
    expect(await screen.findByText('Jogo de panelas foi para a lixeira.')).toBeInTheDocument();
    expect(calls).toHaveLength(1);
  });

  it('a cerimonialista não remove o presente com informados, e o motivo fica no menu; sem informados, remove', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      me: plannerMe(),
      list: [{ ...panelas, hasDeclarations: true }, lua],
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    await user.click(await screen.findByRole('button', { name: 'Ações de Jogo de panelas' }));
    const locked = screen.getByRole('menuitem', { name: /^Remover/ });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).toHaveTextContent('Só o casal pode remover um presente já informado.');
    await user.click(locked);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(
      within(await openRemove(user, 'Lua de mel em Lisboa')).getByRole('button', {
        name: 'Remover presente',
      }),
    );
    expect(await screen.findByText('Lua de mel em Lisboa foi para a lixeira.')).toBeInTheDocument();
    expect(calls.map((call) => call.path)).toEqual(['/v1/weddings/w1/gifts/g2']);
  });

  it('o informado que chegou depois de a lista abrir (403): o aviso, e a releitura trava o Remover', async () => {
    const user = userEvent.setup();
    const list = [{ ...panelas }];
    setup({
      me: plannerMe(),
      list,
      remove: () => {
        (list[0] as GiftResponse).hasDeclarations = true;
        return apiError({ status: 403, body: { error: 'GIFT_HAS_DECLARATIONS' } });
      },
    });
    renderRoute({ url: '/cerimonialista/casamentos/w1/presentes' });
    await user.click(
      within(await openRemove(user, 'Jogo de panelas')).getByRole('button', {
        name: 'Remover presente',
      }),
    );
    expect(
      await screen.findByText('Só o casal pode remover um presente já informado.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Ações de Jogo de panelas' }));
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: /^Remover/ })).toHaveAttribute(
        'aria-disabled',
        'true',
      ),
    );
  });
});
