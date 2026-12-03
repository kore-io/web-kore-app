import { expect, type Page } from '@playwright/test';
import { codeFrom, latestEmail } from '../e2e/mailpit';

/** O Entrar por código, com o e-mail lido do Mailpit. */
export async function signInByCode({
  page,
  email,
  goto = true,
}: {
  page: Page;
  email: string;
  /** Falso quando a página já está no Entrar, com a volta guardada. */
  goto?: boolean;
}) {
  if (goto) await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}
