import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { F9_API_ORIGIN, F9_APP_ORIGIN, F9_SITE_ORIGIN } from '../playwright.f9.config';
import { createPartyViaApi, signInByCode, todayInSaoPaulo } from './helpers';

/*
 * E2E F9 (2/4): Site do convidado — cartão "Sua mesa" / "Mesas do grupo" / "Entrada na festa",
 * QR blob: em tela cheia nos 3 temas (claro, creme e escuro) a 390 px, visitante sem cartão e
 * prévia sem token/QR (MQ RN01–RN11; 410(1)).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

test('site do convidado mostra mesa e QR em claro, creme e escuro (390 px), visitante não vê e prévia não gera QR', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const anaEmail = newEmail({ label: `f9-site-ana-${suffix}` });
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
  const { rows } = await db.query<{ slug: string }>(`select slug from weddings where id = $1`, [
    weddingId,
  ]);
  const slug = rows[0]?.slug ?? '';
  expect(slug).not.toBe('');

  // Casal cria grupos, mesa e liga mesa + QR no site.
  const coupleCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const couple = await coupleCtx.newPage();
  await signInByCode({ page: couple, email: anaEmail });
  await expect(couple.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();

  const sameTableParty = await createPartyViaApi({
    page: couple,
    weddingId,
    name: 'Família Moreira',
    guests: [{ name: 'Luiz Moreira' }, { name: 'Célia Moreira' }],
  });
  const qrOnlyParty = await createPartyViaApi({
    page: couple,
    weddingId,
    name: 'Gabriel Souza',
    guests: [{ name: 'Gabriel Souza' }],
  });

  // Confirma todos os convidados no banco (QR exige >= 1 confirmado).
  await db.query(`update guests set rsvp_status = 'confirmed' where party_id = any($1::uuid[])`, [
    [sameTableParty.id, qrOnlyParty.id],
  ]);

  // Cria Mesa 7 e senta Família Moreira.
  const tableRes = await couple.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/seating-tables`,
    { headers: { origin: F9_APP_ORIGIN }, data: { name: 'Mesa 7', seats: 8 } },
  );
  expect(tableRes.status()).toBe(201);
  const { id: tableId } = (await tableRes.json()) as { id: string };

  const table4Res = await couple.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/seating-tables`,
    { headers: { origin: F9_APP_ORIGIN }, data: { name: 'Mesa 4', seats: 8 } },
  );
  expect(table4Res.status()).toBe(201);
  const { id: table4Id } = (await table4Res.json()) as { id: string };

  const dividedParty = await createPartyViaApi({
    page: couple,
    weddingId,
    name: 'Família Pires',
    guests: [{ name: 'Sandra Pires' }, { name: 'Eduardo Pires' }],
  });
  await db.query(`update guests set rsvp_status = 'confirmed' where party_id = $1`, [
    dividedParty.id,
  ]);
  const seatDiv1 = await couple.request.put(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/guests/${dividedParty.guests[0]?.id}/seat`,
    { headers: { origin: F9_APP_ORIGIN }, data: { tableId } },
  );
  expect(seatDiv1.status()).toBe(200);
  const seatDiv2 = await couple.request.put(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/guests/${dividedParty.guests[1]?.id}/seat`,
    { headers: { origin: F9_APP_ORIGIN }, data: { tableId: table4Id } },
  );
  expect(seatDiv2.status()).toBe(200);

  const assignRes = await couple.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/seating/assignments`,
    {
      headers: { origin: F9_APP_ORIGIN },
      data: { guestIds: sameTableParty.guests.map((g) => g.id), tableId },
    },
  );
  expect(assignRes.status()).toBe(200);

  const settingsRes = await couple.request.patch(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/event-day-settings`,
    { headers: { origin: F9_APP_ORIGIN }, data: { showTableOnSite: true, showQrOnSite: true } },
  );
  expect(settingsRes.status()).toBe(200);

  const partyUrl = sameTableParty.link.url.replace(/^https?:\/\/[^/]+/, F9_SITE_ORIGIN);
  const dividedUrl = dividedParty.link.url.replace(/^https?:\/\/[^/]+/, F9_SITE_ORIGIN);
  const qrOnlyUrl = qrOnlyParty.link.url.replace(/^https?:\/\/[^/]+/, F9_SITE_ORIGIN);

  // Lê a aparência atual para alternar apenas backgroundMode mantendo contraste válido.
  const siteRes = await couple.request.get(`${F9_API_ORIGIN}/v1/weddings/${weddingId}/site`, {
    headers: { origin: F9_APP_ORIGIN },
  });
  expect(siteRes.status()).toBe(200);
  const { appearance } = (await siteRes.json()) as {
    appearance: {
      fontPairKey: string;
      starterPaletteKey: string | null;
      primaryColor: string;
      accentColor: string;
      backgroundMode: string;
    };
  };

  // Visitante anônimo (390 px) nunca vê mesa nem QR.
  const visitorCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const visitor = await visitorCtx.newPage();
  await visitor.goto(`${F9_SITE_ORIGIN}/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(visitor.getByText('Sua mesa')).toBeHidden();
  await expect(visitor.getByRole('button', { name: 'Mostrar o QR da entrada' })).toBeHidden();
  await visitorCtx.close();

  // Convidado identificado nos 3 temas: claro (light), creme (cream) e escuro (dark) em 390 px.
  for (const theme of ['light', 'cream', 'dark'] as const) {
    const putApp = await couple.request.put(
      `${F9_API_ORIGIN}/v1/weddings/${weddingId}/site/appearance`,
      {
        headers: { origin: F9_APP_ORIGIN },
        data: { ...appearance, backgroundMode: theme },
      },
    );
    expect(putApp.status()).toBe(200);
    const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const guest = await guestCtx.newPage();
    await guest.goto(partyUrl);
    await expect(guest.getByText('Sua mesa')).toBeVisible();
    await expect(guest.getByText('Mesa 7')).toBeVisible();
    const overflow = await guest.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);

    const qrBtn = guest.getByRole('button', { name: 'Mostrar o QR da entrada' });
    await qrBtn.click();
    const dialog = guest.getByRole('dialog', { name: 'QR da entrada' });
    await expect(dialog).toBeVisible();
    const qrImg = dialog.getByRole('img', { name: 'QR da entrada do grupo Família Moreira' });
    await expect(qrImg).toBeVisible();
    const src = await qrImg.getAttribute('src');
    expect(src).toMatch(/^blob:/);
    const box = await qrImg.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(200);
    await guest.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await guestCtx.close();
  }

  // Grupo dividido entre mesas vê "Mesas do grupo".
  const dividedCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const dividedPage = await dividedCtx.newPage();
  await dividedPage.goto(dividedUrl);
  await expect(dividedPage.getByRole('heading', { name: 'Mesas do grupo' })).toBeVisible();
  await expect(dividedPage.getByText('Sandra Pires · Mesa 7')).toBeVisible();
  await expect(dividedPage.getByText('Eduardo Pires · Mesa 4')).toBeVisible();
  await dividedCtx.close();

  // Grupo confirmado sem mesa vê "Entrada na festa" (410(1)).
  const qrOnlyCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const qrOnlyPage = await qrOnlyCtx.newPage();
  await qrOnlyPage.goto(qrOnlyUrl);
  await expect(qrOnlyPage.getByRole('heading', { name: 'Entrada na festa' })).toBeVisible();
  await expect(qrOnlyPage.getByRole('button', { name: 'Mostrar o QR da entrada' })).toBeVisible();
  await qrOnlyCtx.close();

  // Prévia como grupo: mostra nota da prévia e a resposta da rede não traz entryQr nem token do grupo.
  const sameTableToken = new URL(sameTableParty.link.url).pathname.split('/').pop() ?? '';
  expect(sameTableToken).not.toBe('');
  const previewRes = await couple.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/site-previews`,
    { headers: { origin: F9_APP_ORIGIN }, data: { mode: 'party', partyId: sameTableParty.id } },
  );
  expect(previewRes.status()).toBe(201);
  const { url: previewRawUrl } = (await previewRes.json()) as { url: string };
  const previewUrl = previewRawUrl.replace(/^https?:\/\/[^/]+/, F9_SITE_ORIGIN);
  const previewPage = await coupleCtx.newPage();
  const [previewSiteRes] = await Promise.all([
    previewPage.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        new URL(res.url()).pathname === `/v1/sites/${slug}` &&
        res.status() === 200,
    ),
    previewPage.goto(previewUrl),
  ]);
  const previewBody = await previewSiteRes.text();
  expect(previewBody).not.toContain(sameTableToken);
  const previewJson = JSON.parse(previewBody) as {
    viewer?: {
      party?: { entryQr?: unknown; entryQrPreview?: boolean } | null;
    } | null;
  };
  expect(previewJson.viewer?.party).not.toBeNull();
  expect(previewJson.viewer?.party).toBeDefined();
  expect(previewJson.viewer?.party?.entryQr).toBeNull();
  expect(previewJson.viewer?.party?.entryQrPreview).toBe(true);
  await expect(previewPage.getByText('Na prévia, o QR não é gerado.')).toBeVisible();
  await expect(previewPage.getByRole('button', { name: 'Mostrar o QR da entrada' })).toBeHidden();
  const swCount = await previewPage.evaluate(async () =>
    'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(swCount).toBe(0);

  await coupleCtx.close();
});
