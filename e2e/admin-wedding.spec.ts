import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';

/*
 * O detalhe de um casamento no Backoffice (E26 da F3; Backoffice - acesso RN02, RN05, RN06 e
 * RN10), contra a API de verdade: o Geral, os Números, os Convidados com o Remover dados a
 * pedido do titular, o Log e o bloqueio, pelo Admin e pelo suporte.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

/** Um casamento publicado, indicado por quem faz o cerimonial, com um grupo de 2 pessoas. */
async function newWedding() {
  const suffix = unique();
  const couple = await createUser({ db, email: `e2e-${suffix}@exemplo.com`, name: 'Ana Moreira' });
  const planner = await createUser({
    db,
    email: `e2e-planner-${suffix}@exemplo.com`,
    name: `Juliana ${suffix}`,
  });
  const referrerId = await createPlanner({
    db,
    userId: planner,
    creditName: `Assessoria ${suffix}`,
  });
  const partner = `Noivo${suffix}`;
  const weddingId = await createWedding({
    db,
    partners: ['Ana', partner],
    eventDate: '2031-05-15',
    city: 'Campinas',
    status: 'published',
    createdByUserId: couple,
    owners: [couple, null],
    referrerId,
    referralSource: 'referral_link',
  });
  const partyId = randomUUID();
  await db.query(
    `insert into parties (id, wedding_id, name, link_token, updated_at)
     values ($1, $2, 'Família Moreira', $3, now())`,
    [partyId, weddingId, randomBytes(16).toString('base64url')],
  );
  for (const [name, status] of [
    ['Carla Moreira', 'confirmed'],
    ['Davi Moreira', 'pending'],
  ]) {
    await db.query(
      `insert into guests (id, wedding_id, party_id, name, rsvp_status, updated_at)
       values (gen_random_uuid(), $1, $2, $3, $4, now())`,
      [weddingId, partyId, name, status],
    );
  }
  // A taxa de resposta é uma coluna calculada pelo banco.
  await db.query(
    `insert into wedding_stats (wedding_id, guests_total, confirmed, pending, updated_at)
     values ($1, 2, 1, 1, now())
     on conflict (wedding_id) do update set guests_total = 2, confirmed = 1, pending = 1`,
    [weddingId],
  );
  return { weddingId, couple: `Ana & ${partner}`, planner: `Assessoria ${suffix}` };
}

const guestsOf = async (weddingId: string) => {
  const result = await db.query<{ name: string }>(
    'select name from guests where wedding_id = $1 order by name',
    [weddingId],
  );
  return result.rows.map((row) => row.name);
};

