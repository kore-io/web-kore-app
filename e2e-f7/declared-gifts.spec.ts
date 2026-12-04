import { readFileSync } from 'node:fs';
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
import { F7_API_ORIGIN, F7_APP_ORIGIN, F7_SITE_ORIGIN } from '../playwright.f7.config';
import { emailLink } from './email-link';
import { signInByCode } from './sign-in';

/*
 * E2E dos Presentes informados (F7 W6, Presentes informados RN01–RN09 e RN13; decisões 375,
 * 430 e 431):
 * 1) o grupo avisa o Pix no celular, desfaz e avisa de novo; ao reabrir, vê o último aviso;
 * 2) o casal vê o aviso, oculta, reexibe e exporta o .xlsx;
 * 3) a colaboradora vê grupo, presente e data, sem valor, mensagem nem quem assinou.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');
const MESSAGE = 'Aproveitem muito a cozinha nova!';

const toast = ({ page, text }: { page: Page; text: string }) =>
  page.getByRole('region', { name: /^Avisos/ }).getByText(text, { exact: true });

async function menuAction({ page, action }: { page: Page; action: string }) {
  await page.getByRole('button', { name: 'Ações do presente informado por Família Nunes' }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('presentes informados: o grupo avisa, desfaz e reenvia; o casal oculta, reexibe e exporta; a colaboradora vê menos', async ({
  browser,
}) => {
  test.slow();

  const anaEmail = newEmail({ label: `f7-informados-ana-${unique()}` });
  const julianaEmail = newEmail({ label: `f7-informados-juliana-${unique()}` });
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
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );

  const anaContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const ana = await anaContext.newPage();
  await signInByCode({ page: ana, email: anaEmail });
  const api = (path: string) => `${F7_API_ORIGIN}/v1/weddings/${weddingId}${path}`;
  const headers = { origin: F7_APP_ORIGIN };

  // O presente e o grupo pela API; a seção ligada no Editor; a primeira chave pelo link.
  const gift = await ana.request.post(api('/gifts'), {
    headers,
    data: {
      kind: 'item',
      title: 'Jogo de panelas',
      amountCents: 45000,
      suggestedAmountsCents: null,
      description: null,
      imageId: null,
    },
  });
  expect(gift.status()).toBe(201);
  const party = await ana.request.post(api('/parties'), {
    headers,
    data: {
      name: 'Família Nunes',
      guests: [{ name: 'Carla Nunes' }, { name: 'Rafael Nunes' }],
      plusOneSlots: 0,
    },
  });
  expect(party.status()).toBe(201);
  const { link } = (await party.json()) as { link: { url: string } };
  await ana.goto('/app/site/presentes');
  await ana.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page: ana, text: 'Alterações salvas.' })).toBeVisible();

  await ana.goto('/app/presentes/chave-pix');
  await ana.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await ana.getByRole('textbox', { name: 'Chave' }).fill(anaEmail);
  await ana.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await ana.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await ana.getByRole('button', { name: 'Testar o QR' }).click();
  await expect(ana.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const requestedAt = new Date(Date.now() - 1000);
  await ana.getByRole('button', { name: 'Deu certo' }).click();
  await ana.goto(
    await emailLink({
      request: ana.request,
      to: anaEmail,
      since: requestedAt,
      route: '/chave-pix/confirmar',
    }),
  );
  await ana.getByRole('button', { name: 'Confirmar chave Pix' }).click();
  await expect(ana).toHaveURL(/\/app\/presentes\/chave-pix$/);

  // 1) O grupo avisa, desfaz e avisa de novo (RN03 a RN05; 431(5)).
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link.url);
  await expect(guest).toHaveURL(new RegExp(`^${F7_SITE_ORIGIN}/`));
  await expect(guest.getByText('Convite para Família Nunes')).toBeVisible();
  await guest.getByRole('button', { name: 'Dar presente: Jogo de panelas' }).click();
  const dialog = guest.getByRole('dialog');
  const form = dialog.getByRole('form', { name: '3. Contem para o casal' });
  await expect(form.getByRole('textbox', { name: 'Valor do Pix' })).toHaveValue('450');
  await form.getByText('Carla', { exact: true }).click();
  await form.getByRole('textbox', { name: 'Mensagem (opcional)' }).fill(MESSAGE);
  await form.getByRole('button', { name: 'Já fiz o Pix' }).click();
  await expect(dialog.getByRole('heading', { name: 'Avisamos o casal.' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByText('Aviso desfeito.')).toBeFocused();
  await expect(form.getByRole('textbox', { name: 'Mensagem (opcional)' })).toHaveValue(MESSAGE);
  await form.getByRole('button', { name: 'Já fiz o Pix' }).click();
  await expect(dialog.getByRole('heading', { name: 'Avisamos o casal.' })).toBeVisible();
  const saved = await db.query<{ total: string }>(
    `select count(*) as total from declared_gifts where wedding_id = $1`,
    [weddingId],
  );
  expect(saved.rows[0]?.total).toBe('2');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await guest.getByRole('button', { name: 'Dar presente: Jogo de panelas' }).click();
  await expect(dialog.getByText(/Vocês informaram R\$\s450 em \d\d\/\d\d/)).toBeVisible();
  await guestContext.close();

  // 2) O casal: um aviso ativo (o desfeito não aparece), ocultar, reexibir e exportar.
  await ana.goto('/app/presentes/informados');
  const table = ana.getByRole('table', { name: 'Informados' });
  const row = table.getByRole('row').filter({ hasText: 'Família Nunes' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Carla Nunes');
  await expect(row).toContainText(/R\$\s450/);
  await expect(row).toContainText(MESSAGE);
  await expect(row).toContainText('informado — confira no extrato');
  await menuAction({ page: ana, action: 'Ocultar' });
  await expect(
    toast({ page: ana, text: 'Presente informado ocultado. Ele fica em Ocultos.' }),
  ).toBeVisible();
  await expect(ana.getByText('Ainda não há presentes informados.')).toBeVisible();
  await expect(ana.getByRole('button', { name: 'Exportar' })).toBeDisabled();
  await ana.getByText('Ocultos', { exact: true }).click();
  await expect(row).toHaveCount(1);
  await menuAction({ page: ana, action: 'Reexibir' });
  await expect(toast({ page: ana, text: 'Presente informado de volta à lista.' })).toBeVisible();
  await expect(ana.getByText('Nenhum presente informado oculto.')).toBeVisible();
  await ana.getByText('Ocultos', { exact: true }).click();
  await expect(row).toHaveCount(1);
  const [download] = await Promise.all([
    ana.waitForEvent('download'),
    ana.getByRole('button', { name: 'Exportar' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  // Um .xlsx é um zip: começa por "PK".
  expect(
    readFileSync(await download.path())
      .subarray(0, 2)
      .toString(),
  ).toBe('PK');
  await expect(toast({ page: ana, text: 'Lista exportada.' })).toBeVisible();
  await anaContext.close();

  // 3) A colaboradora: grupo, presente e data; o servidor não manda o resto (RN08).
  const plannerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const planner = await plannerContext.newPage();
  await signInByCode({ page: planner, email: julianaEmail });
  const [listed] = await Promise.all([
    planner.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/v1/weddings/${weddingId}/declared-gifts` &&
        response.request().method() === 'GET',
    ),
    planner.goto(`/cerimonialista/casamentos/${weddingId}/presentes/informados`),
  ]);
  const { data } = (await listed.json()) as { data: Record<string, unknown>[] };
  expect(data).toHaveLength(1);
  for (const field of ['amountCents', 'message', 'signerName'])
    expect(data[0]).not.toHaveProperty(field);
  const card = planner.getByRole('row').filter({ hasText: 'Família Nunes' });
  await expect(card).toContainText('Jogo de panelas');
  await expect(planner.getByText(/R\$\s450/)).toHaveCount(0);
  await expect(planner.getByText(MESSAGE)).toHaveCount(0);
  await expect(planner.getByRole('button', { name: 'Exportar' })).toHaveCount(0);
  await expect(planner.getByRole('button', { name: /Ações do presente/ })).toHaveCount(0);
  await plannerContext.close();
});
