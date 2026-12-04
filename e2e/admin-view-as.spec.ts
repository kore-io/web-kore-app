import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';

/*
 * O Ver como o casal (E28 da F3; Backoffice - acesso RN08; decisão 403), contra a API de
 * verdade: abrir pelo detalhe com o motivo, as telas em leitura, o outro endereço e o Sair.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

/** Um casamento publicado, com dono e um grupo de 2 pessoas. */
async function ownedWedding({ eventDate = '2031-05-15' }: { eventDate?: string } = {}) {
  const suffix = unique();
  const couple = await createUser({ db, email: `e2e-${suffix}@exemplo.com`, name: 'Ana Moreira' });
  const partner = `Noivo${suffix}`;
  const weddingId = await createWedding({
    db,
    partners: ['Ana', partner],
    eventDate,
    city: 'Campinas',
    status: 'published',
    createdByUserId: couple,
    owners: [couple, null],
  });
  const partyId = randomUUID();
  await db.query(
    `insert into parties (id, wedding_id, name, link_token, updated_at)
     values ($1, $2, 'Família Moreira', $3, now())`,
    [partyId, weddingId, randomBytes(16).toString('base64url')],
  );
  await db.query(
    `insert into guests (id, wedding_id, party_id, name, rsvp_status, updated_at)
     values (gen_random_uuid(), $1, $2, 'Carla Moreira', 'confirmed', now())`,
    [weddingId, partyId],
  );
  return { weddingId, partner, partyId, userId: couple };
}

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';

test('o suporte abre pelo detalhe, lê as telas sem escrever e sai', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wedding = await ownedWedding();
  const { email } = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page, email });
  await page.goto(`/admin/casamentos/${wedding.weddingId}`);

  await page.getByRole('button', { name: 'Ver como o casal' }).click();
  const dialog = page.getByRole('dialog', { name: `Ver como Ana e ${wedding.partner}` });
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Casal pediu ajuda (E2E)');
  await dialog.getByRole('button', { name: 'Abrir' }).click();

  const base = `/admin/ver-como/${wedding.weddingId}`;
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  const banner = page.getByText(`Você está vendo como Ana e ${wedding.partner} · Somente leitura`);
  await expect(banner).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Notificações/ })).toHaveCount(0);
  // A faixa em cima do app, sem rolagem horizontal, no computador e no celular.
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      banner: document.querySelector('.kore-support-banner')?.getBoundingClientRect().bottom ?? 0,
      main: document.querySelector('.kore-app-shell__main')?.getBoundingClientRect(),
    }));
    expect(layout.overflow).toBeLessThanOrEqual(0);
    expect(layout.main?.top).toBeGreaterThanOrEqual(layout.banner);
    if (width === 390) expect(layout.main?.width).toBe(width);
  }

  const reason = 'Somente leitura no Ver como o casal.';
  await page.goto(`${base}/convidados`);
  await expect(page.getByRole('link', { name: 'Família Moreira' })).toBeVisible();
  await expect(banner).toBeVisible();
  // O link do grupo deixaria o staff responder o convite: nem copiar, nem ver (decisão 412).
  await page.goto(`${base}/convidados/grupos/${wedding.partyId}`);
  const copyLink = page.getByRole('button', { name: 'Copiar link' });
  await expect(copyLink).toBeDisabled();
  await expect(copyLink).toHaveAccessibleDescription(reason);
  await expect(page.getByText(/\/grupo\//)).toHaveCount(0);
  await page.goto(`${base}/convidados/exportar`);
  const exportButton = page.getByRole('button', { name: /^Exportar/ });
  await expect(exportButton).toBeDisabled();
  await expect(exportButton).toHaveAccessibleDescription(reason);
  await page.goto(`${base}/cobranca`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('R$', { exact: false })).toHaveCount(0);
  await page.goto(`${base}/notificacoes`);
  await expect(page).toHaveURL(new RegExp(`${base}$`));

  // A API também recusa a escrita: o banco não muda.
  const refused = await page.request.post(`${API_URL}/v1/weddings/${wedding.weddingId}/tags`, {
    headers: { Origin: new URL(page.url()).origin },
    data: { name: 'Intruso', color: 'rose' },
  });
  expect(refused.status()).toBe(403);
  expect(((await refused.json()) as { error: string }).error).toBe('SUPPORT_READ_ONLY');

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByText('Sessão de suporte encerrada.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}$`));
  await page.goto(base);
  await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}$`));
});

test('o Admin abre pelo ⋮ da lista, e sem dono o item fica desabilitado', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const wedding = await ownedWedding({ eventDate: '2031-06-21' });
  const groom = `Murilo${unique()}`;
  await createWedding({
    db,
    partners: ['Helena', groom],
    eventDate: '2031-06-21',
    city: 'Campinas',
    status: 'awaiting_couple',
    createdByUserId: wedding.userId,
  });
  const { email } = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page, email });
  await page.goto('/admin/casamentos?eventDate=2031-06-21');

  await page.getByRole('button', { name: `Ações de Helena & ${groom}` }).click();
  await expect(page.getByRole('menuitem', { name: 'Ver como o casal' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: `Ações de Ana & ${wedding.partner}` }).click();
  await page.getByRole('menuitem', { name: 'Ver como o casal' }).click();
  const dialog = page.getByRole('dialog', { name: `Ver como Ana e ${wedding.partner}` });
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Conferir o site (E2E)');
  await dialog.getByRole('button', { name: 'Abrir' }).click();
  await expect(
    page.getByText(`Você está vendo como Ana e ${wedding.partner} · Somente leitura`),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}$`));
});
