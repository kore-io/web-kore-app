import { expect, test } from '@playwright/test';
import { codeFrom, latestEmail } from '../e2e/mailpit';

const API = process.env.E2E_API_URL ?? 'http://localhost:3000';

/**
 * Fumaça do CI, antes das suítes (decisão 506): app, API, worker e Mailpit de pé e
 * conversando. Na falha, o log do job mostra o que o navegador viu.
 */
test('o Entrar abre e o código chega por e-mail', async ({ page }) => {
  const notes: string[] = [];
  const pending = new Set<string>();
  page.on('console', (message) => notes.push(`console ${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => notes.push(`erro na página: ${error.message}`));
  page.on('request', (request) => pending.add(request.url()));
  page.on('requestfinished', (request) => pending.delete(request.url()));
  page.on('requestfailed', (request) => {
    pending.delete(request.url());
    notes.push(`pedido falhou: ${request.url()} (${request.failure()?.errorText})`);
  });
  page.on('response', (response) => {
    if (response.url().startsWith(API) || response.status() >= 400) {
      notes.push(`resposta ${response.status()}: ${response.url()}`);
    }
  });

  try {
    const email = `fumaca-${Date.now()}@exemplo.com`;
    await page.goto('/entrar');
    await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
    await page.getByRole('button', { name: 'Receber código' }).click();
    await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
    codeFrom({ email: await latestEmail({ request: page.request, to: email }) });
  } catch (error) {
    console.log(notes.join('\n'));
    console.log(`sem resposta:\n${[...pending].join('\n')}`);
    console.log(`endereço: ${page.url()}`);
    console.log(`na tela: ${(await page.locator('body').innerText()).slice(0, 1000)}`);
    console.log(`html: ${(await page.locator('body').innerHTML()).slice(0, 2000)}`);
    throw error;
  }
});
