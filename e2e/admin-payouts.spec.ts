import { expect, test, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail, pixKeyLinkFrom } from './mailpit';
import { expectSignedIn, signIn, toast } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { releaseFirstPart } from './support/commissions';
import { createStaff, signInStaff } from './support/staff';
import { randomCpf } from './support/tax-id';

/*
 * A fila de Repasses do Backoffice (E33 da F3; Backoffice - cobrança RN09; decisão 424), contra
 * a API de verdade: quem indica pede o repasse, o Admin recusa, o pedido volta, fica retido com a
 * comissão bloqueada, é liberado e pago; a aba Repasses do cadastro mostra tudo; o suporte não
 * entra.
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

async function reason({ page, title, button }: { page: Page; title: RegExp; button: string }) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog
    .getByRole('textbox', { name: 'Motivo' })
    .fill('Conferido no teste de ponta a ponta.');
  await dialog.getByRole('button', { name: button, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test('o Admin recusa, libera e paga o repasse de quem indica; o suporte não entra', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const name = `Juliana ${letters()}`;
  const plannerEmail = newEmail({ label: `repasses-${unique()}` });
  const plannerId = await createUser({ db, email: plannerEmail, name });
  const referrerId = await createPlanner({
    db,
    userId: plannerId,
    creditName: `Prado ${letters()}`,
  });
  const coupleEmail = newEmail({ label: `repasses-casal-${unique()}` });
  const ownerId = await createUser({ db, email: coupleEmail, name: 'Ana Souza' });
  const first = `Ana${letters()}`;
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
  const confirm = await page.request.post(`${API_URL}/v1/dev/payments/${paymentId}/confirm`, {
    data: {},
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(confirm.ok(), `${confirm.status()} ${await confirm.text()}`).toBe(true);
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
  await releaseFirstPart({ db, page, paymentId });

  // Quem indica cadastra o CPF e a chave Pix e pede o repasse.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const planner = await context.newPage();
  await signInByCode({ page: planner, email: plannerEmail });
  await planner.goto('/cerimonialista/dados-para-receber');
  await planner.getByRole('textbox', { name: 'CPF ou CNPJ' }).fill(randomCpf());
  await planner
    .getByRole('combobox', { name: 'Tipo de chave' })
    .selectOption({ label: 'E-\u2060mail' });
  await planner.getByRole('textbox', { name: 'Chave Pix' }).fill(plannerEmail);
  const since = new Date(Date.now() - 1000);
  await planner.getByRole('button', { name: 'Salvar dados' }).click();
  const message = await latestEmail({ request: planner.request, to: plannerEmail, since });
  await planner.goto(pixKeyLinkFrom({ email: message }));
  await expect(planner.getByRole('region', { name: 'Chave Pix' }).getByText('Ativa')).toBeVisible();
  const request = async () => {
    await planner.goto('/cerimonialista/comissoes');
    await planner.getByRole('button', { name: 'Pedir repasse' }).click();
    const dialog = planner.getByRole('alertdialog', { name: /^Pedir o repasse de/ });
    await dialog.getByRole('button', { name: 'Pedir repasse' }).click();
    await expect(dialog).toBeHidden();
  };
  await request();

  // O Admin: a fila pela aba da área.
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await other.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });
  await admin
    .getByRole('navigation', { name: 'Menu principal' })
    .getByRole('link', { name: 'Cerimonialistas' })
    .click();
  await admin.getByRole('link', { name: /^Repasses \d/ }).click();
  await expect(admin).toHaveURL(/\/admin\/cerimonialistas\/repasses$/);
  await expect(admin).toHaveTitle('Repasses · Backoffice do Kore');
  await expect(admin.getByRole('heading', { level: 1, name: 'Cerimonialistas' })).toBeVisible();
  const table = admin.getByRole('table', { name: 'Repasses' });
  // Na fila, quem indica vem pelo nome da pessoa (436).
  const row = table.getByRole('row').filter({ hasText: name });
  // A fila é de todos os testes: o pedido novo pode estar numa página adiante.
  const find = async () => {
    const next = admin.getByRole('button', { name: 'Próxima' });
    const summary = admin.getByText(/^Mostrando /);
    await expect(table).toBeVisible();
    // Sem a paginação (uma página só) não há botão a esperar.
    while ((await row.count()) === 0 && (await next.count()) > 0 && (await next.isEnabled())) {
      // A página de antes fica na tela até a nova chegar; o resumo vem com ela.
      const shown = (await summary.textContent()) ?? '';
      await next.click();
      await expect(summary).not.toHaveText(shown);
    }
    await expect(row.first()).toBeVisible();
  };

  // Recusar: vai ao Histórico com o motivo.
  await find();
  await expect(row).toContainText('Cerimonialista');
  await row.getByRole('button', { name: 'Recusar' }).click();
  await reason({ page: admin, title: /^Recusar o repasse de/, button: 'Recusar' });
  await expect(
    toast({ page: admin, text: 'Repasse recusado. As comissões voltaram a Disponível.' }),
  ).toBeVisible();
  await admin.getByRole('link', { name: 'Histórico' }).click();
  await find();
  await expect(row).toContainText('Recusado');
  await expect(row).toContainText('Conferido no teste de ponta a ponta.');

  // Pedido de novo, a comissão bloqueada retém o repasse.
  await request();
  const statement = admin.getByRole('table', { name: 'Comissões' });
  const commission = statement.getByRole('row').filter({ hasText: first }).first();
  const toggle = async (action: 'Bloquear' | 'Desbloquear') => {
    await admin.goto(`/admin/cerimonialistas/${referrerId}?tab=commissions`);
    await commission.getByRole('button', { name: `${action} comissão` }).click();
    await reason({ page: admin, title: new RegExp(`^${action} a comissão de`), button: action });
  };
  await toggle('Bloquear');
  await admin.goto('/admin/cerimonialistas/repasses?tab=held');
  await find();
  await expect(row).toContainText(`Comissão bloqueada: ${first} e Marcos`);
  await expect(row.getByRole('button', { name: 'Liberar' })).toBeDisabled();
  await toggle('Desbloquear');
  await admin.goto('/admin/cerimonialistas/repasses?tab=held');
  await find();
  await row.getByRole('button', { name: 'Liberar' }).click();
  const release = admin.getByRole('dialog', {
    name: `Liberar o repasse de ${name}?`,
  });
  await release.getByRole('button', { name: 'Liberar', exact: true }).click();
  await expect(toast({ page: admin, text: 'Repasse liberado.' })).toBeVisible();

  // Pagar: fica em processamento até o Asaas confirmar.
  await admin.getByRole('link', { name: 'Solicitados' }).click();
  await find();
  await row.getByRole('button', { name: 'Pagar' }).click();
  const pay = admin.getByRole('dialog', { name: /^Pagar R\$/ });
  await pay.getByRole('button', { name: 'Pagar pelo Asaas' }).click();
  await expect(
    toast({ page: admin, text: 'Pix enviado. O status muda para Pago quando o Asaas confirmar.' }),
  ).toBeVisible();
  await expect(row.first()).toContainText(/Em processamento|Pago/);

  // A aba Repasses do cadastro.
  await admin.goto(`/admin/cerimonialistas/${referrerId}?tab=payouts`);
  const payouts = admin.getByRole('table', { name: 'Repasses' });
  await expect(payouts.getByRole('row')).toHaveCount(3);
  await expect(payouts).toContainText('Recusado');
  await expect(
    admin.getByText('Somente leitura. A chave Pix só pode ser trocada na conta de quem indica.'),
  ).toBeVisible();
  await expect(admin.getByRole('table', { name: 'Histórico de trocas' })).toContainText('Ativa');
  await context.close();
  await other.close();

  // O suporte: nem a fila nem as abas.
  const third = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const support = await third.newPage();
  const bruno = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page: support, email: bruno.email });
  await support.goto('/admin/cerimonialistas/repasses');
  await expect(support.getByText('Só o admin acessa os repasses.')).toBeVisible();
  await support.goto(`/admin/cerimonialistas/${referrerId}?tab=payouts`);
  await expect(support.getByRole('table', { name: 'Casamentos' })).toBeVisible({ timeout: 20_000 });
  await expect(support.getByRole('link', { name: 'Repasses', exact: true })).toHaveCount(0);
  await third.close();
});
