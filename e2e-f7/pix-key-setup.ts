import { expect, type Page } from '@playwright/test';
import { emailLink } from './email-link';

/** A primeira chave Pix do casal, pela tela, confirmada pelo link do e-mail (G1 RN02 a RN06). */
export async function activateFirstPixKey({ page, email }: { page: Page; email: string }) {
  await page.goto('/app/presentes/chave-pix');
  await page.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await page.getByRole('textbox', { name: 'Chave' }).fill(email);
  await page.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await page.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await page.getByRole('button', { name: 'Testar o QR' }).click();
  await expect(page.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Deu certo' }).click();
  await page.goto(
    await emailLink({ request: page.request, to: email, since, route: '/chave-pix/confirmar' }),
  );
  await page.getByRole('button', { name: 'Confirmar chave Pix' }).click();
  await expect(page).toHaveURL(/\/app\/presentes\/chave-pix$/);
}
