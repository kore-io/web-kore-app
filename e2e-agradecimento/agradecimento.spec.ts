import { expect, test, type Page } from '@playwright/test';
import { latestEmail } from '../e2e/mailpit';
import { signIn, toast } from '../e2e/support/app';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { TODAY_SQL } from '../e2e/support/today';
import { AGRADECIMENTO_SITE_ORIGIN } from '../playwright.agradecimento.config';

/*
 * E2E do Agradecimento (card 79; Agradecimento RN01 a RN12; decisões 484(6), (12) e (13)):
 * escrever o agradecimento e vê-lo no site, a prévia Antes · Depois, o aviso de chave Pix no
 * texto (com o e-mail ao outro dono e a trava de 48 h) e a data nova que reabre o site.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const PIX_PHONE = '(19) 99876-4521';

async function postEventWedding() {
  const suffix = unique();
  const anaEmail = `e2e-agr-ana-${suffix}@exemplo.kore.local`;
  const marcosEmail = `e2e-agr-marcos-${suffix}@exemplo.kore.local`;
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Beatriz Moreira' });
  const marcosId = await createUser({ db, email: marcosEmail, name: 'Marcos Rocha' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana Beatriz Moreira', 'Marcos Rocha'],
    eventDate: '2027-05-15',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, marcosId],
  });
  // Três dias depois da festa, com o prazo do RSVP já vencido.
  await db.query(
    `update weddings set status = 'post_event', event_date = ${TODAY_SQL} - 3,
       rsvp_deadline = ${TODAY_SQL} - 10, end_date = ${TODAY_SQL} + 27,
       paid_through = ${TODAY_SQL} + 27, published_at = now() - interval '30 days',
       publication_source = 'payment'
     where id = $1`,
    [weddingId],
  );
  const {
    rows: [row],
  } = await db.query<{ slug: string }>('select slug from weddings where id = $1', [weddingId]);
  return { anaEmail, marcosEmail, anaId, weddingId, slug: row?.slug ?? '' };
}

async function save(page: Page) {
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
}

test('escrever o agradecimento, ver Antes · Depois, o aviso de chave Pix e a data nova que reabre o site', async ({
  page,
  browser,
  context,
}) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  const { anaEmail, marcosEmail, anaId, weddingId, slug } = await postEventWedding();
  await signIn({ page, email: anaEmail });
  // O primeiro acesso passa pela Seleção de perfil: o perfil fica escolhido antes dos goto.
  await page.goto('/app');
  await expect(page.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();

  // 1. Escrever o agradecimento: com o campo vazio, o texto do Kore à vista.
  await page.goto('/app/site/agradecimento');
  await expect(page.getByText('Se deixarem em branco, o site mostra este texto:')).toBeVisible();
  await page
    .getByRole('textbox', { name: 'Mensagem de agradecimento' })
    .fill('Foi uma noite linda.\nObrigada por tudo!');
  await save(page);
  await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();

  // 2. O site de depois da festa mostra o agradecimento, sem o "Vamos nos casar".
  const visitor = await browser.newContext();
  const site = await visitor.newPage();
  await site.goto(`${AGRADECIMENTO_SITE_ORIGIN}/${slug}`);
  await expect(
    site.getByRole('heading', { level: 2, name: 'Que bom ter você com a gente' }),
  ).toBeVisible();
  await expect(site.getByText('Foi uma noite linda.')).toBeVisible();
  await expect(site.getByText('Vamos nos casar')).toHaveCount(0);

  // 3. A prévia: Antes da festa tira o agradecimento; Depois da festa o traz de volta.
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('button', { name: 'Pré-visualizar' }).click(),
  ]);
  await expect(tab.getByText('Mostrar o site')).toBeVisible();
  await tab.getByRole('radio', { name: 'Antes da festa' }).locator('..').click();
  await expect(
    tab.getByRole('heading', { level: 2, name: 'Que bom ter você com a gente' }),
  ).toHaveCount(0);
  await tab.getByRole('radio', { name: 'Depois da festa' }).locator('..').click();
  await expect(
    tab.getByRole('heading', { level: 2, name: 'Que bom ter você com a gente' }),
  ).toBeVisible();
  await tab.close();

  // 4. Chave Pix no texto: o Salvar abre o aviso e não grava; Editar o texto devolve o foco.
  await page.goto('/app/site/hospedagem-e-transporte');
  const lodging = page.getByRole('textbox', { name: 'Texto' });
  await lodging.fill(`Hotel Vitória, a 2 km. Pix: ${PIX_PHONE}`);
  await save(page);
  await expect(page.getByText('Este texto parece ter uma chave Pix')).toBeVisible();
  await expect(page.getByText('Confira: Texto.')).toBeVisible();
  await expect(page.getByText('Alterações salvas.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar o texto' }).click();
  await expect(lodging).toBeFocused();
  const { rows: before } = await db.query(
    `select 1 from application_logs where wedding_id = $1 and action = 'site.pix_like_text_confirmed'`,
    [weddingId],
  );
  expect(before).toHaveLength(0);

  // 5. Salvar assim grava, registra no log (sem o texto) e avisa o outro dono por e-mail.
  const since = new Date(Date.now() - 1000);
  await save(page);
  await page.getByRole('button', { name: 'Salvar assim' }).click();
  await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();
  const {
    rows: [log],
  } = await db.query<{ data: { fields: string[] } }>(
    `select data from application_logs where wedding_id = $1 and action = 'site.pix_like_text_confirmed'`,
    [weddingId],
  );
  expect(log?.data).toEqual({ fields: ['lodging'] });
  const email = await latestEmail({ request: page.request, to: marcosEmail, since });
  expect(email.Text).toContain('Hospedagem e transporte');
  expect(email.Text).not.toContain('99876-4521');

  // 6. Nas 48 h da troca do e-mail de acesso, o texto com chave não é salvo.
  await db.query(`update users set access_email_changed_at = now() where id = $1`, [anaId]);
  await lodging.fill(`Hotel Vitória. Chave: ${PIX_PHONE}`);
  await save(page);
  await page.getByRole('button', { name: 'Salvar assim' }).click();
  await expect(page.getByText('Não dá para salvar este texto agora')).toBeVisible();
  await expect(page.getByText(/só pode ser salvo a partir de/)).toBeVisible();
  // Sem a chave, salva normalmente.
  await lodging.fill('Hotel Vitória, a 2 km.');
  await save(page);
  await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();
  await db.query(`update users set access_email_changed_at = null where id = $1`, [anaId]);

  // 7. Data nova em pós-evento: o site volta ao ar, e o aviso diz que o prazo do RSVP foi apagado.
  await page.goto('/app/site/dados-basicos');
  const nextWeek = new Date(Date.now() + 20 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await page.getByLabel('Data do casamento').fill(nextWeek);
  await save(page);
  await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();
  await expect(page.getByText('O prazo de confirmação foi apagado')).toBeVisible();
  const {
    rows: [after],
  } = await db.query<{ status: string; rsvp_deadline: string | null }>(
    'select status, rsvp_deadline from weddings where id = $1',
    [weddingId],
  );
  expect(after).toEqual({ status: 'published', rsvp_deadline: null });
  await page.getByRole('link', { name: 'Escolher prazo' }).click();
  await expect(page).toHaveURL(/\/app\/envios\/prazo$/);
  await expect(page.getByLabel('Prazo de resposta')).toBeFocused();

  // O site de depois da festa saiu: o agradecimento some, e o convite volta.
  await site.reload();
  await expect(
    site.getByRole('heading', { level: 2, name: 'Que bom ter você com a gente' }),
  ).toHaveCount(0);
  await visitor.close();
});
