// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderInstitutionalPage } from './entry-server';
import { applyPrerenderHtml } from './prerender-html';

const BASE_TEMPLATE =
  '<!doctype html><html lang="pt-BR"><head><title>Kore</title></head><body><div id="root"></div></body></html>';

describe('pré-renderização e cabeçalhos do Site Institucional (decisão 372)', () => {
  it('injeta conteúdo, título, descrição, canonical e Open Graph escapando HTML', () => {
    const output = applyPrerenderHtml({
      template: BASE_TEMPLATE,
      appHtml: '<main><h1>Olá</h1></main>',
      meta: {
        title: 'Kore & "Teste"',
        description: 'Descrição <segura>',
        canonicalPath: '/precos',
      },
      origin: 'https://kore.com.br',
    });

    expect(output).toContain('<title>Kore &amp; &quot;Teste&quot;</title>');
    expect(output).toContain('<meta name="description" content="Descrição &lt;segura&gt;" />');
    expect(output).toContain('<link rel="canonical" href="https://kore.com.br/precos" />');
    expect(output).toContain('<meta property="og:url" content="https://kore.com.br/precos" />');
    expect(output).toContain(
      '<meta property="og:image" content="https://kore.com.br/og-kore.jpg" />',
    );
    expect(output).toContain('<div id="root"><main><h1>Olá</h1></main></div>');
  });

  it('falha quando o template não tem #root ou <title>', () => {
    expect(() =>
      applyPrerenderHtml({
        template: '<html><head><title>Kore</title></head><body></body></html>',
        appHtml: '',
        meta: { title: 'Kore', description: 'Desc', canonicalPath: '/' },
      }),
    ).toThrow(/id="root"/);

    expect(() =>
      applyPrerenderHtml({
        template: '<html><head></head><body><div id="root"></div></body></html>',
        appHtml: '',
        meta: { title: 'Kore', description: 'Desc', canonicalPath: '/' },
      }),
    ).toThrow(/<title>/);
  });

  it('pré-renderiza o Início com h1, textos aprovados e metadados indexáveis', () => {
    const html = renderInstitutionalPage({ template: BASE_TEMPLATE, pathname: '/' });

    expect(html).toContain('<title>Kore · Site de casamento e lista de convidados</title>');
    expect(html).toContain('Seu casamento, organizado. Seus presentes, inteiros.');
    expect(html).toContain('Quanto custa cada opção?');
    expect(html).toContain('Calcular o valor de vocês');
    expect(html).toContain('<link rel="canonical" href="https://kore.com.br/" />');
    expect(html).not.toContain('noindex');
  });

  it('mantém _headers e index.html indexáveis, com Referrer-Policy e CSP', () => {
    const rawHeaders = readFileSync(resolve('institucional/public/_headers'), 'utf8');
    const activeHeaders = rawHeaders
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    const indexHtml = readFileSync(resolve('institucional/index.html'), 'utf8');

    expect(activeHeaders).toContain('Referrer-Policy: no-referrer');
    expect(activeHeaders).toContain('X-Content-Type-Options: nosniff');
    expect(activeHeaders).toContain("Content-Security-Policy: default-src 'self'");
    expect(activeHeaders).not.toContain('noindex');
    expect(indexHtml).toContain('<meta name="referrer" content="no-referrer" />');
    expect(indexHtml).not.toContain('noindex');
  });
});
