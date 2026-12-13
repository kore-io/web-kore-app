import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { F7_API_ORIGIN, F7_APP_ORIGIN } from '../playwright.f7.config';
import { sheetItem } from '../e2e/support/sheet';
import { signInByCode } from './sign-in';

/*
 * E2E da Lista de presentes (F7 W3 e W4, G2 RN01–RN08; Lixeira RN08 e RN09):
 * 1) Ana cria um item sem foto e uma cota com foto → reordena → encerra e reabre;
 * 2) remove o item → restaura em Convidados › Lixeira; o encerrado volta para Encerrados;
 * 3) liga a seção Presentes no Editor, ainda sem chave Pix;
 * 4) Juliana (colaboradora) não remove o presente com informados, nem pela API; remove o outro.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const API_URL = F7_API_ORIGIN;
const STORAGE_URL = process.env.STORAGE_URL ?? 'http://localhost:9000';
const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

const toast = ({ page, text }: { page: Page; text: string }) =>
  page.getByRole('region', { name: /^Avisos/ }).getByText(text, { exact: true });

const titles = (page: Page) => page.locator('.kore-gift-card__title');

async function menuAction({ page, gift, action }: { page: Page; gift: string; action: string }) {
  await page.getByRole('button', { name: `Ações de ${gift}` }).click();
  // No celular o menu ⋮ é uma folha inferior (decisão 391).
  const narrow = (page.viewportSize()?.width ?? 1440) < 768;
  await (
    narrow ? sheetItem({ page, name: action }) : page.getByRole('menuitem', { name: action })
  ).click();
}

async function remove({ page, gift }: { page: Page; gift: string }) {
  await menuAction({ page, gift, action: 'Remover' });
  const dialog = page.getByRole('alertdialog', { name: `Remover o presente "${gift}"?` });
  await dialog.getByRole('button', { name: 'Remover presente' }).click();
  await expect(toast({ page, text: `${gift} foi para a lixeira.` })).toBeVisible();
  await expect(page.getByRole('heading', { name: gift, level: 2 })).toHaveCount(0);
}

async function restore({ page, gift }: { page: Page; gift: string }) {
  await page
    .getByRole('listitem')
    .filter({ hasText: `Presente · ${gift}` })
    .getByRole('button', { name: 'Restaurar' })
    .click();
}

test('lista de presentes: criar, ordenar, encerrar, remover e restaurar, Editor e colaboradora', async ({
  browser,
}) => {
  test.slow();

  const anaEmail = newEmail({ label: `f7-lista-ana-${unique()}` });
  const julianaEmail = newEmail({ label: `f7-lista-juliana-${unique()}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const julianaId = await createUser({ db, email: julianaEmail, name: 'Juliana Prado' });
  await createPlanner({ db, userId: julianaId, creditName: `Prado ${letters()}` });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', 'Marcos'],
    eventDate: '2027-06-12',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
    collaboratorIds: [julianaId],
  });

  const anaContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await anaContext.newPage();
  await signInByCode({ page, email: anaEmail });
  // O MinIO local só libera o PUT pré-assinado para a 5173 (MINIO_API_CORS_ALLOW_ORIGIN, no
  // compose da API): na 5183, o Playwright faz o envio e devolve a resposta à página.
  await page.route(`${STORAGE_URL}/**`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'access-control-allow-origin': F7_APP_ORIGIN },
    });
  });

  // 1) O item sem foto e a cota com foto.
  // Só o do menu: o Dashboard já carregado tem outro link "Presentes".
  await page
    .getByRole('navigation', { name: 'Menu principal' })
    .getByRole('link', { name: 'Presentes' })
    .click();
  await expect(page.getByText('Vocês ainda não adicionaram presentes.')).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar presente' }).click();
  await page.getByRole('textbox', { name: 'Título' }).fill('Jogo de panelas');
  await page.getByRole('textbox', { name: 'Valor', exact: true }).fill('450');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page, text: 'Presente adicionado.' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar presente' }).click();
  await page.locator('label.kore-segmented__option').filter({ hasText: 'Cota' }).click();
  await page.getByRole('textbox', { name: 'Título' }).fill('Lua de mel em Lisboa');
  await page.getByRole('textbox', { name: 'Valor sugerido 1' }).fill('500');
  await page.getByRole('button', { name: 'Adicionar valor' }).click();
  await page.getByRole('textbox', { name: 'Valor sugerido 2' }).fill('100');
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    if (context) {
      context.fillStyle = '#7A8B69';
      context.fillRect(0, 0, 1200, 800);
    }
    return canvas.toDataURL('image/jpeg', 0.9);
  });
  await page.getByLabel(/Arrastem uma foto/).setInputFiles({
    name: 'lisboa.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(photo.split(',')[1] ?? '', 'base64'),
  });
  await expect(page.getByRole('button', { name: 'Remover foto' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page, text: 'Presente adicionado.' })).toBeVisible();

  await expect(titles(page)).toHaveText(['Jogo de panelas', 'Lua de mel em Lisboa']);
  const image = page.getByRole('img', { name: 'Imagem de Lua de mel em Lisboa' });
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  // Reordenar, encerrar e reabrir (RN05 e RN06).
  await menuAction({ page, gift: 'Jogo de panelas', action: 'Descer' });
  await expect(titles(page)).toHaveText(['Lua de mel em Lisboa', 'Jogo de panelas']);
  await page.reload();
  await expect(titles(page)).toHaveText(['Lua de mel em Lisboa', 'Jogo de panelas']);

  await menuAction({ page, gift: 'Jogo de panelas', action: 'Encerrar' });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Encerrar' }).click();
  await expect(toast({ page, text: 'Presente encerrado.' })).toBeVisible();
  await page.getByText('Encerrados (1)').click();
  await page.getByRole('button', { name: 'Reabrir' }).click();
  await expect(toast({ page, text: 'Presente reaberto.' })).toBeVisible();
  await expect(page.getByText(/^Encerrados/)).toHaveCount(0);

  // 2) Remover e restaurar: o aberto volta para a lista; o encerrado, para Encerrados (RN07).
  await remove({ page, gift: 'Jogo de panelas' });
  await page.goto('/app/convidados/lixeira');
  await expect(page.getByText('Restaurar devolve o item como ele estava.')).toBeVisible();
  await restore({ page, gift: 'Jogo de panelas' });
  await expect(
    toast({ page, text: 'Jogo de panelas voltou para a lista de presentes.' }),
  ).toBeVisible();

  await page.goto('/app/presentes');
  await menuAction({ page, gift: 'Jogo de panelas', action: 'Encerrar' });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Encerrar' }).click();
  await page.getByText('Encerrados (1)').click();
  await remove({ page, gift: 'Jogo de panelas' });
  await page.goto('/app/convidados/lixeira');
  await restore({ page, gift: 'Jogo de panelas' });
  await expect(toast({ page, text: 'Jogo de panelas voltou para Encerrados.' })).toBeVisible();
  await page.goto('/app/presentes');
  await page.getByText('Encerrados (1)').click();
  await page.getByRole('button', { name: 'Reabrir' }).click();
  await expect(toast({ page, text: 'Presente reaberto.' })).toBeVisible();

  // 3) A seção Presentes no Editor, ainda sem chave Pix (RN08).
  await page.goto('/app/site/presentes');
  await page.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
  await expect(
    page.getByText('Sem a chave Pix, o site não mostra os presentes. Cadastrem a chave Pix.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Mostrar a seção no site' })).toBeChecked();
  await expect(
    page.getByRole('navigation', { name: 'Seções' }).getByRole('link', { name: /^Presentes/ }),
  ).toContainText('ligada sem chave');
  await page.getByRole('link', { name: 'Ver a lista de presentes' }).click();
  await expect(page).toHaveURL(/\/app\/presentes$/);
  await anaContext.close();

  // 4) A colaboradora e o presente com informado (o aviso entra pelo banco: a rota é do W6).
  const gift = await db.query<{ id: string }>(
    `select id from gifts where wedding_id = $1 and title = $2`,
    [weddingId, 'Jogo de panelas'],
  );
  const giftId = gift.rows[0]?.id ?? '';
  await db.query(
    `insert into declared_gifts (id, updated_at, wedding_id, gift_id, gift_title, amount_cents,
       idempotency_key, request_hash)
     values (gen_random_uuid(), now(), $1, $2, 'Jogo de panelas', 45000, $3, 'e2e')`,
    [weddingId, giftId, randomUUID()],
  );

  const plannerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const planner = await plannerContext.newPage();
  await signInByCode({ page: planner, email: julianaEmail });
  await planner.goto(`/cerimonialista/casamentos/${weddingId}/presentes`);
  await planner.getByRole('button', { name: 'Ações de Jogo de panelas' }).click();
  // No celular o menu ⋮ é uma folha inferior (decisão 391).
  const locked = sheetItem({ page: planner, name: /^Remover/ });
  await expect(locked).toHaveAttribute('aria-disabled', 'true');
  await expect(locked).toContainText('Só o casal pode remover um presente já informado.');
  await planner.keyboard.press('Escape');
  const refused = await planner.request.delete(
    `${API_URL}/v1/weddings/${weddingId}/gifts/${giftId}`,
    { headers: { origin: new URL(planner.url()).origin } },
  );
  expect(refused.status()).toBe(403);
  expect((await refused.json()) as { error: string }).toMatchObject({
    error: 'GIFT_HAS_DECLARATIONS',
  });

  await remove({ page: planner, gift: 'Lua de mel em Lisboa' });
  await planner.goto(`/cerimonialista/casamentos/${weddingId}/convidados/lixeira`);
  await restore({ page: planner, gift: 'Lua de mel em Lisboa' });
  await expect(
    toast({ page: planner, text: 'Lua de mel em Lisboa voltou para a lista de presentes.' }),
  ).toBeVisible();
  await plannerContext.close();
});
