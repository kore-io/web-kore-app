import { expect, test, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail, pixKeyLinkFrom } from './mailpit';
import { signIn } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { randomCpf } from './support/tax-id';

/*
 * Comissões da cerimonialista (E16 da F3; Comissões do indicador RN01, RN02 e RN07): o casal
 * indicado paga a publicação pelo app, a comissão nasce Aguardando liberação, e a
 * cerimonialista a vê na tela Comissões, nas duas abas; liberada pelo banco, ela fica
 * Disponível. O valor vem da API: a tela não calcula nada.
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
}

/** O casal indicado publica no cartão: a comissão nasce com uma parte por parcela (524(1)). */
async function publishReferred({ page, installments }: { page: Page; installments: number }) {
  const plannerEmail = newEmail({ label: `comissoes-${unique()}` });
  const plannerId = await createUser({ db, email: plannerEmail, name: 'Juliana Prado' });
  const referrerId = await createPlanner({
    db,
    userId: plannerId,
    creditName: `Prado ${letters()}`,
  });
  const coupleEmail = newEmail({ label: `comissoes-casal-${unique()}` });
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
    // Pelo link: o casal também aparece em Link de indicação, com a Comissão (E20).
    referralSource: 'referral_link',
  });

  // O casal paga a publicação no cartão, e a rota dev confirma.
  await signIn({ page, email: coupleEmail });
  await page.goto('/app/cobranca/publicar');
  await page.getByLabel('Data de saída do ar').fill(END_DATE_MAX);
  if (installments > 1) await page.getByLabel('Parcelas').selectOption(String(installments));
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
  return { plannerEmail, first, weddingId, paymentId };
}

