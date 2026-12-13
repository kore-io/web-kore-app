import { expect, test, type Page } from '@playwright/test';

/** O endereço do app no config em uso: a API só aceita escrita com o Origin dele. */
export const appOrigin = () => new URL(test.info().project.use.baseURL ?? '').origin;

/** Para `headers` das chamadas à API; o Origin é lido na hora do pedido. */
export const APP = {
  get origin() {
    return appOrigin();
  },
};

/**
 * O Toast visível, dentro da região de avisos: o Radix também cria, por 1 s, uma cópia
 * escondida do texto para o leitor de tela, fora da região.
 */
export function toast({ page, text }: { page: Page; text: string }) {
  return page.getByRole('region', { name: /^Avisos/ }).getByText(text);
}

/**
 * O login terminou. Com um perfil só, a Seleção de perfil grava o perfil ativo e abre a área dele,
 * e só então o Menu do usuário aparece: antes disso, um `goto` cortaria a gravação. Com dois, ela
 * para na pergunta. O `networkidle` não serve: num documento que já ficou parado uma vez (a espera
 * do código do e-mail), ele volta na hora.
 */
export async function expectSignedIn({ page }: { page: Page }) {
  await expect(
    page
      .getByRole('button', { name: 'Menu do usuário' })
      .or(page.getByRole('heading', { name: 'Com qual perfil você quer entrar?' })),
  ).toBeVisible();
}

/** Entra pelo provedor dev do Google (decisão 147) e espera a área do casal. */
export async function signIn({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/(app|perfis)$/);
  // A navegação que fecha o login termina antes de o teste ir para outra página.
  await page.waitForLoadState('networkidle');
}
