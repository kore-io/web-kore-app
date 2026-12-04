import { expect, test, type Page } from '@playwright/test';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { signIn, toast } from './support/app';

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
const APP_ORIGIN = 'http://localhost:5173';

let db: Db;

test.beforeAll(async () => {
  db = await connectBackoffice();
});

test.afterAll(async () => {
  await db.end();
});

/** As 8 seções do Editor, na ordem da lista, com o caminho de cada uma (214). */
const SECTIONS = [
  ['Dados básicos', 'dados-basicos'],
  ['Aparência', 'aparencia'],
  ['Nossa história', 'nossa-historia'],
  ['Contagem regressiva', 'contagem-regressiva'],
  ['Cerimônia & Recepção', 'cerimonia-e-recepcao'],
  ['Hospedagem e transporte', 'hospedagem-e-transporte'],
  ['Dress code', 'dress-code'],
  ['FAQ', 'faq'],
] as const;

async function newCouple() {
  const email = `e2e-site-${unique()}@exemplo.kore.local`;
  const userId = await createUser({ db, email, name: 'Ana Beatriz Moreira' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana Beatriz Moreira', 'Marcos Vinícius Rocha'],
    eventDate: '2027-05-15',
    city: 'Campinas',
    status: 'draft',
    createdByUserId: userId,
    owners: [userId, null],
  });
  return { email, userId, weddingId };
}

/** No celular (o padrão dos E2E), a lista de seções fica na aba Seções. */
async function openFromList({ page, name }: { page: Page; name: string }) {
  await page
    .getByRole('navigation', { name: 'Editor do site' })
    .getByRole('button', { name: 'Seções' })
    .click();
  await page
    .getByRole('navigation', { name: 'Seções' })
    .getByRole('link', { name: new RegExp(`^${name.replace(/[&]/g, '\\$&')}`) })
    .click();
}

/**
 * O login da cerimonialista: na F1 ela não tem a área no app, que a leva ao Institucional
 * depois de entrar. O teste usa só a sessão, então espera o /v1/me responder.
 */
async function signInForApi({ page, email }: { page: Page; email: string }) {
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect
    .poll(async () =>
      (await page.request.get(`${API_URL}/v1/me`, { headers: { origin: APP_ORIGIN } })).status(),
    )
    .toBe(200);
}

const sectionList = (page: Page) => page.getByRole('navigation', { name: 'Seções' });

