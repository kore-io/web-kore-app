import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { newEmail } from './mailpit';
import { signIn } from './support/app';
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
 * A Cobrança do Backoffice (E30 da F3; Cobrança RN01, RN03, RN04 e RN07; decisão 419), contra
 * a API de verdade: o casal indicado paga a publicação no cartão, a rota dev confirma e depois
 * contesta, e o Admin acha o pagamento na lista do mês, abre o detalhe e exporta o CSV.
 */

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
const END_DATE_MAX = '2028-05-15';

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

test('o Admin vê o pagamento na lista e no detalhe, a contestação e o CSV; o suporte não', async ({
  page,
  browser,
}) => {
  test.slow();
  const plannerId = await createUser({
    db,
    email: newEmail({ label: `cobranca-${unique()}` }),
    name: 'Juliana Prado',
  });
  const creditName = `Prado ${letters()}`;
  const referrerId = await createPlanner({ db, userId: plannerId, creditName });
  const coupleEmail = newEmail({ label: `cobranca-casal-${unique()}` });
  const ownerId = await createUser({ db, email: coupleEmail, name: 'Ana Souza' });
  const first = `Ana${letters()}`;
  const couple = `${first} & Marcos`;
  const weddingId = await createWedding({
    db,
    partners: [first, 'Marcos Lima'],
    eventDate: '2027-05-15',
    city: 'São Paulo',
    status: 'draft',
    createdByUserId: ownerId,
    owners: [ownerId, null],
    referrerId,
    referralSource: 'referral_link',
  });

  // O casal paga a publicação no cartão, em 1x, e a rota dev confirma.
  await signIn({ page, email: coupleEmail });
  await page.goto('/app/cobranca/publicar');
  await page.getByLabel('Data de saída do ar').fill(END_DATE_MAX);
  await page.getByLabel('Número do cartão').fill('4111111111111111');
  await page.getByLabel('Nome impresso no cartão').fill('ANA SOUZA');
  await page.getByLabel('Validade').fill('0829');
  await page.getByLabel('CVV').fill('123');
  await page.getByLabel('Nome completo').fill('Ana Souza');
  await page.getByLabel('CPF').fill('52998224725');
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/v1/weddings/${weddingId}/payments`),
  );
  await page.getByRole('button', { name: 'Pagar e publicar' }).click();
  const { paymentId } = (await (await created).json()) as { paymentId: string };
  const event = async (name: 'confirm' | 'dispute') => {
    const response = await page.request.post(`${API_URL}/v1/dev/payments/${paymentId}/${name}`, {
      data: {},
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(response.ok(), `${response.status()} ${await response.text()}`).toBe(true);
  };
  await event('confirm');
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
  const {
    rows: [payment],
  } = await db.query<{ code: number; amount_cents: number }>(
    'select short_code as code, amount_cents from payments where id = $1',
    [paymentId],
  );
  const code = `P-${String(payment?.code).padStart(4, '0')}`;
  const money = `R$ ${((payment?.amount_cents ?? 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

  // O Admin, no mês corrente.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await context.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });
  await admin
    .getByRole('navigation', { name: 'Menu principal' })
    .getByRole('link', { name: 'Cobrança' })
    .click();
  const table = admin.getByRole('table', { name: 'Cobrança' });
  const row = table.getByRole('row').filter({ hasText: couple });
  await expect(row).toContainText(code, { timeout: 20_000 });
  await expect(row).toContainText('Publicação');
  await expect(row).toContainText(money);
  await expect(row).toContainText('Cartão 1x');
  await expect(row).toContainText('Pago');

  await row.getByRole('link', { name: code }).click();
  const dialog = admin.getByRole('dialog', { name: `Pagamento ${code}` });
  await expect(dialog).toContainText('CPF final 4725');
  await expect(dialog).toContainText(creditName);
  await expect(dialog).toContainText('Aguardando liberação');
  await expect(dialog).toContainText('De ');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(dialog).toBeHidden();

  // O CSV do mês traz o pagamento.
  await admin.getByRole('button', { name: 'Exportar CSV' }).click();
  const download = admin.waitForEvent('download');
  await admin.getByRole('dialog').getByRole('button', { name: 'Baixar CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^kore-pagamentos-.*\.csv$/);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain(code);
  expect(csv).toContain(couple);

  // A contestação: o selo, o prazo da defesa e a comissão retida.
  await event('dispute');
  await expect(async () => {
    await admin.goto(`/admin/cobranca/${paymentId}`);
    await expect(admin.getByRole('dialog')).toContainText('Contestado', { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const disputed = admin.getByRole('dialog');
  await expect(disputed).toContainText(/até \d{2}\/\d{2}\/\d{4}, no Asaas/);
  await expect(disputed).toContainText('Retida');
  await context.close();

  // O suporte não vê a Cobrança (RN01).
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const support = await other.newPage();
  const bruno = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page: support, email: bruno.email });
  await support.goto(`/admin/cobranca/${paymentId}`);
  await expect(support.getByText('Só o admin acessa a cobrança.')).toBeVisible();
  await other.close();
});
