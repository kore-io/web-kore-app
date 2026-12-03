import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { F7_API_ORIGIN, F7_APP_ORIGIN, F7_SITE_ORIGIN } from '../playwright.f7.config';
import { siteCsp } from '../src/site/edge/csp';
import { emailLink } from './email-link';
import { signInByCode } from './sign-in';

/*
 * E2E dos Presentes no site (F7 W5, Presentes no site e Código Pix RN01–RN07, RN10 e RN11;
 * decisões 421 e 422(4)), com o visitante no celular:
 * 1) a seção ligada sem chave: o aviso, sem cartões e sem a linha do Pix no Início;
 * 2) com a chave confirmada: o item gera o código ao abrir; a cota, com outro valor; copiar,
 *    Esc e o foco de volta;
 * 3) o presente encerrado com o modal aberto;
 * 4) a prévia: Dar presente desabilitado com o motivo.
 * O visitante recebe o bundle de produção do site com a CSP da borda, e nada pode violá-la.
 */

const STORAGE_URL = process.env.STORAGE_URL ?? 'http://localhost:9000';
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let db: Db;
let dist: string;
test.beforeAll(async () => {
  db = await connectBackoffice();
  dist = mkdtempSync(join(tmpdir(), 'kore-site-'));
  execFileSync(
    'pnpm',
    ['exec', 'vite', 'build', '--config', 'vite.site.config.ts', '--outDir', dist, '--emptyOutDir'],
    { env: { ...process.env, VITE_API_URL: F7_API_ORIGIN }, stdio: 'ignore' },
  );
});
test.afterAll(async () => {
  await db.end();
  rmSync(dist, { recursive: true, force: true });
});

