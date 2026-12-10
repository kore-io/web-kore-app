import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { F9_API_ORIGIN, F9_APP_ORIGIN } from '../playwright.f9.config';
import {
  createPartyViaApi,
  signInByCode,
  staffInviteLink,
  toast,
  todayInSaoPaulo,
} from './helpers';

/*
 * E2E F9 (3/4): Equipe do evento + Check-in — convite via Mailpit, bloqueio de e-mail diferente
 * mascarado, aceite com Termos + confidencialidade, Topbar mínima, busca, Chegou + desfazer +
 * lote, Mudar de mesa, placar + "A lista mudou.", e revogação derrubando para Pena 51 (469(1)).
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

test('convite da equipe, aceite, check-in por busca/lote/mudar mesa, placar ao vivo e revogação na hora', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const anaEmail = newEmail({ label: `f9-ci-ana-${suffix}` });
  const carlaEmail = newEmail({ label: `f9-ci-carla-${suffix}` });
  const otherEmail = newEmail({ label: `f9-ci-other-${suffix}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  await createUser({ db, email: otherEmail, name: 'Outro Usuário' });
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

  // Casal cria mesa, grupo confirmado + pendente e convida Carla para a equipe.
  const anaCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const ana = await anaCtx.newPage();
  await signInByCode({ page: ana, email: anaEmail });
  await expect(ana.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();

  const party = await createPartyViaApi({
    page: ana,
    weddingId,
    name: 'Família Moreira',
    guests: [{ name: 'Luiz Moreira' }, { name: 'Célia Moreira' }, { name: 'Pedro Moreira' }],
  });
  await db.query(`update guests set rsvp_status = 'confirmed' where id = any($1::uuid[])`, [
    [party.guests[0]?.id, party.guests[1]?.id],
  ]);

  const tableRes = await ana.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/seating-tables`,
    { headers: { origin: F9_APP_ORIGIN }, data: { name: 'Mesa 4', seats: 8 } },
  );
  expect(tableRes.status()).toBe(201);

  await ana.goto('/app/colaboradores');
  const invitedSince = new Date(Date.now() - 1000);
  await ana.getByRole('button', { name: 'Convidar para o dia do evento' }).click();
  const inviteDialog = ana.getByRole('dialog', { name: 'Convidar para o dia do evento' });
  await inviteDialog.getByRole('textbox', { name: 'E-⁠mail' }).fill(carlaEmail);
  await inviteDialog.getByRole('button', { name: 'Enviar convite' }).click();
  await expect(toast({ page: ana, text: /Convite enviado/ })).toBeVisible();

  const invitePath = await staffInviteLink({
    request: ana.request,
    to: carlaEmail,
    since: invitedSince,
  });

  // Conta errada vê "Este convite é para outro e-mail" com e-mail mascarado (410(6)).
  const wrongCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const wrong = await wrongCtx.newPage();
  await signInByCode({ page: wrong, email: otherEmail });
  await wrong.goto(invitePath);
  await expect(
    wrong.getByRole('heading', { name: /Este convite é para outro e-.?mail/u }),
  ).toBeVisible();
  await expect(wrong.getByText(carlaEmail)).toBeHidden();
  await wrongCtx.close();

  // Carla (só equipe) entra direto na tela do convite, aceita Termos + confidencialidade e cai no Check-in.
  const carlaCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const carla = await carlaCtx.newPage();
  await carla.goto(invitePath);
  await expect(
    carla.getByRole('heading', { name: /convidou você para o dia do evento/ }),
  ).toBeVisible();
  await signInByCode({
    page: carla,
    email: carlaEmail,
    goto: false,
    submitLabel: 'Aceitar convite',
  });
  await expect(carla.getByRole('textbox', { name: 'Seu nome' })).toBeVisible();

  await carla.getByRole('textbox', { name: 'Seu nome' }).fill('Carla Dias');
  await carla.getByRole('checkbox', { name: /Termos de uso do Kore/ }).check({ force: true });
  await carla.getByRole('button', { name: 'Ler o compromisso' }).click();
  await expect(
    carla.getByRole('dialog', { name: 'Compromisso de confidencialidade da equipe do evento' }),
  ).toBeVisible();
  await carla.keyboard.press('Escape');
  await carla.getByRole('checkbox', { name: /compromisso de confidencialidade/ }).check({
    force: true,
  });
  await carla.getByRole('button', { name: 'Aceitar convite' }).click();

  await expect(carla).toHaveURL(new RegExp(`/equipe/${weddingId}`));
  // Topbar mínima da equipe: sem Sidebar e sem Switch de QR no site.
  await expect(carla.getByRole('switch', { name: 'Mostrar o QR no site' })).toBeHidden();
  await expect(carla.getByRole('link', { name: 'Mapa de mesas' })).toBeHidden();

  // Busca por nome, abre o grupo, marca chegada, desfaz, marca todos e muda de mesa.
  await carla.getByRole('searchbox', { name: /Buscar convidado ou grupo/ }).fill('Célia');
  await carla.getByRole('button', { name: /Célia Moreira/ }).click();
  await expect(carla.getByRole('heading', { name: 'Família Moreira' })).toBeVisible();

  const celiaBtn = carla.getByRole('button', { name: 'Chegou: Célia Moreira' });
  await celiaBtn.click();
  await expect(celiaBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(carla.getByText(/Chegou às .*Carla Dias/)).toBeVisible();

  // Desfaz e usa "Marcar todos os confirmados" (462).
  await celiaBtn.click();
  await expect(celiaBtn).toHaveAttribute('aria-pressed', 'false');
  await carla.getByRole('button', { name: 'Marcar todos os confirmados' }).click();
  await expect(toast({ page: carla, text: '2 chegadas marcadas.' })).toBeVisible();

  // Muda Célia para Mesa 4.
  await carla.getByRole('button', { name: 'Mudar Célia Moreira de mesa' }).click();
  const moveDialog = carla.getByRole('dialog', { name: 'Mudar Célia Moreira de mesa' });
  await moveDialog
    .getByRole('radio', { name: /Mesa 4/ })
    .locator('..')
    .click();
  await moveDialog.getByRole('button', { name: 'Mudar de mesa' }).click();
  await expect(toast({ page: carla, text: 'Célia Moreira foi para Mesa 4.' })).toBeVisible();

  // Confere subaba Chegaram e faltam e a faixa "A lista mudou." ao chegar outro convidado em outro aparelho.
  await carla.getByRole('radio', { name: 'Chegaram e faltam' }).locator('..').click();
  await expect(carla.getByText('Os 2 confirmados chegaram')).toBeVisible();
  await expect(carla.getByRole('heading', { name: 'Chegaram (2)' })).toBeVisible();

  const pedroArrive = await ana.request.put(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/guests/${party.guests[2]?.id}/check-in`,
    { headers: { origin: F9_APP_ORIGIN }, data: { via: 'search' } },
  );
  expect(pedroArrive.status()).toBe(200);
  await expect(carla.getByText('A lista mudou.')).toBeVisible({ timeout: 15_000 });
  await carla.getByRole('button', { name: 'Atualizar' }).click();
  await expect(carla.getByRole('heading', { name: 'Chegaram (3)' })).toBeVisible();

  // Casal remove Carla -> na aba aberta da Carla, cai em Pena 51 ("Seu acesso não está disponível").
  await ana.reload();
  await ana.getByRole('button', { name: 'Remover Carla Dias' }).click();
  const removeDialog = ana.getByRole('alertdialog', { name: 'Remover Carla Dias?' });
  await removeDialog.getByRole('button', { name: 'Remover' }).click();
  await expect(
    toast({ page: ana, text: 'Carla Dias não tem mais acesso ao casamento.' }),
  ).toBeVisible();

  // Próxima leitura na aba de Carla dispara 401 -> Pena 51 (469(1)).
  await expect(carla.getByRole('heading', { name: 'Seu acesso não está disponível' })).toBeVisible({
    timeout: 20_000,
  });

  await carlaCtx.close();
  await anaCtx.close();
});

test('equipe aceita convite de casamento futuro e vê tela "Antes da janela" sem dados de convidados', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const anaEmail = newEmail({ label: `f9-up-ana-${suffix}` });
  const staffEmail = newEmail({ label: `f9-up-staff-${suffix}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const { rows } = await db.query<{ day: string }>(
    `select to_char(((now() at time zone 'America/Sao_Paulo')::date + 10), 'YYYY-MM-DD') as day`,
  );
  const futureDate = rows[0]?.day ?? '2027-06-15';
  const weddingId = await createWedding({
    db,
    partners: ['Ana', `Marcos${suffix}`],
    eventDate: futureDate,
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
  });

  const anaCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const ana = await anaCtx.newPage();
  await signInByCode({ page: ana, email: anaEmail });
  const invitedSince = new Date(Date.now() - 1000);
  const inviteRes = await ana.request.post(
    `${F9_API_ORIGIN}/v1/weddings/${weddingId}/event-staff`,
    { headers: { origin: F9_APP_ORIGIN }, data: { email: staffEmail } },
  );
  expect(inviteRes.status()).toBe(201);
  const invitePath = await staffInviteLink({
    request: ana.request,
    to: staffEmail,
    since: invitedSince,
  });
  await anaCtx.close();

  const staffCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const staffPage = await staffCtx.newPage();
  await staffPage.goto(invitePath);
  await signInByCode({
    page: staffPage,
    email: staffEmail,
    goto: false,
    submitLabel: 'Aceitar convite',
  });
  await expect(staffPage.getByRole('textbox', { name: 'Seu nome' })).toBeVisible();
  await staffPage.getByRole('textbox', { name: 'Seu nome' }).fill('Bruno Equipe');
  await staffPage.getByRole('checkbox', { name: /Termos de uso do Kore/ }).check({ force: true });
  await staffPage
    .getByRole('checkbox', { name: /compromisso de confidencialidade/ })
    .check({ force: true });
  await staffPage.getByRole('button', { name: 'Aceitar convite' }).click();

  await expect(staffPage.getByRole('heading', { name: /Seu acesso começa em/ })).toBeVisible();
  await expect(staffPage.getByRole('button', { name: 'Sair' })).toBeVisible();
  await expect(staffPage.getByPlaceholder('Buscar convidado ou grupo')).toBeHidden();
  await staffCtx.close();
});