for (const { role, label, name } of [
  { role: 'admin', label: 'Admin', name: 'Renata Lima' },
  { role: 'support', label: 'Suporte', name: 'Bruno Tavares' },
] as const) {
  test(`${role}: o detalhe, a remoção a pedido do titular, o log e o bloqueio`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const wedding = await newWedding();
    const { email } = await createStaff({ db, role, name });
    await signInStaff({ page, email });
    await page.goto(`/admin/casamentos/${wedding.weddingId}`);

    await expect(page.getByRole('heading', { level: 1, name: wedding.couple })).toBeVisible();
    await expect(page).toHaveTitle(`${wedding.couple} · Backoffice do Kore`);
    await expect(page.getByRole('region', { name: 'Indicador' })).toContainText(
      `${wedding.planner} · Link de indicação`,
    );
    await expect(page.getByRole('region', { name: 'Pessoas com acesso' })).toContainText(
      /Casal · desde \d{2}\/\d{2}/,
    );
    await expect(page.getByRole('region', { name: 'Casal', exact: true })).toContainText(
      'Ana Moreira',
    );

    const tabs = page.getByRole('navigation', { name: 'Seção' });
    await tabs.getByRole('link', { name: 'Números' }).click();
    await expect(page).toHaveURL(/tab=numbers/);
    await expect(
      page
        .locator('.kore-stat-card')
        .filter({ has: page.getByText('Convidados', { exact: true }) }),
    ).toContainText('2');

    await tabs.getByRole('link', { name: 'Convidados' }).click();
    const guests = page.getByRole('table', { name: 'Convidados' });
    await expect(guests.getByRole('row')).toHaveCount(3);
    await page.getByRole('button', { name: 'Ações de Carla Moreira' }).click();
    await page.getByRole('menuitem', { name: 'Remover dados a pedido do titular' }).click();
    const erase = page.getByRole('dialog', { name: 'Remover os dados de Carla Moreira?' });
    await erase.getByRole('button', { name: 'Remover dados' }).click();
    await expect(erase.getByText('Escolha como o pedido chegou.')).toBeVisible();
    await erase.getByRole('combobox', { name: 'Como o pedido chegou' }).selectOption('whatsapp');
    await erase.getByRole('button', { name: 'Remover dados' }).click();
    await expect(page.getByText('Dados removidos.', { exact: true })).toBeVisible();
    await expect(guests.getByRole('row')).toHaveCount(2);
    expect(await guestsOf(wedding.weddingId)).toEqual(['Davi Moreira']);

    await page.getByRole('button', { name: 'Bloquear', exact: true }).click();
    const block = page.getByRole('dialog');
    await block.getByRole('textbox', { name: 'Motivo' }).fill('Denúncia de conteúdo (E2E)');
    await block.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Desbloquear' })).toBeVisible();

    await tabs.getByRole('link', { name: 'Geral' }).click();
    await expect(page.getByText(`por ${name}.`)).toBeVisible();
    await expect(page.getByText('Motivo: Denúncia de conteúdo (E2E)')).toBeVisible();
    await expect(page.getByText('Status antes do bloqueio: Publicado')).toBeVisible();

    await tabs.getByRole('link', { name: 'Log' }).click();
    const log = page.getByRole('table', { name: 'Log' });
    const blocked = log.getByRole('row').filter({ hasText: 'Bloquear casamento' }).first();
    await expect(blocked).toContainText(name);
    await expect(blocked).toContainText(label);
    await expect(blocked).toContainText('Denúncia de conteúdo (E2E)');
    // O hash curto do IP, como a API manda (nunca o IP).
    await expect(blocked).toContainText(/#[\w-]{8}/);
    await expect(
      log.getByRole('row').filter({ hasText: 'Remover dados a pedido do titular' }),
    ).toContainText(name);
  });
}

test('o Admin reatribui o indicador, e o suporte não vê o botão (RN07)', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wedding = await newWedding();
  const suffix = unique();
  const name = `Fabiana ${suffix}`;
  const userId = await createUser({ db, email: `e2e-${suffix}@exemplo.com`, name });
  const referrerId = await createPlanner({ db, userId, creditName: `Soares ${suffix}` });

  const admin = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page, email: admin.email });
  await page.goto(`/admin/casamentos/${wedding.weddingId}`);
  const panel = page.getByRole('region', { name: 'Indicador' });
  await panel.getByRole('button', { name: 'Reatribuir indicador' }).click();
  const dialog = page.getByRole('dialog', {
    name: `Reatribuir o indicador de ${wedding.couple}`,
  });
  const confirm = dialog.getByRole('button', { name: 'Reatribuir', exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Novo indicador' }).fill(name);
  await dialog.getByRole('option', { name: new RegExp(name) }).click();
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Indicação feita por engano (E2E)');
  await confirm.click();
  await expect(page.getByText('Indicador reatribuído.', { exact: true })).toBeVisible();
  await expect(panel).toContainText(`Soares ${suffix} · Indicação alterada`);
  await expect(panel).toContainText(
    new RegExp(`Reatribuído em \\d{2}/\\d{2}/\\d{4} · antes: ${wedding.planner}`),
  );
  const row = await db.query<{ referrer_id: string; referral_source: string }>(
    'select referrer_id, referral_source from weddings where id = $1',
    [wedding.weddingId],
  );
  expect(row.rows[0]).toEqual({ referrer_id: referrerId, referral_source: 'admin_reassigned' });

  await page.context().clearCookies();
  const support = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page, email: support.email });
  await page.goto(`/admin/casamentos/${wedding.weddingId}`);
  await expect(panel).toContainText(`Soares ${suffix} · Indicação alterada`);
  await expect(panel).not.toContainText('Reatribuído em');
  await expect(page.getByRole('button', { name: 'Reatribuir indicador' })).toHaveCount(0);
});

test('um endereço que não é de um casamento', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { email } = await createStaff({ db, role: 'admin' });
  await signInStaff({ page, email });
  for (const id of [randomUUID(), 'nao-existe']) {
    await page.goto(`/admin/casamentos/${id}`);
    await expect(page.getByText('Casamento não encontrado.')).toBeVisible();
  }
  await page.getByRole('link', { name: 'Voltar a Casamentos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Casamentos' })).toBeVisible();
});
