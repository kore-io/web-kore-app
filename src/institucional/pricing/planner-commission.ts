import { calculatePublicationQuote } from './calculator';
import type { PublicPricing } from './public-pricing';

export interface PlannerCommissionExample {
  ratePercent: number;
  siteBaseCents: number;
  siteCommissionCents: number;
  extensionBaseCents: number;
  extensionCommissionCents: number;
  totalCommissionCents: number;
}

/**
 * Calcula a comissão em centavos inteiros (Comissões do indicador RN01):
 * `(base × percentual + 50) div 100`, meio para cima, sem ponto flutuante.
 */
export function commissionForBaseCents({
  baseCents,
  ratePercent,
}: {
  baseCents: number;
  ratePercent: number;
}): number {
  return Math.floor((baseCents * ratePercent + 50) / 100);
}

/**
 * Exemplo em reais da página Para cerimonialistas (Preço e cotação RN08; decisões 371 e 373):
 * 12 meses com link de indicação + extensão de 3 meses + total, todos calculados com o mesmo
 * `referralCommissionPercent` vindo do `GET /v1/pricing`. Devolve `null` quando o percentual
 * não foi lido ou é `0` (sem exemplo na tela, 373(3)).
 */
export function calculatePlannerCommissionExample({
  pricing,
}: {
  pricing: PublicPricing;
}): PlannerCommissionExample | null {
  const ratePercent = pricing.referralCommissionPercent;
  // Sugestão 1 do Crivo no I4: recusar percentual acima de 100% e cair na versão sem número.
  if (
    typeof ratePercent !== 'number' ||
    !Number.isFinite(ratePercent) ||
    ratePercent <= 0 ||
    ratePercent > 100
  ) {
    return null;
  }

  const siteQuote = calculatePublicationQuote({
    months: 12,
    hasReferral: true,
    pricing,
  });
  const siteBaseCents = siteQuote.cardTotalCents;
  const siteCommissionCents = commissionForBaseCents({ baseCents: siteBaseCents, ratePercent });
  const extensionBaseCents = 3 * pricing.monthlyCents;
  const extensionCommissionCents = commissionForBaseCents({
    baseCents: extensionBaseCents,
    ratePercent,
  });

  return {
    ratePercent,
    siteBaseCents,
    siteCommissionCents,
    extensionBaseCents,
    extensionCommissionCents,
    totalCommissionCents: siteCommissionCents + extensionCommissionCents,
  };
}

/** Valor em centavos do desconto de indicação sobre a ativação (RN01; 2026-11 = R$ 14,90). */
export function referralDiscountCents({ pricing }: { pricing: PublicPricing }): number {
  if (pricing.referralDiscountPercent <= 0) return 0;
  return Math.floor((pricing.activationCents * pricing.referralDiscountPercent + 50) / 100);
}
