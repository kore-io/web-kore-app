import { KORE_ORIGIN } from './links';

/** Só `production` libera indexação e `canonical` (decisão 384(2)). */
export function isProductionBuild({ env }: { env: Record<string, string | undefined> }): boolean {
  const mode = (env.VITE_APP_ENV ?? env.APP_ENV ?? '').trim().toLowerCase();
  return mode === 'production';
}

/** Extrai só a origem (`esquema://host[:porta]`); valor inválido fica fora da CSP. */
function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const { origin } = new URL(value.trim());
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy do Site Institucional (decisão 384(2)(4)):
 * - sem `unsafe-inline` em `script-src` nem em `style-src` (o drawer não injeta `<style>`);
 * - `style-src-attr 'unsafe-inline'` libera só o atributo inline `width` do `Progress` do DS;
 * - `connect-src` inclui a origem da API do ambiente (`VITE_API_URL`) para o `GET /v1/pricing`.
 */
export function institutionalCsp({ apiUrl }: { apiUrl?: string | undefined } = {}): string {
  const apiOrigin = originOf(apiUrl);
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'"]],
    ['style-src', ["'self'"]],
    ['style-src-attr', ["'unsafe-inline'"]],
    ['img-src', ["'self'"]],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'", ...(apiOrigin ? [apiOrigin] : [])]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'none'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];
  return directives.map(([name, values]) => `${name} ${values.join(' ')}`).join('; ');
}

/** Conteúdo do `dist-institucional/_headers` por ambiente (decisão 384(2)(4)). */
export function buildHeadersFile({
  apiUrl,
  production,
}: {
  apiUrl?: string | undefined;
  production: boolean;
}): string {
  const headerLines = [
    ...(production ? [] : ['  X-Robots-Tag: noindex, nofollow']),
    '  Referrer-Policy: no-referrer',
    '  X-Content-Type-Options: nosniff',
    `  Content-Security-Policy: ${institutionalCsp({ apiUrl })}`,
  ];
  return ['/*', ...headerLines, ''].join('\n');
}

/** Conteúdo do `dist-institucional/robots.txt` por ambiente (decisão 384(2)). */
export function buildRobotsTxt({
  production,
  origin = KORE_ORIGIN,
}: {
  production: boolean;
  origin?: string;
}): string {
  if (!production) {
    return ['User-agent: *', 'Disallow: /', ''].join('\n');
  }
  const cleanOrigin = origin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /i/',
    '',
    `Sitemap: ${cleanOrigin}/sitemap.xml`,
    '',
  ].join('\n');
}

/** Conteúdo do `dist-institucional/sitemap.xml` a partir das rotas pré-renderizadas. */
export function buildSitemapXml({
  routes,
  origin = KORE_ORIGIN,
}: {
  routes: readonly string[];
  origin?: string;
}): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const urls = routes
    .map((route) => `  <url>\n    <loc>${cleanOrigin}${route}</loc>\n  </url>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n');
}
