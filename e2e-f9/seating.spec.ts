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
 * E2E F9 (1/4): Mapa de mesas — casal cria mesas, senta em lote, liga a mesa no site e resolve
 * "Precisa de atenção" (MM RN01–RN10; DoD F9).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

test('casal monta o Mapa de mesas, senta em lote, liga no site e resolve Precisa de atenção', async ({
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

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
  await choose.getByRole('radio', { name: /Mesa 7/ }).check({ force: true });
  await choose.getByRole('button', { name: /Sentar|Confirmar/ }).click();
  await expect(page.getByText('1 pessoa a mais do que os lugares')).toBeVisible();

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
  await expect(page.getByText('Mesa cheia')).toBeVisible();

  await context.close();
});
