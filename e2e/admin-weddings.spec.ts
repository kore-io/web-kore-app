import { randomInt } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  connectBackoffice,
  createPlanner,
  createUser,
  createWedding,
  unique,
  type Db,
} from './support/backoffice';
import { createStaff, signInStaff, type StaffRole } from './support/staff';

/*
 * Casamentos no Backoffice (E25 da F3; Backoffice - acesso RN05; decisão 388), contra a API
 * de verdade: os filtros, o Bloquear e o Desbloquear com o motivo, para o Admin e o suporte. Cada teste
 * cria o que precisa: o casamento numa data própria, que o filtro de data separa dos outros, e, para
 * as páginas, os de uma indicadora só dele. Nada depende do volume do banco.
 */

const STATUSES = [
  'awaiting_couple',
  'draft',
  'awaiting_payment',
  'published',
  'grace',
  'post_event',
  'expired',
  'blocked',
];

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

async function newWedding({ referrerId }: { referrerId?: string } = {}) {
  const couple = await createUser({ db, email: `e2e-${unique()}@exemplo.com`, name: 'Ana' });
  // A lista mostra só o primeiro nome de cada pessoa.
  const name = `Noivo${unique()}`;
  // Um dia ao acaso entre 2031 e 2090.
  const day = new Date(Date.UTC(2031, 0, 1) + randomInt(60 * 365) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const weddingId = await createWedding({
    db,
    partners: ['Ana', name],
    eventDate: day,
    city: 'Campinas',
    status: 'published',
    createdByUserId: couple,
    owners: [couple, null],
    ...(referrerId && { referrerId, referralSource: 'referral_link' as const }),
  });
  const [year, month, date] = day.split('-');
  return { weddingId, couple: `Ana & ${name}`, day, shown: `${date}/${month}/${year}` };
}

/** Uma cerimonialista de nome próprio, para o filtro Indicador separar os casamentos dela. */
async function newReferrer() {
  const suffix = unique();
  const name = `Júlia ${suffix}`;
  const email = `e2e-${suffix}@exemplo.com`;
  const userId = await createUser({ db, email, name });
  const referrerId = await createPlanner({ db, userId, creditName: `Assessoria ${suffix}` });
  return { suffix, name, email, referrerId };
}

async function openWeddings({ page, role }: { page: Page; role: StaffRole }) {
  const { email } = await createStaff({ db, role });
  await signInStaff({ page, email });
  await page
    .getByRole('navigation', { name: 'Menu principal' })
    .getByRole('link', { name: 'Casamentos' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Casamentos' })).toBeVisible();
  await expect(page).toHaveTitle('Casamentos · Backoffice do Kore');
}

const blockedAt = async (weddingId: string) => {
  const result = await db.query<{ blocked_at: Date | null }>(
    'select blocked_at from weddings where id = $1',
    [weddingId],
  );
  return result.rows[0]?.blocked_at ?? null;
};

async function confirm({ page, action, reason }: { page: Page; action: string; reason: string }) {
  const dialog = page.getByRole('dialog');
  const button = dialog.getByRole('button', { name: action, exact: true });
  await expect(button).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Motivo' }).fill(reason);
  await button.click();
  await expect(dialog).toHaveCount(0);
}

for (const role of ['admin', 'support'] as const) {
  test(`${role}: filtra pela data, bloqueia e desbloqueia com o motivo (RN05)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const wedding = await newWedding();
    await openWeddings({ page, role });
    await expect(page.getByRole('table', { name: 'Casamentos' })).toBeVisible();

    await page.getByLabel('Data do evento').fill(wedding.day);
    await expect(page).toHaveURL(new RegExp(`eventDate=${wedding.day}`));
    const row = page
      .getByRole('table', { name: 'Casamentos' })
      .getByRole('row')
      .filter({ hasText: wedding.couple });
    await expect(row).toContainText(wedding.shown);
    await expect(row).toContainText('Publicado');
    await expect(row).toContainText('Casal');

    const menu = page.getByRole('button', { name: `Ações de ${wedding.couple}` });
    await menu.click();
    await page.getByRole('menuitem', { name: 'Bloquear', exact: true }).click();
    await expect(
      page.getByRole('dialog', { name: `Bloquear o casamento de ${wedding.couple}?` }),
    ).toBeVisible();
    await confirm({ page, action: 'Bloquear', reason: 'Denúncia de conteúdo (E2E)' });
    await expect(page.getByText('Casamento bloqueado.', { exact: true })).toBeVisible();
    await expect(row).toContainText('Bloqueado');
    await expect(menu).toBeFocused();
    expect(await blockedAt(wedding.weddingId)).not.toBeNull();

    // O Bloqueado vale por cima do status.
    await page.getByRole('combobox', { name: 'Status' }).selectOption('Publicado');
    await expect(page.getByText('Nenhum casamento com esses filtros.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Status' }).selectOption('Bloqueado');
    await expect(row).toBeVisible();

    await menu.click();
    await page.getByRole('menuitem', { name: 'Desbloquear' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      'O site volta ao status anterior (Publicado) e o casal volta a editar.',
    );
    await confirm({ page, action: 'Desbloquear', reason: 'Fraude descartada (E2E)' });
    await expect(page.getByText('Casamento desbloqueado.', { exact: true })).toBeVisible();
    // Saiu do filtro: a lista de bloqueados fica vazia nesta data.
    await page.getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(page).not.toHaveURL(/eventDate|status/);
    await expect(page.getByRole('table', { name: 'Casamentos' })).toBeVisible();
    expect(await blockedAt(wedding.weddingId)).toBeNull();
  });
}

test('na tabela, cada selo de status cabe na sua coluna', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Os 8 status de uma vez, com um nome longo: a resposta é trocada.
  const items = STATUSES.map((status, index) => ({
    id: `w${index}`,
    coupleNames: 'Maria Aparecida & Francisco Wanderley',
    slug: 'maria-aparecida-e-francisco-wanderley-2027',
    eventDate: '2027-11-14',
    status: status === 'blocked' ? 'published' : status,
    displayStatus: status,
    blocked: status === 'blocked',
    origin: 'planner',
    referralSource: null,
    referrer: null,
    rsvpPercent: 100,
    endDate: '2028-02-14',
  }));
  await page.route('**/v1/admin/weddings?*', (route) =>
    route.fulfill({ json: { items, page: 1, pageSize: 25, total: items.length } }),
  );
  await openWeddings({ page, role: 'admin' });
  const table = page.getByRole('table', { name: 'Casamentos' });
  await expect(table.getByText('Aguardando pagamento')).toBeVisible();
  for (const width of [1280, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // Quanto o conteúdo mais largo passa da sua célula, e o quanto a tabela rola.
    await expect
      .poll(
        () =>
          table.evaluate((element) => {
            const cells = [...element.querySelectorAll<HTMLElement>('.kore-data-table__cell')];
            const over = cells.map((cell) => {
              const text = document.createRange();
              text.selectNodeContents(cell);
              const right = Math.max(
                text.getBoundingClientRect().right,
                ...[...cell.querySelectorAll('*')].map(
                  (item) => item.getBoundingClientRect().right,
                ),
              );
              return Math.ceil(right - cell.getBoundingClientRect().right - 0.5);
            });
            const frame = element.parentElement as HTMLElement;
            return { over: Math.max(0, ...over), scroll: frame.scrollWidth - frame.clientWidth };
          }),
        { message: `em ${width} px` },
      )
      .toEqual({ over: 0, scroll: 0 });
  }
});

for (const role of ['admin', 'support'] as const) {
  test(`${role}: filtra pelo indicador, achado pelo nome sem acento (388)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { suffix, name, email, referrerId } = await newReferrer();
    const wedding = await newWedding({ referrerId });

    await openWeddings({ page, role });
    await expect(page.getByRole('table', { name: 'Casamentos' })).toBeVisible();
    const field = page.getByRole('combobox', { name: 'Indicador' });
    // Sem o acento e em maiúsculas, a API acha.
    await field.fill(`JULIA ${suffix}`);
    const option = page.getByRole('option', { name: new RegExp(name) });
    await expect(option).toContainText(email);
    await field.press('ArrowDown');
    await field.press('Enter');
    await expect(field).toHaveValue(name);
    await expect(page).toHaveURL(new RegExp(`referrerId=${referrerId}`));
    await expect(page.getByText('1 casamento', { exact: true })).toBeVisible();
    const table = page.getByRole('table', { name: 'Casamentos' });
    await expect(table.getByRole('row').filter({ hasText: wedding.couple })).toContainText(
      'Cerimonialista',
    );
    // Recarregar mantém o filtro e o nome.
    await page.reload();
    await expect(field).toHaveValue(name);
    await field.fill('');
    await expect(page).not.toHaveURL(/referrerId/);
    await expect(page.getByRole('table', { name: 'Casamentos' })).toBeVisible();
  });
}

test('as páginas e o Ver detalhes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // 26 da mesma indicadora: uma página cheia e um na segunda.
  const { referrerId } = await newReferrer();
  const weddings = [];
  for (let index = 0; index < 26; index += 1) weddings.push(await newWedding({ referrerId }));
  await openWeddings({ page, role: 'admin' });
  await page.goto(`/admin/casamentos?referrerId=${referrerId}`);
  await expect(page.getByText('Mostrando 1 a 25 de 26')).toBeVisible();
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await expect(page.getByText('Mostrando 26 a 26 de 26')).toBeVisible();
  await expect(page).toHaveURL(/page=2/);

  // O filtro novo volta à primeira página.
  const wedding = weddings[0];
  if (!wedding) throw new Error('sem casamento');
  await page.getByLabel('Data do evento').fill(wedding.day);
  await expect(page).not.toHaveURL(/page=/);
  await page.getByRole('button', { name: `Ações de ${wedding.couple}` }).click();
  await page.getByRole('menuitem', { name: 'Ver detalhes' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}$`));
});
