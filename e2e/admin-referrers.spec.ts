import { expect, test, type Page } from '@playwright/test';
import { newEmail } from './mailpit';
import { signIn, toast } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';
import { randomCpf } from './support/tax-id';

/*
 * As Cerimonialistas no Backoffice (E32 da F3; Backoffice - cobrança RN08; decisão 423), contra
 * a API de verdade: o casal indicado paga a publicação, o Admin acha o cadastro, vê o casamento
 * e a comissão, bloqueia e desbloqueia a comissão e o acesso, ajusta (com a sessão recente) e
 * corrige o CPF; o suporte só lê.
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

async function reason({ page, title, button }: { page: Page; title: RegExp; button: string }) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog
    .getByRole('textbox', { name: 'Motivo' })
    .fill('Conferido no teste de ponta a ponta.');
  await dialog.getByRole('button', { name: button, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('o Admin cuida do cadastro e das comissões de quem indica; o suporte só lê', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const name = `Juliana ${letters()}`;
  const plannerId = await createUser({
    db,
    email: newEmail({ label: `cerimonialista-${unique()}` }),
    name,
  });
  const referrerId = await createPlanner({
    db,
    userId: plannerId,
    creditName: `Prado ${letters()}`,
  });
  const coupleEmail = newEmail({ label: `cerimonialista-casal-${unique()}` });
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

  // O casal paga a publicação no cartão, em 1x, e a rota dev confirma: a comissão nasce.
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
  const confirmed = await page.request.post(`${API_URL}/v1/dev/payments/${paymentId}/confirm`, {
    data: {},
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(confirmed.ok(), `${confirmed.status()} ${await confirmed.text()}`).toBe(true);
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });

  // O Admin: a lista, pela busca.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await context.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });
  await admin
    .getByRole('navigation', { name: 'Menu principal' })
    .getByRole('link', { name: 'Cerimonialistas' })
    .click();
  await expect(admin).toHaveTitle('Cerimonialistas · Backoffice do Kore');
  await expect(admin.getByRole('checkbox', { name: 'Com repasse pedido' })).toBeVisible();
  await admin.getByRole('searchbox', { name: /^Nome ou e.{0,2}mail$/ }).fill(name);
  const table = admin.getByRole('table', { name: 'Cerimonialistas' });
  const row = table.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('Ativo', { timeout: 20_000 });
  await expect(admin.getByText('1 cerimonialista', { exact: true })).toBeVisible();

  // O detalhe: o casamento e a comissão que nasceu.
  await row.getByRole('link', { name }).click();
  await expect(admin.getByRole('heading', { level: 1, name })).toBeVisible();
  const weddings = admin.getByRole('table', { name: 'Casamentos' });
  await expect(weddings.getByRole('row').filter({ hasText: couple })).toContainText(
    'Link de indicação',
  );
  await admin.getByRole('navigation').getByRole('link', { name: 'Comissões' }).click();
  const statement = admin.getByRole('table', { name: 'Comissões' });
  const commission = statement.getByRole('row').filter({ hasText: couple }).first();
  await expect(commission).toContainText('Publicação');
  await expect(commission).toContainText('(20%)');
  await expect(commission).toContainText('Aguardando liberação');
  await expect(commission.getByRole('link', { name: /^P-\d{4,}$/ })).toBeVisible();

  // Bloquear e desbloquear a comissão.
  await commission.getByRole('button', { name: 'Bloquear comissão' }).click();
  await reason({ page: admin, title: /^Bloquear a comissão de/, button: 'Bloquear' });
  await expect(toast({ page: admin, text: 'Comissão bloqueada.' })).toBeVisible();
  await expect(commission).toContainText('Bloqueio do Admin');
  await commission.getByRole('button', { name: 'Desbloquear comissão' }).click();
  await reason({ page: admin, title: /^Desbloquear a comissão de/, button: 'Desbloquear' });
  await expect(toast({ page: admin, text: 'Comissão desbloqueada.' })).toBeVisible();
  await expect(commission).toContainText('Aguardando liberação');

  // Somar pede a sessão recente: o Entrar do Backoffice, e de volta a pessoa pede de novo.
  const adjust = async () => {
    await admin.getByRole('button', { name: 'Ajustar comissão' }).click();
    const dialog = admin.getByRole('dialog', { name: `Ajustar a comissão de ${name}` });
    await dialog.getByRole('textbox', { name: 'Valor' }).fill('50,00');
    await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Bônus combinado com a assessoria.');
    await dialog.getByRole('button', { name: 'Ajustar', exact: true }).click();
  };
  await db.query(
    `update sessions set authenticated_at = now() - interval '1 hour' where user_id = $1`,
    [staff.userId],
  );
  await adjust();
  await expect(admin.getByText('Por segurança, entre de novo para continuar.')).toBeVisible();
  await admin.getByRole('button', { name: 'Entrar com o Google' }).click();
  await admin.getByLabel('E-mail').fill(staff.email);
  await admin.getByRole('button', { name: 'Entrar' }).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/cerimonialistas/${referrerId}`), {
    timeout: 20_000,
  });
  await expect(statement.getByRole('row').filter({ hasText: 'Ajuste manual' })).toHaveCount(0);
  await adjust();
  await expect(toast({ page: admin, text: 'Comissão ajustada.' })).toBeVisible();
  const manual = statement.getByRole('row').filter({ hasText: 'Ajuste manual' });
  await expect(manual).toContainText('Bônus combinado com a assessoria.');
  await expect(manual).toContainText('por Renata Lima');
  await expect(manual).toContainText('Soma no próximo repasse');

  // Corrigir o documento.
  const taxId = randomCpf();
  await admin.getByRole('button', { name: 'Corrigir CPF ou CNPJ' }).click();
  const correct = admin.getByRole('dialog', { name: `Corrigir o CPF ou CNPJ de ${name}` });
  await correct.getByRole('textbox', { name: 'CPF ou CNPJ' }).fill(taxId);
  await correct.getByRole('textbox', { name: 'Motivo' }).fill('Erro de digitação no cadastro.');
  await correct.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(toast({ page: admin, text: 'CPF ou CNPJ corrigido.' })).toBeVisible();
  await expect(admin.getByRole('main')).not.toContainText('CPF ou CNPJ —');
  await expect(admin.getByRole('main')).not.toContainText(taxId);

  // Bloquear e desbloquear o acesso.
  await admin.getByRole('button', { name: 'Bloquear', exact: true }).click();
  await reason({ page: admin, title: new RegExp(`^Bloquear ${name}`), button: 'Bloquear' });
  await expect(toast({ page: admin, text: 'Acesso bloqueado.' })).toBeVisible();
  await expect(admin.getByText(/Bloqueio de \d{2}\/\d{2}\/\d{4} por Renata Lima/)).toBeVisible();
  await expect(admin.getByText('Motivo: Conferido no teste de ponta a ponta.')).toBeVisible();
  await admin.getByRole('button', { name: 'Desbloquear', exact: true }).click();
  await reason({ page: admin, title: new RegExp(`^Desbloquear ${name}`), button: 'Desbloquear' });
  await expect(toast({ page: admin, text: 'Acesso desbloqueado.' })).toBeVisible();
  await expect(admin.getByRole('button', { name: 'Bloquear', exact: true })).toBeVisible();
  await context.close();

  // O suporte vê o cadastro e o extrato, sem botões, sem o repasse e sem o código do pagamento.
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const support = await other.newPage();
  const bruno = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page: support, email: bruno.email });
  await support.goto('/admin/cerimonialistas');
  await expect(support.getByRole('searchbox', { name: /^Nome ou e.{0,2}mail$/ })).toBeVisible();
  await expect(support.getByRole('checkbox', { name: 'Com repasse pedido' })).toHaveCount(0);
  await support.goto(`/admin/cerimonialistas/${referrerId}?tab=commissions`);
  const read = support.getByRole('table', { name: 'Comissões' });
  await expect(read.getByRole('row').filter({ hasText: couple }).first()).toContainText(
    'Publicação',
    { timeout: 20_000 },
  );
  await expect(read.getByRole('row').filter({ hasText: couple }).first()).toContainText(/P-\d{4,}/);
  await expect(read.getByRole('link', { name: /^P-\d{4,}$/ })).toHaveCount(0);
  for (const button of [
    'Ajustar comissão',
    'Bloquear',
    'Bloquear comissão',
    'Corrigir CPF ou CNPJ',
  ]) {
    await expect(support.getByRole('button', { name: button, exact: true })).toHaveCount(0);
  }
  await expect(support.getByRole('main')).not.toContainText(taxId);
  await other.close();
});
