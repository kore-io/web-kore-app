import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { meFor, profileUnderTest } from '../../../../tests/profile';
import {
  apiError,
  isLayoutRead,
  layoutReadNotFound,
  mockApi,
  renderAreaScreen,
  renderRoute,
} from '../../../../tests/render-route';
import { me } from '../../site/sections/section-test-fixtures';

afterEach(() => vi.unstubAllGlobals());

const today = (hour: number, minute: number) => {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
};

const entry = (partyId: string, name: string | null, confirmed = 3, declined = 1) => ({
  at: today(19, 40),
  partyId,
  name,
  confirmed,
  declined,
});

const notification = (id: string, overrides: object = {}) => ({
  id,
  type: 'rsvp',
  weddingId: 'w1',
  partnerNames: ['Ana', 'Marcos'],
  readAt: null,
  updatedAt: today(19, 40),
  count: 1,
  payload: [entry('p1', 'Família Moreira')],
  ...overrides,
});

type Call = { method: string; path: string };

function mockNotifications({
  pages = [
    [
      notification('n1', {
        count: 5,
        payload: [
          entry('p1', 'Família Moreira'),
          entry('p2', 'Família Duarte'),
          entry('p3', 'Carla e Rafael'),
          entry('p4', 'Tio Jorge'),
        ],
      }),
      notification('n2', {
        readAt: '2026-09-25T10:00:00Z',
        updatedAt: new Date(2026, 8, 24, 19, 40).toISOString(),
        payload: [entry('p3', 'Carla e Rafael', 1, 1)],
      }),
    ],
  ],
  readAll = 'ok',
  filtered = false,
}: { pages?: object[][]; readAll?: 'ok' | 'fail'; filtered?: boolean } = {}) {
  const calls: Call[] = [];
  mockApi(({ method, path }) => {
    if (path === '/v1/me') return Response.json(meFor(me));
    if (isLayoutRead({ method, path })) return layoutReadNotFound();
    calls.push({ method, path });
    if (path.startsWith('/v1/me/notifications/read-all') && method === 'POST') {
      return readAll === 'ok'
        ? new Response(null, { status: 204 })
        : apiError({ status: 500, body: { error: 'INTERNAL' } });
    }
    if (/^\/v1\/me\/notifications\/[^/?]+\/read$/.test(path) && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    if (path.startsWith('/v1/me/notifications') && method === 'GET' && filtered) {
      // O filtro pedido não tem nenhuma (o "Nenhuma notificação deste tipo.").
      if (path.includes('type=')) return Response.json({ items: [], nextCursor: null });
    }
    if (path.startsWith('/v1/me/notifications') && method === 'GET') {
      const cursor = new URLSearchParams(path.split('?')[1]).get('cursor');
      const index = cursor ? Number(cursor) : 0;
      return Response.json({
        items: pages[index] ?? [],
        nextCursor: index + 1 < pages.length ? String(index + 1) : null,
      });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
  return calls;
}

describe('Notificações (Central RN04 a RN06)', () => {
  it('a agrupada com os nomes e a data à parte; a de 1 grupo com os números e a data', async () => {
    mockNotifications();
    renderRoute({ url: '/app/notificacoes' });
    expect(
      await screen.findByRole('heading', { name: 'Notificações', level: 1 }),
    ).toBeInTheDocument();
    const [grouped, single] = await screen.findAllByRole('listitem');
    expect(grouped).toHaveTextContent('5 grupos responderam');
    expect(grouped).toHaveTextContent(
      'Família Moreira · Família Duarte · Carla e Rafael · + 2 grupos',
    );
    expect(grouped).toHaveTextContent('hoje às 19h40');
    expect(within(grouped as HTMLElement).getByRole('button')).toHaveAccessibleName(
      /^5 grupos responderam, não lida/,
    );
    expect(single).toHaveTextContent('Carla e Rafael respondeu o convite');
    expect(single).toHaveTextContent('1 confirmado, 1 recusado · 24/09 às 19h40');
    expect(within(single as HTMLElement).getByRole('button')).not.toHaveAccessibleName(/não lida/);
  });

  it('o grupo removido a pedido do titular (name nulo): "Um grupo removido respondeu o convite" (253(3); 264(A))', async () => {
    mockNotifications({
      pages: [
        [
          notification('n7', { payload: [entry('p9', null, 2, 0)] }),
          notification('n8', {
            count: 2,
            payload: [entry('p9', null), entry('p2', 'Família Duarte')],
          }),
        ],
      ],
    });
    renderRoute({ url: '/app/notificacoes' });
    const [single, grouped] = await screen.findAllByRole('listitem');
    expect(single).toHaveTextContent('Um grupo removido respondeu o convite');
    expect(single).toHaveTextContent('2 confirmados');
    expect(grouped).toHaveTextContent('2 grupos responderam');
    expect(grouped).toHaveTextContent('Grupo removido · Família Duarte');
  });

  it('abrir a de 1 grupo leva ao Painel e marca como lida; a agrupada leva à lista (RN05)', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications({
      pages: [
        [
          notification('n3'),
          notification('n4', { count: 2, payload: [entry('p1', 'A'), entry('p2', 'B')] }),
        ],
      ],
    });
    const { router } = renderRoute({ url: '/app/notificacoes' });
    await user.click(
      await screen.findByRole('button', { name: /Família Moreira respondeu o convite/ }),
    );
    // O Painel do grupo abre (e, sem o grupo no mock, volta à lista).
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'GET', path: '/v1/weddings/w1/parties/p1' }),
    );
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'POST', path: '/v1/me/notifications/n3/read' }),
    );
    await router.navigate('/app/notificacoes');
    await user.click(await screen.findByRole('button', { name: /2 grupos responderam/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/convidados'));
    // Na ordem de Respondido em (Central RN05; decisão 246).
    expect(router.state.location.search).toBe('?ordem=respondido');
  });

  it('o aviso de cobrança aparece com o título, o valor no detalhe e a data (E12; Publicar RN13)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-08-12T15:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mockNotifications({
      pages: [
        [
          notification('nb', {
            type: 'billing',
            payload: [
              {
                kind: 'payment_confirmed',
                paymentId: 'p1',
                endDate: '2027-02-14',
                amountCents: 33710,
                method: 'card',
                installments: 2,
                cardLast4: '4821',
                at: '2026-08-10T14:48:00Z',
              },
            ],
          }),
          notification('n1'),
        ],
      ],
    });
    renderRoute({ url: '/app/notificacoes' });
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent(
      'Pagamento confirmado. O site está no ar até 14 de fev. de 2027',
    );
    // A hora é a do fuso de quem lê: os testes rodam em SP e em UTC.
    expect(items[0]).toHaveTextContent(
      /R\$\s337,10 no cartão final 4821, 2x · 10\/08 às \d{1,2}h48/,
    );
  });

  it('um aviso de cobrança que o app não conhece fica fora, e a lista sem ele mostra o vazio', async () => {
    mockNotifications({
      pages: [[notification('nb', { type: 'billing', payload: [{ kind: 'outro_aviso' }] })]],
    });
    renderRoute({ url: '/app/notificacoes' });
    expect(await screen.findByText('Ainda não há notificações')).toBeInTheDocument();
  });

  it('Marcar todas como lidas: o Toast e a lista lida de novo (RN06)', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications();
    renderRoute({ url: '/app/notificacoes' });
    await user.click(await screen.findByRole('button', { name: 'Marcar todas como lidas' }));
    expect(
      await screen.findByText('Todas as notificações foram marcadas como lidas.'),
    ).toBeInTheDocument();
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/v1/me/notifications/read-all?weddingId=w1',
    });
  });

  it('Marcar todas falhando: o Toast de erro', async () => {
    const user = userEvent.setup();
    mockNotifications({ readAll: 'fail' });
    renderRoute({ url: '/app/notificacoes' });
    await user.click(await screen.findByRole('button', { name: 'Marcar todas como lidas' }));
    expect(await screen.findByText(/^Não foi possível continuar/)).toBeInTheDocument();
  });

  it('o filtro Respostas e o Carregar mais pelo cursor', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications({
      pages: [[notification('n1')], [notification('n9', { payload: [entry('p9', 'Vó Helena')] })]],
    });
    renderRoute({ url: '/app/notificacoes' });
    await user.click(await screen.findByRole('button', { name: 'Carregar mais' }));
    expect(await screen.findByText('Vó Helena respondeu o convite')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Respostas');
    await waitFor(() =>
      expect(calls.map((call) => call.path)).toContain(
        '/v1/me/notifications?weddingId=w1&type=rsvp',
      ),
    );
  });

  it('abrir um aviso de cobrança marca como lida e leva ao destino (E12; decisão 336(1))', async () => {
    const user = userEvent.setup();
    const billing = (id: string, entry: object) =>
      notification(id, { type: 'billing', payload: [{ at: today(9, 0), ...entry }] });
    const calls = mockNotifications({
      pages: [
        [
          billing('b1', { kind: 'grace', day: 1, graceUntil: '2027-02-21' }),
          billing('b2', { kind: 'purge_soon', purgeAt: '2027-08-22' }),
          billing('b3', { kind: 'refund_completed', amountCents: 1000, method: 'pix' }),
        ],
      ],
    });
    const { router } = renderRoute({ url: '/app/notificacoes' });
    // O casamento do mock é rascunho: a tela da data devolve a Pagamentos. Vale o caminho pedido.
    const visited: string[] = [];
    router.subscribe((state) => visited.push(state.location.pathname));
    await user.click(await screen.findByRole('button', { name: /^A data de saída do ar passou/ }));
    await waitFor(() => expect(visited).toContain('/app/cobranca/data-de-saida'));
    expect(calls).toContainEqual({ method: 'POST', path: '/v1/me/notifications/b1/read' });
    await router.navigate('/app/notificacoes');
    await user.click(await screen.findByRole('button', { name: /^Os dados do casamento/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/convidados/exportar'));
    await router.navigate('/app/notificacoes');
    await user.click(await screen.findByRole('button', { name: /^Reembolso concluído/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/cobranca'));
  });

  it('o filtro Cobrança pede o tipo billing (241(4))', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications();
    renderRoute({ url: '/app/notificacoes' });
    await screen.findAllByRole('listitem');
    const filter = screen.getByRole('combobox', { name: 'Tipo' });
    expect(
      Array.from((filter as HTMLSelectElement).options).map((option) => option.textContent),
    ).toEqual(['Todas', 'Respostas', 'Presentes', 'Cobrança']);
    await user.selectOptions(filter, 'Cobrança');
    await waitFor(() =>
      expect(calls.map((call) => call.path)).toContain(
        '/v1/me/notifications?weddingId=w1&type=billing',
      ),
    );
  });

  it('o filtro sem resultado: "Nenhuma notificação deste tipo." (RN06)', async () => {
    const user = userEvent.setup();
    mockNotifications({ filtered: true });
    renderRoute({ url: '/app/notificacoes' });
    await screen.findAllByRole('listitem');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Respostas');
    expect(await screen.findByText('Nenhuma notificação deste tipo.')).toBeInTheDocument();
    expect(screen.queryByText('Ainda não há notificações')).toBeNull();
  });

  it('vazia: o Empty State; sem não lidas, o Marcar todas desabilitado', async () => {
    mockNotifications({ pages: [[]] });
    renderRoute({ url: '/app/notificacoes' });
    expect(await screen.findByText('Ainda não há notificações')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Elas aparecem aqui quando um grupo responder o convite ou informar um presente, ou houver um aviso sobre o site e os pagamentos.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled();
  });

  it('a colaboradora: os avisos vão só para o casal (RN03, RN06)', async () => {
    profileUnderTest.current = 'planner';
    mockNotifications();
    renderAreaScreen({ url: '/app/notificacoes' });
    expect(
      await screen.findByText('Por enquanto, os avisos deste casamento vão só para o casal.'),
    ).toBeInTheDocument();
  });

  it('é acessível', async () => {
    mockNotifications();
    const { container } = renderRoute({ url: '/app/notificacoes' });
    await screen.findAllByRole('listitem');
    await expectNoA11yViolations({ container });
  });
});

describe('Notificações › Presentes (Presentes informados RN10 e RN13)', () => {
  const declared = (id: string, over: object = {}) => ({
    declaredGiftId: id,
    partyId: 'p1',
    name: 'Família Silva',
    amountCents: 20000,
    at: today(19, 40),
    giftTitle: 'Jogo de panelas',
    ...over,
  });
  const gift = (id: string, payload: object[], over: object = {}) =>
    notification(id, { type: 'gift', count: payload.length, payload, ...over });
  const plain = (element: HTMLElement) => (element.textContent ?? '').replaceAll('\u00a0', ' ');

  it('um aviso, o agrupado e o do grupo removido, sem total em R$', async () => {
    mockNotifications({
      pages: [
        [
          gift('g1', [declared('d1')]),
          gift('g2', [declared('d2'), declared('d3', { name: 'Família Lima' })], { count: 60 }),
          gift('g3', [declared('d4', { name: null })]),
          gift('g4', [declared('d5'), declared('d6', { name: null })]),
          // As 50 do teto saíram pelo Desfazer: fica a contagem e a hora (422(1)).
          gift('g5', [], { count: 7 }),
        ],
      ],
    });
    const { container } = renderRoute({ url: '/app/notificacoes' });
    const [one, many, removed, manyRemoved, bare] = (await screen.findAllByRole('listitem')).map(
      plain,
    );
    expect(one).toContain('Família Silva informou um presente de R$ 200 — confira no seu extrato');
    expect(one).toContain('Jogo de panelas · hoje às 19h40');
    expect(many).toContain('60 presentes informados — confira no seu extrato');
    expect(many).toContain('O mais recente: Família Lima · hoje às 19h40');
    expect(many).not.toContain('R$');
    expect(many).not.toContain('e mais');
    expect(removed).toContain(
      'Um grupo removido informou um presente de R$ 200 — confira no seu extrato',
    );
    expect(manyRemoved).toContain('O mais recente: Grupo removido · hoje às 19h40');
    expect(bare).toContain('7 presentes informados — confira no seu extrato');
    expect(bare).toContain('hoje às 19h40');
    expect(bare).not.toContain('O mais recente');
    expect(plain(container)).not.toMatch(/recebeu/i);
    await expectNoA11yViolations({ container });
  });

  it('abrir leva a Informados e marca como lida', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications({ pages: [[gift('g1', [declared('d1')])]] });
    const { router } = renderRoute({ url: '/app/notificacoes' });
    await user.click(await screen.findByRole('button', { name: /informou um presente/ }));
    expect(router.state.location.pathname).toBe('/app/presentes/informados');
    await waitFor(() =>
      expect(calls).toContainEqual({ method: 'POST', path: '/v1/me/notifications/g1/read' }),
    );
  });

  it('o aviso que não dá para desenhar fica de fora: payload fora do formato, contagem 0 ou 1 sem presente', async () => {
    mockNotifications({
      pages: [
        [
          gift('g1', [declared('d1', { amountCents: '200' })]),
          gift('g2', [declared('d2'), { declaredGiftId: 'd3' }], { count: 2 }),
          gift('g3', [], { count: 0 }),
          gift('g4', [], { count: 1 }),
          gift('g5', [declared('d5', { giftTitle: 'Lua de mel' })]),
        ],
      ],
    });
    renderRoute({ url: '/app/notificacoes' });
    const buttons = await screen.findAllByRole('button', { name: /presente/ });
    const notices = buttons.filter((button) => button.closest('li'));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toHaveTextContent('Lua de mel');
  });

  it('a hora é a do presente mais recente, e abrir um aviso já lido não grava de novo', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications({
      pages: [
        [
          gift('g1', [declared('d1', { at: today(9, 5) })], {
            readAt: today(20, 0),
            updatedAt: today(19, 40),
          }),
        ],
      ],
    });
    const { router } = renderRoute({ url: '/app/notificacoes' });
    const notice = await screen.findByRole('button', { name: /informou um presente/ });
    expect(notice).toHaveTextContent('Jogo de panelas · hoje às 9h05');
    await user.click(notice);
    expect(router.state.location.pathname).toBe('/app/presentes/informados');
    expect(calls.filter((call) => call.method === 'POST')).toEqual([]);
  });

  it('o filtro Presentes pede o tipo gift', async () => {
    const user = userEvent.setup();
    const calls = mockNotifications();
    renderRoute({ url: '/app/notificacoes' });
    await screen.findAllByRole('listitem');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo' }), 'Presentes');
    await waitFor(() => expect(calls.some((call) => call.path.includes('type=gift'))).toBe(true));
  });
});
