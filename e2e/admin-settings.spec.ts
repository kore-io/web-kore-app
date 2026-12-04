import { expect, test, type Page } from '@playwright/test';
import { connectBackoffice, type Db } from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';

/*
 * As Configurações do Backoffice (E34 da F3; Backoffice - cobrança RN10; decisões 267, 274(2),
 * 423(15) e 425), contra a API de verdade: os Valores vigentes, a Indicação com a sessão
 * recente, o Testar conexão e o suporte sem acesso. Muda o Prazo de liberação, que é global, e
 * devolve o valor no fim (os testes rodam um por vez).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const holdField = (page: Page) => page.getByRole('textbox', { name: 'Prazo de liberação' });

async function changeHold({ page, days }: { page: Page; days: number }) {
  await holdField(page).fill(String(days));
  await holdField(page).blur();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Salvar as mudanças da indicação?' });
  await expect(dialog).toContainText(new RegExp(`Prazo de liberação: \\d+ dias → ${days} dias`));
  await dialog.getByRole('button', { name: 'Salvar mudanças' }).click();
}

test('Admin: salva a Indicação com a sessão recente e testa as integrações', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const { email, userId } = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page, email });
  await page.goto('/admin/configuracoes');
  await expect(page).toHaveTitle('Configurações · Backoffice do Kore');
  await expect(page.getByRole('region', { name: 'Valores vigentes' })).toContainText(
    'Preço máximo da publicação',
  );
  const original = Number((await holdField(page).inputValue()).replace(/\D/g, ''));
  const changed = original === 45 ? 46 : 45;

  // Sem sessão recente, o Entrar do Backoffice com o aviso; de volta, a pessoa confirma de novo.
  await db.query(
    `update sessions set authenticated_at = now() - interval '1 hour' where user_id = $1`,
    [userId],
  );
  await changeHold({ page, days: changed });
  await expect(page.getByText('Por segurança, entre de novo para continuar.')).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com o Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/admin\/configuracoes$/, { timeout: 20_000 });
  await expect(holdField(page)).toHaveValue(`${original} dias`);

  try {
    await changeHold({ page, days: changed });
    await expect(page.getByText('Configurações salvas.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(holdField(page)).toHaveValue(`${changed} dias`);
    await expect(
      page.getByText(/Última mudança em \d{2}\/\d{2}\/\d{4} por Renata Lima/),
    ).toBeVisible();
  } finally {
    await page.goto('/admin/configuracoes');
    if ((await holdField(page).inputValue()) !== `${original} dias`) {
      await changeHold({ page, days: original });
      await expect(page.getByText('Configurações salvas.', { exact: true }).first()).toBeVisible();
    }
  }

  const integrations = page.getByRole('region', { name: 'Integrações' });
  const mail = integrations.getByRole('listitem').filter({ hasText: 'Amazon SES' });
  await mail.getByRole('button', { name: 'Testar conexão' }).click();
  await expect(mail).toContainText('Conectado (local)');
  await expect(mail).toContainText(/Teste em \d{2}\/\d{2} às \d{2}h\d{2}/);
  const maps = integrations.getByRole('listitem').filter({ hasText: 'Serviço de mapas' });
  await expect(maps).toContainText('Não configurado');
  await expect(maps.getByRole('button', { name: 'Testar conexão' })).toBeDisabled();
});

test('Suporte: sem o item no menu e sem acesso pela URL', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { email } = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page, email });
  await expect(page.getByRole('link', { name: 'Configurações' })).toHaveCount(0);
  await page.goto('/admin/configuracoes');
  await expect(page.getByText('Só o admin acessa as configurações.')).toBeVisible();
});
