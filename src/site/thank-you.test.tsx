import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '../../tests/a11y';
import { apiError, mockApi } from '../../tests/render-route';
import type { PublicSiteResponse } from '../shared/api/generated/model';
import { SiteApp } from './site-app';

vi.mock('./fonts', () => ({ loadSiteFonts: vi.fn(async () => undefined) }));

const DEFAULT_TEXT =
  'Foi muito especial ter você por perto neste momento. Cada abraço, cada mensagem e cada presença vão ficar na nossa memória.';

const site = (overrides: Record<string, unknown> = {}) =>
  ({
    slug: 'ana-e-marcos',
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    phase: 'after',
    inEventWindow: false,
    thankYouMessage: null,
    city: 'Campinas',
    state: 'SP',
    timezone: 'America/Sao_Paulo',
    cover: null,
    contact: null,
    viewer: { kind: 'visitor', party: null, preview: null },
    appearance: {
      fontPairKey: 'classico',
      primaryColor: '#2F4B6E',
      primaryForeground: '#FFFFFF',
      accentColor: '#C9A66B',
      backgroundMode: 'light',
    },
    sections: [
      { type: 'countdown', content: {} },
      { type: 'story', title: 'Nossa história', content: { text: 'Oi.', images: [] } },
    ],
    ...overrides,
  }) as unknown as PublicSiteResponse;

function open(overrides: Record<string, unknown> = {}) {
  mockApi(({ path }) =>
    path === '/v1/sites/ana-e-marcos'
      ? Response.json(site(overrides))
      : apiError({ status: 404, body: { error: 'X' } }),
  );
  return render(<SiteApp pathname="/ana-e-marcos" />);
}

const thanks = () => screen.findByRole('region', { name: 'Que bom ter você com a gente' });

afterEach(() => {
  vi.useRealTimers();
  document.documentElement.removeAttribute('data-site-fonts');
  document.documentElement.removeAttribute('data-site-background');
  document.documentElement.removeAttribute('style');
});

describe('Site do casal › depois da festa (Agradecimento RN01 a RN07 e RN10)', () => {
  it('sem texto do casal: o bloco logo abaixo do topo, com o texto do Kore e os nomes (RN01, RN02)', async () => {
    const { container } = open();
    const block = await thanks();
    expect(within(block).getByText(DEFAULT_TEXT)).toBeInTheDocument();
    expect(within(block).getByText('Ana & Marcos')).toBeInTheDocument();
    const hero = screen.getByRole('heading', { level: 1, name: 'Ana & Marcos' }).closest('section');
    expect(hero?.nextElementSibling).toBe(block);
    // O topo mantém os nomes e a data, e o resto do site fica (RN04).
    expect(screen.getByText('sábado, 14 de novembro de 2026 · Campinas (SP)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Nossa história' })).toBeInTheDocument();
    await expectNoA11yViolations({ container });
  });

  it.each([
    ['no dia, com o aparelho atrasado', '2026-11-14T15:00:00Z'],
    ['antes, com o aparelho muito atrasado', '2026-01-01T15:00:00Z'],
  ])('nada diz "Vamos nos casar", "É hoje" nem conta os dias: %s (RN03, RN04)', async (_, now) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(now));
    open();
    await thanks();
    expect(screen.queryByText(/Vamos nos casar|É hoje|Faltam|Falta 1/)).not.toBeInTheDocument();
  });

  it('antes das 12h do dia seguinte vale o servidor, mesmo com o aparelho adiantado (RN03)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-01T15:00:00Z'));
    open({ phase: 'before', inEventWindow: true });
    expect(await screen.findByText('Vamos nos casar')).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Que bom ter você com a gente' }),
    ).not.toBeInTheDocument();
  });

  it('o texto do casal substitui o do Kore, com as quebras de linha (RN07)', async () => {
    open({ thankYouMessage: 'Obrigada por vir.\nFoi lindo.\n\nAté breve.' });
    const block = await thanks();
    expect(within(block).queryByText(DEFAULT_TEXT)).not.toBeInTheDocument();
    const paragraphs = [...block.querySelectorAll('.kore-site-text')].map((p) => p.textContent);
    expect(paragraphs).toEqual(['Obrigada por vir.\nFoi lindo.', 'Até breve.']);
  });

  it('HTML e endereço saem como texto, sem virar marcação nem link (RN07)', async () => {
    open({ thankYouMessage: '<img src=x onerror=alert(1)> https://exemplo.com' });
    const block = await thanks();
    expect(
      within(block).getByText('<img src=x onerror=alert(1)> https://exemplo.com'),
    ).toBeInTheDocument();
    expect(block.querySelector('img, a')).toBeNull();
  });

  it('sem data, a fase é "before" e o agradecimento não aparece (RN10)', async () => {
    open({ eventDate: null, phase: 'before' });
    await screen.findByRole('heading', { level: 1, name: 'Ana & Marcos' });
    expect(
      screen.queryByRole('region', { name: 'Que bom ter você com a gente' }),
    ).not.toBeInTheDocument();
  });

  it.each(['light', 'cream', 'dark'])('é acessível no fundo %s', async (backgroundMode) => {
    const { container } = open({
      appearance: { ...site().appearance, backgroundMode },
    });
    await thanks();
    await expectNoA11yViolations({ container });
  });
});
