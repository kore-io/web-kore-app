import type { BadgeTone } from '@kore-io/design';
import type { PayoutResponse } from './api/generated/model';

/**
 * Os selos de um repasse, os mesmos para quem indica e no Backoffice: Solicitado e Em
 * processamento em azul, Pago em verde, Recusado em vermelho, Retido em amarelo.
 */
export const PAYOUT_TONES: Record<PayoutResponse['status'], BadgeTone> = {
  requested: 'info',
  processing: 'info',
  paid: 'success',
  rejected: 'danger',
  held: 'warning',
};
