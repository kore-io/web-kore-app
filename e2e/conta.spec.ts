import { readFile } from 'node:fs/promises';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SITE_ORIGIN } from '../playwright.config';
import { codeFrom, latestEmail, newEmail, pixKeyLinkFrom } from './mailpit';
import { toast } from './support/app';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff } from './support/staff';
import { randomCpf } from './support/tax-id';
import { TODAY_SQL } from './support/today';

/** O Toast cujo texto tem uma data: por expressão. */
const notice = ({ page, text }: { page: Page; text: RegExp }) =>
  page.getByRole('region', { name: /^Avisos/ }).getByText(text);

/*
 * A Conta de ponta a ponta (#82; Conta RN01, RN04, RN08 a RN10, RN18 a RN22): a troca do e-mail
 * com o Cancelar e o que ela trava, a chave Pix que espera, a exclusão com a faixa, o
 * congelamento e o site fora do ar, a assessoria, a fila do Backoffice e a exportação. O fim
 * dos 7 dias, a lápide e o repasse ficam com o e2e da API (relógio injetado). Cada teste cria
 * os próprios dados e repete no mesmo banco.
 */

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
const SITE_URL = process.env.E2E_SITE_URL ?? SITE_ORIGIN;
const FROZEN = /^Indisponível porque sua conta será excluída em .+\.$/;

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');
const appOrigin = () => new URL(test.info().project.use.baseURL ?? '').origin;

/** Uma pessoa noutro navegador, com o mesmo endereço do app. */
async function otherPage({ browser }: { browser: Browser }) {
  const context = await browser.newContext({
    baseURL: appOrigin(),
    viewport: { width: 390, height: 844 },
    locale: 'pt-BR',
    acceptDownloads: true,
  });
  return context.newPage();
}

/** Do Entrar, pelo provedor dev do Google, até sair dele. */
async function google({ page, email }: { page: Page; email: string }) {
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // Fora do Entrar e do provedor dev, que é servido pela API.
  await expect(page).not.toHaveURL(
    (url) => url.origin === new URL(API_URL).origin || url.pathname.startsWith('/entrar'),
    { timeout: 20_000 },
  );
  await page.waitForLoadState('networkidle');
}

