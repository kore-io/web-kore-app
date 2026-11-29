import { useEffect, useState } from 'react';
import { formatCents, formatRulePrice } from '../../shared/money';

/**
 * Resposta pública do `GET /v1/pricing` (Preço e cotação RN07; decisão 373 e 377).
 * `referralCommissionPercent` vem só da API (nunca fixo no código, decisão 371).
 */
export interface PublicPricing {
  priceVersion: string;
  activationCents: number;
  monthlyCents: number;
  capCents: number;
  pixDiscountPercent: number;
  installments: {
    max: number;
    interestFreeUpTo: number;
    interestPercent: number;
    interestBasisPoints: number;
    interestFixedCents: number;
    minInstallmentCents: number;
  };
  endDateMaxMonthsAfterEvent: number;
  referralDiscountPercent: number;
  referralCommissionPercent?: number | undefined;
}

/**
 * Valores de referência da `priceVersion` 2026-11 para o HTML pré-renderizado e fallback
 * offline (Preço e cotação RN01 e RN07). Sem `referralCommissionPercent` (decisão 371).
 */
export const DEFAULT_PUBLIC_PRICING: PublicPricing = {
  priceVersion: '2026-11',
  activationCents: 14900,
  monthlyCents: 2900,
  capCents: 44900,
  pixDiscountPercent: 3,
  installments: {
    max: 12,
    interestFreeUpTo: 6,
    interestPercent: 3.99,
    interestBasisPoints: 399,
    interestFixedCents: 49,
    minInstallmentCents: 500,
  },
  endDateMaxMonthsAfterEvent: 12,
  referralDiscountPercent: 10,
};

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Confere a forma do `GET /v1/pricing` antes de aplicar sobre os valores de referência. */
export function isValidPublicPricing(data: unknown): data is PublicPricing {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<PublicPricing>;
  const inst = candidate.installments;
  if (!inst || typeof inst !== 'object') return false;
  return (
    typeof candidate.priceVersion === 'string' &&
    candidate.priceVersion.length > 0 &&
    isPositiveInt(candidate.activationCents) &&
    isPositiveInt(candidate.monthlyCents) &&
    isPositiveInt(candidate.capCents) &&
    isFiniteNonNegative(candidate.pixDiscountPercent) &&
    isPositiveInt(candidate.endDateMaxMonthsAfterEvent) &&
    isFiniteNonNegative(candidate.referralDiscountPercent) &&
    (candidate.referralCommissionPercent === undefined ||
      isFiniteNonNegative(candidate.referralCommissionPercent)) &&
    isPositiveInt(inst.max) &&
    isPositiveInt(inst.interestFreeUpTo) &&
    isFiniteNonNegative(inst.interestPercent) &&
    isFiniteNonNegative(inst.interestBasisPoints) &&
    isFiniteNonNegative(inst.interestFixedCents) &&
    isPositiveInt(inst.minInstallmentCents)
  );
}

/**
 * Lê o `GET /v1/pricing` **sem credenciais** (`credentials: 'omit'`, decisão 377): a API
 * devolve `Access-Control-Allow-Origin: *` sem `Allow-Credentials` para origens fora do app.
 */
export async function fetchPublicPricing({
  apiUrl,
  fetchImpl = fetch,
  signal,
}: {
  apiUrl?: string | undefined;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<PublicPricing | null> {
  const base = apiUrl?.trim().replace(/\/+$/, '');
  if (!base) return null;
  try {
    const init: RequestInit = {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    };
    const response = await fetchImpl(`${base}/v1/pricing`, init);
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return isValidPublicPricing(payload) ? payload : null;
  } catch {
    return null;
  }
}

/**
 * Hook de leitura do preço público: começa com o valor de referência (para o HTML
 * pré-renderizado hidratar sem divergência) e atualiza a partir do `GET /v1/pricing`.
 */
export function usePublicPricing({
  env = import.meta.env,
  initialPricing,
  fetchImpl = fetch,
}: {
  env?: Partial<ImportMetaEnv> | undefined;
  initialPricing?: PublicPricing | undefined;
  fetchImpl?: typeof fetch;
} = {}): { pricing: PublicPricing; loadedFromApi: boolean } {
  const [pricing, setPricing] = useState<PublicPricing>(initialPricing ?? DEFAULT_PUBLIC_PRICING);
  const [loadedFromApi, setLoadedFromApi] = useState(Boolean(initialPricing));
  const apiUrl = env.VITE_API_URL;

  useEffect(() => {
    if (initialPricing) return undefined;
    const controller = new AbortController();
    void fetchPublicPricing({ apiUrl, fetchImpl, signal: controller.signal }).then((result) => {
      if (result && !controller.signal.aborted) {
        setPricing(result);
        setLoadedFromApi(true);
      }
    });
    return () => controller.abort();
  }, [apiUrl, fetchImpl, initialPricing]);

  return { pricing, loadedFromApi };
}

/** Conta em centavos inteiros para o exemplo de 12 meses (Preço e cotação RN01 e 338(15)). */
export function twelveMonthsExample({ pricing }: { pricing: PublicPricing }) {
  const months = 12;
  const tableCents = pricing.activationCents + months * pricing.monthlyCents;
  const capped = tableCents > pricing.capCents;
  const totalCents = Math.min(tableCents, pricing.capCents);
  const pixDiscountCents = Math.floor((totalCents * pricing.pixDiscountPercent + 50) / 100);
  const pixCents = totalCents - pixDiscountCents;
  return {
    months,
    tableCents,
    capped,
    totalCents,
    pixCents,
  };
}

/** Formata o percentual dos juros (ex.: `3,99%`), mesmo padrão de `quote-view.ts`. */
export function formatPercent({ percent }: { percent: number }): string {
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(percent)}%`;
}

/** Valores já formatados para os textos de regra do Institucional (RN08 e Pena 378). */
export function pricingTextValues({ pricing }: { pricing: PublicPricing }) {
  const example = twelveMonthsExample({ pricing });
  return {
    activation: formatRulePrice({ cents: pricing.activationCents }),
    monthly: formatRulePrice({ cents: pricing.monthlyCents }),
    cap: formatRulePrice({ cents: pricing.capCents }),
    pixDiscount: String(pricing.pixDiscountPercent),
    maxInstallments: String(pricing.installments.max),
    interestFreeUpTo: String(pricing.installments.interestFreeUpTo),
    interestFrom: String(pricing.installments.interestFreeUpTo + 1),
    interestPercent: formatPercent({ percent: pricing.installments.interestPercent }),
    interestFixed: formatCents({ cents: pricing.installments.interestFixedCents }),
    maxMonths: String(pricing.endDateMaxMonthsAfterEvent),
    exampleTable: formatRulePrice({ cents: example.tableCents }),
    exampleTotal: formatRulePrice({ cents: example.totalCents }),
    examplePix: formatCents({ cents: example.pixCents }),
    exampleCapped: example.capped,
  };
}
