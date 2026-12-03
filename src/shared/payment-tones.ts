import type { BadgeTone } from '@kore-io/design';
import type { AdminPaymentRowResponseStatus } from './api/generated/model';

/**
 * A cor do Selo de pagamento por situação, num mapa só para o casal e o Backoffice (Penpot 04
 * e 21, A9; decisão 419(7)). O Cancelado só aparece no Backoffice.
 */
export const PAYMENT_STATUS_TONES: Record<AdminPaymentRowResponseStatus, BadgeTone> = {
  paid: 'success',
  pending: 'warning',
  failed: 'danger',
  canceled: 'neutral',
  refund_requested: 'warning',
  refunded: 'neutral',
  disputed: 'warning',
};
