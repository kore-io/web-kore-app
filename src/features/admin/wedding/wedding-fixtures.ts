import type {
  AdminWeddingDetailResponse,
  AdminWeddingGeneralResponse,
} from '../../../shared/api/generated/model';

/* Dados de teste do detalhe de um casamento no Backoffice, pelos Dados de exemplo do Kore. */

export const WEDDING_ID = '22222222-2222-4222-8222-222222222222';

export const weddingGeneral = (
  overrides: Partial<AdminWeddingGeneralResponse> = {},
): AdminWeddingGeneralResponse => ({
  id: WEDDING_ID,
  status: 'published',
  purgedAt: null,
  coupleNames: 'Ana & Marcos',
  slug: 'ana-e-marcos',
  eventDate: '2026-11-14',
  displayStatus: 'published',
  blocked: false,
  origin: 'planner',
  referralSource: 'referral_link',
  referrer: { id: 'r1', kind: 'planner', name: 'Juliana Prado', accountDeleted: false },
  rsvpPercent: 66.67,
  createdAt: '2026-08-01T12:00:00.000Z',
  people: [
    {
      userId: 'u-ana',
      name: 'Ana Moreira',
      email: 'ana@exemplo.com',
      role: 'owner',
      since: '2026-08-05T12:00:00.000Z',
      accessChangeLockedUntil: null,
      accessEmailAdminOnlyUntil: null,
      deletionState: null,
    },
    {
      userId: 'u-marcos',
      name: null,
      email: 'marcos@exemplo.com',
      role: 'owner',
      // 31/12/2025 em Brasília.
      since: '2026-01-01T02:00:00.000Z',
      accessChangeLockedUntil: null,
      accessEmailAdminOnlyUntil: null,
      deletionState: null,
    },
    {
      userId: 'u-juliana',
      name: 'Juliana Prado',
      email: 'juliana@pradoassessoria.com.br',
      role: 'collaborator',
      since: '2026-08-05T12:00:00.000Z',
      accessChangeLockedUntil: null,
      accessEmailAdminOnlyUntil: null,
      deletionState: null,
    },
  ],
  accessEmailChange: { payerCheck: true, lockedUntil: null },
  publishedAt: '2026-08-11T02:30:00.000Z',
  endDate: '2027-02-14',
  graceUntil: null,
  purgeAt: '2028-08-14',
  deletionScheduledFor: null,
  pendingPayment: null,
  block: null,
  ...overrides,
});

export const generalDetail = (
  overrides: Partial<AdminWeddingGeneralResponse> = {},
): AdminWeddingDetailResponse => ({ tab: 'general', general: weddingGeneral(overrides) });
