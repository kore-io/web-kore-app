// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertBuildAppUrl } from './build-env';

describe('trava do build do Site Institucional (decisão 504(5))', () => {
  it('aceita o endereço http ou https do app', () => {
    expect(() =>
      assertBuildAppUrl({ env: { VITE_APP_URL: 'http://localhost:5173' } }),
    ).not.toThrow();
    expect(() =>
      assertBuildAppUrl({ env: { VITE_APP_URL: 'https://app-homolog.kore.com.br/' } }),
    ).not.toThrow();
  });

  it.each([undefined, '', '   ', 'app.kore.com.br', 'javascript:alert(1)'])(
    'recusa VITE_APP_URL %j, com o nome da variável na mensagem',
    (value) => {
      expect(() => assertBuildAppUrl({ env: { VITE_APP_URL: value } })).toThrow(/VITE_APP_URL/);
    },
  );

  it('não aceita só APP_URL, que é da execução da Function e não entra no bundle', () => {
    expect(() => assertBuildAppUrl({ env: { APP_URL: 'https://app.kore.com.br' } })).toThrow(
      /VITE_APP_URL/,
    );
  });
});
