import { beforeAll, describe, expect, it, vi } from 'vitest';

const assets = vi.fn(async (request: Request) => {
  const { pathname } = new URL(request.url);
  return pathname === '/_site'
    ? new Response('<title>Kore</title>casal')
    : new Response('404 do Institucional', { status: 404 });
});

describe('worker de kore.com.br (decisão 384)', () => {
  let worker: typeof import('../../../site/worker').default;
  beforeAll(async () => {
    vi.stubGlobal('KORE_EDGE', {
      APP_URL: 'https://app.test',
      API_URL: 'https://api.test',
      IMAGES_ORIGIN: 'https://cdn.test',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 })),
    );
    worker = (await import('../../../site/worker')).default;
  });
  const open = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://kore.test${path}`, init), { ASSETS: { fetch: assets } });

  it.each(['/ana-e-leo', '/ana-e-leo/', '/ana-e-leo/confirmar-presenca', '/ana-e-leo/grupo/tok'])(
    'Site público RN01 a RN03: %s abre o site do casal, com noindex e a CSP do ambiente',
    async (path) => {
      const response = await open(path);
      expect(await response.text()).toContain('casal');
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
      const csp = response.headers.get('Content-Security-Policy');
      expect(csp).toContain("connect-src 'self' https://api.test");
      expect(csp).toContain("img-src 'self' https://cdn.test");
    },
  );

  it('Cadastro RN08: /i/{código} vai ao cadastro do app do ambiente', async () => {
    const response = await open('/i/juliana');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://app.test/cadastro?indicacao=juliana');
  });

  it.each(['/favicon.ico', '/wp-login.php', '/a/b', '/a/grupo/t/x', '/a/grupo'])(
    '%s recebe a página 404',
    async (path) => {
      expect((await open(path)).status).toBe(404);
    },
  );

  it('POST não abre página', async () => {
    expect((await open('/ana-e-leo', { method: 'POST' })).status).toBe(404);
  });
});