/** O site de produção no endereço do site, com a CSP da borda, no lugar do servidor de dev. */
async function serveBuiltSite({ context }: { context: BrowserContext }) {
  const csp = siteCsp({ apiUrl: F7_API_ORIGIN, imagesOrigin: STORAGE_URL });
  await context.route(`${F7_SITE_ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const asked = join(dist, pathname);
    const file = statSync(asked, { throwIfNoEntry: false })?.isFile()
      ? asked
      : join(dist, 'index.html');
    await route.fulfill({
      body: readFileSync(file),
      contentType: TYPES[extname(file)] ?? 'application/octet-stream',
      headers: { 'content-security-policy': csp },
    });
  });
  await context.addInitScript(() => {
    const found: string[] = [];
    Object.assign(window, { cspViolations: found });
    document.addEventListener('securitypolicyviolation', (event) => {
      found.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
}

const violations = (page: Page) =>
  page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations);

const section = (page: Page) => page.getByRole('region', { name: 'Presentes' });
const give = (page: Page, title: string) =>
  page.getByRole('button', { name: `Dar presente: ${title}` });

async function expectCode({ page, value }: { page: Page; value: string }) {
  const dialog = page.getByRole('dialog');
  const qr = dialog.getByRole('img', { name: new RegExp(`^QR code do Pix de R\\$\\s${value}$`) });
  await expect(qr).toBeVisible();
  await expect
    .poll(() => qr.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await expect(dialog.getByRole('textbox', { name: 'Pix copia e cola' })).toHaveValue(
    /br\.gov\.bcb\.pix.*6304[0-9A-F]{4}$/,
  );
  await expect(
    dialog.getByText(
      'O Pix vai para Ana Beatriz Moreira. Confira o nome no seu banco antes de pagar.',
    ),
  ).toBeVisible();
}

test('presentes no site: sem chave, o código do item e da cota, o encerrado e a prévia, sob a CSP', async ({
  browser,
}) => {
  test.slow();

  const anaEmail = newEmail({ label: `f7-site-ana-${unique()}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', 'Marcos'],
    eventDate: '2027-06-12',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
  });
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );
  const { rows } = await db.query<{ slug: string }>(`select slug from weddings where id = $1`, [
    weddingId,
  ]);
  const siteUrl = `${F7_SITE_ORIGIN}/${rows[0]?.slug}`;

  const anaContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ana = await anaContext.newPage();
  await signInByCode({ page: ana, email: anaEmail });

  // Dois presentes pela API e a seção ligada no Editor.
  for (const data of [
    { kind: 'item', title: 'Jogo de panelas', amountCents: 45000, suggestedAmountsCents: null },
    {
      kind: 'fund',
      title: 'Lua de mel em Lisboa',
      amountCents: null,
      suggestedAmountsCents: [10000, 50000],
    },
  ]) {
    const created = await ana.request.post(`${F7_API_ORIGIN}/v1/weddings/${weddingId}/gifts`, {
      headers: { origin: F7_APP_ORIGIN },
      data: { ...data, description: null, imageId: null },
    });
    expect(created.status()).toBe(201);
  }
  await ana.goto('/app/site/presentes');
  await ana.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(
    ana.getByRole('region', { name: /^Avisos/ }).getByText('Alterações salvas.'),
  ).toBeVisible();

  // 1) Sem chave: o aviso, sem cartões.
  const guestContext = await browser.newContext({
    // O documento servido pelo Playwright não tem endereço de rede: sem a permissão, o Chromium
    // barra o pedido dele à API local (`loopback`).
    permissions: ['clipboard-read', 'clipboard-write', 'local-network-access'],
  });
  await serveBuiltSite({ context: guestContext });
  const guest = await guestContext.newPage();
  await guest.goto(siteUrl);
  await expect(
    section(guest).getByText('A lista de presentes ainda não está disponível.'),
  ).toBeVisible();
  await expect(guest.getByRole('button', { name: /^Dar presente/ })).toHaveCount(0);
  await expect(guest.getByText('O Pix vai direto para o casal.')).toHaveCount(0);

  // A primeira chave, confirmada pelo link do e-mail.
  await ana.goto('/app/presentes/chave-pix');
  await ana.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await ana.getByRole('textbox', { name: 'Chave' }).fill(anaEmail);
  await ana.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await ana.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await ana.getByRole('button', { name: 'Testar o QR' }).click();
  await expect(ana.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const requestedAt = new Date(Date.now() - 1000);
  await ana.getByRole('button', { name: 'Deu certo' }).click();
  await ana.goto(
    await emailLink({
      request: ana.request,
      to: anaEmail,
      since: requestedAt,
      route: '/chave-pix/confirmar',
    }),
  );
  await ana.getByRole('button', { name: 'Confirmar chave Pix' }).click();
  await expect(ana).toHaveURL(/\/app\/presentes\/chave-pix$/);

  // 2) Com a chave: a linha no Início, o item e a cota.
  await guest.reload();
  await expect(guest.getByText('O Pix vai direto para o casal.', { exact: true })).toBeVisible();
  await expect(section(guest).getByText('R$ 100 · R$ 500 · outro valor')).toBeVisible();

  await give(guest, 'Jogo de panelas').click();
  const dialog = guest.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2, name: 'Jogo de panelas' })).toBeFocused();
  await expectCode({ page: guest, value: '450' });
  await expect(
    dialog.getByText('Entre pelo link do seu convite para deixar uma mensagem ao casal'),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Copiar código' }).click();
  await expect(dialog.getByRole('button', { name: 'Copiado' })).toBeVisible();
  expect(await guest.evaluate(() => navigator.clipboard.readText())).toBe(
    await dialog.getByRole('textbox', { name: 'Pix copia e cola' }).inputValue(),
  );
  await guest.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(give(guest, 'Jogo de panelas')).toBeFocused();

  await give(guest, 'Lua de mel em Lisboa').click();
  await dialog.getByText('Outro valor', { exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Valor em reais' }).fill('150,50');
  await dialog.getByRole('button', { name: 'Gerar código Pix' }).click();
  await expectCode({ page: guest, value: '150,50' });

  // 3) O presente encerrado com o modal aberto: o aviso, sem código (RN10).
  await db.query(`update gifts set closed_at = now() where wedding_id = $1 and title = $2`, [
    weddingId,
    'Lua de mel em Lisboa',
  ]);
  await dialog.getByRole('button', { name: 'Gerar código Pix' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Este presente não está mais na lista. Fechem e escolham outro.',
  );
  await expect(dialog.getByRole('img')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(give(guest, 'Lua de mel em Lisboa')).toHaveCount(0);
  expect(await violations(guest)).toEqual([]);
  await guestContext.close();

  // 4) A prévia: Dar presente desabilitado, com o motivo (RN11).
  await ana.goto('/app/site/dados-basicos');
  const [preview] = await Promise.all([
    anaContext.waitForEvent('page'),
    ana.getByRole('button', { name: 'Pré-visualizar' }).click(),
  ]);
  await expect(give(preview, 'Jogo de panelas')).toBeDisabled();
  await expect(give(preview, 'Jogo de panelas')).toHaveAccessibleDescription(
    'Na prévia, o código Pix não é gerado.',
  );
  await anaContext.close();
});
