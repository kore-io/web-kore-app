import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

const require = createRequire(import.meta.url);
const AXE_MIN_PATH = require.resolve('axe-core/axe.min.js');

const PRERENDER_PAGES = [
  {
    path: '/',
    title: 'Kore · Site de casamento e lista de convidados',
    h1: 'Seu casamento, organizado. Seus presentes, inteiros.',
  },
  {
    path: '/como-funciona',
    title: 'Como funciona · Kore',
    h1: 'Como funciona',
  },
  {
    path: '/precos',
    title: 'Preços do site de casamento · Kore',
    h1: 'Preços',
  },
  {
    path: '/comparar',
    title: 'Quanto custa cada opção? · Kore',
    h1: 'Quanto custa cada opção?',
  },
  {
    path: '/cerimonialistas',
    title: 'Para cerimonialistas · Kore',
    h1: 'Todos os seus casamentos num só painel',
  },
  {
    path: '/faq',
    title: 'Perguntas frequentes · Kore',
    h1: 'Perguntas frequentes',
  },
] as const;

async function expectNoAxeViolations({ page }: { page: Page }) {
  await page.addScriptTag({ path: AXE_MIN_PATH });
  const results = await page.evaluate(async () => {
    const axeGlobal = (
      window as unknown as {
        axe: {
          run: (
            context: Document,
            options: { runOnly: { type: string; values: string[] } },
          ) => Promise<{ violations: Array<{ id: string; impact?: string; help: string }> }>;
        };
      }
    ).axe;
    return axeGlobal.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
  });

  expect(results.violations).toEqual([]);
}

