import { expect, type APIRequestContext } from '@playwright/test';

const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://localhost:8025';

/**
 * O caminho (com o fragmento) do link `route` no e-mail mais novo para `to` que o leve, entre
 * os que chegaram depois de `since`. Cada pedido manda mais de um e-mail à mesma pessoa (o
 * código do login, o link de confirmar e o aviso com Cancelar): o último nem sempre é o certo.
 */
export async function emailLink({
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
