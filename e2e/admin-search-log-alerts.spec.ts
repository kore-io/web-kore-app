import { expect, test } from '@playwright/test';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';

/*
 * A busca global, o Log da aplicação e os Alertas (E29 da F3; Backoffice - acesso RN03, RN11 e
 * RN12; decisão 415), contra a API de verdade.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

/** Um casamento publicado, com um alerta aberto de troca de e-mail travada. */
async function newWedding() {
  const suffix = unique();
  const owner = await createUser({ db, email: `e2e-${suffix}@exemplo.com`, name: 'Ana Moreira' });
  const partner = `Noivo${suffix}`;
  const weddingId = await createWedding({
    db,
    partners: ['Ana', partner],
    eventDate: '2031-05-15',
    city: 'Campinas',
    status: 'published',
    createdByUserId: owner,
    owners: [owner, null],
  });
  await db.query(
    `insert into alerts (id, type, entity_type, entity_id, wedding_id, data)
     values (gen_random_uuid(), 'access_email_locked', 'wedding', $1, $2, '{"failures": 3}')`,
    [weddingId, weddingId],
  );
  return { weddingId, partner, couple: `Ana & ${partner}` };
}

for (const { role, name } of [
  { role: 'admin', name: 'Renata Lima' },
  { role: 'support', name: 'Bruno Tavares' },
] as const) {
  test(`${role}: a busca, o alerta com o bloqueio, o log do casamento e o Resolver`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const wedding = await newWedding();
    const { email } = await createStaff({ db, role, name });
    await signInStaff({ page, email });

    const search = page.getByRole('search');
    await search.getByRole('searchbox', { name: 'Buscar' }).fill(wedding.partner);
    await search.getByRole('link', { name: new RegExp(wedding.couple) }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}`));
    await expect(page.getByRole('heading', { level: 1, name: wedding.couple })).toBeVisible();

    await page.goto('/admin/alertas');
    const alerts = page.getByRole('table', { name: 'Alertas' });
    const alert = alerts.getByRole('row').filter({ hasText: wedding.couple });
    await expect(alert).toContainText('3 conferências falharam em 24');
    await alert.getByRole('button', { name: 'Bloquear' }).click();
    const block = page.getByRole('dialog');
    const reason = `Denúncia de conteúdo, conferida por duas pessoas do time (E2E ${wedding.partner})`;
    await block.getByRole('textbox', { name: 'Motivo' }).fill(reason);
    await block.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await expect(page.getByText('Casamento bloqueado.', { exact: true })).toBeVisible();
    await expect(alert.getByRole('button', { name: 'Bloquear' })).toHaveCount(0);

    await alert.getByRole('link', { name: 'Abrir no log' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/log\\?weddingId=${wedding.weddingId}&from=`));
    await expect(page.getByRole('combobox', { name: 'Casamento' })).toHaveValue(wedding.couple);
    const log = page.getByRole('table', { name: 'Log da aplicação' });
    const blocked = log.getByRole('row').filter({ hasText: 'Bloquear casamento' });
    await blocked.getByRole('button', { name: 'Ver mais' }).click();
    const details = blocked.locator('.kore-admin-log__expanded');
    await expect(details).toContainText(reason);
    await expect(details).toContainText('Publicado');
    await expect(details).toContainText(wedding.couple);

    // Quem agiu, pela busca do filtro Usuário.
    const user = page.getByRole('combobox', { name: 'Usuário' });
    await user.fill(email);
    await page.getByRole('option', { name: new RegExp(email) }).click();
    await expect(page).toHaveURL(/userId=/);
    await expect(blocked).toBeVisible();
    await user.fill('');
    await user.click();
    await page.getByRole('option', { name: 'Kore (automático)' }).click();
    await expect(page).toHaveURL(/actorKind=system/);
    await expect(page.getByText('Nenhum registro neste período.')).toBeVisible();

    await page.goto('/admin/alertas');
    await alert.getByRole('button', { name: 'Resolver' }).click();
    await expect(page.getByText('Alerta resolvido.', { exact: true })).toBeVisible();
    await expect(alert).toHaveCount(0);
    await page
      .getByRole('navigation', { name: 'Status' })
      .getByRole('link', { name: 'Resolvidos' })
      .click();
    await expect(alert).toContainText(new RegExp(`Resolvido em .* por ${name}`));
  });
}

test('no celular, a busca em tela cheia leva ao casamento', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const wedding = await newWedding();
  const { email } = await createStaff({ db, role: 'admin' });
  await signInStaff({ page, email });
  await page.getByRole('button', { name: 'Buscar' }).click();
  const screen = page.getByRole('dialog', { name: 'Buscar' });
  await screen.getByRole('searchbox', { name: 'Buscar' }).fill(wedding.partner);
  await screen.getByRole('link', { name: new RegExp(wedding.couple) }).click();
  await expect(page.getByRole('heading', { level: 1, name: wedding.couple })).toBeVisible();
  await expect(screen).toHaveCount(0);
});
