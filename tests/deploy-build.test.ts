// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { assembleSite, buildRoutes, hideFromSearch } from '../scripts/deploy/build.mjs';

function folder(files: Record<string, string>) {
  const path = mkdtempSync(join(tmpdir(), 'kore-deploy-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(path, name)), { recursive: true });
    writeFileSync(join(path, name), content);
  }
  return path;
}

it('decisão 384: a raiz é do Institucional e o HTML do site do casal vai em /_site', () => {
  const out = folder({});
  assembleSite({
    institutional: folder({ 'index.html': 'inst', _headers: 'h-inst', 'kore.svg': 'x' }),
    couple: folder({
      'index.html': 'casal',
      _headers: 'h-casal',
      'kore.svg': 'x',
      'assets/a.js': '1',
    }),
    out,
  });
  const read = (name: string) => readFileSync(join(out, name), 'utf8');
  expect(read('index.html')).toBe('inst');
  expect(read('_site.html')).toBe('casal');
  expect(read('_headers')).toBe('h-inst');
  expect(read('assets/a.js')).toBe('1');
});

it('arquivo de mesmo nome e conteúdo diferente para o build', () => {
  expect(() =>
    assembleSite({
      institutional: folder({ 'assets/a.js': '1' }),
      couple: folder({ 'index.html': 'casal', 'assets/a.js': '2' }),
      out: folder({}),
    }),
  ).toThrow('assets/a.js diferente');
});

it('as páginas e os arquivos não passam pelo worker; o endereço do casal passa', () => {
  const { exclude } = buildRoutes({
    files: [
      'index.html',
      'precos.html',
      '404.html',
      'robots.txt',
      '_headers',
      '_site.html',
      '_worker.js',
    ],
  });
  expect(exclude).toEqual(['/', '/assets/*', '/precos', '/precos/', '/robots.txt']);
});

it('decisão 523: o noindex da homologação entra no bloco /* e não tira os outros cabeçalhos', () => {
  const headers = hideFromSearch({ headers: readFileSync('public/_headers', 'utf8') });
  expect(headers).toMatch(
    /^\/\*\n {2}X-Robots-Tag: noindex, nofollow\n {2}Referrer-Policy: no-referrer$/m,
  );
  expect(() => hideFromSearch({ headers: '/assets/*\n  A: 1\n' })).toThrow('bloco /*');
});
