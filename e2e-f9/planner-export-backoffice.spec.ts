import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { createStaff, signInStaff } from '../e2e/support/staff';
import { F9_API_ORIGIN, F9_APP_ORIGIN } from '../playwright.f9.config';
import { createPartyViaApi, signInByCode, todayInSaoPaulo } from './helpers';

/*
 * E2E F9 (4/4): Cerimonialista (Meus casamentos › Dia do evento + Hoje), Exportação (Excel com
 * Mesa/Chegou + PDF Lista da portaria inclusive bloqueado + download direto no Check-in) e
 * Backoffice (Geral › Equipe do evento + Log grupo Dia do evento e papel Equipe do evento).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

test('cerimonialista abre Dia do evento, baixa Excel/Lista da portaria e Backoffice exibe Equipe e Log da F9', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const anaEmail = newEmail({ label: `f9-bo-ana-${suffix}` });
  const julianaEmail = newEmail({ label: `f9-bo-juliana-${suffix}` });
  const carlaEmail = newEmail({ label: `f9-bo-carla-${suffix}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const julianaId = await createUser({ db, email: julianaEmail, name: 'Juliana Prado' });
  await createPlanner({ db, userId: julianaId, creditName: `Prado ${letters()}` });
  const today = await todayInSaoPaulo(db);
  const weddingId = await createWedding({
    db,
    partners: ['Ana', `Marcos${suffix}`],
    eventDate: today,
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
    collaboratorIds: [julianaId],
  });

  // Cerimonialista entra em Meus casamentos, vê selo "Hoje" e abre Dia do evento.
  const plannerCtx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  const planner = await plannerCtx.newPage();
  await signInByCode({ page: planner, email: julianaEmail });

  const party = await createPartyViaApi({
    page: planner,
    weddingId,
    name: 'Família Pires',
    guests: [{ name: 'Sandra Pires' }],
  });
  await db.query(`update guests set rsvp_status = 'confirmed' where id = $1`, [
    party.guests[0]?.id,
  ]);

  // Convida Carla (pendente) para aparecer no Geral e no Log do Backoffice.
  const inviteRes = await planner.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/event-staff`,
    { headers: { origin: F9_APP_ORIGIN }, data: { email: carlaEmail } },
  );
  expect(inviteRes.status()).toBe(201);

  await planner.goto('/cerimonialista/casamentos');
  await expect(planner.getByText('Hoje').first()).toBeVisible();
  await planner
    .getByRole('button', { name: new RegExp(`Dia do evento de Ana e Marcos${suffix}`) })
    .first()
    .click();
  await expect(planner).toHaveURL(
    new RegExp(`/cerimonialista/casamentos/${weddingId}/dia-do-evento/check-in`),
  );

  // Download direto da Lista da portaria pelo lembrete do Check-in (459(8)).
  const [checkInDownload] = await Promise.all([
    planner.waitForEvent('download'),
    planner.getByRole('button', { name: 'Baixar a Lista da portaria' }).click(),
  ]);
  expect(checkInDownload.suggestedFilename()).toMatch(/^lista-da-portaria-.*\.pdf$/);

  // Exportar: Excel com Mesa e Chegou + bloco Lista da portaria com casamento bloqueado.
  await db.query(`update weddings set blocked_at = now() where id = $1`, [weddingId]);
  await planner.goto(`/cerimonialista/casamentos/${weddingId}/convidados/exportar`);
  await planner.getByRole('checkbox', { name: 'Mesa' }).check({ force: true });
  await planner.getByRole('checkbox', { name: 'Chegou' }).check({ force: true });
  const [xlsxDownload] = await Promise.all([
    planner.waitForEvent('download'),
    planner.getByRole('button', { name: /Exportar 1 convidado/ }).click(),
  ]);
  expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/);

  const [doorDownload] = await Promise.all([
    planner.waitForEvent('download'),
    planner.getByRole('button', { name: 'Baixar a Lista da portaria' }).click(),
  ]);
  expect(doorDownload.suggestedFilename()).toMatch(/^lista-da-portaria-.*\.pdf$/);
  await plannerCtx.close();

  // Backoffice (Admin): Geral › Equipe do evento + Log filtrado por grupo Dia do evento.
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminCtx.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });

  await admin.goto(`/admin/casamentos/${weddingId}`);
  const staffPanel = admin.getByRole('region', { name: 'Equipe do evento' });
  await expect(staffPanel).toContainText('Convite pendente');
  await expect(staffPanel).toContainText('Convite de Juliana Prado');

  await admin.goto(`/admin/log?weddingId=${weddingId}`);
  await admin.getByRole('combobox', { name: 'Ação' }).selectOption('event_staff.invited');
  await expect(admin.getByRole('table', { name: 'Log da aplicação' })).toContainText(
    'Convidar para a equipe do evento',
  );

  await adminCtx.close();
});
