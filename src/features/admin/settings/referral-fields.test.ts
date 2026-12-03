import { describe, expect, it } from 'vitest';
import { bareReferralValue, formatReferralValue, parseReferralValue } from './referral-fields';

const days = (count: number) => `${count} dias`;

describe('campos da Indicação (RN10; decisões 78 e 425)', () => {
  it.each([
    ['defaultRatePercent', '0', 0],
    ['defaultRatePercent', ' 100% ', 100],
    ['referralDiscountPercent', '10 %', 10],
    ['commissionHoldDays', '90 dias', 90],
    ['commissionHoldDays', '1 dia', 1],
    ['commissionHoldDays', '0', 0],
    ['payoutMinCents', 'R$ 50', 5000],
    ['payoutMinCents', 'R$ 1.000,5', 100050],
    ['payoutMinCents', '1', 100],
    ['payoutMinCents', '21474836,47', 2147483647],
  ] as const)('%s: "%s" vale %i', (field, text, value) => {
    expect(parseReferralValue({ field, text })).toEqual({ value });
  });

  it.each([
    ['defaultRatePercent', '120', 'percent'],
    ['defaultRatePercent', '20,5', 'percent'],
    ['referralDiscountPercent', '-1', 'percent'],
    ['referralDiscountPercent', '', 'percent'],
    ['commissionHoldDays', '91', 'days'],
    ['commissionHoldDays', 'dias', 'days'],
    ['payoutMinCents', '0,99', 'payoutMin'],
    ['payoutMinCents', '1,234', 'payoutMin'],
    ['payoutMinCents', '1.5', 'payoutMin'],
    ['payoutMinCents', '21474836,48', 'payoutMax'],
  ] as const)('%s: "%s" é erro de %s', (field, text, error) => {
    expect(parseReferralValue({ field, text })).toEqual({ error });
  });

  it('a unidade vai no valor e sai no foco; os centavos, só quando há', () => {
    const format = (value: number) => formatReferralValue({ field: 'payoutMinCents', value, days });
    expect(format(5000)).toBe('R$ 50');
    expect(format(5040)).toBe('R$ 50,40');
    expect(formatReferralValue({ field: 'commissionHoldDays', value: 30, days })).toBe('30 dias');
    expect(bareReferralValue({ field: 'payoutMinCents', value: 5005 })).toBe('50,05');
    expect(bareReferralValue({ field: 'payoutMinCents', value: 5000 })).toBe('50');
    expect(bareReferralValue({ field: 'defaultRatePercent', value: 20 })).toBe('20');
  });
});
