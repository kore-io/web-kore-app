import { describe, expect, it } from 'vitest';
import { coupleSignUpHref, plannerSignUpHref, signInHref, startSiteHref } from './links';

describe('links externos do Site Institucional (decisão 376(4))', () => {
  it('monta os endereços do app sem barra duplicada', () => {
    const env = { VITE_APP_URL: 'http://localhost:5173/' };
    expect(signInHref(env)).toBe('http://localhost:5173/entrar');
    expect(coupleSignUpHref(env)).toBe('http://localhost:5173/cadastro');
    expect(plannerSignUpHref(env)).toBe('http://localhost:5173/cerimonialista/cadastro');
  });

  it('com o Simule desligado, leva ao cadastro do casal no app', () => {
    expect(
      startSiteHref({
        VITE_SIMULATOR_ENABLED: 'false',
        VITE_APP_URL: 'https://app.kore.com.br',
        VITE_SITE_URL: 'http://localhost:5174',
      }),
    ).toBe('https://app.kore.com.br/cadastro');
  });

  it('com o Simule ligado, leva a /simule na origem do site (ou relativa em produção)', () => {
    expect(
      startSiteHref({
        VITE_SIMULATOR_ENABLED: 'true',
        VITE_SITE_URL: 'http://localhost:5174/',
      }),
    ).toBe('http://localhost:5174/simule');

    expect(
      startSiteHref({
        VITE_SIMULATOR_ENABLED: 'true',
      }),
    ).toBe('/simule');
  });
});
