import { expect, test, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail } from './mailpit';

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';

/** Entra pelo código do e-mail e espera a Seleção de perfil (conta nova, sem perfil). */
async function signInWithCode({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/perfis$/);
}

/** Entra pelo provedor dev do Google (sem pedir código, para o pedido de código vir limpo). */
async function signInWithGoogle({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/perfis$/);
}

/** A troca até o e-mail trocado: o e-mail novo, o código que chega nele e a confirmação. */
async function changeEmail({ page, to }: { page: Page; to: string }) {
  await page.getByRole('textbox', { name: 'E-⁠mail novo' }).fill(to);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confirmar o e-⁠mail novo' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to }) });
  await page.getByRole('textbox', { name: 'Número 1 de 6' }).click();
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Trocar e-⁠mail' }).click();
  await expect(page.getByRole('heading', { name: 'E-⁠mail trocado' })).toBeVisible();
}

test.describe('Troca do e-mail de acesso (Conta RN01 a RN03)', () => {
  test('troca em /conta, cancela pelo link do e-mail antigo e o e-mail novo fica reservado', async ({
    page,
    browser,
  }) => {
    const oldEmail = newEmail({ label: 'troca-antigo' });
    const nextEmail = newEmail({ label: 'troca-novo' });
    await signInWithCode({ page, email: oldEmail });

    // Minha conta no menu do usuário leva à /conta (conta sem perfil: a Seleção de perfil).
    await page.getByRole('link', { name: 'Minha conta' }).click();
    await expect(page).toHaveURL(/\/conta$/);
    await expect(page.getByText(oldEmail, { exact: true })).toBeVisible();

    await changeEmail({ page, to: nextEmail });
    await expect(
      page.getByText(`Agora você entra com ${nextEmail}. Saímos dos outros aparelhos.`),
    ).toBeVisible();
    const me = await page.request.get(`${API_URL}/v1/me`);
    expect(((await me.json()) as { user: { email: string } }).user.email).toBe(nextEmail);

    // O aviso no e-mail antigo traz o link do Cancelar; o token vai no fragmento.
    const notice = await latestEmail({ request: page.request, to: oldEmail });
    const link = /\/cancelar-troca-email#t=[^\s"<>&]+/.exec(notice.HTML)?.[0];
    expect(link, 'link do Cancelar no aviso').toBeTruthy();

    // Sem login, em outro contexto: o botão cancela e o fragmento sai da barra.
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL ?? 'http://localhost:5173',
    });
    const stranger = await context.newPage();
    await stranger.goto(link as string);
    await expect(
      stranger.getByRole('heading', { name: 'Cancelar a troca do e-⁠mail' }),
    ).toBeVisible();
    await expect.poll(() => new URL(stranger.url()).hash).toBe('');
    await stranger.getByRole('button', { name: 'Cancelar a troca' }).click();
    await expect(stranger.getByRole('heading', { name: 'Troca cancelada' })).toBeVisible();
    await expect(stranger.getByRole('link', { name: 'Entrar no Kore' })).toBeVisible();
    await context.close();
  });

  test('o e-mail antigo fica reservado: o código certo é recusado com o aviso (RN03)', async ({
    page,
    browser,
  }) => {
    const oldEmail = newEmail({ label: 'reservado-antigo' });
    const nextEmail = newEmail({ label: 'reservado-novo' });
    await signInWithGoogle({ page, email: oldEmail });
    await page.goto('/conta');
    await changeEmail({ page, to: nextEmail });

    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL ?? 'http://localhost:5173',
    });
    const other = await context.newPage();
    await other.goto('/entrar');
    await other.getByRole('textbox', { name: 'E-⁠mail' }).fill(oldEmail);
    await other.getByRole('button', { name: 'Receber código' }).click();
    await expect(other.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
    const code = codeFrom({
      email: await latestEmail({ request: other.request, to: oldEmail }),
    });
    await other.keyboard.type(code);
    await other.getByRole('button', { name: 'Entrar' }).click();
    await expect(other.getByText('Este e-⁠mail foi trocado há pouco')).toBeVisible();
    await expect(other.getByRole('link', { name: 'Não recebi o aviso' })).toBeVisible();
    await context.close();
  });
});
