import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { F7_API_ORIGIN, F7_APP_ORIGIN } from '../playwright.f7.config';
import { activateFirstPixKey } from './pix-key-setup';
import { signInByCode } from './sign-in';

/*
 * E2E dos avisos de presentes (F7 W7, Presentes informados RN05 e RN10 a RN12; Dashboard RN05;
 * decisão 396(7)):
 * 1) sem chave, o Dashboard pede o cadastro; com a chave, a ação rápida some;
 * 2) o grupo informa: o aviso entra na central e no cartão Presentes, e abre Informados;
 * 3) o grupo desfaz: o aviso sai da central e da contagem.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

const NOTICE = /Família Nunes informou um presente de R\$\s450 — confira no seu extrato/;

test('avisos de presentes: o Dashboard, a central e as preferências, do informar ao desfazer', async ({
  browser,
}) => {
  test.slow();

  const anaEmail = newEmail({ label: `f7-avisos-ana-${unique()}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', 'Marcos'],
    eventDate: '2027-06-12',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, null],
  });
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );

  const anaContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ana = await anaContext.newPage();
  await signInByCode({ page: ana, email: anaEmail });
  const api = (path: string) => `${F7_API_ORIGIN}/v1/weddings/${weddingId}${path}`;
  const headers = { origin: F7_APP_ORIGIN };
  const card = ana.getByRole('region', { name: 'Presentes' });

  const gift = await ana.request.post(api('/gifts'), {
    headers,
    data: {
      kind: 'item',
      title: 'Jogo de panelas',
      amountCents: 45000,
      suggestedAmountsCents: null,
      description: null,
      imageId: null,
    },
  });
  expect(gift.status()).toBe(201);
  const party = await ana.request.post(api('/parties'), {
    headers,
    data: { name: 'Família Nunes', guests: [{ name: 'Carla Nunes' }], plusOneSlots: 0 },
  });
  expect(party.status()).toBe(201);
  const { link } = (await party.json()) as { link: { url: string } };
  await ana.goto('/app/site/presentes');
  await ana.getByRole('switch', { name: 'Mostrar a seção no site' }).locator('..').click();
  await ana.getByRole('button', { name: 'Salvar' }).click();
  await expect(
    ana.getByRole('region', { name: /^Avisos/ }).getByText('Alterações salvas.'),
  ).toBeVisible();

  // 1) Sem chave: o cartão e a ação rápida; com a chave ativa, os números.
  await ana.goto('/app');
  await expect(card).toContainText('Cadastrem a chave Pix para o site mostrar os presentes.');
  await expect(ana.getByRole('button', { name: 'Cadastrar chave Pix' })).toHaveCount(2);
  await activateFirstPixKey({ page: ana, email: anaEmail });
  await ana.goto('/app');
  await expect(card).toContainText('1 presente na lista');
  await expect(card).toContainText('Nenhum presente informado ainda.');
  await expect(ana.getByRole('button', { name: 'Cadastrar chave Pix' })).toHaveCount(0);

  // 2) O grupo informa.
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link.url);
  await expect(guest.getByText('Convite para Família Nunes')).toBeVisible();
  await guest.getByRole('button', { name: 'Dar presente: Jogo de panelas' }).click();
  const dialog = guest.getByRole('dialog');
  const form = dialog.getByRole('form', { name: '3. Contem para o casal' });
  await form.getByText('Carla', { exact: true }).click();
  await form.getByRole('button', { name: 'Já fiz o Pix' }).click();
  await expect(dialog.getByRole('heading', { name: 'Avisamos o casal.' })).toBeVisible();

  await ana.goto('/app');
  await expect(card).toContainText('1 presente informado');
  await ana.goto('/app/notificacoes');
  await ana.getByRole('combobox', { name: 'Tipo' }).selectOption({ label: 'Presentes' });
  const notice = ana.getByRole('button', { name: NOTICE });
  await expect(notice).toContainText('Jogo de panelas · hoje às');
  await notice.click();
  await expect(ana).toHaveURL(/\/app\/presentes\/informados$/);
  await expect(ana.getByRole('row').filter({ hasText: 'Família Nunes' })).toHaveCount(1);

  // 3) O grupo desfaz: sai da central (mesmo lido) e da contagem.
  await dialog.getByRole('button', { name: 'Desfazer' }).click();
  await expect(dialog.getByText('Aviso desfeito.')).toBeVisible();
  await guestContext.close();
  await ana.goto('/app/notificacoes');
  await expect(ana.getByRole('heading', { name: 'Ainda não há notificações' })).toBeVisible();
  await ana.goto('/app');
  await expect(card).toContainText('Nenhum presente informado ainda.');

  // A linha Presentes informados nas preferências grava.
  await ana.goto('/app/configuracoes/notificacoes');
  const email = ana.getByRole('combobox', { description: 'Presentes informados' });
  await email.selectOption({ label: 'Na hora' });
  await expect(
    ana.getByRole('region', { name: /^Avisos/ }).getByText('Preferências salvas.'),
  ).toBeVisible();
  await ana.reload();
  await expect(email).toHaveValue('immediate');
  await anaContext.close();
});
