import type { GiftResponse } from '../../../shared/api/generated/model';

const lifecycle = {
  status: 'published',
  blocked: false,
  deletionScheduledFor: null,
  endDate: '2027-12-31',
  paidThrough: '2027-12-31',
  graceUntil: null,
  expiredAt: null,
  purgeAt: null,
};

const user = { id: 'u-ana', name: 'Ana Moreira', email: 'ana@exemplo.com', platformRole: 'none' };

const membership = (role: 'owner' | 'collaborator', over: Record<string, unknown> = {}) => ({
  weddingId: 'w1',
  weddingName: 'Ana & Marcos',
  role,
  eventDate: '2027-06-12',
  city: 'Campinas',
  state: 'SP',
  timezone: 'America/Sao_Paulo',
  lifecycle: { ...lifecycle, ...over },
});

/** O /me do casal; `lifecycleOverrides` muda o ciclo de vida (ex.: `{ blocked: true }`). */
export const coupleMe = (lifecycleOverrides: Record<string, unknown> = {}) => ({
  user,
  activeProfile: 'couple',
  authenticatedAt: new Date().toISOString(),
  memberships: [membership('owner', lifecycleOverrides)],
  profiles: ['couple'],
  lastProfileOnDevice: 'couple',
  planner: null,
  referrer: null,
  plannerSignupEnabled: true,
});

/** O /me da cerimonialista colaboradora do mesmo casamento. */
export const plannerMe = (lifecycleOverrides: Record<string, unknown> = {}) => ({
  user: { ...user, id: 'u-juliana', name: 'Juliana Prado', email: 'juliana@prado.com.br' },
  activeProfile: 'planner',
  authenticatedAt: new Date().toISOString(),
  memberships: [membership('collaborator', lifecycleOverrides)],
  profiles: ['planner'],
  lastProfileOnDevice: 'planner',
  planner: { organization: 'Prado Assessoria', weddingsCount: 1 },
  referrer: null,
  plannerSignupEnabled: true,
});

export const siteStub = {
  id: 'w1',
  status: 'published',
  slug: 'ana-e-marcos',
  timezone: 'America/Sao_Paulo',
  siteUpdatedAt: '2026-09-20T12:00:00Z',
  songQuestion: { enabled: false, prompt: '' },
  sections: [],
};

export function gift(over: Partial<GiftResponse> & { id: string; title: string }): GiftResponse {
  return {
    kind: 'item',
    description: null,
    image: null,
    amountCents: 45000,
    suggestedAmountsCents: null,
    closedAt: null,
    position: 1,
    hasDeclarations: false,
    ...over,
  };
}

export const activePixKey = {
  restricted: false,
  current: {
    id: 'pk0',
    keyType: 'email',
    keyMasked: 'ana***@exemplo.com',
    holderName: 'Ana Moreira',
    city: 'Campinas',
    activeFrom: '2026-09-01T14:00:00Z',
  },
  pending: null,
  changeInProgressUntil: null,
  history: [],
  recentAccessChangeUntil: null,
  recentAccessChangeCause: null,
};
export const noPixKey = { ...activePixKey, current: null };
export const pendingPixKey = {
  ...noPixKey,
  pending: {
    id: 'pk1',
    kind: 'first',
    status: 'pending_confirmation',
    keyType: 'email',
    keyMasked: 'ana***@exemplo.com',
    holderName: 'Ana Moreira',
    city: 'Campinas',
    activeFrom: null,
    requestedAt: '2026-09-27T14:00:00Z',
    confirmExpiresAt: '2099-01-01T00:00:00Z',
    requestedBy: { firstName: 'Ana', emailMasked: 'ana***@exemplo.com', isMe: true },
  },
};
