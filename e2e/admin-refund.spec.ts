import { expect, test, type Page } from '@playwright/test';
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
 * As ações de dinheiro do Backoffice (E31 da F3; Cobrança RN02, RN05, RN06 e RN11; decisões
 * 420 e 427), contra a API de verdade: o casal paga a publicação, o gateway confirma um valor
 * menor, o Admin aplica pelo alerta, dá a cortesia, reembolsa e, com o estorno recusado,
 * registra o reembolso feito por fora com o comprovante.
 */

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
const END_DATE = '2027-08-15';

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

test('o Admin aplica o valor menor, dá a cortesia, reembolsa e registra por fora', async ({
  page,
  browser,
}) => {
  test.slow();
  const plannerId = await createUser({
    db,
    email: newEmail({ label: `reembolso-${unique()}` }),
    name: 'Juliana Prado',
  });
  const creditName = `Prado ${letters()}`;
  const referrerId = await createPlanner({ db, userId: plannerId, creditName });
  const coupleEmail = newEmail({ label: `reembolso-casal-${unique()}` });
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
  await page.getByLabel('Data de saída do ar').fill(END_DATE);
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
  const event = async (name: string, data: Record<string, unknown> = {}) => {
    const response = await page.request.post(`${API_URL}/v1/dev/payments/${paymentId}/${name}`, {
      data,
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(response.ok(), `${response.status()} ${await response.text()}`).toBe(true);
  };
  const {
    rows: [payment],
  } = await db.query<{ code: number; amount_cents: number }>(
    'select short_code as code, amount_cents from payments where id = $1',
    [paymentId],
  );
  const code = `P-${String(payment?.code).padStart(4, '0')}`;
  const amount = payment?.amount_cents ?? 0;
  await event('confirm', { amountCents: amount - 1000 });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await context.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });

  // O alerta leva ao detalhe, onde o Admin aplica mesmo assim.
  await openPayment({ page: admin, paymentId, text: 'Aplicar mesmo assim' });
  await admin.goto('/admin/alertas');
  await admin
    .getByRole('row')
    .filter({ hasText: couple })
    .getByRole('link', { name: 'Ver pagamento' })
    .click();
  const detail = admin.getByRole('dialog', { name: `Pagamento ${code}` });
  await detail.getByRole('button', { name: 'Aplicar mesmo assim' }).click();
  const apply = admin.getByRole('dialog', { name: `Aplicar o pagamento ${code} mesmo assim?` });
  await expect(apply).toContainText(/Os R\$\s10,00 de diferença não entram\./);
  await apply.getByRole('textbox', { name: 'Motivo' }).fill('O casal pagou a diferença por fora.');
  await apply.getByRole('button', { name: 'Aplicar mesmo assim' }).click();
  await expect(
    admin.getByText('Pagamento aplicado. O alerta foi resolvido.', { exact: true }),
  ).toBeVisible();

  // A cortesia na aba Cobrança do casamento.
  await admin.goto(`/admin/casamentos/${weddingId}?tab=billing`);
  const table = admin.getByRole('table', { name: 'Pagamentos' });
  const row = table.getByRole('row').filter({ hasText: code });
  await expect(row).toContainText('Pago', { timeout: 20_000 });
  await admin.getByRole('button', { name: 'Estender como cortesia' }).click();
  const courtesy = admin.getByRole('dialog', { name: 'Estender como cortesia' });
  await expect(courtesy).toContainText(/Nova data de saída do ar: \d{2}\/\d{2}\/\d{4}/);
  await courtesy.getByRole('textbox', { name: 'Motivo' }).fill('Falha no envio de convites.');
  await courtesy.getByRole('button', { name: 'Estender' }).click();
  await expect(admin.getByText(/^Data de saída do ar estendida para/)).toBeVisible();
  await expect(admin.getByText(/^Cortesia de 1 mês em .* por Renata Lima$/)).toBeVisible();

  // O Reembolsar da linha: a prévia traz o que o Asaas recebeu (427).
  await row.getByRole('button', { name: 'Reembolsar' }).click();
  const refund = admin.getByRole('dialog', { name: /^Reembolsar R\$/ });
  const received = ((amount - 1000) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  await expect(refund).toContainText(received);
  await expect(refund).toContainText('O site volta a rascunho');
  await expect(refund).toContainText(creditName);
  await refund.getByRole('button', { name: 'Reembolsar' }).click();
  await expect(
    admin.getByText('Reembolso pedido. O status muda quando o gateway confirmar.', { exact: true }),
  ).toBeVisible();
  await expect(row).toContainText('Reembolso pedido', { timeout: 20_000 });
  await expect(row.getByRole('button', { name: 'Reembolsar' })).toBeDisabled();
  await expect(row).toContainText(/Reembolso já pedido em \d{2}\/\d{2}\./);

  // O estorno recusado: o Admin registra o reembolso feito por fora, com o comprovante.
  // O estorno só desiste na 4ª tentativa (1 h, 6 h e 24 h depois; Pagamentos RN05): o teste
  // põe o pagamento nela, e a recusa seguinte abre o alerta.
  await expect(async () => {
    const { rows } = await db.query<{ attempts: number }>(
      'select refund_attempts as attempts from payments where id = $1',
      [paymentId],
    );
    expect(rows[0]?.attempts).toBeGreaterThan(0);
  }).toPass({ timeout: 30_000 });
  await db.query('update payments set refund_attempts = 4 where id = $1', [paymentId]);
  await event('refund-failed');
  await openPayment({ page: admin, paymentId, text: 'Registrar reembolso feito por fora' });
  await admin.getByRole('button', { name: 'Registrar reembolso feito por fora' }).click();
  const manual = admin.getByRole('dialog', {
    name: `Registrar o reembolso de ${code} feito por fora`,
  });
  await manual.getByLabel('Comprovante').setInputFiles({
    name: 'comprovante.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 comprovante'),
  });
  await manual.getByRole('textbox', { name: 'Motivo' }).fill('Devolvido por Pix em 20/09.');
  await manual.getByRole('button', { name: 'Registrar reembolso' }).click();
  await expect(admin.getByText('Reembolso registrado.', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  const done = admin.getByRole('dialog', { name: `Pagamento ${code}` });
  await expect(done).toContainText('Reembolso feito por fora: Devolvido por Pix em 20/09.');
  const download = admin.waitForEvent('download');
  await done.getByRole('button', { name: 'Ver comprovante' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  await context.close();
});

/** Abre o detalhe até a ação aparecer: o gateway chega por fila. */
async function openPayment({
  page,
  paymentId,
  text,
}: {
  page: Page;
  paymentId: string;
  text: string;
}) {
  await expect(async () => {
    await page.goto(`/admin/cobranca/${paymentId}`);
    await expect(page.getByRole('button', { name: text })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}
