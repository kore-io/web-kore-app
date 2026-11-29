import { describe, expect, it } from 'vitest';
import { institutionalPaths, pageMeta, parseInstitutionalRoute, PRERENDER_ROUTES } from './routes';

describe('rotas do Site Institucional (decisão 372)', () => {
  it('resolve cada página conhecida e normaliza barra final e maiúsculas', () => {
    expect(parseInstitutionalRoute({ pathname: '/' })).toBe('home');
    expect(parseInstitutionalRoute({ pathname: '/como-funciona/' })).toBe('howItWorks');
    expect(parseInstitutionalRoute({ pathname: '/PRECOS' })).toBe('pricing');
    expect(parseInstitutionalRoute({ pathname: '/comparar/' })).toBe('compare');
    expect(parseInstitutionalRoute({ pathname: '/cerimonialistas' })).toBe('planners');
    expect(parseInstitutionalRoute({ pathname: '/faq/' })).toBe('faq');
    expect(parseInstitutionalRoute({ pathname: '/desconhecido' })).toBe('home');
  });

  it('devolve título, descrição e canonical para cada rota', () => {
    for (const [kind, path] of Object.entries(institutionalPaths)) {
      const meta = pageMeta({ route: kind as keyof typeof institutionalPaths });
      expect(meta.title).toContain('Kore');
      expect(meta.description.length).toBeGreaterThan(10);
      expect(meta.canonicalPath).toBe(path);
    }
  });

  it('pré-renderiza todas as 6 rotas do Institucional na lista completa', () => {
    expect(PRERENDER_ROUTES).toEqual([
      '/',
      '/como-funciona',
      '/precos',
      '/comparar',
      '/cerimonialistas',
      '/faq',
    ]);
  });
});
