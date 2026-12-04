import type { ReferralSettingsBody } from '../../../shared/api/generated/model';
import { formatRulePrice } from '../../../shared/money';

/*
 * Os quatro campos da Indicação (Backoffice - cobrança RN10; decisões 78 e 425(3) e (4)): a
 * unidade vai no valor ("20%", "30 dias", "R$ 50"), e o campo em foco aceita só o número, com
 * ou sem ela. Os limites são só de formato.
 */

export const REFERRAL_FIELDS = [
  'defaultRatePercent',
  'referralDiscountPercent',
  'commissionHoldDays',
  'payoutMinCents',
] as const;

export type ReferralField = (typeof REFERRAL_FIELDS)[number];

export type ReferralFieldError = 'percent' | 'days' | 'payoutMin' | 'payoutMax';

const PAYOUT_MIN_CENTS = 100;
/** O limite da coluna (int4; decisão 269). */
const PAYOUT_MAX_CENTS = 2_147_483_647;
const PERCENT_MAX = 100;
const HOLD_DAYS_MAX = 90;

/** O valor com a unidade, como aparece fora do foco; os dias vêm do catálogo. */
export function formatReferralValue({
  field,
  value,
  days,
}: {
  field: ReferralField;
  value: number;
  days: (count: number) => string;
}): string {
  if (field === 'payoutMinCents') return formatRulePrice({ cents: value });
  if (field === 'commissionHoldDays') return days(value);
  return `${value}%`;
}

/** Só o número, para editar: "20", "30", "50" ou "50,40". */
export function bareReferralValue({ field, value }: { field: ReferralField; value: number }) {
  if (field !== 'payoutMinCents') return String(value);
  const cents = value % 100;
  const reais = String((value - cents) / 100);
  return cents === 0 ? reais : `${reais},${String(cents).padStart(2, '0')}`;
}

function parseWhole({ text, unit, max }: { text: string; unit: RegExp; max: number }) {
  const digits = text.replace(unit, '').trim();
  if (!/^\d+$/.test(digits)) return null;
  const value = Number(digits);
  return value <= max ? value : null;
}

/** O que o texto do campo quer dizer: o valor da API ou o erro. */
export function parseReferralValue({
  field,
  text,
}: {
  field: ReferralField;
  text: string;
}): { value: number } | { error: ReferralFieldError } {
  if (field === 'payoutMinCents') {
    const bare = text.replace(/R\$|\s/g, '');
    const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(bare);
    if (!match) return { error: 'payoutMin' };
    const [, reais = '', cents = ''] = match;
    const value = Number(reais.replaceAll('.', '')) * 100 + Number(cents.padEnd(2, '0'));
    if (value < PAYOUT_MIN_CENTS) return { error: 'payoutMin' };
    return value <= PAYOUT_MAX_CENTS ? { value } : { error: 'payoutMax' };
  }
  if (field === 'commissionHoldDays') {
    const value = parseWhole({ text: text.trim(), unit: /\s*dias?$/i, max: HOLD_DAYS_MAX });
    return value === null ? { error: 'days' } : { value };
  }
  const value = parseWhole({ text: text.trim(), unit: /\s*%$/, max: PERCENT_MAX });
  return value === null ? { error: 'percent' } : { value };
}

/** O erro de um campo recusado pela API (`422`): o texto do próprio campo. */
export function rangeError({
  field,
  value,
}: {
  field: ReferralField;
  value: number;
}): ReferralFieldError {
  if (field === 'payoutMinCents') return value > PAYOUT_MAX_CENTS ? 'payoutMax' : 'payoutMin';
  return field === 'commissionHoldDays' ? 'days' : 'percent';
}

export function changedFields({
  current,
  next,
}: {
  current: ReferralSettingsBody;
  next: ReferralSettingsBody;
}): ReferralField[] {
  return REFERRAL_FIELDS.filter((field) => current[field] !== next[field]);
}
