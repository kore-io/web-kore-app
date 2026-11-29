import type { AdminOverviewResponse } from '../../../shared/api/generated/model';

/* Dados de teste da Visão geral, pelos Dados de exemplo do Kore (setembro de 2026). */

const MONTHS = [
  '2025-10',
  '2025-11',
  '2025-12',
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
];

const series = (values: number[]) =>
  MONTHS.map((month, index) => ({ month, value: values[index] ?? 0 }));

/** A Visão geral do Admin: com o dinheiro. */
export const adminOverview: AdminOverviewResponse = {
  month: '2026-09',
  weddingsCreated: 31,
  weddingsPublished: 19,
  activationPercent: 61.3,
  plannersActive: 14,
  plannersNew: 3,
  rsvpAveragePercent: 71.5,
  openAlerts: 3,
  charts: {
    created: series([26, 22, 18, 0, 24, 28, 25, 30, 27, 29, 33, 31]),
    published: series([14, 12, 11, 0, 15, 17, 16, 19, 18, 17, 21, 19]),
    activated: series([16, 13, 12, 0, 15, 18, 16, 20, 19, 18, 17, 19]),
    revenueCents: series([
      498_000, 431_000, 389_000, 0, 520_000, 588_000, 551_000, 649_000, 612_000, 598_000, 702_000,
      676_060,
    ]),
  },
  revenue: { publicationsCents: 641_260, extensionsCents: 34_800 },
  payoutsRequested: { count: 2, amountCents: 28_708 },
};

/** A do suporte: a API não manda o dinheiro (decisão 69). */
export const supportOverview: AdminOverviewResponse = {
  month: adminOverview.month,
  weddingsCreated: adminOverview.weddingsCreated,
  weddingsPublished: adminOverview.weddingsPublished,
  activationPercent: adminOverview.activationPercent,
  plannersActive: adminOverview.plannersActive,
  plannersNew: adminOverview.plannersNew,
  rsvpAveragePercent: adminOverview.rsvpAveragePercent,
  openAlerts: adminOverview.openAlerts,
  charts: {
    created: adminOverview.charts.created,
    published: adminOverview.charts.published,
    activated: adminOverview.charts.activated,
  },
};
