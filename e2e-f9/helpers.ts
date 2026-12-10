import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { codeFrom, latestEmail } from '../e2e/mailpit';
import type { Db } from '../e2e/support/backoffice';
import { F9_API_ORIGIN, F9_APP_ORIGIN } from '../playwright.f9.config';

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/** O Entrar por código, lendo o e-mail do Mailpit. */
export async function signInByCode({
  page,
  email,
  goto = true,
  submitLabel = 'Receber código',
}: {
  page: Page;
  email: string;
  goto?: boolean;
  submitLabel?: string;
}) {
  if (goto) await page.goto('/entrar');
  await page.getByRole('textbox', { name: 'E-⁠mail' }).fill(email);
  const since = new Date(Date.now() - 1000);
  await page.getByRole('button', { name: submitLabel }).click();
  await expect(page.getByRole('heading', { name: 'Confira seu e-⁠mail' })).toBeVisible();
  const code = codeFrom({ email: await latestEmail({ request: page.request, to: email, since }) });
  await page.keyboard.type(code);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}

/** O caminho `/convite-equipe/<token>` vindo do e-mail de convite da equipe no Mailpit. */
export async function staffInviteLink({
  request,
  to,
  since,
}: {
  request: APIRequestContext;
  to: string;
  since: Date;
}): Promise<string> {
  const pattern = /https?:\/\/[^\s"<>]+\/convite-equipe\/[A-Za-z0-9_-]+/;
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
          const html = ((await message.json()) as { HTML: string }).HTML;
          const match = pattern.exec(html)?.[0];
          if (!match) continue;
          const url = new URL(match.replaceAll('&amp;', '&'));
          link = url.pathname;
          break;
        }
        return link;
      },
      { message: `link /convite-equipe no e-mail para ${to}`, timeout: 90_000 },
    )
    .not.toBe('');
  return link;
}

/** Data de hoje no fuso de São Paulo em formato AAAA-MM-DD (para casamentos dentro da janela). */
export async function todayInSaoPaulo(db: Db): Promise<string> {
  const { rows } = await db.query<{ day: string }>(
    `select to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as day`,
  );
  const day = rows[0]?.day;
  if (!day) throw new Error('não foi possível ler a data de hoje');
  return day;
}

/** Cria um grupo via API autenticada na sessão da página e devolve id, link e ids dos convidados. */
export async function createPartyViaApi({
  page,
  weddingId,
  name,
  guests,
  plusOneSlots = 0,
}: {
  page: Page;
  weddingId: string;
  name: string;
  guests: { name: string; ageGroup?: 'adult' | 'child' | 'baby' }[];
  plusOneSlots?: number;
}) {
  const res = await page.request.post(`${F9_API_ORIGIN}/v1/weddings/${weddingId}/parties`, {
    headers: { origin: F9_APP_ORIGIN },
    data: { name, guests, plusOneSlots },
  });
  expect(res.status()).toBe(201);
  return (await res.json()) as {
    id: string;
    link: { url: string };
    guests: { id: string; name: string | null }[];
  };
}

/** Localiza uma mensagem no Toast region. */
export function toast({ page, text }: { page: Page; text: string | RegExp }) {
  return page.getByRole('region', { name: /^Avisos/ }).getByText(text);
}
