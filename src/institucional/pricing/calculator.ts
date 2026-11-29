import { dayAndTimeIn, DEFAULT_TIMEZONE } from '../../shared/date-texts';
import type { PublicPricing } from './public-pricing';

/** Margem de empate do comparador (decisão 376(5b)): diferença absoluta menor que R$ 10,00. */
export const TIE_THRESHOLD_CENTS = 1000;

/** Prazo padrão exibido na calculadora antes de o casal escolher datas (Navegação, 07/10/2026). */
export const DEFAULT_CALCULATOR_MONTHS = 12;

export interface IsoDateParts {
  year: number;
  month: number;
  day: number;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Número de dias de um mês do calendário gregoriano (`month` de 1 a 12). */
export function daysInMonth({ year, month }: { year: number; month: number }): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Valida e decompõe uma data ISO `AAAA-MM-DD` sem depender do fuso local. */
export function parseIsoDate({ iso }: { iso: string }): IsoDateParts | null {
  const match = ISO_DATE_PATTERN.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth({ year, month })) return null;
  return { year, month, day };
}

function formatIsoDate({ year, month, day }: IsoDateParts): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Soma `days` dias a uma data ISO `AAAA-MM-DD` em calendário puro (UTC). */
export function addDays({ iso, days }: { iso: string; days: number }): string {
  const parsed = parseIsoDate({ iso });
  if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
  const utc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + days));
  return formatIsoDate({
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  });
}

/**
 * Soma `months` meses a uma data ISO `AAAA-MM-DD`, ajustando para o último dia do mês de
 * chegada quando o dia original não existe (Preço e cotação RN02; 31/01 + 1 mês = 28/02).
 */
export function addMonths({ iso, months }: { iso: string; months: number }): string {
  const parsed = parseIsoDate({ iso });
  if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
  const zeroBasedMonth = parsed.month - 1 + months;
  const targetYear = parsed.year + Math.floor(zeroBasedMonth / 12);
  const targetMonth = (((zeroBasedMonth % 12) + 12) % 12) + 1;
  const targetDay = Math.min(parsed.day, daysInMonth({ year: targetYear, month: targetMonth }));
  return formatIsoDate({ year: targetYear, month: targetMonth, day: targetDay });
}

/**
 * Meses cobertos entre `startDate` e `endDate` (RN02): "o mês incompleto conta inteiro".
 * Menor `n >= 1` tal que `startDate + n meses >= endDate`. Devolve `null` se `endDate <= startDate`.
 */
export function monthsCovered({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}): number | null {
  if (!parseIsoDate({ iso: startDate }) || !parseIsoDate({ iso: endDate })) return null;
  if (endDate <= startDate) return null;
  let months = 1;
  while (addMonths({ iso: startDate, months }) < endDate) {
    months += 1;
    // Guarda contra datas absurdas digitadas manualmente (ex.: ano 9999).
    if (months > 1200) return null;
  }
  return months;
}

/**
 * Menor número de meses em que o preço de tabela passa do teto (Preço e cotação RN08/RN09).
 * Na `priceVersion` 2026-11: `floor((44900 - 14900) / 2900) + 1 = 11`.
 */
export function capStartsAtMonths({ pricing }: { pricing: PublicPricing }): number {
  return Math.max(
    1,
    Math.floor((pricing.capCents - pricing.activationCents) / pricing.monthlyCents) + 1,
  );
}

/** Valor da ativação com o desconto de indicação (RN01/RN08; 2026-11 = R$ 134,10). */
export function referralActivationCents({ pricing }: { pricing: PublicPricing }): number {
  const discount = Math.floor(
    (pricing.activationCents * pricing.referralDiscountPercent + 50) / 100,
  );
  return pricing.activationCents - discount;
}

export interface PublicationQuote {
  months: number;
  activationCents: number;
  monthlyTotalCents: number;
  tableCents: number;
  capped: boolean;
  capDiscountCents: number;
  referralDiscountCents: number;
  cardTotalCents: number;
  pixDiscountCents: number;
  pixTotalCents: number;
}

/**
 * Fórmula da publicação em centavos inteiros (Preço e cotação RN01):
 * tabela = ativação + meses × mês → teto → desconto de indicação → desconto do Pix.
 */