/** O que a tela do Editor mede agora: a rolagem da página, o formulário e o que passa dele. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
    const panel = box('.kore-site-editor__panel');
    const outside = [...document.querySelectorAll('.kore-site-editor__panel *')].filter((item) => {
      const rect = item.getBoundingClientRect();
      // O que só o leitor de tela lê não ocupa a tela.
      return rect.width > 1 && panel && rect.right > panel.right + 1;
    });
    return {
      scrolls: document.documentElement.scrollWidth > window.innerWidth,
      fieldset: box('.kore-site-editor__fieldset')?.width ?? 0,
      list: box('.kore-site-editor__list-column'),
      form: box('.kore-site-editor__form-column'),
      preview: box('.kore-site-editor__preview-column'),
      outside: outside.map((item) => item.className.toString()),
    };
  });

test.describe('Site › o Editor inteiro (A9; decisão 214)', () => {
  test('as 3 colunas só de 1280 em diante: abaixo, as abas; o campo largo e nada sobreposto (416)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { email } = await newCouple();
    await signIn({ page, email });
    const tabs = page.getByRole('navigation', { name: 'Editor do site' });
    const select = page.getByRole('combobox', { name: 'Seção', exact: true });

    /** A seção aberta sem recarregar o app, que custa caro com a máquina carregada. */
    const opened = async (name: string) =>
      await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible({ timeout: 20_000 });

    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto('/app/site/dados-basicos');
    await opened('Dados básicos');
    for (const width of [1024, 1279]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, slug] of SECTIONS) {
        await tabs.getByRole('button', { name: 'Editar' }).click();
        await select.selectOption({ label: `Seção: ${name}` });
        await expect(page).toHaveURL(new RegExp(`/app/site/${slug}$`));
        await opened(name);
        await expect(sectionList(page)).toBeHidden();
        const sizes = await measure(page);
        expect(sizes.scrolls, `${slug} em ${width}`).toBe(false);
        expect(sizes.outside, `${slug} em ${width}`).toEqual([]);
        expect(sizes.fieldset, `${slug} em ${width}`).toBeGreaterThan(600);
        expect(sizes.preview?.width).toBe(0);
      }
      await tabs.getByRole('button', { name: 'Prévia' }).click();
      await expect(page.locator('.kore-editor-preview')).toBeVisible();
      await tabs.getByRole('button', { name: 'Seções' }).click();
      await expect(sectionList(page)).toBeVisible();
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(tabs).toBeHidden();
    await expect(select).toBeHidden();
    await expect(page.locator('.kore-editor-preview')).toBeVisible();
    for (const [name, slug] of SECTIONS) {
      await sectionList(page)
        .getByRole('link', { name: new RegExp(`^${name}`) })
        .click();
      await expect(page).toHaveURL(new RegExp(`/app/site/${slug}$`));
      await opened(name);
      const { scrolls, outside, fieldset, list, form, preview } = await measure(page);
      expect(scrolls, slug).toBe(false);
      expect(outside, slug).toEqual([]);
      expect(fieldset, slug).toBeGreaterThanOrEqual(300);
      // As colunas lado a lado, uma depois da outra.
      expect(list?.right, slug).toBeLessThanOrEqual(form?.left ?? 0);
      expect(form?.right, slug).toBeLessThanOrEqual(preview?.left ?? 0);
    }
  });

  test('as 8 seções abrem pela lista e pelo caminho; descartar com o Dialog, também no voltar do navegador (S1 RN10, RN11)', async ({
    page,
  }) => {
    const { email } = await newCouple();
    await signIn({ page, email });
    await page.goto('/app/site');

    // Cada seção abre pela lista, com o caminho próprio e o título no painel.
    for (const [name, slug] of SECTIONS) {
      await openFromList({ page, name });
      await expect(page).toHaveURL(new RegExp(`/app/site/${slug}$`));
      await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    }

    // Uma mudança sem salvar: trocar de seção pede para descartar.
    await page.goto('/app/site/hospedagem-e-transporte');
    const text = page.getByRole('textbox', { name: 'Texto' });
    await text.fill('Hotel Vitória, a 2 km da festa.');
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeEnabled();
    await openFromList({ page, name: 'FAQ' });
    const dialog = page.getByRole('alertdialog', { name: 'Descartar as alterações?' });
    await expect(dialog).toContainText(
      'O que mudou em Hospedagem e transporte ainda não foi salvo.',
    );
    await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(/\/hospedagem-e-transporte$/);
    await page
      .getByRole('navigation', { name: 'Editor do site' })
      .getByRole('button', { name: 'Editar' })
      .click();
    await expect(text).toHaveValue('Hotel Vitória, a 2 km da festa.');

    await openFromList({ page, name: 'FAQ' });
    await dialog.getByRole('button', { name: 'Descartar alterações' }).click();
    await expect(page).toHaveURL(/\/faq$/);
    await expect(page.getByRole('heading', { name: 'FAQ', level: 2 })).toBeVisible();

    // O voltar do navegador também passa pelo Dialog.
    await page.getByRole('button', { name: 'Adicionar pergunta' }).click();
    // O Salvar habilitado mostra que a mudança já chegou ao Editor.
    await expect(page.getByRole('button', { name: 'Salvar' })).toBeEnabled();
    await page.goBack();
    await expect(dialog).toContainText('O que mudou em Perguntas frequentes ainda não foi salvo.');
    await dialog.getByRole('button', { name: 'Continuar editando' }).click();
    await expect(page).toHaveURL(/\/faq$/);
    await page.goBack();
    await dialog.getByRole('button', { name: 'Descartar alterações' }).click();
    await expect(page).toHaveURL(/\/hospedagem-e-transporte$/);
    // O texto descartado não foi gravado.
    await expect(page.getByRole('textbox', { name: 'Texto' })).toHaveValue('');

    // Salvar muda o estado na lista: ligada e com texto deixa de ser "desligada".
    await page.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
    await page.getByRole('textbox', { name: 'Texto' }).fill('Hotel Vitória, a 2 km da festa.');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(toast({ page, text: 'Alterações salvas.' })).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Editor do site' })
      .getByRole('button', { name: 'Seções' })
      .click();
    await expect(
      sectionList(page).getByRole('link', { name: /^Hospedagem e transporte/ }),
    ).toHaveText('Hospedagem e transporteligada');
    // Depois de salvar, trocar de seção não pede nada.
    await sectionList(page)
      .getByRole('link', { name: /^Dress code/ })
      .click();
    await expect(page).toHaveURL(/\/dress-code$/);
    await expect(dialog).toHaveCount(0);
  });

  test('a cerimonialista edita pela API o que pode, a data e o endereço são do casal, e o casal vê o que ela gravou (S1 RN04; S3 RN13)', async ({
    browser,
    page,
  }) => {
    const email = `e2e-site-${unique()}@exemplo.kore.local`;
    const coupleId = await createUser({ db, email, name: 'Ana Beatriz Moreira' });
    const plannerEmail = `e2e-cerimonial-${unique()}@exemplo.kore.local`;
    const plannerId = await createUser({ db, email: plannerEmail, name: 'Juliana Prado' });
    const referrerId = await createPlanner({
      db,
      userId: plannerId,
      creditName: `Prado Assessoria ${unique()}`,
    });
    // O casamento que a cerimonialista criou e o casal já aceitou: Ana é dona, Juliana colabora.
    const weddingId = await createWedding({
      db,
      partners: ['Ana Beatriz Moreira', 'Marcos Vinícius Rocha'],
      eventDate: '2027-05-15',
      city: 'Campinas',
      status: 'draft',
      createdByUserId: plannerId,
      owners: [coupleId, null],
      collaboratorIds: [plannerId],
      referrerId,
    });

    const plannerContext = await browser.newContext();
    const planner = await plannerContext.newPage();
    await signInForApi({ page: planner, email: plannerEmail });
    const api = (path: string) => `${API_URL}/v1/weddings/${weddingId}${path}`;
    const headers = { origin: APP_ORIGIN };

    // Ela lê o Editor: a data, a UF e o endereço não são dela.
    const site = await planner.request.get(api('/site'), { headers });
    expect(site.status()).toBe(200);
    expect(((await site.json()) as { editable: Record<string, boolean> }).editable).toMatchObject({
      eventDate: false,
      state: false,
      slug: false,
    });

    // A data igual passa; a data diferente é recusada com o campo.
    const same = await planner.request.patch(api('/site'), {
      headers,
      data: { eventDate: '2027-05-15' },
    });
    expect(same.status()).toBe(200);
    const other = await planner.request.patch(api('/site'), {
      headers,
      data: { eventDate: '2027-06-01' },
    });
    expect(other.status()).toBe(403);
    expect(await other.json()).toMatchObject({ error: 'FIELD_NOT_ALLOWED' });

    // As seções são dela também (manage_site).
    const faq = await planner.request.put(api('/site/sections/faq'), {
      headers,
      data: {
        title: 'Perguntas frequentes',
        enabled: true,
        content: { items: [{ question: 'Tem estacionamento?', answer: 'Sim, com manobrista.' }] },
      },
    });
    expect(faq.status()).toBe(200);
    await plannerContext.close();

    // O casal abre a FAQ e vê o que a cerimonialista gravou; a data continua a dele.
    await signIn({ page, email });
    await page.goto('/app/site/faq');
    await expect(page.getByRole('textbox', { name: 'Pergunta', exact: true })).toHaveValue(
      'Tem estacionamento?',
    );
    await expect(page.getByRole('switch', { name: 'Mostrar a seção no site' })).toBeChecked();
    await page.goto('/app/site/dados-basicos');
    await expect(page.getByLabel('Data do casamento')).toHaveValue('2027-05-15');
  });
});
