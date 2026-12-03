import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { codeFrom, latestEmail, newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';

/*
 * E2E da Chave Pix do casal (F7 W2, G1 RN01–RN10, RN14; decisões 381–383 e 396):
 * 1) Ana cadastra 1ª chave → Teste o QR → confirma pelo link (/chave-pix/confirmar#w=…&t=…);
 * 2) O login de Ana passa dos 10 minutos → Trocar chave pede o novo login e volta à tela →
 *    Ana troca a chave → Teste o QR → abre o link num aparelho sem sessão → passa pelo Entrar
 *    (sem token no endereço) → confirma → entra em carência 48 h;
 * 3) Juliana (colaboradora) vê Somente leitura + linha de troca em andamento (sem chave nova nem histórico);
 * 4) Marcos (2º dono), sem login, cancela pelo link do e-mail (/cancelar-troca-pix#t=…) →
 *    clica "Sair de todos os aparelhos" → passa pelo Entrar → chega em Configurações › Acesso
 *    e sai de todos os aparelhos;
 * 5) Reabrir o link de cancelamento já usado mostra link inválido.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const letters = () => unique().replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)] ?? '');

async function signInByCode({
  page,
  email,
  goto = true,
}: {
  page: Page;
  email: string;
  /** Falso quando a página já está no Entrar, com a volta guardada. */
  goto?: boolean;
}) {
  if (goto) await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: 'Receber código' }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/**
 * O caminho (com o fragmento) do link `route` no e-mail mais novo para `to` que o leve, entre
 * os que chegaram depois de `since`. Cada pedido manda mais de um e-mail à mesma pessoa (o
 * código do login, o link de confirmar e o aviso com Cancelar): o último nem sempre é o certo.
 */
