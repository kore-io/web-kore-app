import type {
  AdminWeddingRowResponse,
  AdminWeddingsResponse,
} from '../../../shared/api/generated/model';

/* Dados de teste de Casamentos no Backoffice, pelos Dados de exemplo do Kore. */

export const weddingRow = (
  overrides: Partial<AdminWeddingRowResponse> = {},
): AdminWeddingRowResponse => ({
  id: 'w1',
  coupleNames: 'Ana & Marcos',
  slug: 'ana-e-marcos',
  eventDate: '2026-11-14',
  status: 'published',
  displayStatus: 'published',
  blocked: false,
  hasOwner: true,
  origin: 'planner',
  referralSource: 'referral_link',
  referrer: { id: 'r1', kind: 'planner', name: 'Juliana Prado', accountDeleted: false },
  rsvpPercent: 66.67,
  endDate: '2027-02-14',
  ...overrides,
});

export const weddingRows: AdminWeddingRowResponse[] = [
  weddingRow(),
  weddingRow({
    id: 'w2',
    coupleNames: 'Yasmin & Ricardo',
    slug: 'yasmin-e-ricardo',
    eventDate: '2027-03-06',
    displayStatus: 'blocked',
    blocked: true,
    origin: 'couple',
    referralSource: null,
    referrer: null,
    rsvpPercent: 0.4,
    endDate: '2027-06-06',
  }),
  weddingRow({
    id: 'w3',
    coupleNames: 'Helena & Murilo',
    slug: null,
    eventDate: null,
    status: 'awaiting_couple',
    displayStatus: 'awaiting_couple',
    hasOwner: false,
    origin: 'seller',
    rsvpPercent: null,
    endDate: null,
  }),
];

export const weddingsPage = (
  overrides: Partial<AdminWeddingsResponse> = {},
): AdminWeddingsResponse => ({
  items: weddingRows,
  page: 1,
  pageSize: 25,
  total: 148,
  ...overrides,
});
