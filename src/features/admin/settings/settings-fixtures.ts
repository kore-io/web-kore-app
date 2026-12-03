import type { AdminSettingsResponse } from '../../../shared/api/generated/model';

/** As Configurações do desenho (Voz, Backoffice, páginas 21 e 22). */
export function adminSettings(
  overrides: Partial<AdminSettingsResponse> = {},
): AdminSettingsResponse {
  return {
    current: {
      priceVersion: '2026-11',
      activationCents: 14900,
      monthlyCents: 2900,
      capCents: 44900,
      pixDiscountPercent: 3,
      interestFreeUpTo: 6,
      maxInstallments: 12,
      interestBasisPoints: 399,
      interestFixedCents: 49,
      minInstallmentCents: 500,
      endDateMaxMonthsAfterEvent: 12,
      retentionMonthsAfterExpired: 6,
      payoutRequestIntervalDays: 30,
    },
    referral: {
      defaultRatePercent: 20,
      referralDiscountPercent: 10,
      commissionHoldDays: 30,
      payoutMinCents: 5000,
      updatedAt: '2026-09-26T12:00:00.000Z',
      updatedBy: { userId: 'u1', name: 'Renata Lima' },
    },
    integrations: [
      { name: 'asaas', status: 'connected', testedAt: '2026-09-26T11:00:00.000Z', local: false },
      { name: 'email', status: 'not_tested', testedAt: null, local: true },
      { name: 'maps', status: 'not_configured', testedAt: null, local: false },
    ],
    ...overrides,
  };
}
