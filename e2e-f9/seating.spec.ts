import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { createPartyViaApi, signInByCode, toast, todayInSaoPaulo } from './helpers';

/*
 * E2E F9 (1/4): Mapa de mesas em 390 px — casal cria mesa, senta em lote, confere soft cap e
 * cartão expansível, liga mesa e QR no site, resolve "Precisa de atenção" e remove a mesa
 * (MM RN01–RN10; DoD F9).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

test('casal monta o Mapa de mesas em 390 px, senta em lote, liga no site, resolve Precisa de atenção e remove a mesa', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const anaEmail = newEmail({ label: `f9-mapa-ana-${suffix}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const today = await todayInSaoPaulo(db);
  const weddingId = await createWedding({
    db,
    partners: ['Ana', `Marcos${suffix}`],
    eventDate: today,
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
  });

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await signInByCode({ page, email: anaEmail });
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();

  const party = await createPartyViaApi({
    page,
    weddingId,
    name: 'Família Moreira',
    guests: [{ name: 'Luiz Moreira' }, { name: 'Célia Moreira' }, { name: 'Pedro Moreira' }],
  });
  const declinedGuestId = party.guests[2]?.id;
  expect(declinedGuestId).toBeTruthy();

  await page.goto('/app/dia-do-evento/mapa');
  await expect(page.getByRole('heading', { level: 1, name: 'Dia do evento' })).toBeVisible();

  // Cria Mesa 7 (2 lugares para validar o soft cap com 3 pessoas).
  await page.getByRole('button', { name: 'Nova mesa' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nova mesa' });
  await dialog.getByRole('textbox', { name: 'Nome da mesa' }).fill('Mesa 7');
  await dialog.getByLabel('Lugares').fill('2');
  await dialog.getByRole('button', { name: 'Criar mesa' }).click();
  await expect(toast({ page, text: 'Mesa criada.' })).toBeVisible();

  // Seleciona os 3 convidados em "Sem mesa" e senta em lote na Mesa 7.
  await page.getByRole('checkbox', { name: 'Selecionar Luiz Moreira' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Selecionar Célia Moreira' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Selecionar Pedro Moreira' }).check({ force: true });
  await page.getByRole('button', { name: 'Sentar na mesa…' }).click();
  const choose = page.getByRole('dialog', { name: /Escolher a mesa|Sentar/ });
  await choose
    .getByRole('radio', { name: /Mesa 7/ })
    .locator('..')
    .click();
  await expect(choose.getByRole('radio', { name: /Mesa 7/ })).toBeChecked();
  await choose.getByRole('button', { name: /Sentar|Confirmar/ }).click();

  // Em 390 px, alterna para a aba "Mesas", confere soft cap, cartão expansível e ausência de rolagem lateral.
  await page.getByRole('radio', { name: 'Mesas' }).locator('..').click();
  await expect(page.getByText('1 pessoa a mais do que os lugares')).toBeVisible();
  const tableToggle = page.getByRole('button', { name: 'Mesa 7', exact: true });
  await expect(tableToggle).toHaveAttribute('aria-expanded', 'false');
  await tableToggle.click();
  await expect(tableToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Luiz Moreira')).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);

  // Liga "Mostrar a mesa no site" e "Mostrar o QR no site" pela interface.
  const showTableSwitch = page.getByRole('switch', { name: 'Mostrar a mesa no site' });
  await showTableSwitch.locator('..').click();
  await expect(showTableSwitch).toBeChecked();

  await page.getByRole('link', { name: 'Check-in' }).click();
  const showQrSwitch = page.getByRole('switch', { name: 'Mostrar o QR no site' });
  await showQrSwitch.locator('..').click();
  await expect(showQrSwitch).toBeChecked();
  await page.getByRole('link', { name: 'Mapa de mesas' }).click();

  // Pedro recusa no banco -> recarrega e vê "Precisa de atenção" -> tira da mesa.
  await db.query(`update guests set rsvp_status = 'declined' where id = $1`, [declinedGuestId]);
  await page.reload();
  const attention = page.getByRole('region', { name: /Precisa de atenção/ });
  await expect(attention).toBeVisible();
  await expect(attention).toContainText('Pedro Moreira');
  await expect(attention).toContainText('Recusou a presença');
  await attention.getByRole('button', { name: 'Tirar Pedro Moreira da mesa' }).click();
  await expect(attention).toBeHidden();

  await page.getByRole('radio', { name: 'Mesas' }).locator('..').click();
  await expect(page.getByText('Mesa cheia')).toBeVisible();

  // Remove Mesa 7 pelo menu de ações em 390 px (folha inferior) + alertdialog de confirmação (RN08).
  await page.getByRole('button', { name: 'Ações de Mesa 7' }).click();
  await page
    .getByRole('button', { name: 'Remover mesa' })
    .or(page.getByRole('menuitem', { name: 'Remover mesa' }))
    .first()
    .click();
  const removeDialog = page.getByRole('alertdialog', { name: 'Remover Mesa 7?' });
  await expect(removeDialog).toContainText('As 2 pessoas sentadas nela voltam para “sem mesa”.');
  await removeDialog.getByRole('button', { name: 'Remover mesa' }).click();
  await expect(toast({ page, text: 'Mesa removida.' })).toBeVisible();
  await expect(page.getByText('Vocês ainda não criaram mesas.')).toBeVisible();

  await context.close();
});
