import { expect, test, type Browser, type Page } from '@playwright/test';
import { SITE_ORIGIN } from '../playwright.config';
import { codeFrom, latestEmail, newEmail } from './mailpit';
import { expectSignedIn, signIn, toast, APP } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';
import { TODAY_SQL } from './support/today';

/*
 * O E2E de ponta a ponta da F3 (E35; plano do front da F3), contra a API local de verdade: as
 * jornadas que atravessam o casal, a cerimonialista, o Backoffice e o convidado. Cada tela tem
 * o E2E dela; aqui se confere a passagem de uma para a outra. O dinheiro passa pela rota dev.
 */

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
const END_DATE_MAX = '2028-05-15';
const BANNER = 'O site foi bloqueado. O suporte atende em suporte@kore.com.br.';
const EXPIRED = 'Este site não está mais disponível.';
const UNAVAILABLE = 'Este site não está disponível no momento.';

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

async function signInByCode({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
  await expectSignedIn({ page });
}

/** Um casal com o login e o casamento em rascunho; `referrerId` para o casal indicado. */
async function newCouple({ label, referrerId }: { label: string; referrerId?: string }) {
  const email = newEmail({ label: `${label}-${unique()}` });
  const ownerId = await createUser({ db, email, name: 'Ana Souza' });
  const first = `Ana${letters()}`;
  const weddingId = await createWedding({
    db,
    partners: [first, 'Marcos Lima'],
    eventDate: '2027-05-15',
    city: 'São Paulo',
    status: 'draft',
    createdByUserId: ownerId,
    owners: [ownerId, null],
    ...(referrerId && { referrerId, referralSource: 'referral_link' as const }),
  });
  const {
    rows: [row],
  } = await db.query<{ slug: string }>('select slug from weddings where id = $1', [weddingId]);
  return { email, weddingId, first, couple: `${first} & Marcos`, slug: row?.slug ?? '' };
}

async function devEvent({
  page,
  paymentId,
  event,
}: {
  page: Page;
  paymentId: string;
  event: 'confirm' | 'refund';
}) {
  const response = await page.request.post(`${API_URL}/v1/dev/payments/${paymentId}/${event}`, {
    data: {},
    headers: APP,
  });
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBe(true);
}

/** No Publicar ou no adiamento: o Pix e quem paga; devolve o id do pagamento criado. */
async function payWithPix({
  page,
  weddingId,
  button,
}: {
  page: Page;
  weddingId: string;
  button: string;
}) {
  await page.locator('label', { hasText: 'Pix à vista · 3% de desconto' }).click();
  await page.getByLabel('Nome completo').fill('Ana Souza');
  await page.getByLabel('CPF').fill('52998224725');
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith(`/v1/weddings/${weddingId}/payments`),
  );
  await page.getByRole('button', { name: button }).click();
  const response = await created;
  expect(response.status(), await response.text()).toBe(201);
  const { paymentId } = (await response.json()) as { paymentId: string };
  await expect(page).toHaveURL(/\/app\/cobranca\/pix$/);
  return paymentId;
}

const codeOf = async (paymentId: string) => {
  const {
    rows: [payment],
  } = await db.query<{ code: number }>('select short_code as code from payments where id = $1', [
    paymentId,
  ]);
  return `P-${String(payment?.code).padStart(4, '0')}`;
};

async function newStaffPage({
  browser,
  role,
  name,
}: {
  browser: Browser;
  role: 'admin' | 'support';
  name: string;
}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const staff = await createStaff({ db, role, name });
  await signInStaff({ page, email: staff.email });
  return { context, page };
}

