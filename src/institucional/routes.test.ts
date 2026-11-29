import { describe, expect, it } from 'vitest';
import { institutionalPaths, pageMeta, parseInstitutionalRoute, PRERENDER_ROUTES } from './routes';

describe('rotas do Site Institucional (decisão 372)', () => {
  it('resolve cada página conhecida, normaliza barra final e devolve notFound para desconhecidas ou maiúsculas', () => {
    expect(parseInstitutionalRoute({ pathname: '/' })).toBe('home');
    expect(parseInstitutionalRoute({ pathname: '/como-funciona/' })).toBe('howItWorks');
    expect(parseInstitutionalRoute({ pathname: '/precos' })).toBe('pricing');
    expect(parseInstitutionalRoute({ pathname: '/comparar/' })).toBe('compare');
    expect(parseInstitutionalRoute({ pathname: '/cerimonialistas' })).toBe('planners');
    expect(parseInstitutionalRoute({ pathname: '/faq/' })).toBe('faq');
    expect(parseInstitutionalRoute({ pathname: '/PRECOS' })).toBe('notFound');
    expect(parseInstitutionalRoute({ pathname: '/Como-Funciona' })).toBe('notFound');
    expect(parseInstitutionalRoute({ pathname: '/desconhecido' })).toBe('notFound');
    expect(parseInstitutionalRoute({ pathname: '/como-funciona/extra' })).toBe('notFound');
    expect(parseInstitutionalRoute({ pathname: '/404' })).toBe('notFound');
  });

  it('devolve título, descrição e canonical para cada rota e os metadados da Pena para 404', () => {
    for (const [kind, path] of Object.entries(institutionalPaths)) {
      const meta = pageMeta({ route: kind as keyof typeof institutionalPaths });
      expect(meta.title).toContain('Kore');
      expect(meta.description.length).toBeGreaterThan(10);
      expect(meta.canonicalPath).toBe(path);
    }

    const notFoundMeta = pageMeta({ route: 'notFound' });
    expect(notFoundMeta.title).toBe('Página não encontrada · Kore');
    expect(notFoundMeta.description).toBe(
      'O endereço pode estar incompleto ou com um erro de digitação. Se procuram o site de um casal, peçam o link ao casal.',
    );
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