export function calculatePublicationQuote({
  months,
  hasReferral,
  pricing,
}: {
  months: number;
  hasReferral: boolean;
  pricing: PublicPricing;
}): PublicationQuote {
  const safeMonths = Math.max(1, Math.trunc(months));
  const activationCents = pricing.activationCents;
  const monthlyTotalCents = safeMonths * pricing.monthlyCents;
  const tableCents = activationCents + monthlyTotalCents;
  const capped = tableCents > pricing.capCents;
  const baseAfterCapCents = Math.min(tableCents, pricing.capCents);
  const capDiscountCents = tableCents - baseAfterCapCents;
  const referralDiscountCents = hasReferral
    ? Math.floor((activationCents * pricing.referralDiscountPercent + 50) / 100)
    : 0;
  const cardTotalCents = baseAfterCapCents - referralDiscountCents;
  const pixDiscountCents = Math.floor((cardTotalCents * pricing.pixDiscountPercent + 50) / 100);
  const pixTotalCents = cardTotalCents - pixDiscountCents;

  return {
    months: safeMonths,
    activationCents,
    monthlyTotalCents,
    tableCents,
    capped,
    capDiscountCents,
    referralDiscountCents,
    cardTotalCents,
    pixDiscountCents,
    pixTotalCents,
  };
}

export type DateEvaluation =
  | {
      status: 'default';
      months: number;
      endDateMin: string | null;
      endDateMax: string | null;
    }
  | {
      status: 'valid';
      months: number;
      endDateMin: string | null;
      endDateMax: string | null;
    }
  | {
      status: 'event_too_old';
      endDateMin: string;
      endDateMax: string;
    }
  | {
      status: 'end_out_of_range';
      endDateMin: string;
      endDateMax: string;
    }
  | {
      status: 'end_not_future';
    };

/**
 * Avalia as datas da calculadora (RN02, RN03; decisões 376(5c) e 378(3)):
 * - Sem `endDate` (e `eventDate` vazia ou válida): usa o exemplo padrão de 12 meses.
 * - Com `eventDate` > `endDateMaxMonthsAfterEvent` no passado (`min > max`): `event_too_old`.
 * - Com `eventDate` válida e `endDate` fora de `[max(eventDate+1, amanhã), eventDate+12m]`:
 *   `end_out_of_range`.
 * - Sem `eventDate` e com `endDate <= today`: `end_not_future` (mostra "—" sem erro, 376(5c)).
 */
export function evaluateCalculatorDates({
  today,
  eventDate,
  endDate,
  pricing,
}: {
  today: string;
  eventDate: string;
  endDate: string;
  pricing: PublicPricing;
}): DateEvaluation {
  const hasEvent = eventDate.trim().length > 0;
  const hasEnd = endDate.trim().length > 0;
  const validEvent = hasEvent ? parseIsoDate({ iso: eventDate }) : null;
  const validEnd = hasEnd ? parseIsoDate({ iso: endDate }) : null;

  let endDateMin: string | null = null;
  let endDateMax: string | null = null;

  if (validEvent) {
    const eventIso = formatIsoDate(validEvent);
    const tomorrow = addDays({ iso: today, days: 1 });
    const dayAfterEvent = addDays({ iso: eventIso, days: 1 });
    endDateMin = dayAfterEvent > tomorrow ? dayAfterEvent : tomorrow;
    endDateMax = addMonths({ iso: eventIso, months: pricing.endDateMaxMonthsAfterEvent });

    if (endDateMin > endDateMax) {
      return { status: 'event_too_old', endDateMin, endDateMax };
    }
  }

  if (!hasEnd || !validEnd) {
    return {
      status: 'default',
      months: DEFAULT_CALCULATOR_MONTHS,
      endDateMin,
      endDateMax,
    };
  }

  const endIso = formatIsoDate(validEnd);
  if (endDateMin && endDateMax) {
    if (endIso < endDateMin || endIso > endDateMax) {
      return { status: 'end_out_of_range', endDateMin, endDateMax };
    }
  } else if (endIso <= today) {
    return { status: 'end_not_future' };
  }

  const months = monthsCovered({ startDate: today, endDate: endIso });
  if (months === null) {
    return { status: 'end_not_future' };
  }

  return { status: 'valid', months, endDateMin, endDateMax };
}

export type FeePayer = 'couple' | 'guests';

export type BreakEvenResult =
  | { kind: 'amount'; cents: number }
  | { kind: 'kore_always_cheaper' }
  | { kind: 'other_always_cheaper_zero_no_plan' }
  | { kind: 'other_always_cheaper_zero_with_plan' }
  | { kind: 'none' };

export type ComparatorVerdict =
  | { kind: 'incomplete' }
  | { kind: 'tie'; diffCents: number }
  | { kind: 'kore_cheaper'; savingsCents: number }
  | { kind: 'other_cheaper'; savingsCents: number; guestsFeeCents: number };

export interface ComparisonResult {
  otherCoupleCents: number | null;
  feeCents: number | null;
  guestsFeeCents: number;
  verdict: ComparatorVerdict | null;
  breakEven: BreakEvenResult;
}

