import type { CommissionPartsResponse } from '../src/shared/api/generated/model';

/** As partes de uma comissão na resposta da API; uma só, por padrão, como no Pix. */
export const commissionParts = (
  overrides: Partial<CommissionPartsResponse> = {},
): CommissionPartsResponse => ({
  total: 1,
  received: 0,
  pendingCents: 6742,
  availableCents: 0,
  inPayoutCents: 0,
  paidCents: 0,
  nextReleaseAt: null,
  late: false,
  ...overrides,
});

/** Ana e Marcos: R$ 67,42 em 12x, 3 partes liberadas (textos da Pena, item 1). */
export const twelveParts = (overrides: Partial<CommissionPartsResponse> = {}) =>
  commissionParts({
    total: 12,
    received: 3,
    pendingCents: 5059,
    availableCents: 1683,
    nextReleaseAt: '2026-12-16T03:00:00Z',
    ...overrides,
  });
