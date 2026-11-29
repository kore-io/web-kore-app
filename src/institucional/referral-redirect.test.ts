// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  onRequestGet as onCodeGet,
  onRequestHead as onCodeHead,
} from '../../institucional/functions/i/[code]';
import {
  onRequestGet as onIndexGet,
  onRequestHead as onIndexHead,
} from '../../institucional/functions/i/index';
import {
  buildReferralRedirectUrl,
  extractRawReferralSegment,
  handleReferralRedirect,
  isReferralPath,
  normalizeReferralCode,
  resolveConfiguredAppOrigin,
  sanitizeAppOrigin,
} from './referral-redirect';

describe('redirect de indicação /i/{código} (Cadastro RN08; decisões 165(1) e 372(4))', () => {
  it('reconhece apenas o prefixo /i e extrai segmento único', () => {
    expect(isReferralPath({ pathname: '/i' })).toBe(true);
    expect(isReferralPath({ pathname: '/i/' })).toBe(true);
    expect(isReferralPath({ pathname: '/i/juliana-prado' })).toBe(true);
    expect(isReferralPath({ pathname: '/I/JULIANA-PRADO/' })).toBe(true);
    expect(isReferralPath({ pathname: '/i/a/b' })).toBe(true);
    expect(isReferralPath({ pathname: '/inicio' })).toBe(false);
    expect(isReferralPath({ pathname: '/precos' })).toBe(false);

    expect(extractRawReferralSegment({ pathname: '/i/juliana-prado' })).toBe('juliana-prado');
    expect(extractRawReferralSegment({ pathname: '/i/JULIANA-PRADO/' })).toBe('JULIANA-PRADO');
    expect(extractRawReferralSegment({ pathname: '/i/' })).toBeNull();
    expect(extractRawReferralSegment({ pathname: '/i/a/b' })).toBeNull();
  });

  it('normaliza códigos válidos para minúsculas e rejeita códigos inválidos ou open-redirect', () => {
    expect(normalizeReferralCode({ rawCode: 'Juliana-Prado-2026' })).toBe('juliana-prado-2026');
    expect(normalizeReferralCode({ rawCode: 'a'.repeat(100) })).toBe('a'.repeat(100));
    expect(normalizeReferralCode({ rawCode: 'a'.repeat(101) })).toBeNull();
    expect(normalizeReferralCode({ rawCode: '' })).toBeNull();
    expect(normalizeReferralCode({ rawCode: null })).toBeNull();
    expect(normalizeReferralCode({ rawCode: 'https%3A%2F%2Fevil.com' })).toBeNull();
    expect(normalizeReferralCode({ rawCode: '..%2F..%2Fadmin' })).toBeNull();
    expect(normalizeReferralCode({ rawCode: 'juliana_prado' })).toBeNull();
    expect(normalizeReferralCode({ rawCode: 'juliana prado' })).toBeNull();
    expect(normalizeReferralCode({ rawCode: '%E0%A4%A' })).toBeNull();
  });

  it('sanitiza APP_URL e recusa esquemas perigosos', () => {
    expect(resolveConfiguredAppOrigin({ appUrl: 'http://localhost:5173/qualquer' })).toBe(
      'http://localhost:5173',
    );
    expect(resolveConfiguredAppOrigin({ appUrl: 'https://app-homolog.kore.com.br/' })).toBe(
      'https://app-homolog.kore.com.br',
    );
    expect(resolveConfiguredAppOrigin({ appUrl: '' })).toBeNull();
    expect(resolveConfiguredAppOrigin({ appUrl: 'javascript:alert(1)' })).toBeNull();
    expect(resolveConfiguredAppOrigin({ appUrl: '//evil.com' })).toBeNull();

    expect(sanitizeAppOrigin({ appUrl: 'http://localhost:5173/qualquer' })).toBe(
      'http://localhost:5173',
    );
    expect(sanitizeAppOrigin({ appUrl: 'https://app.kore.com.br/' })).toBe(
      'https://app.kore.com.br',
    );
    expect(sanitizeAppOrigin({ appUrl: 'javascript:alert(1)' })).toBe('https://app.kore.com.br');
    expect(sanitizeAppOrigin({ appUrl: '//evil.com' })).toBe('https://app.kore.com.br');
    expect(sanitizeAppOrigin({ appUrl: '' })).toBe('https://app.kore.com.br');
  });

  it('monta URL de destino preservando apenas UTMs permitidas e descartando demais parâmetros', () => {
    expect(
      buildReferralRedirectUrl({
        rawCode: 'Juliana-Prado',
        searchParams:
          'utm_source=whatsapp&utm_medium=link&utm_campaign=outubro&next=https://evil.com&indicacao=falso',
        appUrl: 'http://localhost:5173',
      }),
    ).toBe(
      'http://localhost:5173/cadastro?indicacao=juliana-prado&utm_source=whatsapp&utm_medium=link&utm_campaign=outubro',
    );

    expect(
      buildReferralRedirectUrl({
        rawCode: 'https://evil.com',
        searchParams: 'utm_source=instagram',
        appUrl: 'https://app.kore.com.br',
      }),
    ).toBe('https://app.kore.com.br/cadastro?utm_source=instagram');

    // Sugestão 1 do Crivo no I5: corta UTMs acima de 200 caracteres e remove CR/LF.
    const longUtm = `a${'b'.repeat(249)}`;
    const truncated = new URL(
      buildReferralRedirectUrl({
        rawCode: 'juliana-prado',
        searchParams: `utm_source=${longUtm}&utm_campaign=camp%0D%0Aok`,
        appUrl: 'https://app.kore.com.br',
      }),
    );
    expect(truncated.searchParams.get('utm_source')).toBe(longUtm.slice(0, 200));
    expect(truncated.searchParams.get('utm_campaign')).toBe('campok');
  });

  it('responde 302 com Location, no-store, no-referrer e noindex nas Pages Functions', () => {
    const req = new Request(
      'https://kore.com.br/i/JULIANA-PRADO?utm_source=whatsapp&utm_campaign=f3&evil=1',
    );
    const res = onCodeGet({ request: req, env: { APP_URL: 'https://app.kore.com.br' } });

    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toBe(
      'https://app.kore.com.br/cadastro?indicacao=juliana-prado&utm_source=whatsapp&utm_campaign=f3',
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Referrer-Policy')).toBe('no-referrer');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const headRes = onCodeHead({ request: req, env: { VITE_APP_URL: 'http://localhost:5173' } });
    expect(headRes.status).toBe(302);
    expect(headRes.headers.get('Location')).toBe(
      'http://localhost:5173/cadastro?indicacao=juliana-prado&utm_source=whatsapp&utm_campaign=f3',
    );

    // /i/ sem código redireciona limpo para /cadastro sem ?indicacao=
    const emptyReq = new Request('https://kore.com.br/i/');
    const emptyRes = onIndexGet({ request: emptyReq, env: { APP_URL: 'https://app.kore.com.br' } });
    expect(emptyRes.status).toBe(302);
    expect(emptyRes.headers.get('Location')).toBe('https://app.kore.com.br/cadastro');

    const emptyHead = onIndexHead({
      request: emptyReq,
      env: { APP_URL: 'https://app-homolog.kore.com.br' },
    });
    expect(emptyHead.status).toBe(302);
    expect(emptyHead.headers.get('Location')).toBe('https://app-homolog.kore.com.br/cadastro');

    // Decisão 392(1): sem APP_URL (ou com APP_URL inválida), responde 503 e registra erro.
    const onError = vi.fn();
    const missingEnvRes = handleReferralRedirect({
      request: new Request('https://homolog.kore.com.br/i/juliana-prado'),
      env: {},
      onError,
    });
    expect(missingEnvRes.status).toBe(503);
    expect(missingEnvRes.headers.get('Location')).toBeNull();
    expect(missingEnvRes.headers.get('Cache-Control')).toBe('no-store');
    expect(missingEnvRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    expect(onError).toHaveBeenCalledTimes(1);

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const invalidEnvRes = onCodeGet({
        request: new Request('https://homolog.kore.com.br/i/juliana-prado'),
        env: { APP_URL: 'javascript:alert(1)' },
      });
      expect(invalidEnvRes.status).toBe(503);
      expect(invalidEnvRes.headers.get('Location')).toBeNull();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }

    // Tentativa de open-redirect com barras duplas redireciona limpo para /cadastro
    const attackRes = handleReferralRedirect({
      request: new Request('https://kore.com.br/i//evil.com'),
      env: { APP_URL: 'https://app.kore.com.br' },
    });
    expect(attackRes.status).toBe(302);
    expect(attackRes.headers.get('Location')).toBe('https://app.kore.com.br/cadastro');
  });
});
