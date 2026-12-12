import { expect, test } from '@playwright/test';
import { codeFrom, latestEmail } from './mailpit';
import { connectBackoffice, type Db } from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';

/*
 * O acesso ao Backoffice (E22 da F3; Backoffice - acesso RN01): o staff entra pelo Google da
 * empresa e fica em /admin; quem entra pelo código por e-mail ou não tem papel vê o Sem
 * acesso, que não diz o motivo, e a API responde STAFF_ONLY.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const NO_ACCESS = 'Esta conta não tem acesso ao Backoffice.';

test('o Admin entra pelo Google da empresa e fica em /admin', async ({ page }) => {
  const { email } = await createStaff({ db, role: 'admin' });
  await signInStaff({ page, email });
  await expect(page.getByText(NO_ACCESS)).toHaveCount(0);
});

test('sem papel de plataforma, mesmo no Google da empresa: o Sem acesso, e Entrar com outra conta volta ao Entrar', async ({
  page,
}) => {
  const { email } = await createStaff({ db, role: 'none' });
  await page.goto('/admin/entrar');
  await page.getByRole('button', { name: 'Entrar com o Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/admin\/sem-acesso$/);
  await expect(page.getByText(NO_ACCESS)).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com outra conta' }).click();
  await expect(page).toHaveURL(/\/admin\/entrar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Backoffice do Kore' })).toBeVisible();
});

test('o Admin que entra pelo código por e-mail: o Sem acesso, e a API responde STAFF_ONLY', async ({
  page,
}) => {
  const { email } = await createStaff({ db, role: 'admin' });
  await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
  const staffOnly = page.waitForResponse((response) => response.url().includes('/v1/admin/alerts'));
  await page.goto('/admin');
  const response = await staffOnly;
  expect(response.status()).toBe(403);
  expect(((await response.json()) as { error: string }).error).toBe('STAFF_ONLY');
  await expect(page).toHaveURL(/\/admin\/sem-acesso$/);
  await expect(page.getByText(NO_ACCESS)).toBeVisible();
});

test('a moldura por papel: o Admin com 8 itens, o suporte com 5, e Sair volta ao Entrar (RN02, RN03)', async ({
  browser,
}) => {
  const admin = await createStaff({ db, role: 'admin' });
  const support = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  for (const [staff, items] of [
    [
      admin,
      [
        'Visão geral',
        'Casamentos',
        'Cerimonialistas',
        'Cobrança',
        'Log da aplicação',
        'Alertas',
        'Pedidos do titular',
        'Configurações',
      ],
    ],
    [support, ['Visão geral', 'Casamentos', 'Cerimonialistas', 'Log da aplicação', 'Alertas']],
  ] as const) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await signInStaff({ page, email: staff.email });
    const nav = page.getByRole('navigation', { name: 'Menu principal' }).first();
    await expect(nav.getByRole('link')).toHaveText([...items]);
    await nav.getByRole('link', { name: 'Casamentos' }).click();
    await expect(page).toHaveURL(/\/admin\/casamentos$/);
    await page.getByRole('button', { name: 'Menu do usuário' }).click();
    await page.getByRole('menuitem', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/\/admin\/entrar$/);
    await context.close();
  }
});
