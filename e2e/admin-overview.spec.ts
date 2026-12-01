import { expect, test, type Page } from '@playwright/test';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff, type StaffRole } from './support/staff';

/*
 * A Visão geral do Backoffice (E24 da F3; Backoffice - acesso RN02 e RN04), contra a API de
 * verdade: o Admin vê o dinheiro e o suporte não o recebe. Os números são os da resposta (a
 * API os guarda por 5 minutos), e não os do banco.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
  const couple = await createUser({ db, email: `e2e-${unique()}@exemplo.com`, name: 'Ana' });
  await createWedding({
    db,
    partners: ['Ana', 'Marcos'],
    eventDate: '2027-05-15',
    city: 'Campinas',
    status: 'draft',
    createdByUserId: couple,
    owners: [couple, null],
  });
});
test.afterAll(async () => {
  await db.end();
});

interface Overview {
  weddingsCreated: number;
  activationPercent: number | null;
  plannersActive: number;
  revenue?: { publicationsCents: number; extensionsCents: number };
  payoutsRequested?: { count: number };
  charts: { revenueCents?: unknown[] };
}

async function openOverview({ page, role }: { page: Page; role: StaffRole }) {
  const { email } = await createStaff({ db, role });
  const read = page.waitForResponse((response) => response.url().endsWith('/v1/admin/overview'));
  await signInStaff({ page, email });
  return (await (await read).json()) as Overview;
}

const card = (page: Page, label: string) =>
  page.locator('.kore-stat-card').filter({ has: page.getByText(label, { exact: true }) });

const number = (value: number) => new Intl.NumberFormat('pt-BR').format(value);

test('o Admin vê os números do mês, o dinheiro e os 3 gráficos (RN04)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const body = await openOverview({ page, role: 'admin' });
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
  await expect(page).toHaveTitle('Visão geral · Backoffice do Kore');
  await expect(card(page, 'Casamentos criados no mês')).toContainText(number(body.weddingsCreated));
  await expect(card(page, 'Cerimonialistas ativos')).toContainText(number(body.plannersActive));
  const revenue = body.revenue;
  expect(revenue).toBeDefined();
  const total = ((revenue?.publicationsCents ?? 0) + (revenue?.extensionsCents ?? 0)) / 100;
  await expect(card(page, 'Receita do mês')).toContainText(
    total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
  );
  await expect(card(page, 'Repasses pedidos')).toContainText('aguardando pagamento');
  await expect(page.getByRole('heading', { level: 3 })).toContainText([
    'Casamentos criados e publicados',
    'Ativação',
    'Receita',
  ]);
  await expect(
    page.getByRole('img', { name: /^Gráfico de barras: casamentos criados e publicados/ }),
  ).toBeVisible();

  // A coorte (374(1)): o mês corrente do gráfico dá o mesmo percentual do cartão, e a marca.
  await expect(page.getByText('Dos casamentos criados no mês, quantos já publicaram')).toHaveCount(
    2,
  );
  // A marca no cartão (387) e na legenda do gráfico.
  await expect(card(page, 'Ativação')).toContainText('em andamento');
  await expect(page.getByText('em andamento', { exact: true })).toHaveCount(2);
  // No dia 1º, a Visão geral guardada (5 min, RN04) pode ser de antes do 1º casamento do mês:
  // sem coorte, o percentual vem nulo e a tela mostra "—".
  const percent = body.activationPercent === null ? '—' : `${Math.round(body.activationPercent)}%`;
  await expect(card(page, 'Ativação').locator('.kore-stat-card__value')).toHaveText(percent);
  await expect(
    page
      .getByRole('table', { name: /ativação por mês/ })
      .getByRole('row')
      .last(),
  ).toContainText(`${percent} · em andamento`);
});

test('o suporte não recebe o dinheiro, e as telas só do admin dizem isso (RN02)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const body = await openOverview({ page, role: 'support' });
  expect(body.revenue).toBeUndefined();
  expect(body.payoutsRequested).toBeUndefined();
  expect(body.charts.revenueCents).toBeUndefined();
  await expect(card(page, 'Casamentos criados no mês')).toBeVisible();
  await expect(page.getByText('Receita do mês')).toHaveCount(0);
  await expect(page.getByText('Repasses pedidos')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 3, name: 'Receita' })).toHaveCount(0);

  await page.goto('/admin/configuracoes');
  await expect(page.getByText('Só o admin acessa as configurações.')).toBeVisible();
  await expect(page).toHaveTitle('Configurações · Backoffice do Kore');
  await page.goto('/admin/cobranca');
  await expect(page.getByText('Só o admin acessa a cobrança.')).toBeVisible();
  await page.goto('/admin/nao-existe');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Visão geral' })).toBeVisible();
});

test('a receita de 7 dígitos cabe no cartão em todas as larguras', async ({ page }) => {
  // O banco local não chega a esse valor: a resposta é a da API, com a receita trocada.
  await page.route('**/v1/admin/overview', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Overview;
    await route.fulfill({
      response,
      json: { ...body, revenue: { publicationsCents: 888_888_888, extensionsCents: 0 } },
    });
  });
  await openOverview({ page, role: 'admin' });
  const value = card(page, 'Receita do mês').locator('.kore-stat-card__value');
  await expect(value).toContainText('8.888.888,88');
  for (const width of [360, 768, 1024, 1100, 1279, 1280, 1366, 1439, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // O que passa da margem interna do cartão, em px (0 ou menos: cabe).
    await expect
      .poll(
        () =>
          value.evaluate((element) => {
            const frame = element.closest('.kore-stat-card') as HTMLElement;
            const inner =
              frame.getBoundingClientRect().right -
              parseFloat(getComputedStyle(frame).paddingRight);
            const text = document.createRange();
            text.selectNodeContents(element);
            return Math.ceil(text.getBoundingClientRect().right - inner - 0.5);
          }),
        { message: `em ${width} px` },
      )
      .toBeLessThanOrEqual(0);
  }
});
