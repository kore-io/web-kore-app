import type { TFunction } from 'i18next';
import type { AdminPaymentRowResponse } from '../../../shared/api/generated/model';
import { dayAndTimeIn, DEFAULT_TIMEZONE, numericDate } from '../../../shared/date-texts';

/*
 * Os textos de um pagamento na Cobrança do Backoffice (Cobrança RN03 e RN04; Voz, páginas 15 e
 * 16; decisão 419). Os instantes viram o dia de Brasília.
 */

type T = TFunction<'admin'>;

/** O dia (AAAA-MM-DD) de um instante em Brasília. */
export const brasiliaDay = (at: string) => dayAndTimeIn({ at, timezone: DEFAULT_TIMEZONE }).day;

/** "25/09/2026". */
export const dateOf = (at: string) => numericDate(brasiliaDay(at));

/** "20/09/2026 às 14h03". */
export function dateTimeOf({ t, at }: { t: T; at: string }) {
  const { time } = dayAndTimeIn({ at, timezone: DEFAULT_TIMEZONE });
  return t('billing.when', { date: dateOf(at), time });
}

/** A data da lista: a do pagamento ou, sem ele, a da criação (419(2)). */
export const rowDate = ({
  paidAt,
  createdAt,
}: Pick<AdminPaymentRowResponse, 'paidAt' | 'createdAt'>) => paidAt ?? createdAt;

/** "Publicação" ou "Extensão (3 meses)". */
export function kindInList({
  t,
  payment,
}: {
  t: T;
  payment: Pick<AdminPaymentRowResponse, 'kind' | 'monthsCovered'>;
}) {
  return payment.kind === 'extension'
    ? t('billing.extensionOf', { count: payment.monthsCovered })
    : t('billing.kind.publication');
}

/** "Pix" ou "Cartão 2x". */
export function methodOf({
  t,
  payment,
}: {
  t: T;
  payment: Pick<AdminPaymentRowResponse, 'method' | 'installments'>;
}) {
  return payment.method === 'card'
    ? t('billing.card', { installments: payment.installments })
    : t('billing.method.pix');
}