async function signIn({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await google({ page, email });
}

async function newUser({ label, name }: { label: string; name: string }) {
  const email = newEmail({ label: `${label}-${unique()}` });
  const userId = await createUser({ db, email, name });
  return { email, userId, name };
}

/** O casamento publicado de um único dono, com o prazo da saída do ar à frente. */
async function publishedCouple() {
  const owner = await newUser({ label: 'conta-casal', name: `Ana ${letters()}` });
  const weddingId = await createWedding({
    db,
    partners: [owner.name, 'Marcos Lima'],
    eventDate: '2027-06-01',
    city: 'São Paulo',
    status: 'draft',
    createdByUserId: owner.userId,
    owners: [owner.userId, null],
  });
  const {
    rows: [row],
  } = await db.query<{ slug: string }>(
    `update weddings set status = 'published', event_date = ${TODAY_SQL} + 60,
       end_date = ${TODAY_SQL} + 150, paid_through = ${TODAY_SQL} + 150,
       published_at = now(), publication_source = 'payment'
     where id = $1 returning slug`,
    [weddingId],
  );
  return { ...owner, weddingId, slug: row?.slug ?? '' };
}

async function newPlanner({ label }: { label: string }) {
  const planner = await newUser({ label, name: `Juliana ${letters()}` });
  await createPlanner({ db, userId: planner.userId, creditName: `Prado ${letters()}` });
  return planner;
}

/** A assessoria, com quem responde por ela (se houver) e uma pessoa membro. */
async function organization({ ownerId }: { ownerId?: string }) {
  const member = await newUser({ label: 'conta-membro', name: `Bia ${letters()}` });
  const name = `Assessoria ${letters()}`;
  const {
    rows: [row],
  } = await db.query<{ id: string }>(
    `insert into organizations (id, name, created_by_user_id)
     values (gen_random_uuid(), $1, $2) returning id`,
    [name, ownerId ?? member.userId],
  );
  const id = row?.id ?? '';
  const people: [string, string][] = [[member.userId, 'member']];
  if (ownerId) people.push([ownerId, 'owner']);
  for (const [userId, role] of people) {
    await db.query(
      `insert into organization_members (id, organization_id, user_id, role)
       values (gen_random_uuid(), $1, $2, $3)`,
      [id, userId, role],
    );
  }
  return { id, name, member };
}

/** A exclusão pedida pela API, com a sessão do login (o mesmo caso de uso da tela). */
async function requestDeletion({ page, email }: { page: Page; email: string }) {
  const response = await page.request.post(`${API_URL}/v1/me/deletion`, {
    headers: { Origin: appOrigin() },
    data: { email },
  });
  expect(response.ok(), `${response.status()} ${await response.text()}`).toBe(true);
}

/** A tela guiada: o e-mail digitado e o pedido. */
async function excludeByScreen({ page, email }: { page: Page; email: string }) {
  await page.getByLabel(`Digite ${email} para confirmar`).fill(email);
  await page.getByRole('button', { name: 'Excluir minha conta' }).click();
  await expect(notice({ page, text: /^Exclusão agendada\. Você tem até / })).toBeVisible();
}

const banner = (page: Page) => page.getByRole('region', { name: 'Exclusão da conta' });

test('a troca do e-mail trava Excluir e Exportar, e o Cancelar do e-mail antigo destrava (RN01, RN03)', async ({
  page,
  browser,
}) => {
  const person = await newUser({ label: 'conta-troca', name: 'Rafael Dias' });
  const next = newEmail({ label: `conta-novo-${unique()}` });
  await signIn({ page, email: person.email });
  await page.goto('/conta');
  await page.getByRole('textbox', { name: 'E-⁠mail novo' }).fill(next);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confirmar o e-⁠mail novo' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: next }) });
  await page.getByRole('textbox', { name: 'Número 1 de 6' }).click();
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Trocar e-⁠mail' }).click();
  await expect(page.getByRole('heading', { name: 'E-⁠mail trocado' })).toBeVisible();

  await page.reload();
  const remove = page.getByRole('button', { name: 'Excluir minha conta' });
  const exportData = page.getByRole('button', { name: 'Receber o link' });
  await expect(remove).toHaveAttribute('aria-disabled', 'true');
  await expect(remove).toHaveAccessibleDescription(/você poderá excluir a conta a partir de /);
  await expect(exportData).toHaveAttribute('aria-disabled', 'true');
  await expect(exportData).toHaveAccessibleDescription(
    /você poderá exportar os dados a partir de /,
  );

  const notice = await latestEmail({ request: page.request, to: person.email });
  const link = /\/cancelar-troca-email#t=[^\s"<>&]+/.exec(notice.HTML)?.[0] ?? '';
  const stranger = await otherPage({ browser });
  await stranger.goto(link);
  await stranger.getByRole('button', { name: 'Cancelar a troca' }).click();
  await expect(stranger.getByRole('heading', { name: 'Troca cancelada' })).toBeVisible();
  await stranger.context().close();

  // O Cancelar derruba as sessões: entra de novo com o e-mail de antes.
  await page.context().clearCookies();
  await signIn({ page, email: person.email });
  await page.goto('/conta');
  await expect(page.getByText(person.email, { exact: true })).toBeVisible();
  await expect(remove).not.toHaveAttribute('aria-disabled', 'true');
  await expect(exportData).not.toHaveAttribute('aria-disabled', 'true');
});

test('a chave Pix pedida depois da troca do e-mail espera 48 h e só vale ao fim dos 7 dias (RN04)', async ({
  page,
}) => {
  test.slow();
  const planner = await newPlanner({ label: 'conta-pix' });
  const next = newEmail({ label: `conta-pix-novo-${unique()}` });
  await signIn({ page, email: planner.email });
  await registerPixKey({ page, email: planner.email });

  await page.goto('/conta');
  await page.getByRole('textbox', { name: 'E-⁠mail novo' }).fill(next);
  await page.getByRole('button', { name: 'Receber código' }).click();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: next }) });
  await page.getByRole('textbox', { name: 'Número 1 de 6' }).click();
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Trocar e-⁠mail' }).click();
  await expect(page.getByRole('heading', { name: 'E-⁠mail trocado' })).toBeVisible();

  // Nas primeiras 48 h a chave não muda.
  await fillKeyChange({ page });
  await expect(page.getByText('Não dá para trocar a chave Pix agora')).toBeVisible();

  // Passadas as 48 h o pedido é aceito, e a chave espera o fim do prazo do Cancelar (7 dias),
  // que é o do link enviado ao e-mail antigo.
  await db.query(
    `update users set access_email_changed_at = now() - interval '3 days' where id = $1`,
    [planner.userId],
  );
  await page.goto(await requestKeyChange({ page, email: next }));
  await expect(
    notice({ page, text: /^Seu e-⁠mail foi trocado há pouco\. .+ vale a partir de / }),
  ).toBeVisible();
  const {
    rows: [row],
  } = await db.query<{ day: string }>(
    `select to_char((now() + interval '7 days') at time zone 'America/Sao_Paulo', 'DD/MM') as day`,
  );
  await expect(
    page
      .getByRole('region', { name: 'Chave Pix' })
      .getByText(new RegExp(`^Vale a partir de ${row?.day} às`)),
  ).toBeVisible();
});