async function emailLink({
  request,
  to,
  since,
  route,
}: {
  request: APIRequestContext;
  to: string;
  since: Date;
  route: '/chave-pix/confirmar' | '/cancelar-troca-pix';
}): Promise<string> {
  const pattern = new RegExp(`https?://[^\\s"<>]+${route}#[^\\s"<>]+`);
  let link = '';
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT_URL}/api/v1/search`, {
          params: { query: `to:"${to}"`, limit: 20 },
        });
        const { messages } = (await search.json()) as {
          messages: { ID: string; Created: string }[];
        };
        for (const { ID, Created } of messages) {
          if (new Date(Created) < since) continue;
          const message = await request.get(`${MAILPIT_URL}/api/v1/message/${ID}`);
          const match = pattern.exec(((await message.json()) as { HTML: string }).HTML)?.[0];
          if (!match) continue;
          const url = new URL(match.replaceAll('&amp;', '&'));
          link = `${url.pathname}${url.hash}`;
          break;
        }
        return link;
      },
      { message: `link ${route} no e-mail para ${to}`, timeout: 90_000 },
    )
    .not.toBe('');
  return link;
}

/**
 * O mesmo e-mail só pede outro código depois de 60 s (Login RN04): os pedidos anteriores
 * passam a ser de 2 minutos atrás.
 */
async function allowNewCode({ email }: { email: string }) {
  await db.query(
    `update login_challenges set created_at = now() - interval '2 minutes' where email = $1`,
    [email],
  );
}

test('chave Pix do casal: 1ª chave, confirmação por link, troca, carência, colaboradora e cancelamento sem login', async ({
  browser,
}) => {
  test.slow();

  const anaEmail = newEmail({ label: `f7-ana-${unique()}` });
  const marcosEmail = newEmail({ label: `f7-marcos-${unique()}` });
  const julianaEmail = newEmail({ label: `f7-juliana-${unique()}` });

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
  // A entrada recente de uma pessoa dona trava a troca por 48 h (RN05; 383(2)): aqui o casal
  // já é dono há mais tempo.
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );

  // 1) Ana entra, cadastra 1ª chave, testa o QR e confirma pelo link do e-mail.
  const anaContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const anaPage = await anaContext.newPage();
  await signInByCode({ page: anaPage, email: anaEmail });

  await anaPage.getByRole('link', { name: 'Presentes' }).click();
  await expect(anaPage).toHaveURL(/\/app\/presentes$/);
  await anaPage
    .getByRole('navigation', { name: 'Presentes' })
    .getByRole('link', { name: 'Chave Pix' })
    .click();
  await expect(anaPage).toHaveURL(/\/app\/presentes\/chave-pix$/);

  await anaPage.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'E-⁠mail' });
  await anaPage.getByRole('textbox', { name: 'Chave' }).fill(anaEmail);
  await anaPage.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await anaPage.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await anaPage.getByRole('button', { name: 'Testar o QR' }).click();

  await expect(anaPage.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const qrImg = anaPage.getByRole('img', { name: 'QR code de teste do Pix, sem valor' });
  await expect(qrImg).toBeVisible();
  await expect
    .poll(async () => qrImg.evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  const firstRequestedAt = new Date(Date.now() - 1000);
  await anaPage.getByRole('button', { name: 'Deu certo' }).click();
  await expect(anaPage.getByText('Confirmar a chave pelo e-⁠mail')).toBeVisible();

  await anaPage.goto(
    await emailLink({
      request: anaPage.request,
      to: anaEmail,
      since: firstRequestedAt,
      route: '/chave-pix/confirmar',
    }),
  );
  await expect(
    anaPage.getByRole('heading', { level: 1, name: 'Confirmar a chave Pix' }),
  ).toBeVisible();
  // O fragmento deve ter sido removido da barra imediatamente.
  await expect.poll(() => new URL(anaPage.url()).hash).toBe('');

  await anaPage.getByRole('button', { name: 'Confirmar chave Pix' }).click();
  await expect(anaPage).toHaveURL(/\/app\/presentes\/chave-pix$/);
  await expect(
    anaPage.getByRole('region', { name: /^Avisos/ }).getByText('Chave Pix confirmada.'),
  ).toBeVisible();
  await expect(anaPage.getByText('Ativa')).toBeVisible();

  // 2) O login passa dos 10 minutos: Trocar chave pede o novo login e volta à tela (RN04, RN05).
  await db.query(
    `update sessions set authenticated_at = now() - interval '11 minutes' where user_id = $1`,
    [anaId],
  );
  await allowNewCode({ email: anaEmail });
  await anaPage.reload();
  await anaPage.getByRole('button', { name: 'Trocar chave' }).click();
  await expect(anaPage).toHaveURL(/\/entrar\?next=%2Fapp%2Fpresentes%2Fchave-pix$/);
  await expect(
    anaPage.getByText('Por segurança, entrem de novo para trocar a chave.'),
  ).toBeVisible();
  await signInByCode({ page: anaPage, email: anaEmail, goto: false });
  await expect(anaPage).toHaveURL(/\/app\/presentes\/chave-pix$/);

  // Ana pede a troca de chave (celular) e confirma pelo link → entra em carência de 48 h.
  await anaPage.getByRole('button', { name: 'Trocar chave' }).click();
  const dialog = anaPage.getByRole('dialog', { name: 'Trocar chave Pix' });
  await dialog.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'Celular' });
  await dialog.getByRole('textbox', { name: 'Chave' }).fill('(19) 99812-3310');
  await dialog.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await dialog.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await dialog.getByRole('button', { name: 'Testar o QR' }).click();

  await expect(anaPage.getByRole('heading', { name: 'Teste o QR no seu banco' })).toBeVisible();
  const changeRequestedAt = new Date(Date.now() - 1000);
  await anaPage.getByRole('button', { name: 'Deu certo' }).click();
  await expect(anaPage.getByText('Confirmar a troca pelo e-⁠mail')).toBeVisible();

  const changeConfirmPath = await emailLink({
    request: anaPage.request,
    to: anaEmail,
    since: changeRequestedAt,
    route: '/chave-pix/confirmar',
  });
  await anaContext.close();

  // O link aberto num aparelho sem sessão passa pelo Entrar, e o token não vai ao endereço.
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phonePage = await phoneContext.newPage();
  await allowNewCode({ email: anaEmail });
  await phonePage.goto(changeConfirmPath);
  await expect(phonePage).toHaveURL(/\/entrar\?next=%2Fchave-pix%2Fconfirmar$/);
  await signInByCode({ page: phonePage, email: anaEmail, goto: false });
  await expect(phonePage).toHaveURL(/\/chave-pix\/confirmar$/);
  await expect(
    phonePage.getByRole('heading', { level: 1, name: 'Confirmar a troca da chave Pix' }),
  ).toBeVisible();
  const changeConfirmedAt = new Date(Date.now() - 1000);
  await phonePage.getByRole('button', { name: 'Confirmar a troca' }).click();

  await expect(phonePage).toHaveURL(/\/app\/presentes\/chave-pix$/);
  await expect(
    phonePage
      .getByRole('region', { name: /^Avisos/ })
      .getByText(/^Troca confirmada\. A nova chave vale a partir de /),
  ).toBeVisible();
  await expect(phonePage.getByText(/^Vale a partir de \d{2}\/\d{2} às /)).toBeVisible();
  await expect(
    phonePage.getByText('Até lá, o site usa a chave atual.', { exact: true }),
  ).toBeVisible();
  await phoneContext.close();

  // 3) Juliana (colaboradora) vê Somente leitura e troca em andamento, sem chave nova nem histórico.
  const plannerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const plannerPage = await plannerContext.newPage();
  await signInByCode({ page: plannerPage, email: julianaEmail });
  await plannerPage.goto(`/cerimonialista/casamentos/${weddingId}/presentes/chave-pix`);
  await expect(plannerPage.getByText('Somente leitura')).toBeVisible();
  await expect(plannerPage.getByText(/^Troca da chave Pix em andamento até /)).toBeVisible();
  await expect(plannerPage.getByText('(19) 9****-3310')).toHaveCount(0);
  await expect(plannerPage.getByRole('link', { name: 'Histórico de trocas' })).toHaveCount(0);
  await plannerContext.close();

  // 4) Marcos abre o link de cancelar da troca SEM sessão, cancela e segue para Configurações › Acesso.
  const marcosContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const marcosPage = await marcosContext.newPage();
  const cancelPath = await emailLink({
    request: marcosPage.request,
    to: marcosEmail,
    since: changeConfirmedAt,
    route: '/cancelar-troca-pix',
  });

  await marcosPage.goto(cancelPath);
  await expect(
    marcosPage.getByRole('heading', { level: 1, name: 'Cancelar a troca da chave Pix' }),
  ).toBeVisible();
  await expect.poll(() => new URL(marcosPage.url()).hash).toBe('');

  await marcosPage.getByRole('button', { name: 'Cancelar a troca' }).click();
  await expect(
    marcosPage.getByRole('heading', { level: 1, name: 'Troca cancelada' }),
  ).toBeVisible();
  await expect(marcosPage.getByText('Se não foi você, saia de todos os aparelhos.')).toBeVisible();

  await marcosPage.getByRole('button', { name: 'Sair de todos os aparelhos' }).click();
  await expect(marcosPage).toHaveURL(/\/entrar\?next=%2Fapp%2Fconfiguracoes%2Facesso/);
  await signInByCode({ page: marcosPage, email: marcosEmail, goto: false });
  await expect(marcosPage).toHaveURL(/\/app\/configuracoes\/acesso$/);
  await marcosPage.getByRole('button', { name: 'Sair de todos os aparelhos' }).click();
  await marcosPage.getByRole('button', { name: 'Sair de todos', exact: true }).click();
  await expect(marcosPage).toHaveURL(/\/entrar/);

  // 5) Reabrir o link já usado retorna link inválido.
  await marcosPage.goto(cancelPath);
  await marcosPage.getByRole('button', { name: 'Cancelar a troca' }).click();
  await expect(
    marcosPage.getByText(
      'Este link não vale mais. Se você não reconhecer a chave Pix no Kore, escreva para suporte@kore.com.br.',
    ),
  ).toBeVisible();

  await marcosContext.close();
});
