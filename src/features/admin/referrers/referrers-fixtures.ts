import { commissionParts } from '../../../../tests/commission-parts';
import type {
  AdminReferrerDetailResponse,
  AdminReferrerHeaderResponse,
  AdminReferrerRowResponse,
  AdminReferrerStatementEntryResponse,
} from '../../../shared/api/generated/model';

/* Dados de teste de Cerimonialistas no Backoffice, pelos Dados de exemplo do Kore. */

export const REFERRER_ID = '5d1f0c9a-7b2e-4c3d-8a6f-1e9b4d7c2a10';

export const referrerRow = (
  overrides: Partial<AdminReferrerRowResponse> = {},
): AdminReferrerRowResponse => ({
  id: REFERRER_ID,
  kind: 'planner',
  name: 'Juliana Prado',
  email: 'juliana@pradoassessoria.com.br',
  creditName: 'Prado Assessoria',
  accountDeleted: false,
  cities: ['São Paulo', 'Campinas'],
  status: 'active',
  couplesCount: 4,
  balances: { availableCents: 0, pendingCents: 6742, receivedCents: 12080, inPayoutCents: 15804 },
  payoutRequested: true,
  ...overrides,
});

export const referrerHeader = (
  overrides: Partial<AdminReferrerHeaderResponse> = {},
): AdminReferrerHeaderResponse => ({
  ...referrerRow(),
  createdAt: '2026-03-02T13:00:00.000Z',
  ratePercent: 20,
  rateIsDefault: true,
  taxIdType: 'cpf',
  taxIdMasked: '***.456.789-**',
  pixKeyMasked: 'jul***@pradoassessoria.com.br',
  block: null,
  userId: '11111111-1111-4111-8111-111111111111',
  deletionState: null,
  accessEmailChange: { lockedUntil: null, adminOnlyUntil: null, taxIdCheck: true },
  ...overrides,
});

export const entry = (
  overrides: Partial<AdminReferrerStatementEntryResponse> = {},
): AdminReferrerStatementEntryResponse => ({
  kind: 'commission',
  id: 'c1',
  createdAt: '2026-08-10T13:00:00.000Z',
  amountCents: 6742,
  payoutId: null,
  weddingId: 'w1',
  coupleNames: 'Ana & Marcos',
  paymentKind: 'publication',
  monthsCovered: 9,
  paymentId: 'p1',
  paymentCode: 'P-0402',
  weddingBlocked: false,
  baseAmountCents: 33710,
  ratePercent: 20,
  status: 'pending',
  blockReason: null,
  parts: commissionParts(),
  availableAt: '2026-10-09T13:00:00.000Z',
  paidAt: null,
  adjustmentReason: null,
  note: null,
  commissionId: null,
  createdBy: null,
  ...overrides,
});

export const referrerDetail = ({
  referrer = referrerHeader(),
  entries = [entry()],
}: {
  referrer?: AdminReferrerHeaderResponse;
  entries?: AdminReferrerStatementEntryResponse[];
} = {}): Required<Pick<AdminReferrerDetailResponse, 'referrer' | 'weddings' | 'statement'>> => ({
  referrer,
  weddings: { items: [], page: 1, pageSize: 25, total: 0 },
  statement: { items: entries, page: 1, pageSize: 50, total: entries.length },
});
