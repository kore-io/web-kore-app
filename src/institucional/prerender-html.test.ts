// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildHeadersFile,
  buildRobotsTxt,
  buildSitemapXml,
  institutionalCsp,
  isProductionBuild,
} from './build-artifacts';
import { renderInstitutionalPage } from './entry-server';
import { applyPrerenderHtml } from './prerender-html';

const BASE_TEMPLATE =
  '<!doctype html><html lang="pt-BR"><head><title>Kore</title></head><body><div id="root"></div></body></html>';

describe('pré-renderização e artefatos por ambiente do Site Institucional (decisões 372 e 384)', () => {
  it('em production: injeta canonical, og:url e Open Graph sem noindex, escapando HTML', () => {
    const output = applyPrerenderHtml({
      template: BASE_TEMPLATE,
      appHtml: '<main><h1>Olá</h1></main>',
      meta: {
        title: 'Kore & "Teste"',
        description: 'Descrição <segura>',
        canonicalPath: '/precos',
      },
      origin: 'https://kore.com.br',
      indexable: true,
    });

    expect(output).toContain('<title>Kore &amp; &quot;Teste&quot;</title>');
    expect(output).toContain('<meta name="description" content="Descrição &lt;segura&gt;" />');
    expect(output).toContain('<link rel="canonical" href="https://kore.com.br/precos" />');
    expect(output).toContain('<meta property="og:url" content="https://kore.com.br/precos" />');
    expect(output).toContain(
      '<meta property="og:image" content="https://kore.com.br/og-kore.jpg" />',
    );
    expect(output).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(output).not.toContain('noindex');
    expect(output).toContain('<div id="root"><main><h1>Olá</h1></main></div>');
  });

  it('fora de production: injeta noindex e omite canonical e og:url (384(2))', () => {
    const html = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/',
      indexable: false,
    });

    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('property="og:url"');
    expect(html).toContain('Seu casamento, organizado. Seus presentes, inteiros.');
  });

  it('pré-renderiza o Início em production com h1, textos aprovados e canonical', () => {
    const html = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/',
      indexable: true,
    });

    expect(html).toContain('<title>Kore · Site de casamento e lista de convidados</title>');
    expect(html).toContain('Seu casamento, organizado. Seus presentes, inteiros.');
    expect(html).toContain('Quanto custa cada opção?');
    expect(html).toContain('Calcular o valor de vocês');
    expect(html).toContain('<link rel="canonical" href="https://kore.com.br/" />');
    expect(html).not.toContain('noindex');
  });

  it('pré-renderiza Como funciona e FAQ com conteúdo completo, SEO da Pena e canonical', () => {
    const howItWorksHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/como-funciona',
      indexable: true,
    });

    expect(howItWorksHtml).toContain('<title>Como funciona · Kore</title>');
    expect(howItWorksHtml).toContain(
      '<link rel="canonical" href="https://kore.com.br/como-funciona" />',
    );
    expect(howItWorksHtml).toContain('Montar de graça');
    expect(howItWorksHtml).toContain('Publicar o site');
    expect(howItWorksHtml).toContain('Publiquem quando tudo estiver pronto');
    expect(howItWorksHtml).toContain('12 meses no ar');
    expect(howItWorksHtml).toContain('R$\u00a0435,53');
    expect(howItWorksHtml).toContain('Receber presentes por Pix direto');

    const faqHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/faq',
      indexable: true,
    });

    expect(faqHtml).toContain('<title>Perguntas frequentes · Kore</title>');
    expect(faqHtml).toContain('<link rel="canonical" href="https://kore.com.br/faq" />');
    expect(faqHtml).toContain('Quanto custa?');
    expect(faqHtml).toContain('Como a chave Pix é protegida?');
    expect(faqHtml).toContain('O que acontece depois do casamento?');
    expect(faqHtml).toContain('O que o Kore faz com os dados dos convidados?');
    expect(faqHtml).toContain('mailto:privacidade@kore.com.br');

    const pricingHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/precos',
      indexable: true,
    });

    expect(pricingHtml).toContain('<title>Preços do site de casamento · Kore</title>');
    expect(pricingHtml).toContain('<link rel="canonical" href="https://kore.com.br/precos" />');
    expect(pricingHtml).toContain(
      'Quanto fica: 6 meses R$\u00a0323 · 9 meses R$\u00a0410 · 12 meses R$\u00a0449',
    );
    expect(pricingHtml).toContain('Dia do evento');
    expect(pricingHtml).toContain(
      'Vocês podem desistir em até 7 dias depois de pagar e recebem tudo de volta, inclusive os juros do cartão.',
    );
    expect(pricingHtml).toContain('Quanto custa cada opção?');

    const compareHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/comparar',
      indexable: true,
    });

    expect(compareHtml).toContain('<title>Quanto custa cada opção? · Kore</title>');
    expect(compareHtml).toContain('<link rel="canonical" href="https://kore.com.br/comparar" />');
    expect(compareHtml).toContain(
      'Preencham quanto esperam receber em presentes e a taxa do outro site.',
    );
    expect(compareHtml).toContain('Como calculamos');
    // Sem JavaScript, o comparador avisa que a conta não roda (504(4)), em Preços e em /comparar.
    for (const html of [pricingHtml, compareHtml]) {
      expect(html).toMatch(
        /<noscript><p[^>]*>A conta precisa de JavaScript\. Ativem o JavaScript no navegador para comparar\.<\/p><\/noscript>/,
      );
    }
    expect(faqHtml).not.toContain('<noscript>');

    // Para cerimonialistas: HTML pré-renderizado SEM o número da comissão nem exemplo (374(2)).
    const plannersHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/cerimonialistas',
      indexable: true,
    });

    expect(plannersHtml).toContain('<title>Para cerimonialistas · Kore</title>');
    expect(plannersHtml).toContain(
      '<link rel="canonical" href="https://kore.com.br/cerimonialistas" />',
    );
    expect(plannersHtml).toContain('Todos os seus casamentos num só painel');
    expect(plannersHtml).toContain(
      'Ganhe uma comissão sobre o que o casal pagar pelo site, sem os juros do cartão, e sobre cada extensão.',
    );
    expect(plannersHtml).not.toContain('20%');
    expect(plannersHtml).not.toContain('86,82');
    expect(plannersHtml).not.toContain('30 dias');
    expect(plannersHtml).not.toContain('termo de parceria');
  });

  it('pré-renderiza 404.html sempre com noindex, sem canonical e com o texto exato da Pena (393)', () => {
    // Mesmo passando indexable: true, a página 404 nunca emite canonical/og:url nem libera indexação.
    const notFoundHtml = renderInstitutionalPage({
      template: BASE_TEMPLATE,
      pathname: '/404',
      indexable: true,
    });

    expect(notFoundHtml).toContain('<title>Página não encontrada · Kore</title>');
    expect(notFoundHtml).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(notFoundHtml).not.toContain('rel="canonical"');
    expect(notFoundHtml).not.toContain('property="og:url"');
    expect(notFoundHtml).toContain('Não encontramos esta página');
    expect(notFoundHtml).toContain(
      'O endereço pode estar incompleto ou com um erro de digitação. Se procuram o site de um casal, peçam o link ao casal.',
    );
    expect(notFoundHtml).toContain('Ir para o Início');
    expect(notFoundHtml).toContain('href="/"');
    expect(notFoundHtml).not.toContain('>404<');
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

  it('gera _headers, CSP e robots.txt conforme o ambiente e a URL da API (384(2)(4))', () => {
    expect(isProductionBuild({ env: { VITE_APP_ENV: 'production' } })).toBe(true);
    expect(isProductionBuild({ env: { VITE_APP_ENV: 'homolog' } })).toBe(false);
    expect(isProductionBuild({ env: {} })).toBe(false);

    const homologHeaders = buildHeadersFile({
      apiUrl: 'https://api-homolog.kore.com.br/v1',
      production: false,
    });
    expect(homologHeaders).toContain('X-Robots-Tag: noindex, nofollow');
    expect(homologHeaders).toContain("connect-src 'self' https://api-homolog.kore.com.br");
    expect(homologHeaders).toContain("style-src-attr 'unsafe-inline'");

    // Sugestão 1 do Crivo: style-src é estritamente 'self' (nunca 'unsafe-inline').
    const cspDirectives = institutionalCsp({ apiUrl: 'https://api-homolog.kore.com.br' })
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean);
    expect(cspDirectives).toContain("style-src 'self'");
    expect(cspDirectives.find((part) => part.startsWith('style-src '))).toBe("style-src 'self'");

    const prodHeaders = buildHeadersFile({
      apiUrl: 'https://api.kore.com.br',
      production: true,
    });
    expect(prodHeaders).not.toContain('noindex');
    expect(prodHeaders).toContain("connect-src 'self' https://api.kore.com.br");

    expect(institutionalCsp({ apiUrl: 'não é url' })).toContain("connect-src 'self';");

    expect(buildRobotsTxt({ production: false })).toBe('User-agent: *\nDisallow: /\n');
    expect(buildRobotsTxt({ production: true })).toContain('Allow: /\nDisallow: /i/');
    expect(buildRobotsTxt({ production: true })).toContain(
      'Sitemap: https://kore.com.br/sitemap.xml',
    );

    const sitemap = buildSitemapXml({ routes: ['/', '/precos'] });
    expect(sitemap).toContain('<loc>https://kore.com.br/</loc>');
    expect(sitemap).toContain('<loc>https://kore.com.br/precos</loc>');
  });

  it('mantém index.html com Referrer-Policy e sem noindex fixo, e _routes.json só em /i/*', () => {
    const indexHtml = readFileSync(resolve('institucional/index.html'), 'utf8');
    expect(indexHtml).toContain('<meta name="referrer" content="no-referrer" />');
    expect(indexHtml).not.toContain('noindex');

    const routesJson = JSON.parse(
      readFileSync(resolve('institucional/public/_routes.json'), 'utf8'),
    ) as { version: number; include: string[]; exclude: string[] };
    expect(routesJson).toEqual({
      version: 1,
      include: ['/i', '/i/*'],
      exclude: [],
    });
  });
});