test('a exclusão: a faixa, o congelamento com o Cancelar, o site fora do ar e o cancelamento (RN08, RN09)', async ({
  page,
  browser,
}) => {
  test.slow();
  const couple = await publishedCouple();
  await signIn({ page, email: couple.email });

  const guest = await otherPage({ browser });
  await guest.goto(`${SITE_URL}/${couple.slug}`);
  const footer = guest.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'privacidade@kore.com.br' })).toBeVisible();

  await page.goto('/conta/excluir');
  await excludeByScreen({ page, email: couple.email });
  await expect(banner(page)).toContainText('Sua conta será excluída.');

  await page.goto('/conta');
  const exportData = page.getByRole('button', { name: 'Receber o link' });
  await expect(exportData).toHaveAttribute('aria-disabled', 'true');
  await expect(exportData).toHaveAccessibleDescription(FROZEN);
  // A API recusa o mesmo que a tela trava.
  const refused = await page.request.post(`${API_URL}/v1/me/data-export`, {
    headers: { Origin: appOrigin() },
  });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ error: 'ACCOUNT_DELETION_SCHEDULED' });

  await page.goto('/app/colaboradores');
  const invite = page.getByRole('button', { name: 'Convidar cerimonialista' });
  await expect(invite).toHaveAttribute('aria-disabled', 'true');
  await expect(invite).toHaveAccessibleDescription(FROZEN);

  await guest.reload();
  await expect(guest.getByRole('heading', { level: 1 })).toHaveText(
    'Este site não está mais disponível.',
  );
  await expect(footer.getByRole('link', { name: 'privacidade@kore.com.br' })).toHaveCount(0);

  await banner(page).getByRole('button', { name: 'Cancelar a exclusão' }).click();
  await expect(toast({ page, text: 'Exclusão cancelada. O site voltou ao ar.' })).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect(invite).not.toHaveAttribute('aria-disabled', 'true');
  // A tela de fora do ar também tem rodapé: só o site no ar tem o contato de privacidade.
  await guest.reload();
  await expect(footer.getByRole('link', { name: 'privacidade@kore.com.br' })).toBeVisible();
  await guest.context().close();
});

