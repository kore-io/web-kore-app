import { focusManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../../../tests/a11y';
import { apiError, mockApi, renderRoute } from '../../../../tests/render-route';
import type { AdminOverviewResponse } from '../../../shared/api/generated/model';
import { adminOverview, supportOverview } from './overview-fixtures';

/*
 * A Visão geral do Backoffice (Backoffice - acesso RN04; Voz, Backoffice, página 03;
 * decisões 69, 316(10) e 318(30)): os números do mês, os 3 gráficos de 12 meses e os estados.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  focusManager.setFocused(undefined);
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

const unavailable = () => apiError({ status: 503, body: { error: 'UNAVAILABLE' } });

function api({
  role = 'admin',
  overview = () => Response.json(role === 'admin' ? adminOverview : supportOverview),
}: {
  role?: 'admin' | 'support';
  overview?: () => Response | Promise<Response>;
} = {}) {
  mockApi(({ path }) => {
    if (path === '/v1/me') return Response.json(me(role));
    if (path === '/v1/admin/overview') return overview();
    if (path.startsWith('/v1/admin/alerts')) {
      return Response.json({ items: [], page: 1, pageSize: 25, total: 3, openCount: 3 });
    }
    return apiError({ status: 404, body: { error: 'NOT_FOUND' } });
  });
}

/** O texto com o espaço sem quebra do "R$" como espaço comum. */
const plain = (text: string | null | undefined) => (text ?? '').replaceAll(' ', ' ');

/** Cada cartão: o rótulo, o número e as linhas de apoio. */
function cards(container: HTMLElement) {
  return [...container.querySelectorAll('.kore-stat-card')].map((card) =>
    [...card.querySelectorAll('*')]
      .filter((element) => element.children.length === 0)
      .map((element) => plain(element.textContent)),
  );
}

const chart = (name: RegExp) => screen.getByRole('img', { name });

const rows = (name: RegExp) =>
  within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => plain(cell.textContent)));

const tips = (name: RegExp) =>
  [...chart(name).querySelectorAll('title')].map((title) => plain(title.textContent));

const open = async () => {
  const view = renderRoute({ url: '/admin' });
  await screen.findByRole('heading', { level: 2, name: 'Últimos 12 meses' });
  return view;
};

const WEDDINGS = /Gráfico de barras: casamentos criados e publicados/;
const ACTIVATION = /Gráfico: ativação por mês/;
const REVENUE = /Gráfico: receita por mês/;

