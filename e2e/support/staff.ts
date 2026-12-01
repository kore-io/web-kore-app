import { expect, type Page } from '@playwright/test';
import { createUser, unique, type Db } from './backoffice';

export type StaffRole = 'admin' | 'support';

/**
 * Um atendente do Backoffice (Backoffice - acesso RN01): o e-mail do domínio da empresa
 * (`@kore.com.br`, o `hd` que o provedor dev do Google devolve) e o `platform_role` gravado por
 * SQL, como o script de operação faz (sem tela).
 */
export async function createStaff({
  db,
  role,
  name = 'Rafael Lima',
}: {
  db: Db;
  role: StaffRole | 'none';
  name?: string;
}): Promise<{ email: string; userId: string }> {
  const email = `e2e-staff-${unique()}@kore.com.br`;
  const userId = await createUser({ db, email, name });
  await db.query(`update users set platform_role = $2 where id = $1`, [userId, role]);
  return { email, userId };
}

/** Entra no Backoffice pelo Entrar dele e pelo provedor dev do Google, e espera o /admin. */
export async function signInStaff({ page, email }: { page: Page; email: string }) {
  await page.goto('/admin/entrar');
  await page.getByRole('button', { name: 'Entrar com o Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // O login passa pelo provedor e volta: com a máquina carregada, os 5 s padrão não bastam.
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
  await page.waitForLoadState('networkidle');
}