test('o link da chave com a exclusão agendada: não envia; na corrida, o 409 vem uma vez só (RN09)', async ({
  page,
}) => {
  test.slow();
  const planner = await newPlanner({ label: 'conta-link' });
  await signIn({ page, email: planner.email });
  await registerPixKey({ page, email: planner.email });
  const link = await requestKeyChange({ page, email: planner.email });

  // A exclusão é pedida depois de a tela ler o /me e antes de o link chegar à API.
  let confirms = 0;
  await page.route('**/v1/me/referrer/pix-keys/confirm', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    confirms += 1;
    if (confirms === 1) await requestDeletion({ page, email: planner.email });
    return route.continue();
  });
  await page.goto(link);
  await expect(notice({ page, text: /^Sua conta será excluída em .+ Cancele/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(confirms).toBe(1);

  // Já agendada, o link nem é enviado; o motivo e o atalho ficam na tela.
  await page.goto(link);
  await expect(page.getByText(FROZEN)).toBeVisible();
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Cancelar a exclusão' }),
  ).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(confirms).toBe(1);
});

test('quem responde pela assessoria escolhe na tela guiada, e o Admin vê o pedido na fila (RN19, RN22)', async ({
  page,
  browser,
}) => {
  const planner = await newPlanner({ label: 'conta-dona' });
  const agency = await organization({ ownerId: planner.userId });
  await signIn({ page, email: planner.email });
  await page.goto('/conta/excluir');
  await page
    .getByLabel('Pessoa responsável')
    .selectOption({ label: `${agency.member.name} · ${agency.member.email}` });
  await excludeByScreen({ page, email: planner.email });
  const {
    rows: [row],
  } = await db.query<{ successor: string }>(
    `select successor_user_id as successor from account_deletion_requests where user_id = $1`,
    [planner.userId],
  );
  expect(row?.successor).toBe(agency.member.userId);

  const admin = await otherPage({ browser });
  await admin.setViewportSize({ width: 1440, height: 900 });
  await signInStaff({ page: admin, email: (await createStaff({ db, role: 'admin' })).email });
  await admin.goto('/admin/pedidos-do-titular?state=cooling_off');
  const line = await queueLine({ page: admin, email: planner.email });
  await expect(line).toContainText('Pela própria pessoa');
  await expect(line).toContainText('Em 7 dias');
  await admin.context().close();
});

test('o Admin exclui pela ficha, e o pedido entra na fila como aberto por ele (RN18, RN19)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const couple = await publishedCouple();
  const staff = await createStaff({ db, role: 'admin' });
  await signInStaff({ page, email: staff.email });
  await page.goto(`/admin/casamentos/${couple.weddingId}`);
  await page.getByRole('button', { name: 'Excluir a conta' }).click();
  const dialog = page.getByRole('dialog', { name: `Excluir a conta de ${couple.name}?` });
  const confirm = dialog.getByRole('button', { name: 'Excluir a conta' });
  await expect(confirm).toBeDisabled();
  await dialog.locator('label', { hasText: 'Data e cidade do casamento' }).click();
  await dialog.locator('label', { hasText: 'Nome da outra pessoa do casal' }).click();
  await dialog.getByLabel('Motivo').fill('Pedido por privacidade, do e-mail da conta.');
  await confirm.click();
  await expect(notice({ page, text: /^Exclusão agendada para / })).toBeVisible();
  await expect(page.getByText('Exclusão pedida: em 7 dias')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Excluir a conta' })).toHaveCount(0);
  // A pessoa recebe no e-mail da conta a resposta do pedido aberto pelo Admin.
  const answer = await latestEmail({ request: page.request, to: couple.email });
  expect(answer.Text).toContain('Registramos o seu pedido para excluir a conta do Kore.');

  await page.goto('/admin/pedidos-do-titular');
  const line = await queueLine({ page, email: couple.email });
  await expect(line).toContainText('Aberto pelo Admin');
  await expect(line).toContainText('Em 7 dias');
});

test('a assessoria sem responsável: o Admin indica pelo alerta (RN22)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // O alerta nasce quando o acesso de quem respondia sai (fim dos 7 dias): aqui, direto no banco.
  const agency = await organization({});
  await db.query(
    `insert into alerts (id, type, entity_type, entity_id, data)
     values (gen_random_uuid(), 'organization_without_owner', 'organization', $1, '{"memberCount": 1}')`,
    [agency.id],
  );
  await signInStaff({ page, email: (await createStaff({ db, role: 'admin' })).email });
  await page.goto('/admin/alertas');
  const line = page.getByRole('row').filter({ hasText: agency.name });
  await line.getByRole('button', { name: 'Indicar responsável' }).click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByLabel('Pessoa responsável')
    .selectOption({ label: `${agency.member.name} · ${agency.member.email}` });
  await dialog.getByLabel('Motivo').fill('A equipe confirmou o nome.');
  await dialog.getByRole('button', { name: 'Indicar responsável' }).click();
  await expect(
    toast({ page, text: `${agency.member.name} agora responde pela assessoria.` }),
  ).toBeVisible();
  const {
    rows: [row],
  } = await db.query<{ role: string }>(
    `select role from organization_members where organization_id = $1 and user_id = $2`,
    [agency.id, agency.member.userId],
  );
  expect(row?.role).toBe('owner');
});