describe('a Visão geral do Backoffice (RN04)', () => {
  it('o Admin: o mês, os 7 cartões na ordem da Voz e o título da aba', async () => {
    api();
    const { container } = await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeInTheDocument();
    expect(screen.getByText('Setembro de 2026')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Visão geral · Backoffice do Kore'));
    expect(cards(container)).toEqual([
      ['Casamentos criados no mês', '31', '19 publicados'],
      ['Ativação', '61%', 'Dos casamentos criados no mês, quantos já publicaram', 'em andamento'],
      [
        'Receita do mês',
        'R$ 6.760,60',
        'Publicações R$ 6.412,60',
        'Extensões R$ 348,00',
        'Sem juros do cartão e sem cortesias',
      ],
      ['Cerimonialistas ativos', '14', '3 novos no mês'],
      ['Repasses pedidos', '2', 'R$ 287,08 aguardando pagamento'],
      ['Taxa de resposta média', '72%', 'média dos casamentos publicados'],
      ['Alertas abertos', '3'],
    ]);
    await expectNoA11yViolations({ container });
  });

  it('o suporte: sem a Receita, sem os Repasses pedidos e sem o gráfico de receita', async () => {
    api({ role: 'support' });
    const { container } = await open();
    expect(cards(container).map((card) => card[0])).toEqual([
      'Casamentos criados no mês',
      'Ativação',
      'Cerimonialistas ativos',
      'Taxa de resposta média',
      'Alertas abertos',
    ]);
    expect(screen.getAllByRole('img', { name: /^Gráfico/ })).toHaveLength(2);
    expect(screen.queryByText(/Receita|R\$/)).not.toBeInTheDocument();
  });

  it('o gráfico de casamentos: o subtítulo do mês, a legenda, a dica e a tabela', async () => {
    api();
    await open();
    expect(
      chart(
        /^Gráfico de barras: casamentos criados e publicados por mês, de outubro de 2025 a setembro de 2026$/,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Em setembro, 31 casamentos criados e 19 publicados.')).toBeVisible();
    expect(tips(WEDDINGS)).toContain('setembro: 31 criados, 19 publicados');
    expect(tips(WEDDINGS)).toContain('outubro de 2025: 26 criados, 14 publicados');
    expect(tips(WEDDINGS)).toContain('janeiro: 0 criados, 0 publicados');
    const table = rows(WEDDINGS);
    expect(table).toHaveLength(13);
    expect(table[0]).toEqual(['Mês', 'Criados', 'Publicados']);
    expect(table[1]).toEqual(['outubro de 2025', '26', '14']);
    expect(table[12]).toEqual(['setembro', '31', '19']);
    // 2 barras por mês, menos o mês sem nada; os 12 meses no eixo.
    expect(chart(WEDDINGS).querySelectorAll('.kore-admin-chart__bar')).toHaveLength(22);
    const axis = [...chart(WEDDINGS).querySelectorAll('text')].map((text) => text.textContent);
    expect(axis).toEqual([
      'out.',
      'nov.',
      'dez.',
      'jan.',
      'fev.',
      'mar.',
      'abr.',
      'mai.',
      'jun.',
      'jul.',
      'ago.',
      'set.',
    ]);
  });

  it('a ativação de cada mês é a dos criados nele, de 0 a 100%, e a receita em reais', async () => {
    api();
    await open();
    expect(
      screen.getByText('Em setembro, a ativação está em 61%, ainda em andamento.'),
    ).toBeInTheDocument();
    // A mesma frase no cartão e no gráfico.
    expect(
      screen.getAllByText('Dos casamentos criados no mês, quantos já publicaram'),
    ).toHaveLength(2);
    expect(tips(ACTIVATION)).toContain('setembro: 61% · em andamento');
    expect(tips(ACTIVATION)).toContain('janeiro: —');
    // 16 dos 26 criados em outubro já publicaram (publicados no mês, 14, daria 54%).
    expect(rows(ACTIVATION)[1]).toEqual(['outubro de 2025', '62%']);
    // A barra é a fração de 100%: 19 de 31 dá 61,3% dos 136 px.
    const bars = chart(ACTIVATION).querySelectorAll('.kore-admin-chart__bar');
    expect(Number(bars[bars.length - 1]?.getAttribute('height'))).toBeCloseTo(136 * 0.613, 1);

    expect(plain(screen.getByText(/Em setembro, a receita/).textContent)).toBe(
      'Em setembro, a receita foi de R$ 6.760,60.',
    );
    expect(
      screen.getByText('Publicações e extensões, sem juros do cartão e sem cortesias'),
    ).toBeInTheDocument();
    expect(tips(REVENUE)).toContain('setembro: R$ 6.760,60');
    expect(rows(REVENUE)[0]).toEqual(['Mês', 'Receita']);
  });

  it('a Ativação marca "em andamento" o mês corrente e o anterior (374(1))', async () => {
    api();
    await open();
    // No cartão (decisão 387) e na legenda do gráfico.
    expect(screen.getAllByText('em andamento')).toHaveLength(2);
    expect(tips(ACTIVATION).filter((tip) => tip?.includes('em andamento'))).toEqual([
      'agosto: 52% · em andamento',
      'setembro: 61% · em andamento',
    ]);
    expect(tips(ACTIVATION)).toContain('julho: 62%');
    expect(rows(ACTIVATION).slice(-3)).toEqual([
      ['julho', '62%'],
      ['agosto', '52% (em andamento)'],
      ['setembro', '61% (em andamento)'],
    ]);
    const bars = [...chart(ACTIVATION).querySelectorAll('.kore-admin-chart__bar')];
    const marked = bars.map((bar) => bar.classList.contains('kore-admin-chart__bar--progress'));
    expect(marked).toEqual([...Array<boolean>(bars.length - 2).fill(false), true, true]);
    // Só a Ativação tem a marca.
    for (const name of [WEDDINGS, REVENUE]) {
      expect(chart(name).querySelector('.kore-admin-chart__bar--progress')).toBeNull();
      expect(tips(name).join()).not.toContain('em andamento');
    }
  });

  it('em janeiro, o mês anterior em andamento é o dezembro do ano passado', async () => {
    const shifted = (points: AdminOverviewResponse['charts']['created']) => {
      const months = [
        '2026-02',
        '2026-03',
        '2026-04',
        '2026-05',
        '2026-06',
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
        '2026-12',
        '2027-01',
      ];
      return points.map((point, index) => ({ ...point, month: months[index] ?? '' }));
    };
    const { created, published, activated } = adminOverview.charts;
    api({
      overview: () =>
        Response.json({
          ...adminOverview,
          month: '2027-01',
          charts: {
            created: shifted(created),
            published: shifted(published),
            activated: shifted(activated),
          },
        }),
    });
    await open();
    expect(
      tips(ACTIVATION)
        .filter((tip) => tip?.includes('em andamento'))
        .map((tip) => tip?.split(':')[0]),
    ).toEqual(['dezembro de 2026', 'janeiro']);
  });

  it('sem dado: o vazio em cada gráfico, o "—" e o singular', async () => {
    const zeros = adminOverview.charts.created.map(({ month }) => ({ month, value: 0 }));
    const empty: AdminOverviewResponse = {
      ...adminOverview,
      weddingsCreated: 0,
      weddingsPublished: 0,
      activationPercent: null,
      rsvpAveragePercent: null,
      plannersNew: 1,
      charts: { created: zeros, published: zeros, activated: zeros, revenueCents: zeros },
    };
    api({ overview: () => Response.json(empty) });
    const { container } = await open();
    expect(screen.getAllByText('Ainda não há dados para mostrar.')).toHaveLength(3);
    expect(screen.queryByRole('img', { name: /^Gráfico/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Em setembro/)).not.toBeInTheDocument();
    expect(cards(container)).toEqual(
      expect.arrayContaining([
        ['Casamentos criados no mês', '0', '0 publicados'],
        ['Ativação', '—', 'Dos casamentos criados no mês, quantos já publicaram', 'em andamento'],
        ['Taxa de resposta média', '—', 'média dos casamentos publicados'],
        ['Cerimonialistas ativos', '14', '1 novo no mês'],
      ]),
    );
    await expectNoA11yViolations({ container });
  });

  it('os milhares com o ponto no cartão, na frase e na dica', async () => {
    const big = adminOverview.charts.created.map(({ month }) => ({ month, value: 4985 }));
    api({
      overview: () =>
        Response.json({
          ...adminOverview,
          weddingsCreated: 4985,
          weddingsPublished: 1561,
          plannersNew: 1758,
          charts: { ...adminOverview.charts, created: big },
        }),
    });
    const { container } = await open();
    expect(cards(container)).toEqual(
      expect.arrayContaining([
        ['Casamentos criados no mês', '4.985', '1.561 publicados'],
        ['Cerimonialistas ativos', '14', '1.758 novos no mês'],
      ]),
    );
    expect(
      screen.getByText('Em setembro, 4.985 casamentos criados e 1.561 publicados.'),
    ).toBeInTheDocument();
    expect(tips(WEDDINGS)).toContain('setembro: 4.985 criados, 19 publicados');
  });

  it.each([
    [9_999_999, false],
    [10_000_000, true],
  ])(
    'a receita de %i centavos usa o número menor onde o cartão é estreito: %s',
    async (cents, long) => {
      api({
        overview: () =>
          Response.json({
            ...adminOverview,
            revenue: { publicationsCents: cents, extensionsCents: 0 },
          }),
      });
      await open();
      const card = screen.getByText('Receita do mês').closest('.kore-stat-card');
      expect(card?.classList.contains('kore-admin-overview__long-value')).toBe(long);
    },
  );

  it('o mês sem casamento criado: a ativação sem a frase, com os meses anteriores no gráfico', async () => {
    api({
      overview: () =>
        Response.json({
          ...adminOverview,
          weddingsCreated: 1,
          weddingsPublished: 1,
          activationPercent: null,
        }),
    });
    await open();
    expect(screen.getByText('Em setembro, 1 casamento criado e 1 publicado.')).toBeInTheDocument();
    expect(screen.queryByText(/a ativação está em/)).not.toBeInTheDocument();
    expect(chart(ACTIVATION)).toBeInTheDocument();
  });

  it('carregando, dentro da moldura; a falha mostra o aviso, e Tentar de novo carrega', async () => {
    const user = userEvent.setup();
    let release: (response: Response) => void = () => {};
    let reads = 0;
    api({
      overview: () => {
        reads += 1;
        if (reads > 1) return Response.json(adminOverview);
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      },
    });
    renderRoute({ url: '/admin' });
    expect(await screen.findByText('Carregando o gráfico')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Menu principal' })).toBeInTheDocument();
    release(unavailable());
    await user.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Últimos 12 meses' }),
    ).toBeInTheDocument();
  });

  it('a releitura que falha mantém os números e avisa no Toast', async () => {
    let reads = 0;
    api({
      overview: () => {
        reads += 1;
        return reads === 1 ? Response.json(adminOverview) : unavailable();
      },
    });
    await open();
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() =>
      expect(
        screen.getAllByText('Não foi possível continuar. Confira sua conexão e tente de novo.')
          .length,
      ).toBeGreaterThan(0),
    );
    expect(screen.getByText('Casamentos criados no mês')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });
});
