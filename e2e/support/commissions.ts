import { expect, type Page } from '@playwright/test';
import type { Db } from './backoffice';

const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';

/**
 * Libera a primeira parte da comissão de um pagamento. A parcela entra pela rota dev, como no
 * Asaas: a API grava o recebimento, e o banco não libera nem paga parte sem ele (524(1)). Só o
 * prazo mínimo é adiantado pelo banco, porque a rotina diária não tem como ser chamada daqui.
 */
export async function releaseFirstPart({
  db,
  page,
  paymentId,
}: {
  db: Db;
  page: Page;
  paymentId: string;
}) {
  const received = await page.request.post(
    `${API_URL}/v1/dev/payments/${paymentId}/installment-received`,
    { data: { installment: 1 }, headers: { Origin: new URL(page.url()).origin } },
  );
  expect(received.ok(), `${received.status()} ${await received.text()}`).toBe(true);
  // O evento é processado pelo worker: espera o recebimento gravado.
  await expect
    .poll(
      async () => {
        const { rowCount } = await db.query(
          `update commissions set status = 'available', available_at = now() - interval '1 day'
           where payment_id = $1 and installment_number = 1 and received_at is not null`,
          [paymentId],
        );
        return rowCount;
      },
      { timeout: 15_000 },
    )
    .toBe(1);
}
