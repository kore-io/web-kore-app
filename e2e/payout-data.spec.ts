import { expect, test, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail, pixKeyLinkFrom } from './mailpit';
import { expectSignedIn } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  unique,
  type Db,
} from './support/backoffice';
import { randomCpf } from './support/tax-id';

/*
 * Dados para receber (E17 e E18 da F3; Repasse RN02 e RN03): a cerimonialista abre pelo menu
 * do usuário, cadastra o CPF e a primeira chave, confirma pelo link do e-mail (Mailpit) e vê a
 * chave Ativa; troca a chave, confirma a troca e vê a carência; cancela a troca e vê o
 * Histórico. Outra conta com o mesmo CPF recebe o TAX_ID_IN_USE no campo.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');
const MISSING = 'Cadastre seu CPF ou CNPJ e sua chave Pix para receber.';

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

async function newPlanner({ label }: { label: string }) {
  const email = newEmail({ label: `${label}-${unique()}` });
  const userId = await createUser({ db, email, name: 'Juliana Prado' });
  await createPlanner({ db, userId, creditName: `Prado ${letters()}` });
  return email;
}

async function openPayoutData({ page }: { page: Page }) {
  await page.getByRole('button', { name: 'Menu do usuário' }).click();
  await page.getByRole('menuitem', { name: 'Dados para receber' }).click();
  await expect(page).toHaveURL(/\/cerimonialista\/dados-para-receber$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dados para receber' })).toBeVisible();
}

/** Abre o link do último e-mail da chave e espera o Toast. */
async function confirmByEmail({
  page,
  email,
  since,
  toast,
}: {
  page: Page;
  email: string;
  since: Date;
  toast: RegExp | string;
}) {
  const message = await latestEmail({ request: page.request, to: email, since });
  await page.goto(pixKeyLinkFrom({ email: message }));
  await expect(page.getByRole('region', { name: /^Avisos/ }).getByText(toast)).toBeVisible();
  await expect(page).toHaveURL(/\/cerimonialista\/dados-para-receber$/);
}

test('o CPF e a primeira chave, a confirmação pelo e-mail, a troca, a carência, Cancelar troca e o Histórico (RN02, RN03)', async ({
  browser,
}) => {
  test.slow();
  const cpf = randomCpf();
  const email = await newPlanner({ label: 'dados-receber' });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInByCode({ page, email });
  await openPayoutData({ page });
  await expect(page.getByText(MISSING)).toBeVisible();

  // O cadastro: o CPF com a máscara e a primeira chave (e-mail).
  const taxId = page.getByRole('textbox', { name: 'CPF ou CNPJ' });
  await taxId.pressSequentially(cpf);
  await expect(taxId).toHaveValue(
    `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`,
  );
  await page.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await page.getByRole('textbox', { name: 'Chave Pix' }).fill(email);
  let since: Date;
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByText('Confirmar a chave pelo e-⁠mail')).toBeVisible();
  const masked = `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
  await expect(page.getByText(masked)).toBeVisible();
  const card = page.getByRole('region', { name: 'Chave Pix' });
  await expect(card.getByText('Aguardando confirmação')).toBeVisible();

  // Cancelar cadastro (360): o link deixa de valer e o formulário volta; ela pede de novo.
  await card.getByRole('button', { name: 'Cancelar cadastro' }).click();
  await page
    .getByRole('alertdialog', { name: 'Cancelar o cadastro da chave?' })
    .getByRole('button', { name: 'Cancelar cadastro' })
    .click();
  const pixKey = page.getByRole('textbox', { name: 'Chave Pix' });
  await expect(pixKey).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Tipo de chave' })
    .selectOption({ label: 'E-\u2060mail' });
  await pixKey.fill(email);
  since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(card.getByText('Aguardando confirmação')).toBeVisible();

  // O link do e-mail: a primeira chave vale na hora.
  await confirmByEmail({ page, email, since, toast: 'Chave Pix confirmada.' });
  await expect(card.getByText('Ativa')).toBeVisible();
  await expect(page.getByText(MISSING)).toHaveCount(0);

  // A troca: o Dialog, a confirmação pelo e-mail e a carência de 48 h.
  await card.getByRole('button', { name: 'Trocar chave' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trocar chave Pix' });
  await dialog.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'Celular' });
  await dialog.getByRole('textbox', { name: 'Chave' }).fill('(19) 98812-7730');
  since = new Date(Date.now() - 1000);
  await dialog.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('Confirmar a troca pelo e-⁠mail')).toBeVisible();
  await confirmByEmail({
    page,
    email,
    since,
    toast: /^Troca confirmada\. A nova chave vale a partir de /,
  });
  await expect(card.getByText(/^Vale a partir de \d{2}\/\d{2} às /)).toBeVisible();
  await expect(card.getByText('Até lá, os repasses ficam em espera.')).toBeVisible();

  // Cancelar troca: a chave atual continua valendo.
  await card.getByRole('button', { name: 'Cancelar troca' }).click();
  await page
    .getByRole('alertdialog', { name: 'Cancelar a troca da chave?' })
    .getByRole('button', { name: 'Cancelar troca' })
    .click();
  await expect(
    page.getByRole('region', { name: /^Avisos/ }).getByText('Troca cancelada.'),
  ).toBeVisible();
  await expect(card.getByRole('button', { name: 'Trocar chave' })).toBeVisible();

  // O Histórico de trocas: a troca cancelada e a primeira chave Ativa.
  await card.getByRole('link', { name: 'Histórico de trocas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Histórico de trocas' })).toBeVisible();
  // A troca cancelada (celular) e o primeiro cadastro cancelado (360) ficam como Canceladas.
  await expect(page.getByRole('row').filter({ hasText: '(celular)' })).toContainText('Cancelada');
  await expect(page.getByRole('row').filter({ hasText: 'Cancelada' })).toHaveCount(2);
  await expect(page.getByRole('row').filter({ hasText: 'Ativa' })).toContainText('(e-⁠mail)');
  await context.close();

  // Outra cerimonialista com o mesmo CPF: o erro no campo, sem dizer de quem é a conta.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const second = await other.newPage();
  await signInByCode({ page: second, email: await newPlanner({ label: 'dados-receber-2' }) });
  await second.goto('/cerimonialista/dados-para-receber');
  const otherField = second.getByRole('textbox', { name: 'CPF ou CNPJ' });
  await otherField.fill(cpf);
  await second.getByRole('textbox', { name: 'Chave Pix' }).fill(cpf);
  await second.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(
    second.getByText(
      'Este CPF ou CNPJ já está em outra conta do Kore. Se ele é seu, escreva para suporte@kore.com.br.',
    ),
  ).toBeVisible();
  await expect(otherField).toHaveAttribute('aria-invalid', 'true');
  await other.close();
});