/**
 * Comparador honesto "Quanto custa cada opção?" (Navegação; decisões 02/10, 03/10, 07/10 e 376(5)):
 * - Sem cotação válida do Kore (`koreCents === null`): sem veredito.
 * - Antes de preencher presentes ou taxa: `otherCoupleCents = null`, veredito `incomplete`.
 * - Quando os convidados pagam a taxa, só o plano pago entra no custo do casal (nunca soma o
 *   dinheiro dos convidados no veredito).
 * - Empate quando `|otherCoupleCents - koreCents| < R$ 10,00` (1000 centavos).
 */
export function compareOptions({
  koreCents,
  giftsCents,
  feeRateBasisPoints,
  feePayer,
  paidPlanCents,
}: {
  koreCents: number | null;
  giftsCents: number | null;
  feeRateBasisPoints: number | null;
  feePayer: FeePayer;
  paidPlanCents: number;
}): ComparisonResult {
  const safePlan = Math.max(0, Math.trunc(paidPlanCents));

  if (giftsCents === null || feeRateBasisPoints === null) {
    return {
      otherCoupleCents: null,
      feeCents: null,
      guestsFeeCents: 0,
      verdict: koreCents === null ? null : { kind: 'incomplete' },
      breakEven: { kind: 'none' },
    };
  }

  const safeGifts = Math.max(0, Math.trunc(giftsCents));
  const safeBps = Math.max(0, Math.trunc(feeRateBasisPoints));
  const feeCents = Math.floor((safeGifts * safeBps + 5000) / 10000);
  const otherCoupleCents = feePayer === 'couple' ? feeCents + safePlan : safePlan;
  const guestsFeeCents = feePayer === 'guests' ? feeCents : 0;

  if (koreCents === null) {
    return {
      otherCoupleCents,
      feeCents,
      guestsFeeCents,
      verdict: null,
      breakEven: { kind: 'none' },
    };
  }

  const diffCents = otherCoupleCents - koreCents;
  let verdict: ComparatorVerdict;
  if (Math.abs(diffCents) < TIE_THRESHOLD_CENTS) {
    verdict = { kind: 'tie', diffCents };
  } else if (diffCents > 0) {
    verdict = { kind: 'kore_cheaper', savingsCents: diffCents };
  } else {
    verdict = { kind: 'other_cheaper', savingsCents: -diffCents, guestsFeeCents };
  }

  let breakEven: BreakEvenResult = { kind: 'none' };
  if (safePlan >= koreCents) {
    // Decisão 390 (Pena I3, nota 3): no empate, não mostrar frases com "sempre".
    if (verdict.kind !== 'tie') {
      breakEven = { kind: 'kore_always_cheaper' };
    }
  } else if (feePayer === 'couple') {
    if (safeBps === 0) {
      if (verdict.kind !== 'tie') {
        breakEven =
          safePlan === 0
            ? { kind: 'other_always_cheaper_zero_no_plan' }
            : { kind: 'other_always_cheaper_zero_with_plan' };
      }
    } else {
      const amountCents = Math.floor(
        ((koreCents - safePlan) * 10000 + Math.floor(safeBps / 2)) / safeBps,
      );
      breakEven = { kind: 'amount', cents: amountCents };
    }
  }

  return {
    otherCoupleCents,
    feeCents,
    guestsFeeCents,
    verdict,
    breakEven,
  };
}

/**
 * Converte valor monetário digitado em pt-BR (ex.: `"20000"`, `"20.000"`, `"20.000,50"`, `"R$ 5.000"`)
 * em centavos inteiros. Devolve `null` para vazio ou texto inválido/negativo.
 */
export function parseMoneyToCents({ raw }: { raw: string }): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('-')) return null;

  let normalized = cleaned;
  if (cleaned.includes(',')) {
    // Formato pt-BR: ponto de milhar e vírgula decimal ("20.000,50").
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // Pontos usados só como separador de milhar ("20.000", "1.000.000").
    normalized = cleaned.replace(/\./g, '');
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [wholePart = '0', fracPart = ''] = normalized.split('.');
  const cents = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 0) return null;
  return cents;
}

/**
 * Converte taxa percentual digitada (ex.: `"4"`, `"3,89"`, `"4.5"`, `"0"`, `"4%"`) em pontos-base
 * inteiros (`1% = 100`). Aceita de `0%` a `100%`; vazio ou fora do intervalo devolve `null`.
 */
export function parsePercentToBasisPoints({ raw }: { raw: string }): number | null {
  const cleaned = raw.replace(/%/g, '').replace(/\s+/g, '').trim().replace(',', '.');
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const bps = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) return null;
  return bps;
}

/** Data de hoje em `AAAA-MM-DD` no fuso padrão do Kore (`America/Sao_Paulo`, sugestão 2 do Crivo). */
export function localTodayIso({ now = new Date() }: { now?: Date } = {}): string {
  return dayAndTimeIn({ at: now.toISOString(), timezone: DEFAULT_TIMEZONE }).day;
}
