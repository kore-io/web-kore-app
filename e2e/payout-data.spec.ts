import { expect, test, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail } from './mailpit';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  unique,
  type Db,
} from './support/backoffice';

/*
 * Dados para receber (E17 da F3; Repasse RN02): a cerimonialista abre pelo menu do usuário, vê
 * o Alert sem os dados, cadastra o CPF com a máscara e passa a ver o documento mascarado, só
 * de leitura. Outra conta com o mesmo CPF recebe o TAX_ID_IN_USE no campo.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

/** Um CPF válido e novo a cada rodada (o documento é único entre os indicadores). */
function randomCpf(): string {
  const base = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const digit = (values: number[]) => {
    const sum = values.reduce(
      (total, value, index) => total + value * (values.length + 1 - index),
      0,
    );
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const first = digit(base);
  return [...base, first, digit([...base, first])].join('');
}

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

test('cadastrar o CPF: a máscara, o documento mascarado e o TAX_ID_IN_USE em outra conta (RN02)', async ({
  browser,
}) => {
  test.slow();
  const cpf = randomCpf();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await signInByCode({ page, email: await newPlanner({ label: 'dados-receber' }) });
  await openPayoutData({ page });
  await expect(
    page.getByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
  ).toBeVisible();

  const field = page.getByRole('textbox', { name: 'CPF ou CNPJ' });
  await field.pressSequentially(cpf);
  await expect(field).toHaveValue(
    `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`,
  );
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'CPF' })).toBeVisible();
  await expect(page.getByText(`***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`)).toBeVisible();
  await expect(
    page.getByText('Para mudar o CPF ou o CNPJ, escreva para suporte@kore.com.br.'),
  ).toBeVisible();
  await expect(field).toHaveCount(0);
  // Sem a chave Pix, o Alert continua.
  await expect(
    page.getByText('Cadastre seu CPF ou CNPJ e sua chave Pix para receber.'),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText(`***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`)).toBeVisible();
  await context.close();

  // Outra cerimonialista com o mesmo CPF: o erro no campo, sem dizer de quem é a conta.
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const second = await other.newPage();
  await signInByCode({ page: second, email: await newPlanner({ label: 'dados-receber-2' }) });
  await second.goto('/cerimonialista/dados-para-receber');
  const otherField = second.getByRole('textbox', { name: 'CPF ou CNPJ' });
  await otherField.fill(cpf);
  await second.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(
    second.getByText(
      'Este CPF ou CNPJ já está em outra conta do Kore. Se ele é seu, escreva para suporte@kore.com.br.',
    ),
  ).toBeVisible();
  await expect(otherField).toHaveAttribute('aria-invalid', 'true');
  await other.close();
});
