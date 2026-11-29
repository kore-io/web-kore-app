import { randomInt } from 'node:crypto';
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
 * Casamentos no Backoffice (E25 da F3; Backoffice - acesso RN05), contra a API de verdade:
 * os filtros, o Bloquear e o Desbloquear com o motivo, para o Admin e o suporte. Cada teste
 * cria o seu casamento numa data própria, e o filtro de data o separa dos outros.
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

async function newWedding() {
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
  });
  const [year, month, date] = day.split('-');
  return { weddingId, couple: `Ana & ${name}`, day, shown: `${date}/${month}/${year}` };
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
    await expect(page.getByText(/^Mostrando 1 a 25 de /)).toBeVisible();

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
    await expect(page.getByText(/^Mostrando 1 a 25 de /)).toBeVisible();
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

test('as páginas e o Ver detalhes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const wedding = await newWedding();
  await openWeddings({ page, role: 'admin' });
  await page.getByRole('button', { name: 'Próxima página' }).click();
  await expect(page.getByText(/^Mostrando 26 a 50 de /)).toBeVisible();
  await expect(page).toHaveURL(/page=2/);

  await page.getByLabel('Data do evento').fill(wedding.day);
  await expect(page).not.toHaveURL(/page=/);
  await page.getByRole('button', { name: `Ações de ${wedding.couple}` }).click();
  await page.getByRole('menuitem', { name: 'Ver detalhes' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/casamentos/${wedding.weddingId}$`));
});