test('exportar: o link no e-mail pede a sessão da própria conta e baixa o JSON (RN20, RN21)', async ({
  page,
  browser,
}) => {
  const couple = await publishedCouple();
  await signIn({ page, email: couple.email });
  await page.goto('/conta');
  await page.getByRole('button', { name: 'Receber o link' }).click();
  await expect(page.getByText('Confira seu e-⁠mail')).toBeVisible();
  const message = await latestEmail({ request: page.request, to: couple.email });
  const link = /\/meus-dados#t=[^\s"<>&]+/.exec(message.HTML)?.[0] ?? '';
  expect(link, 'link da exportação no e-mail').toBeTruthy();

  // Outra conta não abre o arquivo.
  const stranger = await otherPage({ browser });
  await signIn({
    page: stranger,
    email: (await newUser({ label: 'conta-outra', name: 'Lia' })).email,
  });
  await stranger.goto(link);
  await stranger.getByRole('button', { name: 'Baixar arquivo' }).click();
  await expect(
    stranger.getByRole('heading', { name: 'Este link não vale para esta conta' }),
  ).toBeVisible();
  await stranger.context().close();

  // Sem sessão: o Entrar e a volta, com o token fora do endereço.
  const owner = await otherPage({ browser });
  await owner.goto(link);
  await expect(owner).toHaveURL(/\/entrar\?next=%2Fmeus-dados$/);
  await google({ page: owner, email: couple.email });
  await expect(owner).toHaveURL(/\/meus-dados$/);
  const downloading = owner.waitForEvent('download');
  await owner.getByRole('button', { name: 'Baixar arquivo' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('meus-dados-kore.json');
  const file = JSON.parse(await readFile(await download.path(), 'utf8')) as {
    account: { email: string };
    weddings: unknown[];
  };
  expect(file.account.email).toBe(couple.email);
  expect(file.weddings).toHaveLength(1);
  await expect(toast({ page: owner, text: 'Arquivo baixado.' })).toBeVisible();
  await owner.context().close();
});

/** A linha do pedido na fila, buscando nas páginas seguintes (o banco acumula). */
async function queueLine({ page, email }: { page: Page; email: string }) {
  const line = page.getByRole('row').filter({ hasText: email });
  const more = page.getByRole('button', { name: 'Carregar mais' });
  await expect(page.getByRole('table')).toBeVisible();
  for (let pages = 0; pages < 20 && (await line.count()) === 0; pages += 1) {
    const before = await page.getByRole('row').count();
    await more.click();
    await expect.poll(() => page.getByRole('row').count()).toBeGreaterThan(before);
  }
  await expect(line).toBeVisible();
  return line;
}

/** O CPF e a primeira chave (o e-mail), confirmada pelo link (Repasse RN02 e RN03). */
async function registerPixKey({ page, email }: { page: Page; email: string }) {
  await page.goto('/cerimonialista/dados-para-receber');
  await page.getByRole('textbox', { name: 'CPF ou CNPJ' }).fill(randomCpf());
  await page.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await page.getByRole('textbox', { name: 'Chave Pix' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByText('Confirmar a chave pelo e-⁠mail')).toBeVisible();
  const message = await latestEmail({ request: page.request, to: email, since });
  await page.goto(pixKeyLinkFrom({ email: message }));
  await expect(toast({ page, text: 'Chave Pix confirmada.' })).toBeVisible();
}

/** O diálogo de troca preenchido com um celular e enviado. */
async function fillKeyChange({ page }: { page: Page }) {
  await page.goto('/cerimonialista/dados-para-receber');
  const card = page.getByRole('region', { name: 'Chave Pix' });
  await card.getByRole('button', { name: 'Trocar chave' }).click();
  const dialog = page.getByRole('dialog', { name: 'Trocar chave Pix' });
  await dialog.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'Celular' });
  await dialog.getByRole('textbox', { name: 'Chave' }).fill('(19) 98812-7730');
  await dialog.getByRole('button', { name: 'Continuar' }).click();
}

/** Pede a troca e devolve o caminho do link do e-mail. */
async function requestKeyChange({ page, email }: { page: Page; email: string }) {
  const since = new Date(Date.now() - 1000);
  await fillKeyChange({ page });
  await expect(page.getByText('Confirmar a troca pelo e-⁠mail')).toBeVisible();
  return pixKeyLinkFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
}

test('a cerimonialista recupera o acesso pelo CPF, sem o suporte ver o número (RN07)', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const planner = await newPlanner({ label: 'conta-recupera' });
  const {
    rows: [row],
  } = await db.query<{ id: string }>('select id from referrers where user_id = $1', [
    planner.userId,
  ]);
  const record = `/admin/cerimonialistas/${row?.id ?? ''}`;
  const taxId = randomCpf();
  const button = (on: Page) => on.getByRole('button', { name: /^Trocar o e-.mail de acesso$/ });

  // Sem documento não há o que conferir; o Admin cadastra o CPF pela ficha.
  const admin = await createStaff({ db, role: 'admin' });
  await signInStaff({ page, email: admin.email });
  await page.goto(record);
  await expect(button(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByText(/^Sem CPF ou CNPJ cadastrado, não dá para conferir/)).toBeVisible();
  await page.getByRole('button', { name: 'Corrigir CPF ou CNPJ' }).click();
  const correct = page.getByRole('dialog', { name: /^Corrigir o CPF ou CNPJ de / });
  await correct.getByRole('textbox', { name: 'CPF ou CNPJ' }).fill(taxId);
  await correct.getByRole('textbox', { name: 'Motivo' }).fill('Documento enviado por e-mail (E2E)');
  await correct.getByRole('button', { name: 'Salvar' }).click();
  await expect(button(page)).not.toHaveAttribute('aria-disabled', 'true');

  const desk = await otherPage({ browser });
  await desk.setViewportSize({ width: 1440, height: 900 });
  const support = await createStaff({ db, role: 'support' });
  await signInStaff({ page: desk, email: support.email });
  await desk.goto(record);
  await button(desk).click();
  const dialog = desk.getByRole('dialog', { name: /^Trocar o e-.mail de acesso de Juliana / });
  const typed = dialog.getByRole('textbox', { name: 'CPF ou CNPJ informado pela pessoa' });
  const confirm = dialog.getByRole('button', { name: /^Trocar e-.mail$/ });
  const recovered = newEmail({ label: `conta-recuperada-${unique()}` });
  await typed.fill(randomCpf());
  await dialog.getByRole('textbox', { name: /^Novo e-.mail$/ }).fill(recovered);
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill('Perdeu o e-mail antigo (E2E)');
  const answer = desk.waitForResponse((response) => response.url().endsWith('/access-email'));
  await confirm.click();
  const refused = await answer;
  expect(refused.status()).toBe(422);
  const body = await refused.text();
  expect(JSON.parse(body)).toMatchObject({ error: 'CHECKS_FAILED' });
  expect(body).not.toContain(taxId);
  await expect(dialog).toContainText('O CPF ou CNPJ não confere.');
  // O número guardado só aparece mascarado.
  expect((await desk.content()).replace(/[.-]/g, '')).not.toContain(taxId);

  await typed.fill(taxId);
  await confirm.click();
  await expect(notice({ page: desk, text: /^E-.mail de acesso trocado\./ })).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(desk.getByRole('region', { name: 'Perfil' })).toContainText(recovered);
  // A próxima troca em 7 dias é só do Admin.
  await expect(button(desk)).toHaveAttribute('aria-disabled', 'true');
  await desk.context().close();

  // Ela entra com o e-mail novo, na mesma conta.
  const herself = await otherPage({ browser });
  await signIn({ page: herself, email: recovered });
  const me = await herself.request.get(`${API_URL}/v1/me`);
  expect(await me.json()).toMatchObject({ user: { id: planner.userId, email: recovered } });
  await herself.context().close();
});