const money = (cents: number) =>
  `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

test('a publicação paga pelo casal indicado vira comissão na tela da cerimonialista (RN07)', async ({
  page,
  browser,
}) => {
  test.slow();
  const { plannerEmail, first, weddingId } = await publishReferred({ page, installments: 1 });
  const {
    rows: [commission],
  } = await db.query<{ amount_cents: number; base_amount_cents: number }>(
    'select amount_cents, base_amount_cents from commissions where wedding_id = $1',
    [weddingId],
  );
  expect(commission).toBeDefined();

  // A cerimonialista vê a comissão.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const planner = await context.newPage();
  await signInByCode({ page: planner, email: plannerEmail });
  await planner.getByRole('link', { name: 'Comissões' }).first().click();
  await expect(planner).toHaveURL(/\/cerimonialista\/comissoes$/);
  await expect(planner.getByRole('heading', { level: 1, name: 'Comissões' })).toBeVisible();
  const row = planner.getByRole('row').filter({ hasText: first });
  await expect(row.getByText('Publicação')).toBeVisible();
  await expect(row.getByText(money(commission?.base_amount_cents ?? 0))).toBeVisible();
  await expect(row.getByText(money(commission?.amount_cents ?? 0))).toBeVisible();
  await expect(row.getByText('Aguardando liberação')).toBeVisible();
  await expect(row.getByText(/^Prevista para \d{2}\/\d{2}/)).toBeVisible();
  // O percentual só na célula Comissão da linha, "R$ 67,42 (20%)" (371 e 373).
  await expect(row.getByText(/\(\d+%\)/)).toBeVisible();
  await expect(planner.getByText(/%/)).toHaveCount(1);
  await planner.getByRole('button', { name: 'Por casamento' }).click();
  await expect(
    planner
      .getByRole('row')
      .filter({ hasText: first })
      .getByText(/^próxima liberação prevista para \d{2}\/\d{2}/),
  ).toBeVisible();

  // Recebida e liberada pelo banco: Disponível. Sem os dados para receber, o Alert com o Cadastrar e
  // sem a legenda "já pode pedir o repasse" (Repasse RN02 e RN04; 350(11); 358(1)).
  await db.query(
    `update commissions set status = 'available', received_at = coalesce(received_at, now() - interval '1 day'),
            available_at = now() - interval '1 day'
     where wedding_id = $1`,
    [weddingId],
  );
  await planner.reload();
  await expect(
    planner.getByRole('row').filter({ hasText: first }).getByText('Disponível'),
  ).toBeVisible();
  await expect(
    planner.getByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
  ).toBeVisible();
  await expect(planner.getByText('já pode pedir o repasse')).toHaveCount(0);

  // O dinheiro fora das Comissões (Comissões RN08; E20): a Comissão no Link de indicação. (O
  // Resumo de Meus casamentos só aparece com casamentos na lista; ela não colabora neste.)
  const amount = money(commission?.amount_cents ?? 0);
  await planner.goto('/cerimonialista/link-de-indicacao');
  const referred = planner.getByRole('row').filter({ hasText: first });
  await expect(referred.getByText(amount)).toBeVisible();
  await expect(referred.getByText('disponível', { exact: true })).toBeVisible();
  await planner.goto('/cerimonialista/comissoes');

  await planner.getByRole('button', { name: 'Cadastrar' }).click();
  await expect(planner).toHaveURL(/\/cerimonialista\/dados-para-receber$/);

  // Com o CPF e a chave confirmada pelo e-mail, a legenda volta (350(11); Crivo no E17).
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
  await planner.goto('/cerimonialista/comissoes');
  await expect(planner.getByText('já pode pedir o repasse').first()).toBeVisible();
  await expect(
    planner.getByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
  ).toHaveCount(0);

  // Pedir repasse (Repasse RN04; E19): o Dialog com o valor e a chave, o Toast e a lista.
  const available = money(commission?.amount_cents ?? 0);
  await planner.getByRole('button', { name: 'Pedir repasse' }).click();
  const dialog = planner.getByRole('alertdialog', { name: `Pedir o repasse de ${available}?` });
  await expect(dialog.getByText(/^O valor vai para a chave Pix /)).toBeVisible();
  await dialog.getByRole('button', { name: 'Pedir repasse' }).click();
  await expect(
    planner
      .getByRole('region', { name: /^Avisos/ })
      .getByText(`Repasse de ${available} solicitado.`),
  ).toBeVisible();
  const payouts = planner.getByRole('table', { name: 'Repasses' });
  await expect(payouts.getByText('Solicitado')).toBeVisible();
  await expect(payouts.getByText(available)).toBeVisible();
  await expect(planner.getByRole('button', { name: 'Pedir repasse' })).toBeDisabled();
  await expect(
    planner.getByText('Você já tem um repasse em andamento. Veja a situação em Repasses.'),
  ).toBeVisible();
  await context.close();
});

test('a publicação em 12x libera a comissão em partes, e Excluir conta fala em dois repasses (524)', async ({
  page,
  browser,
}) => {
  test.slow();
  const { plannerEmail, first, weddingId, paymentId } = await publishReferred({
    page,
    installments: 12,
  });
  const { rows: parts } = await db.query<{ number: number; cents: number }>(
    `select installment_number as number, amount_cents as cents from commissions
     where wedding_id = $1 order by installment_number`,
    [weddingId],
  );
  expect(parts).toHaveLength(12);
  const total = parts.reduce((sum, part) => sum + part.cents, 0);
  const firstPart = parts[0]?.cents ?? 0;

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const planner = await context.newPage();
  await signInByCode({ page: planner, email: plannerEmail });
  await planner.goto('/cerimonialista/comissoes');
  const row = planner.getByRole('row').filter({ hasText: first });
  await expect(row.getByText('Aguardando liberação')).toBeVisible();
  await expect(row.getByText('Comissão em 12 partes')).toBeVisible();
  await expect(row.getByText(`Falta liberar: ${money(total)}`)).toBeVisible();

  // A parcela 1 entra pela rota dev; o prazo mínimo é adiantado pelo banco.
  const received = await page.request.post(
    `${API_URL}/v1/dev/payments/${paymentId}/installment-received`,
    { data: { installment: 1 }, headers: { Origin: new URL(page.url()).origin } },
  );
  expect(received.ok(), `${received.status()} ${await received.text()}`).toBe(true);
  await expect
    .poll(async () => {
      const { rowCount } = await db.query(
        `update commissions set status = 'available', available_at = now() - interval '1 day'
         where wedding_id = $1 and installment_number = 1 and received_at is not null`,
        [weddingId],
      );
      return rowCount;
    })
    .toBe(1);
  await planner.reload();
  await expect(row.getByText('Liberando em partes')).toBeVisible();
  await expect(row.getByText(`Disponível: ${money(firstPart)}`)).toBeVisible();
  await expect(row.getByText(`Falta liberar: ${money(total - firstPart)}`)).toBeVisible();
  await expect(row.getByText('1 de 12 partes já entrou')).toBeVisible();

  await planner.goto('/conta/excluir');
  const balance = planner.getByRole('region', { name: 'Seu saldo de comissões' });
  const steps = balance.getByRole('listitem');
  await expect(steps).toHaveCount(2);
  await expect(steps.nth(0)).toContainText(`${money(firstPart)} já disponíveis`);
  await expect(steps.nth(1)).toContainText(`${money(total - firstPart)} que ainda vão entrar`);
  await expect(steps.nth(1)).toContainText(/depois da última parte, prevista para \d/);
  await expect(balance.getByText('Entre um repasse e outro, não há pagamento.')).toBeVisible();
  await context.close();
});
