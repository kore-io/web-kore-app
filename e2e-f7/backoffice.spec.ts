import { expect, test } from '@playwright/test';
import { newEmail } from '../e2e/mailpit';
import {
  connectBackoffice,
  createUser,
  createWedding,
  unique,
  type Db,
} from '../e2e/support/backoffice';
import { createStaff, signInStaff } from '../e2e/support/staff';
import { emailLink } from './email-link';
import { activateFirstPixKey } from './pix-key-setup';
import { signInByCode } from './sign-in';

/*
 * E2E da chave Pix no Backoffice (F7 W9; Chave Pix do casal RN12, RN13, RN18; decisões 437 e
 * 438(4)): o casal cadastra a chave, pede a troca e a outra pessoa cancela pelo link; o Admin
 * vê a chave mascarada, o histórico, o alerta, o Log e a tela do casal em leitura; o suporte,
 * nada da chave.
 */

let db: Db;
test.beforeAll(async () => {
  db = await connectBackoffice();
});
test.afterAll(async () => {
  await db.end();
});

test('a chave Pix no Backoffice: o Geral, o alerta, o Log e o Ver como, do Admin e do suporte', async ({
  browser,
}) => {
  test.slow();
  const suffix = unique();
  const partner = `Marcos${suffix}`;
  const couple = `Ana & ${partner}`;
  const anaEmail = newEmail({ label: `f7-bo-ana-${suffix}` });
  const marcosEmail = newEmail({ label: `f7-bo-marcos-${suffix}` });
  const anaId = await createUser({ db, email: anaEmail, name: 'Ana Moreira' });
  const marcosId = await createUser({ db, email: marcosEmail, name: 'Marcos Silva' });
  const weddingId = await createWedding({
    db,
    partners: ['Ana', partner],
    eventDate: '2027-06-12',
    city: 'Campinas',
    status: 'published',
    createdByUserId: anaId,
    owners: [anaId, marcosId],
  });
  // A entrada recente de uma pessoa dona trava a troca por 48 h (RN05; 383(2)).
  await db.query(
    `update memberships set created_at = now() - interval '72 hours' where wedding_id = $1`,
    [weddingId],
  );

  const anaContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const anaPage = await anaContext.newPage();
  await signInByCode({ page: anaPage, email: anaEmail });
  // O Entrar ainda está levando ao Dashboard: sem esperar, o redirecionamento desfaz o goto.
  await expect(anaPage.getByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeVisible();
  await activateFirstPixKey({ page: anaPage, email: anaEmail });

  await anaPage.getByRole('button', { name: 'Trocar chave' }).click();
  const change = anaPage.getByRole('dialog', { name: 'Trocar chave Pix' });
  await change.getByRole('combobox', { name: 'Tipo de chave' }).selectOption({ label: 'Celular' });
  await change.getByRole('textbox', { name: 'Chave' }).fill('(19) 99812-3310');
  await change.getByRole('textbox', { name: 'Nome do titular' }).fill('Ana Beatriz Moreira');
  await change.getByRole('textbox', { name: 'Cidade' }).fill('Campinas');
  await change.getByRole('button', { name: 'Testar o QR' }).click();
  const requestedAt = new Date(Date.now() - 1000);
  await anaPage.getByRole('button', { name: 'Deu certo' }).click();
  await expect(anaPage.getByText('Confirmar a troca pelo e-⁠mail')).toBeVisible();
  await anaContext.close();

  const marcosContext = await browser.newContext();
  const marcosPage = await marcosContext.newPage();
  await marcosPage.goto(
    await emailLink({
      request: marcosPage.request,
      to: marcosEmail,
      since: requestedAt,
      route: '/cancelar-troca-pix',
    }),
  );
  await marcosPage.getByRole('button', { name: 'Cancelar a troca' }).click();
  await expect(
    marcosPage.getByRole('heading', { level: 1, name: 'Troca cancelada' }),
  ).toBeVisible();
  await marcosContext.close();

  // O Admin: o Geral, o alerta, o Log e o Ver como.
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminContext.newPage();
  const staff = await createStaff({ db, role: 'admin', name: 'Renata Lima' });
  await signInStaff({ page: admin, email: staff.email });
  await admin.goto(`/admin/casamentos/${weddingId}`);
  const panel = admin.getByRole('region', { name: 'Chave Pix' });
  await expect(panel.getByText('Ativa', { exact: true }).first()).toBeVisible();
  await expect(panel.getByRole('table', { name: 'Histórico de trocas' })).toContainText(
    'Cancelada',
  );
  await expect(panel).not.toContainText(anaEmail);
  await expect(panel).not.toContainText('99812-3310');

  await admin.goto('/admin/alertas');
  const alert = admin
    .getByRole('table', { name: 'Alertas' })
    .getByRole('row')
    .filter({ hasText: couple });
  await expect(alert).toContainText('Troca de chave Pix cancelada');
  await expect(alert).toContainText('pelo link do e-⁠mail');
  await expect(alert.getByRole('button', { name: 'Bloquear' })).toBeVisible();
  await alert.getByRole('link', { name: 'Abrir no log' }).click();
  const canceled = admin
    .getByRole('table', { name: 'Log da aplicação' })
    .getByRole('row')
    .filter({ hasText: 'Pedido de chave Pix cancelado' });
  await expect(canceled).toContainText('Pelo link do e-⁠mail');

  await admin.goto(`/admin/casamentos/${weddingId}`);
  await admin.getByRole('button', { name: 'Ver como o casal' }).click();
  const reason = admin.getByRole('dialog', { name: `Ver como Ana e ${partner}` });
  await reason.getByRole('textbox', { name: 'Motivo' }).fill('Conferir a chave Pix (E2E)');
  await reason.getByRole('button', { name: 'Abrir' }).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/ver-como/${weddingId}$`));
  await admin.goto(`/admin/ver-como/${weddingId}/presentes/chave-pix`);
  const locked = admin.getByRole('button', { name: 'Trocar chave' });
  await expect(locked).toBeDisabled();
  await expect(locked).toHaveAccessibleDescription('Só o casal pode trocar a chave Pix.');
  await admin.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(admin).toHaveURL(new RegExp(`/admin/casamentos/${weddingId}$`));
  await adminContext.close();

  // O suporte: sem troca em andamento, o bloco nem aparece; na tela do casal, o aviso.
  const supportContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const support = await supportContext.newPage();
  const attendant = await createStaff({ db, role: 'support', name: 'Bruno Tavares' });
  await signInStaff({ page: support, email: attendant.email });
  await support.goto(`/admin/casamentos/${weddingId}`);
  await expect(support.getByRole('region', { name: 'Datas' })).toBeVisible();
  await expect(support.getByRole('region', { name: 'Chave Pix' })).toHaveCount(0);
  await support.getByRole('button', { name: 'Ver como o casal' }).click();
  const why = support.getByRole('dialog', { name: `Ver como Ana e ${partner}` });
  await why.getByRole('textbox', { name: 'Motivo' }).fill('Casal pediu ajuda (E2E)');
  await why.getByRole('button', { name: 'Abrir' }).click();
  await expect(support).toHaveURL(new RegExp(`/admin/ver-como/${weddingId}$`));
  await support.goto(`/admin/ver-como/${weddingId}/presentes/chave-pix`);
  await expect(support.getByText('Só o admin vê a chave Pix.')).toBeVisible();
  await supportContext.close();
});