test.describe('Site Institucional do Kore (card 76)', () => {
  test('1. pré-render e SEO: HTML cru das 6 rotas responde 200 direto com h1, title, description e sem link interno 404', async ({
    request,
  }) => {
    for (const entry of PRERENDER_PAGES) {
      const response = await request.get(entry.path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      const html = await response.text();
      expect(html).toContain(`<title>${entry.title}</title>`);
      expect(html).toContain(entry.h1);
      expect(html).toContain('<meta name="description"');
      expect(html).toContain('<meta name="referrer" content="no-referrer" />');

      if (entry.path === '/cerimonialistas') {
        // Decisão 374(2): HTML pré-renderizado de /cerimonialistas nunca traz percentual fixo nem exemplo.
        expect(html).toContain('Ganhe uma comissão sobre o que o casal pagar pelo site');
        expect(html).not.toContain('20%');
        expect(html).not.toContain('86,82');
      }

      // Decisão 384(1): nenhum link interno do Institucional devolve 404 ou redireciona.
      // `/simule` pertence ao bundle do Site do Convidado (porta 5174 no local; mesmo domínio
      // em produção quando VITE_SITE_URL fica vazio), fora do `dist-institucional`.
      const internalHrefs = [...html.matchAll(/href="(\/[^"#]*)"/g)]
        .map((match) => match[1] ?? '')
        .filter(
          (href) =>
            href.startsWith('/') &&
            !href.startsWith('/assets/') &&
            !href.endsWith('.svg') &&
            href !== '/simule',
        );
      for (const href of new Set(internalHrefs)) {
        const linkRes = await request.get(href, { maxRedirects: 0 });
        expect(linkRes.status(), `link interno ${href} em ${entry.path}`).toBe(200);
      }
    }
  });

  test('2. navegação desktop e drawer móvel, sem rolagem horizontal e sem <style> injetado', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const navChecks = [
      { label: 'Como funciona', path: '/como-funciona', h1: 'Como funciona' },
      { label: 'Preços', path: '/precos', h1: 'Preços' },
      {
        label: 'Para cerimonialistas',
        path: '/cerimonialistas',
        h1: 'Todos os seus casamentos num só painel',
      },
      { label: 'FAQ', path: '/faq', h1: 'Perguntas frequentes' },
    ];

    for (const item of navChecks) {
      await page.getByRole('banner').getByRole('link', { name: item.label }).click();
      await expect(page).toHaveURL(new RegExp(`${item.path}$`));
      await page.waitForLoadState('networkidle');
      await expect(page.getByRole('heading', { level: 1, name: item.h1 })).toBeVisible();
      await expect(
        page.getByRole('banner').getByRole('link', { name: item.label }),
      ).toHaveAttribute('aria-current', 'page');
      expect(await page.locator('style').count()).toBe(0);
    }

    // Drawer móvel em 390 px: trava rolagem, aplica inert no fundo, devolve foco no Esc e fecha ao passar de 1024 px.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const menuButton = page.getByRole('button', { name: 'Abrir menu' });
    await menuButton.click();
    await expect(page.getByRole('dialog', { name: 'Menu principal' })).toBeVisible();
    expect(await page.locator('style').count()).toBe(0);
    await expect(page.locator('.kore-inst__shell')).toHaveAttribute('inert', '');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Menu principal' })).toBeHidden();
    await expect(menuButton).toBeFocused();

    await menuButton.click();
    await expect(page.getByRole('dialog', { name: 'Menu principal' })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.getByRole('dialog', { name: 'Menu principal' })).toBeHidden();

    // Sem rolagem horizontal nas 5 larguras e alvos visíveis >= 44 px no celular.
    for (const width of [390, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    const smallMobileTargets = await page.evaluate(() =>
      [...document.querySelectorAll('a, button')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.height > 1;
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          return {
            text: (el.textContent || el.getAttribute('aria-label') || '').trim(),
            w: Math.round(r.width),
            h: Math.round(r.height),
          };
        })
        .filter((item) => item.w < 44 || item.h < 44),
    );
    expect(smallMobileTargets).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. Preços e Comparador com GET /v1/pricing real (só leitura): calculadora, vereditos e erros', async ({
    page,
  }) => {
    const pricingResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/v1/pricing') && res.request().method() === 'GET',
    );
    await page.goto('/precos', { waitUntil: 'networkidle' });
    const pricingResponse = await pricingResponsePromise;
    expect(pricingResponse.status()).toBe(200);

    await expect(
      page.getByText('Quanto fica: 6 meses R$ 323 · 9 meses R$ 410 · 12 meses R$ 449'),
    ).toBeVisible();
    await expect(page.getByText('Dia do evento')).toBeVisible();
    await expect(
      page.getByText(
        'Vocês podem desistir em até 7 dias depois de pagar e recebem tudo de volta, inclusive os juros do cartão.',
      ),
    ).toBeVisible();

    // Link de indicação → R$ 434,10 (No Pix, R$ 421,08)
    await page
      .locator('label', { hasText: 'Vocês têm link de indicação de quem faz o cerimonial?' })
      .click();
    await expect(
      page.getByText(
        'R$ 149 de ativação + 12 meses × R$ 29 = R$ 497. Com o preço máximo e o link de indicação, vocês pagam R$ 434,10, uma vez só, ao publicar. No Pix, R$ 421,08.',
      ),
    ).toBeVisible();
    await page
      .locator('label', { hasText: 'Vocês têm link de indicação de quem faz o cerimonial?' })
      .click();

    // Data fora do limite (casamento igual à saída, sempre no futuro) → erro e veredito some
    const nextYear = new Date().getFullYear() + 1;
    const futureWedding = `${nextYear}-06-15`;
    await page.getByLabel(/Data do casamento/).fill(futureWedding);
    await page.getByLabel('Até quando o site fica no ar').fill(futureWedding);
    await expect(
      page.getByText(new RegExp(`Escolham uma data de 16 de jun\\. de ${nextYear}`)),
    ).toBeVisible();
    await expect(
      page.getByText('Preencham quanto esperam receber em presentes e a taxa do outro site.'),
    ).toBeHidden();

    // Volta ao exemplo de 12 meses e testa vereditos em /comparar
    await page.goto('/comparar', { waitUntil: 'networkidle' });
    const gifts = page.getByLabel('Quanto esperam receber em presentes em dinheiro');
    const fee = page.getByLabel('Taxa do outro site (%)');

    await gifts.fill('20000');
    await fee.fill('4');
    await expect(
      page.getByText('Com esses números, vocês economizam R$ 351 no Kore.'),
    ).toBeVisible();
    await expect(
      page.getByText('O Kore passa a valer a pena a partir de R$ 11.225 em presentes.'),
    ).toBeVisible();

    await gifts.fill('5000');
    await expect(
      page.getByText('Com esses números, a outra opção sai R$ 249 mais barata para vocês.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Se preferirem o Kore mesmo assim: a confirmação é por pessoa, o convite sai pelo WhatsApp de vocês e o Pix vai direto para vocês, sem taxa do Kore.',
      ),
    ).toBeVisible();

    await gifts.fill('20000');
    await page.locator('label', { hasText: 'Os convidados' }).click();
    await expect(
      page.getByText(
        'Com esses números, a outra opção sai R$ 449 mais barata para vocês. Seus convidados pagariam R$ 800 a mais para dar os mesmos presentes, ou dariam presentes menores.',
      ),
    ).toBeVisible();

    await page.locator('label', { hasText: 'O casal' }).click();
    await fee.fill('0');
    await expect(
      page.getByText(
        'Com taxa de 0% e sem plano pago, a outra opção sai sempre mais barata para vocês, seja qual for o valor dos presentes.',
      ),
    ).toBeVisible();

    await gifts.fill('abc');
    await expect(page.getByText('Informem um valor em reais, como 20.000.')).toBeVisible();
  });

  test('4. Para cerimonialistas lê comissão real do servidor e cai na versão neutra sem rede', async ({
    page,
  }) => {
    const pricingResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/v1/pricing') && res.request().method() === 'GET',
    );
    await page.goto('/cerimonialistas', { waitUntil: 'networkidle' });
    const pricingResponse = await pricingResponsePromise;
    expect(pricingResponse.status()).toBe(200);
    const pricing = (await pricingResponse.json()) as { referralCommissionPercent?: number };

    if (
      typeof pricing.referralCommissionPercent === 'number' &&
      pricing.referralCommissionPercent > 0
    ) {
      const rate = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(
        pricing.referralCommissionPercent,
      );
      await expect(
        page.getByRole('heading', {
          level: 2,
          name: `Ganhe ${rate}% do que o casal pagar pelo site, sem os juros do cartão, e de cada extensão.`,
        }),
      ).toBeVisible();
      await expect(page.getByText('Total para você')).toBeVisible();
    }

    const ctaLinks = page.getByRole('link', { name: 'Quero fazer parceria' });
    await expect(ctaLinks.first()).toHaveAttribute(
      'href',
      'http://localhost:5173/cerimonialista/cadastro',
    );

    // Fallback offline sem número e sem exemplo
    await page.route('**/v1/pricing', (route) => route.abort());
    await page.goto('/cerimonialistas', { waitUntil: 'networkidle' });
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: 'Ganhe uma comissão sobre o que o casal pagar pelo site, sem os juros do cartão, e sobre cada extensão.',
      }),
    ).toBeVisible();
    await expect(page.getByText('Total para você')).toBeHidden();
  });

  test('5. /i/{código} responde 302 com Location, UTMs permitidas e cabeçalhos seguros', async ({
    request,
  }) => {
    const valid = await request.get('/i/Juliana-Prado?utm_source=whatsapp&utm_campaign=f3&evil=1', {
      maxRedirects: 0,
    });
    expect(valid.status()).toBe(302);
    expect(valid.headers()['location']).toBe(
      'http://localhost:5173/cadastro?indicacao=juliana-prado&utm_source=whatsapp&utm_campaign=f3',
    );
    expect(valid.headers()['cache-control']).toBe('no-store');
    expect(valid.headers()['referrer-policy']).toBe('no-referrer');
    expect(valid.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(valid.headers()['x-content-type-options']).toBe('nosniff');

    const headValid = await request.head('/i/JULIANA-PRADO/', { maxRedirects: 0 });
    expect(headValid.status()).toBe(302);
    expect(headValid.headers()['location']).toBe(
      'http://localhost:5173/cadastro?indicacao=juliana-prado',
    );

    for (const hostile of ['/i/', '/i//evil.com', '/i/https%3A%2F%2Fevil.com']) {
      const res = await request.get(hostile, { maxRedirects: 0 });
      expect(res.status()).toBe(302);
      expect(res.headers()['location']).toBe('http://localhost:5173/cadastro');
    }
  });

  test('6. axe-core sem violações WCAG A/AA em todas as 6 páginas do Institucional', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });

    for (const entry of PRERENDER_PAGES) {
      await page.goto(entry.path, { waitUntil: 'networkidle' });
      if (entry.path === '/faq') {
        await page.getByText('Quanto custa?').click();
        await page.getByText('O que o Kore faz com os dados dos convidados?').click();
      }
      await expectNoAxeViolations({ page });
    }
  });

  test('7. endereço inexistente responde 404 com o 404.html da Pena, sem erro no console e acessível', async ({
    page,
    request,
  }) => {
    for (const missingPath of ['/nao-existe', '/como-funciona/extra', '/404']) {
      const res = await request.get(missingPath, { maxRedirects: 0 });
      expect(res.status(), `status em ${missingPath}`).toBe(404);
      const html = await res.text();
      expect(html).toContain('<title>Página não encontrada · Kore</title>');
      expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
      expect(html).not.toContain('rel="canonical"');
      expect(html).toContain('Não encontramos esta página');
    }

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    const response = await page.goto('/nao-existe', { waitUntil: 'networkidle' });
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Não encontramos esta página' }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'O endereço pode estar incompleto ou com um erro de digitação. Se procuram o site de um casal, peçam o link ao casal.',
      ),
    ).toBeVisible();
    expect(await page.locator('style').count()).toBe(0);

    await expectNoAxeViolations({ page });

    // Caminho com maiúsculas (/PRECOS): o servidor responde 404 e o cliente mantém a página 404.
    const upperResponse = await page.goto('/PRECOS', { waitUntil: 'networkidle' });
    expect(upperResponse?.status()).toBe(404);
    await expect(page).toHaveTitle('Página não encontrada · Kore');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Não encontramos esta página' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Preços' })).toBeHidden();

    // O botão "Ir para o Início" devolve ao Início (/).
    await page.getByRole('link', { name: 'Ir para o Início' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.waitForLoadState('networkidle');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Seu casamento, organizado. Seus presentes, inteiros.',
      }),
    ).toBeVisible();
    // Ignora apenas o erro nativo do navegador de recurso 404 no próprio documento.
    const unexpectedErrors = consoleErrors.filter((text) => !text.includes('404'));
    expect(unexpectedErrors).toEqual([]);
  });

  test('8. sem JavaScript, Preços e /comparar avisam que a conta não roda; com ele, o aviso não aparece', async ({
    browser,
    page,
  }) => {
    const notice = 'A conta precisa de JavaScript. Ativem o JavaScript no navegador para comparar.';
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const noScriptPage = await context.newPage();
      for (const path of ['/precos', '/comparar']) {
        for (const width of [390, 768, 1440]) {
          await noScriptPage.setViewportSize({ width, height: 900 });
          await noScriptPage.goto(path);
          // Pela classe: o getByText do Playwright ignora o conteúdo de <noscript>.
          const noticeBox = noScriptPage.locator('.kore-inst-calc__noscript');
          await expect(noticeBox).toBeVisible();
          await expect(noticeBox).toHaveText(notice);
        }
      }
    } finally {
      await context.close();
    }

    await page.goto('/comparar', { waitUntil: 'networkidle' });
    await expect(page.locator('.kore-inst-calc__noscript')).toBeHidden();
  });
});