test('o casal indicado publica com Pix e desiste: a comissão nasce, o Admin vê e ela é estornada', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const plannerEmail = newEmail({ label: `jornada-${unique()}` });
  const plannerId = await createUser({ db, email: plannerEmail, name: `Juliana ${letters()}` });
  const referrerId = await createPlanner({
    db,
    userId: plannerId,
    creditName: `Prado ${letters()}`,
  });
  const wedding = await newCouple({ label: 'jornada-casal', referrerId });

  // 1. O casal publica com Pix, e a rota dev confirma.
  await signIn({ page, email: wedding.email });
  await page.goto('/app/cobranca/publicar');
  await page.getByLabel('Data de saída do ar').fill(END_DATE_MAX);
  const paymentId = await payWithPix({
    page,
    weddingId: wedding.weddingId,
    button: 'Pagar e publicar',
  });
  await devEvent({ page, paymentId, event: 'confirm' });
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
  const code = await codeOf(paymentId);

  // 2. A cerimonialista vê a comissão Aguardando liberação.
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const planner = await other.newPage();
  await signInByCode({ page: planner, email: plannerEmail });
  await planner.goto('/cerimonialista/comissoes');
  const commission = planner.getByRole('row').filter({ hasText: wedding.first });
  await expect(commission).toContainText('Aguardando liberação');

  // 3. O Admin vê o pagamento, com a comissão.
  const admin = await newStaffPage({ browser, role: 'admin', name: 'Renata Lima' });
  await admin.page.goto(`/admin/cobranca/${paymentId}`);
  const detail = admin.page.getByRole('dialog', { name: `Pagamento ${code}` });
  await expect(detail).toContainText('Pago', { timeout: 20_000 });
  await expect(detail).toContainText('Aguardando liberação');

  // 4. O casal desiste, e o estorno é confirmado.
  await page.goto('/app/cobranca');
  await page.getByRole('button', { name: 'Desistir e pedir reembolso' }).click();
  const withdraw = page.getByRole('dialog', { name: 'Desistir da publicação?' });
  await expect(withdraw).toContainText('por Pix, para a conta que pagou.');
  await withdraw.getByRole('button', { name: 'Desistir e pedir reembolso' }).click();
  await expect(
    toast({ page, text: 'Reembolso pedido. O site voltou a ser rascunho.' }),
  ).toBeVisible();
  await devEvent({ page, paymentId, event: 'refund' });
  await expect(async () => {
    await page.reload();
    await expect(
      page.getByRole('table', { name: 'Pagamentos' }).getByText('Reembolsado'),
    ).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  // 5. A comissão fica Estornada, para a cerimonialista e para o Admin.
  await expect(async () => {
    await planner.reload();
    await expect(commission.first()).toContainText('Estornada', { timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await admin.page.reload();
  await expect(detail).toContainText('Reembolsado', { timeout: 20_000 });
  await expect(detail).toContainText('Estornada');
  await admin.context.close();
  await other.close();
});

test('a extensão no expirado: o convidado vê o site fora do ar, o casal renova e o Admin vê', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const wedding = await newCouple({ label: 'jornada-expirado' });
  await db.query(
    `update weddings set status = 'expired', event_date = ${TODAY_SQL} - 60,
       published_at = now() - interval '90 days', publication_source = 'payment',
       end_date = ${TODAY_SQL} - 20, paid_through = ${TODAY_SQL} - 20,
       grace_until = ${TODAY_SQL} - 13, expired_at = ${TODAY_SQL} - 12
     where id = $1`,
    [wedding.weddingId],
  );
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const site = await guest.newPage();
  await site.goto(`${SITE_ORIGIN}/${wedding.slug}`);
  await expect(site.getByRole('heading', { level: 1, name: EXPIRED })).toBeVisible();

  await signIn({ page, email: wedding.email });
  await page.goto('/app');
  await page.locator('.kore-lifecycle-banner').getByRole('link', { name: 'Renovar' }).click();
  const {
    rows: [target],
  } = await db.query<{ day: string }>(`select to_char(${TODAY_SQL} + 60, 'YYYY-MM-DD') as day`);
  await page.getByLabel('Nova data de saída do ar').fill(target?.day ?? '');
  const paymentId = await payWithPix({
    page,
    weddingId: wedding.weddingId,
    button: 'Pagar e renovar',
  });
  await devEvent({ page, paymentId, event: 'confirm' });
  await expect(page).toHaveURL(/\/app\/cobranca$/, { timeout: 20_000 });

  // O site volta ao ar para o convidado, e o Admin vê a extensão paga.
  await expect(async () => {
    await site.reload();
    await expect(site.getByRole('heading', { name: EXPIRED })).toHaveCount(0, { timeout: 3_000 });
    await expect(site.getByText(wedding.first).first()).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const admin = await newStaffPage({ browser, role: 'admin', name: 'Renata Lima' });
  await admin.page.goto(`/admin/casamentos/${wedding.weddingId}?tab=billing`);
  const row = admin.page
    .getByRole('table', { name: 'Pagamentos' })
    .getByRole('row')
    .filter({ hasText: await codeOf(paymentId) });
  await expect(row).toContainText('Extensão', { timeout: 20_000 });
  await expect(row).toContainText('Pago');
  await admin.context.close();
  await guest.close();
});

test('o bloqueio pelo Backoffice, visto pelo casal e pelo convidado, e o Ver como o casal', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const wedding = await newCouple({ label: 'jornada-bloqueio' });
  await db.query(
    `update weddings set status = 'published', event_date = ${TODAY_SQL} + 60,
       end_date = ${TODAY_SQL} + 150, paid_through = ${TODAY_SQL} + 150,
       published_at = now(), publication_source = 'payment'
     where id = $1`,
    [wedding.weddingId],
  );
  await signIn({ page, email: wedding.email });
  const party = (await (
    await page.request.post(`${API_URL}/v1/weddings/${wedding.weddingId}/parties`, {
      headers: APP,
      data: { name: 'Família Moreira', guests: [{ name: 'Célia Moreira' }] },
    })
  ).json()) as { link: { url: string } };
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const site = await guest.newPage();
  await site.goto(party.link.url);
  await expect(site.getByText('Convite para Família Moreira')).toBeVisible();

  // O Admin abre o Ver como o casal e sai.
  const admin = await newStaffPage({ browser, role: 'admin', name: 'Renata Lima' });
  const detail = `/admin/casamentos/${wedding.weddingId}`;
  await admin.page.goto(detail);
  await admin.page.getByRole('button', { name: 'Ver como o casal' }).click();
  const view = admin.page.getByRole('dialog', { name: `Ver como ${wedding.first} e Marcos` });
  await view.getByRole('textbox', { name: 'Motivo' }).fill('Casal pediu ajuda (E2E)');
  await view.getByRole('button', { name: 'Abrir' }).click();
  const seeing = admin.page.getByText(
    `Você está vendo como ${wedding.first} e Marcos · Somente leitura`,
  );
  await expect(seeing).toBeVisible();
  await admin.page.goto(`/admin/ver-como/${wedding.weddingId}/convidados`);
  await expect(admin.page.getByRole('link', { name: 'Família Moreira' })).toBeVisible();
  await admin.page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(admin.page).toHaveURL(new RegExp(`${detail}$`));

  // Bloqueia: o casal lê a faixa; o convidado vê a página neutra, que não fala em bloqueio.
  const act = async (button: 'Bloquear' | 'Desbloquear') => {
    await admin.page.getByRole('button', { name: button, exact: true }).click();
    const dialog = admin.page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Denúncia de conteúdo (E2E)');
    await dialog.getByRole('button', { name: button, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  await act('Bloquear');
  await page.goto('/app');
  await expect(page.locator('.kore-lifecycle-banner')).toHaveText(BANNER);
  await site.goto(party.link.url);
  await expect(site.getByRole('heading', { level: 1, name: UNAVAILABLE })).toBeVisible();
  await expect(site.getByText(/bloquead|Moreira/i)).toHaveCount(0);

  // Desbloqueia: os dois voltam.
  await act('Desbloquear');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.getByText(BANNER)).toHaveCount(0);
  await site.goto(party.link.url);
  await expect(site.getByText('Convite para Família Moreira')).toBeVisible();
  await admin.context.close();
  await guest.close();
});
