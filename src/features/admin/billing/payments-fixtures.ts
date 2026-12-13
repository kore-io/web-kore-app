import { commissionParts } from '../../../../tests/commission-parts';
import type {
  AdminPaymentDetailResponse,
  AdminPaymentRowResponse,
} from '../../../shared/api/generated/model';

export const PAYMENT_ID = '3f2b8c10-6d4e-4a7b-9f21-5c8e0a1b2d3f';
export const WEDDING_ID = '0b8f6c1e-2a4d-4f6a-9c1b-3d5e7f9a1b2c';

export const paymentRow = (
  overrides: Partial<AdminPaymentRowResponse> = {},
): AdminPaymentRowResponse => ({
  id: PAYMENT_ID,
  code: 'P-0402',
  weddingId: WEDDING_ID,
  coupleNames: 'Ana & Marcos',
  kind: 'publication',
  amountCents: 33710,
  method: 'card',
  installments: 2,
  monthsCovered: 9,
  status: 'paid',
  applied: true,
  refundOrigin: null,
  createdAt: '2026-09-25T13:00:00.000Z',
  paidAt: '2026-09-25T13:01:00.000Z',
  ...overrides,
});

export const paymentDetail = (
  overrides: Partial<AdminPaymentDetailResponse> = {},
): AdminPaymentDetailResponse => ({
  ...paymentRow(),
  periodStart: '2026-09-25',
  periodEnd: '2027-06-25',
  activationListCents: 14900,
  monthlyListCents: 26100,
  capDiscountCents: 0,
  referralDiscountCents: 4490,
  pixDiscountCents: 0,
  installmentInterestCents: 0,
  gatewayFeeCents: 1200,
  netCents: 32510,
  payerTaxIdLast4: '4821',
  gatewayPaymentId: 'pay_local_8f3a',
  appliedAt: '2026-09-25T13:01:00.000Z',
  appliedByAdminAt: null,
  referrer: { id: 'r1', name: 'Juliana Prado', accountDeleted: false },
  commission: { amountCents: 6742, ratePercent: 20, status: 'pending', parts: commissionParts() },
  refund: {
    origin: null,
    requestedAt: null,
    reason: null,
    attempts: 0,
    lastError: null,
    failedAt: null,
    refundedAt: null,
    outsideGateway: false,
  },
  dispute: { disputedAt: null, deadline: null },
  pastGatewayWindow: false,
  refundPreview: null,
  refundBlock: null,
  mismatch: null,
  ...overrides,
});
