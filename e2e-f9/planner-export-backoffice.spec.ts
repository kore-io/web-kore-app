import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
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
import {
  createPartyViaApi,
  signInByCode,
  staffInviteLink,
  toast,
  todayInSaoPaulo,
} from './helpers';

/*
 * E2E F9 (4/4): Cerimonialista (convite de equipe pela tela, Meus casamentos › Dia do evento +
 * Hoje no cartão do casamento), Exportação (Excel lido com exceljs conferindo Mesa/Chegou + PDF
 * Lista da portaria válido inclusive bloqueado + download direto no Check-in) e Backoffice (Geral
 * › Equipe do evento aceita e pendente + Log grupo Dia do evento e papel Equipe do evento).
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
  const pendingEmail = newEmail({ label: `f9-bo-pending-${suffix}` });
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

  // Cria Mesa 4 e senta Sandra para conferir Mesa e Chegou preenchidos no Excel.
  const tableRes = await planner.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/seating-tables`,
    { headers: { origin: F9_APP_ORIGIN }, data: { name: 'Mesa 4', seats: 8 } },
  );
  expect(tableRes.status()).toBe(201);
  const { id: tableId } = (await tableRes.json()) as { id: string };
  const seatRes = await planner.request.put(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/guests/${party.guests[0]?.id}/seat`,
    { headers: { origin: F9_APP_ORIGIN }, data: { tableId } },
  );
  expect(seatRes.status()).toBe(200);

  // Cerimonialista convida Carla pela tela (Colaboradores › Equipe do evento) e deixa um 2º convite pendente.
  await planner.goto(`/cerimonialista/casamentos/${weddingId}/colaboradores`);
  const invitedSince = new Date(Date.now() - 1000);
  await planner.getByRole('button', { name: 'Convidar para o dia do evento' }).click();
  const inviteDialog = planner.getByRole('dialog', { name: 'Convidar para o dia do evento' });
  await inviteDialog.getByRole('textbox', { name: 'E-⁠mail' }).fill(carlaEmail);
  await inviteDialog.getByRole('button', { name: 'Enviar convite' }).click();
  await expect(toast({ page: planner, text: /Convite enviado/ })).toBeVisible();

  const pendingRes = await planner.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/event-staff`,
    { headers: { origin: F9_APP_ORIGIN }, data: { email: pendingEmail } },
  );
  expect(pendingRes.status()).toBe(201);

  const invitePath = await staffInviteLink({
    request: planner.request,
    to: carlaEmail,
    since: invitedSince,
  });

  // Carla aceita o convite e marca a chegada de Sandra (gera ação no Log com papel "Equipe do evento" e hora no Excel).
  const carlaCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const carla = await carlaCtx.newPage();
  await carla.goto(invitePath);
  await signInByCode({
    page: carla,
    email: carlaEmail,
    goto: false,
    submitLabel: 'Aceitar convite',
  });
  await expect(carla.getByRole('textbox', { name: 'Seu nome' })).toBeVisible();
  await carla.getByRole('textbox', { name: 'Seu nome' }).fill('Carla Dias');
  await carla.getByRole('checkbox', { name: /Termos de uso do Kore/ }).check({ force: true });
  await carla
    .getByRole('checkbox', { name: /compromisso de confidencialidade/ })
    .check({ force: true });
  await carla.getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(carla).toHaveURL(new RegExp(`/equipe/${weddingId}`));

  await carla.getByRole('searchbox', { name: /Buscar convidado ou grupo/ }).fill('Sandra');
  await carla.getByRole('button', { name: /Sandra Pires/ }).click();
  const sandraBtn = carla.getByRole('button', { name: 'Chegou: Sandra Pires' });
  await sandraBtn.click();
  await expect(sandraBtn).toHaveAttribute('aria-pressed', 'true');
  await carlaCtx.close();

  // Cerimonialista entra em Meus casamentos, vê selo "Hoje" no cartão/linha deste casamento e abre Dia do evento.
  await planner.goto('/cerimonialista/casamentos');
  const weddingRow = planner.getByRole('rowheader', {
    name: new RegExp(`Ana e Marcos${suffix}`),
  });
  await expect(weddingRow.getByText('Hoje')).toBeVisible();
  await weddingRow
    .getByRole('button', { name: new RegExp(`Dia do evento de Ana e Marcos${suffix}`) })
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
  const checkInPdfPath = await checkInDownload.path();
  if (!checkInPdfPath) throw new Error('download do PDF pelo Check-in não gerou arquivo');
  const checkInPdfBytes = await readFile(checkInPdfPath);
  expect(checkInPdfBytes.byteLength).toBeGreaterThan(0);
  expect(checkInPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');

  // Exportar: Excel com Mesa e Chegou + bloco Lista da portaria com casamento bloqueado.
  await db.query(`update weddings set blocked_at = now() where id = $1`, [weddingId]);
  await planner.goto(`/cerimonialista/casamentos/${weddingId}/convidados/exportar`);
  await planner.getByRole('checkbox', { name: 'Mesa' }).locator('..').click();
  await planner.getByRole('checkbox', { name: 'Chegou' }).locator('..').click();
  const [xlsxDownload] = await Promise.all([
    planner.waitForEvent('download'),
    planner.getByRole('button', { name: /Exportar 1 convidado/ }).click(),
  ]);
  expect(xlsxDownload.suggestedFilename()).toMatch(/\.xlsx$/);
  const xlsxPath = await xlsxDownload.path();
  if (!xlsxPath) throw new Error('download do Excel não gerou arquivo');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await readFile(xlsxPath)) as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('planilha do Excel não encontrada');
  const headers = (sheet.getRow(1).values as (string | undefined)[]).slice(1);
  expect(headers.slice(-2)).toEqual(['Mesa', 'Chegou']);
  const sandraRow = (sheet.getRow(2).values as (string | undefined)[]).slice(1);
  expect(sandraRow).toContain('Sandra Pires');
  expect(sandraRow.slice(-2)[0]).toBe('Mesa 4');
  expect(sandraRow.slice(-2)[1]).toMatch(/^\d{2}:\d{2}$/);

  const [doorDownload] = await Promise.all([
    planner.waitForEvent('download'),
    planner.getByRole('button', { name: 'Baixar a Lista da portaria' }).click(),
  ]);
  expect(doorDownload.suggestedFilename()).toMatch(/^lista-da-portaria-.*\.pdf$/);
  const doorPdfPath = await doorDownload.path();
  if (!doorPdfPath) throw new Error('download do PDF da portaria não gerou arquivo');
  const doorPdfBytes = await readFile(doorPdfPath);
  expect(doorPdfBytes.byteLength).toBeGreaterThan(0);
  expect(doorPdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  await plannerCtx.close();

  // Backoffice (Admin): Geral › Equipe do evento (aceita e pendente, e-mail mascarado) + Log grupo Dia do evento e papel Equipe do evento.
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminCtx.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });

  await admin.goto(`/admin/casamentos/${weddingId}`);
  const staffPanel = admin.getByRole('region', { name: 'Equipe do evento' });
  await expect(staffPanel).toContainText('Carla Dias');
  await expect(staffPanel).toContainText('Convite pendente');
  await expect(staffPanel).toContainText('Convite de Juliana Prado');
  await expect(staffPanel).not.toContainText(carlaEmail);

  await admin.goto(`/admin/log?weddingId=${weddingId}`);
  const actionSelect = admin.getByRole('combobox', { name: 'Ação' });
  const eventDayGroup = actionSelect.locator('optgroup[label="Dia do evento"]');
  await expect(eventDayGroup.locator('option[value="guest.checked_in"]')).toHaveText(
    'Marcar chegada',
  );
  await expect(eventDayGroup.locator('option[value="event_staff.invited"]')).toHaveText(
    'Convidar para a equipe do evento',
  );

  await actionSelect.selectOption('guest.checked_in');
  const logTable = admin.getByRole('table', { name: 'Log da aplicação' });
  const checkInRow = logTable.getByRole('row', { name: /Marcar chegada/ });
  const whoCell = checkInRow.getByRole('cell').nth(1);
  await expect(whoCell).toContainText('Carla Dias');
  await expect(whoCell).toContainText('Equipe do evento');
  await expect(checkInRow).toContainText('Pela busca');

  await adminCtx.close();
});
