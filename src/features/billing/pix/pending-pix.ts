import type { PendingPaymentDto } from '../../../shared/api/generated/model';

type Pending = PendingPaymentDto | null | undefined;

/** O Pix foi pago e o banco o analisa (511(3)): vale mais que o vencimento e que o código. */
export const isUnderReview = (pending: Pending) => pending?.underReview === true;

/** O Pix criado cujo copia e cola ainda não chegou (516(2)). */
export const isWithoutCode = (pending: Pending) =>
  pending?.method === 'pix' && !pending.underReview && pending.pixCopyPaste === null;

/**
 * O pendente que a tela de pagar retoma em vez de oferecer outra cobrança (324). O que ela veio
 * trocar (`replacesPaymentId`, RN07) não conta, a não ser que tenha entrado em análise ou
 * esteja sem código: aí nada na tela pode criar outra cobrança (516(2)).
 */
export function pendingToResume({
  pending,
  kind,
  replacesPaymentId,
}: {
  pending: Pending;
  kind: PendingPaymentDto['kind'];
  replacesPaymentId: string | undefined;
}): PendingPaymentDto | null {
  if (!pending || pending.kind !== kind) return null;
  const replacing = pending.paymentId === replacesPaymentId;
  return replacing && !isUnderReview(pending) && !isWithoutCode(pending) ? null : pending;
}
