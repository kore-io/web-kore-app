import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff, type StaffRole } from './support/staff';
import { TODAY_SQL } from './support/today';

/*
 * Ajudar a recuperar o acesso (E27 da F3; Backoffice - acesso RN09; decisões 253, 264(A) e
 * 400), contra a API de verdade: a conferência errada, a trava das 3 falhas, a liberação do
 * Admin, a troca e a 2ª troca em 7 dias, que o suporte não faz.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

/** Um casamento publicado e pago: quem pagou tem o CPF de final 4821. */
async function paidWedding() {
  const suffix = unique();
  const couple = await createUser({ db, email: `e2e-${suffix}@exemplo.com`, name: 'Ana Moreira' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', `Noivo${suffix}`],
    eventDate: '2031-05-15',
    city: 'Campinas',
    status: 'published',
    createdByUserId: couple,
    owners: [couple, null],
  });
  const paymentId = randomUUID();
  await db.query(
    `insert into payments (id, updated_at, wedding_id, kind, status, method, installments,
       price_version, period_start, period_end, months_covered, activation_list_cents,
       monthly_list_cents, amount_cents, gateway, external_reference, payer_name,
       payer_tax_id_hash, payer_tax_id_hash_version, payer_tax_id_last4, idempotency_key,
       request_hash, created_by_user_id, paid_at, applied_at)
     values ($1::uuid, now(), $2, 'publication', 'paid', 'pix', 1, '2026-11', ${TODAY_SQL},
       ${TODAY_SQL} + 210, 7, 14900, 2900, 35200, 'local', $1::text, 'Ana Moreira', 'hash', 1,
       '4821', gen_random_uuid(), 'e2e', $3, now(), now())`,
    [paymentId, weddingId, couple],
  );
  return { weddingId, userId: couple };
}

async function openAs({
  page,
  role,
  weddingId,
}: {
  page: Page;
  role: StaffRole;
  weddingId: string;
}) {
  await page.context().clearCookies();
  const { email } = await createStaff({
    db,
    role,
    name: role === 'admin' ? 'Renata Lima' : 'Bruno Tavares',
  });
  await signInStaff({ page, email });
  await page.goto(`/admin/casamentos/${weddingId}`);
}

const couplePanel = (page: Page) => page.getByRole('region', { name: 'Casal', exact: true });
const helpButton = (page: Page) =>
  couplePanel(page).getByRole('button', { name: 'Ajudar a recuperar o acesso' });
const changeDialog = (page: Page) =>
  page.getByRole('dialog', { name: /Trocar o e-.mail de acesso de Ana Moreira/ });

async function fillChange({ page, email, digits }: { page: Page; email: string; digits: string }) {
  await helpButton(page).click();
  const dialog = changeDialog(page);
  await dialog.locator('label').filter({ hasText: 'Data e cidade do casamento' }).click();
  await dialog.locator('label').filter({ hasText: 'Nome da outra pessoa do casal' }).click();
  await dialog.getByRole('textbox', { name: /4 dígitos do CPF/ }).fill(digits);
  await dialog.getByRole('textbox', { name: /Novo e-.mail/ }).fill(email);
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Perdeu o e-mail antigo (E2E)');
  return dialog;
}

/** As 3 conferências erradas seguidas, que travam o casamento. */
async function failThreeTimes({ page, email }: { page: Page; email: string }) {
  const dialog = await fillChange({ page, email, digits: '0000' });
  const confirm = dialog.getByRole('button', { name: /Trocar e-.mail/ });
  for (const attempt of [1, 2, 3]) {
    const answer = page.waitForResponse((response) => response.url().endsWith('/access-email'));
    await confirm.click();
    expect((await answer).status()).toBe(422);
    if (attempt < 3) {
      await expect(dialog.getByRole('alert')).toContainText('Os dados não conferem.');
      await expect(confirm).toBeEnabled();
    }
  }
  await expect(dialog.getByRole('alert')).toContainText('A troca está travada neste casamento');
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
}

async function unlock(page: Page) {
  await couplePanel(page).getByRole('button', { name: 'Liberar trava' }).click();
  const dialog = page.getByRole('dialog', { name: /Liberar a trava da troca de e-.mail\?/ });
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Identidade confirmada (E2E)');
  await dialog.getByRole('button', { name: 'Liberar trava' }).click();
  return dialog;
}

test('a trava das 3 falhas, a liberação do Admin, a troca e a 2ª troca', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wedding = await paidWedding();
  const newEmail = `e2e-novo-${unique()}@exemplo.com`;

  await openAs({ page, role: 'support', weddingId: wedding.weddingId });
  await failThreeTimes({ page, email: newEmail });
  await expect(couplePanel(page)).toContainText('Peça ao Admin para liberar.');
  await expect(helpButton(page)).toBeDisabled();
  await expect(couplePanel(page).getByRole('button', { name: 'Liberar trava' })).toHaveCount(0);

  await openAs({ page, role: 'admin', weddingId: wedding.weddingId });
  await expect(couplePanel(page)).toContainText('3 conferências falharam em 24 h.');
  await expect(couplePanel(page)).not.toContainText('Peça ao Admin');
  await unlock(page);
  await expect(page.getByText('Trava liberada.', { exact: true })).toBeVisible();
  await expect(helpButton(page)).toBeEnabled();

  // Travada de novo dentro das 24 h da liberação: o Admin não libera outra vez.
  await failThreeTimes({ page, email: newEmail });
  const again = await unlock(page);
  await expect(again.getByRole('alert')).toContainText(
    /já foi liberada nas últimas 24\sh\. Tente de novo a partir de \d+ de \p{L}+\.?.* às \d+h/u,
  );
  await again.getByRole('button', { name: 'Cancelar' }).click();

  // Outro casamento, sem a trava: a troca vale e o suporte não faz a 2ª.
  const other = await paidWedding();
  await openAs({ page, role: 'support', weddingId: other.weddingId });
  const changedEmail = `e2e-trocado-${unique()}@exemplo.com`;
  const dialog = await fillChange({ page, email: changedEmail, digits: '4821' });
  await dialog.getByRole('button', { name: /Trocar e-.mail/ }).click();
  await expect(
    page.getByText('E-\u2060mail de acesso trocado. Enviamos o link para o novo e-\u2060mail.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(couplePanel(page)).toContainText(changedEmail);
  await expect(couplePanel(page)).toContainText(
    /Chave Pix e remoção de pessoas travadas até \d+ de .* às \d+h/,
  );
  await expect(helpButton(page)).toBeDisabled();
  await expect(couplePanel(page)).toContainText('Só o Admin pode fazer outra troca.');
  const row = await db.query<{ email: string }>('select email from users where id = $1', [
    other.userId,
  ]);
  expect(row.rows[0]?.email).toBe(changedEmail);

  await openAs({ page, role: 'admin', weddingId: other.weddingId });
  await expect(helpButton(page)).toBeEnabled();
});
