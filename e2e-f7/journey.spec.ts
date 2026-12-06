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
import { activateFirstPixKey } from './pix-key-setup';
import { sheetItem } from '../e2e/support/sheet';
import { signInByCode } from './sign-in';

/*
 * A jornada da F7 inteira, pelas telas (DoD do card 78; G1 a G4):
 * 1) o casal cadastra a chave Pix, cria o item e a cota, liga a seção e cria o grupo;
 * 2) o visitante, no celular, gera o código sem deixar aviso;
 * 3) o grupo, no celular, informa a cota, desfaz, reenvia e informa o item;
 * 4) o casal vê o aviso agrupado na central e o Dashboard, abre Informados, oculta, reexibe
 *    e exporta;
 * 5) a colaboradora só lê a chave, não remove o presente informado e não vê valor nem assinatura;
 * 6) o casal troca a chave: na carência o site usa a atual; a outra pessoa dona cancela pelo
 *    link do e-mail, sem login.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');
const ITEM = 'Jogo de panelas';
const FUND = 'Lua de mel em Lisboa';
const HOLDER = 'Ana Beatriz Moreira';
const MESSAGE = 'Boa viagem aos dois!';
const PARTY = 'Família Nunes';

const toast = ({ page, text }: { page: Page; text: string | RegExp }) =>
  page.getByRole('region', { name: /^Avisos/ }).getByText(text);
const give = (page: Page, title: string) =>
  page.getByRole('button', { name: `Dar presente: ${title}` });
const holderLine = (page: Page) =>
  page
    .getByRole('dialog')
    .getByText(`O Pix vai para ${HOLDER}. Confira o nome no seu banco antes de pagar.`);

test('F7, do cadastro da chave ao cancelamento da troca: casal, visitante, grupo e colaboradora', async ({
  browser,
}) => {
  test.setTimeout(300_000);

  const anaEmail = newEmail({ label: `f7-jornada-ana-${unique()}` });
  const marcosEmail = newEmail({ label: `f7-jornada-marcos-${unique()}` });
  const julianaEmail = newEmail({ label: `f7-jornada-juliana-${unique()}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const marcosId = await createUser({ db, email: marcosEmail, name: 'Marcos Silva' });
  const julianaId = await createUser({ db, email: julianaEmail, name: 'Juliana Prado' });
  await createPlanner({ db, userId: julianaId, creditName: `Prado ${letters()}` });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', 'Marcos'],
    eventDate: '2027-06-12',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, marcosId],
    collaboratorIds: [julianaId],
  });
  // A entrada recente de uma pessoa dona trava a troca por 48 h (Chave Pix do casal RN05).
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );
  const { rows } = await db.query<{ slug: string }>(`select slug from weddings where id = $1`, [
    weddingId,
  ]);
  const siteUrl = `${F7_SITE_ORIGIN}/${rows[0]?.slug}`;

  // 1) O casal prepara tudo pelas telas.
  const anaContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  const ana = await anaContext.newPage();
  await signInByCode({ page: ana, email: anaEmail });
  // O Entrar ainda está levando ao Dashboard: sem esperar, o redirecionamento desfaz o goto.
  await expect(ana.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await activateFirstPixKey({ page: ana, email: anaEmail });

  await ana.goto('/app/presentes');
  await ana.getByRole('button', { name: 'Adicionar presente' }).click();
  await ana.getByRole('textbox', { name: 'Título' }).fill(ITEM);
  await ana.getByRole('textbox', { name: 'Valor', exact: true }).fill('450');
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page: ana, text: 'Presente adicionado.' })).toBeVisible();
  await ana.getByRole('button', { name: 'Adicionar presente' }).click();
  await ana.locator('label.kore-segmented__option').filter({ hasText: 'Cota' }).click();
  await ana.getByRole('textbox', { name: 'Título' }).fill(FUND);
  await ana.getByRole('textbox', { name: 'Valor sugerido 1' }).fill('500');
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(ana.locator('.kore-gift-card__title')).toHaveText([ITEM, FUND]);

  await ana.goto('/app/site/presentes');
  await ana.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(toast({ page: ana, text: 'Alterações salvas.' })).toBeVisible();

  const created = await ana.request.post(`${F7_API_ORIGIN}/v1/weddings/${weddingId}/parties`, {
    headers: { origin: F7_APP_ORIGIN },
    data: { name: PARTY, guests: [{ name: 'Carla Nunes' }], plusOneSlots: 0 },
  });
  expect(created.status()).toBe(201);
  const { link } = (await created.json()) as { link: { url: string } };

  // 2) O visitante: o código do item, sem o passo de avisar.
  const visitorContext = await browser.newContext();
  const visitor = await visitorContext.newPage();
  await visitor.goto(siteUrl);
  await expect(visitor.getByText('O Pix vai direto para o casal.', { exact: true })).toBeVisible();
  await give(visitor, ITEM).click();
  await expect(visitor.getByRole('dialog').getByRole('img')).toBeVisible();
  await expect(holderLine(visitor)).toBeVisible();
  await expect(
    visitor.getByRole('dialog').getByRole('button', { name: 'Já fiz o Pix' }),
  ).toHaveCount(0);

  // 3) O grupo: informa a cota, desfaz, reenvia; depois informa o item.
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link.url);
  await expect(guest.getByText(`Convite para ${PARTY}`)).toBeVisible();
  const dialog = guest.getByRole('dialog');
  const form = dialog.getByRole('form', { name: '3. Contem para o casal' });
  const send = form.getByRole('button', { name: 'Já fiz o Pix' });
  const done = dialog.getByRole('heading', { name: 'Avisamos o casal.' });

  await give(guest, FUND).click();
  await dialog.getByText('Outro valor', { exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Valor em reais' }).fill('150,50');
  await dialog.getByRole('button', { name: 'Gerar código Pix' }).click();
  await expect(holderLine(guest)).toBeVisible();
  await expect(form.getByRole('textbox', { name: 'Valor do Pix' })).toHaveValue('150,50');
  await form.getByText('Carla', { exact: true }).click();
  await form.getByRole('textbox', { name: 'Mensagem (opcional)' }).fill(MESSAGE);
  await send.click();
  await expect(done).toBeVisible();
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByText('Aviso desfeito.')).toBeVisible();
  await send.click();
  await expect(done).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar' }).click();

  await give(guest, ITEM).click();
  await form.getByText('Carla', { exact: true }).click();
  await send.click();
  await expect(done).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar' }).click();

  // 4) O casal: a central agrupada, o Dashboard e Informados.
  await ana.goto('/app/notificacoes');
  const notice = ana.getByRole('button', {
    name: /2 presentes informados — confira no seu extrato/,
  });
  await expect(notice).toContainText(`O mais recente: ${PARTY}`);
  await ana.goto('/app');
  const card = ana.getByRole('region', { name: 'Presentes' });
  await expect(card).toContainText('2 presentes na lista');
  await expect(card).toContainText('2 presentes informados');
  await ana.goto('/app/notificacoes');
  await notice.click();
  await expect(ana).toHaveURL(/\/app\/presentes\/informados$/);

  const table = ana.getByRole('table', { name: 'Informados' });
  const fundRow = table.getByRole('row').filter({ hasText: FUND });
  await expect(table.getByRole('row').filter({ hasText: PARTY })).toHaveCount(2);
  await expect(fundRow).toContainText(/R\$\s150,50/);
  await expect(fundRow).toContainText(MESSAGE);
  const action = async (name: string) => {
    await fundRow.getByRole('button', { name: `Ações do presente informado por ${PARTY}` }).click();
    await ana.getByRole('menuitem', { name }).click();
  };
  await action('Ocultar');
  await expect(fundRow).toHaveCount(0);
  await ana.getByText('Ocultos', { exact: true }).click();
  await action('Reexibir');
  await expect(ana.getByText('Nenhum presente informado oculto.')).toBeVisible();
  await ana.getByText('Ocultos', { exact: true }).click();
  await expect(fundRow).toHaveCount(1);
  const [download] = await Promise.all([
    ana.waitForEvent('download'),
    ana.getByRole('button', { name: 'Exportar' }).click(),
  ]);
  // Um .xlsx é um zip: começa por "PK".
  expect(
    readFileSync(await download.path())
      .subarray(0, 2)
      .toString(),
  ).toBe('PK');

  // 5) A colaboradora.
  const plannerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const planner = await plannerContext.newPage();
  await signInByCode({ page: planner, email: julianaEmail });
  const area = `/cerimonialista/casamentos/${weddingId}`;
  await planner.goto(`${area}/presentes/chave-pix`);
  await expect(planner.getByText('Somente leitura')).toBeVisible();
  await expect(planner.getByRole('button', { name: 'Trocar chave' })).toHaveCount(0);
  await planner.goto(`${area}/presentes`);
  await planner.getByRole('button', { name: `Ações de ${FUND}` }).click();
  // No celular o menu ⋮ é uma folha inferior (decisão 391).
  const locked = sheetItem({ page: planner, name: /^Remover/ });
  await expect(locked).toHaveAttribute('aria-disabled', 'true');
  await expect(locked).toContainText('Só o casal pode remover um presente já informado.');
  await planner.keyboard.press('Escape');
  await planner.goto(`${area}/presentes/informados`);
  await expect(planner.getByRole('row').filter({ hasText: PARTY })).toHaveCount(2);
  await expect(planner.getByText(/R\$\s150,50/)).toHaveCount(0);
  await expect(planner.getByText(MESSAGE)).toHaveCount(0);
  await expect(planner.getByRole('button', { name: 'Exportar' })).toHaveCount(0);
  await plannerContext.close();

  // 6) A troca: confirmada, fica em carência, e o site segue com a chave atual.
  await db.query(`update sessions set authenticated_at = now() where user_id = $1`, [anaId]);
  await ana.goto('/app/presentes/chave-pix');
  await ana.getByRole('button', { name: 'Trocar chave' }).click();
  const change = ana.getByRole('dialog', { name: 'Trocar chave Pix' });
  await change.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'Celular' });
  await change.getByRole('textbox', { name: 'Chave' }).fill('(19) 99812-3310');
  await change.getByRole('textbox', { name: 'Nome do titular' }).fill('Marcos Antônio Silva');
  await change.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await change.getByRole('button', { name: 'Testar o QR' }).click();
  await expect(ana.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const requestedAt = new Date(Date.now() - 1000);
  await ana.getByRole('button', { name: 'Deu certo' }).click();
  const confirmPath = await emailLink({
    request: ana.request,
    to: anaEmail,
    since: requestedAt,
    route: '/chave-pix/confirmar',
  });
  const confirmedAt = new Date(Date.now() - 1000);
  await ana.goto(confirmPath);
  await ana.getByRole('button', { name: 'Confirmar a troca' }).click();
  await expect(ana.getByText('Até lá, o site usa a chave atual.', { exact: true })).toBeVisible();

  await visitor.reload();
  await give(visitor, ITEM).click();
  await expect(holderLine(visitor)).toBeVisible();

  // A outra pessoa dona cancela pelo link do e-mail, sem login.
  const marcosContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const marcos = await marcosContext.newPage();
  await marcos.goto(
    await emailLink({
      request: marcos.request,
      to: marcosEmail,
      since: confirmedAt,
      route: '/cancelar-troca-pix',
    }),
  );
  await marcos.getByRole('button', { name: 'Cancelar a troca' }).click();
  await expect(marcos.getByRole('heading', { level: 1, name: 'Troca cancelada' })).toBeVisible();
  await marcosContext.close();

  await ana.reload();
  await expect(ana.getByRole('button', { name: 'Trocar chave' })).toBeEnabled();
  await expect(ana.getByText('Até lá, o site usa a chave atual.')).toHaveCount(0);
  await visitor.reload();
  await give(visitor, ITEM).click();
  await expect(holderLine(visitor)).toBeVisible();

  await visitorContext.close();
  await guestContext.close();
  await anaContext.close();
});
