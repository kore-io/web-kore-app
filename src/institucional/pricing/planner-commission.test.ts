import { describe, expect, it } from 'vitest';
import {
  calculatePlannerCommissionExample,
  commissionForBaseCents,
  referralDiscountCents,
} from './planner-commission';
import { DEFAULT_PUBLIC_PRICING } from './public-pricing';

describe('comissão de Para cerimonialistas (Comissões RN01; Preço RN08; decisões 371 e 373)', () => {
  it('calcula o exemplo de 20% igual à RN08 (R$ 86,82 + R$ 17,40 = R$ 104,22)', () => {
    const example = calculatePlannerCommissionExample({
      pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 20 },
    });

    expect(example).toEqual({
      ratePercent: 20,
      siteBaseCents: 43410,
      siteCommissionCents: 8682,
      extensionBaseCents: 8700,
      extensionCommissionCents: 1740,
      totalCommissionCents: 10422,
    });
  });

  it('recalcula com outro percentual e arredonda meio centavo para cima (15%)', () => {
    // 43410 * 15 / 100 = 6511,50 → arredonda para cima: 6512 (R$ 65,12).
    const example = calculatePlannerCommissionExample({
      pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 15 },
    });

    expect(example).toEqual({
      ratePercent: 15,
      siteBaseCents: 43410,
      siteCommissionCents: 6512,
      extensionBaseCents: 8700,
      extensionCommissionCents: 1305,
      totalCommissionCents: 7817,
    });

    // Meio centavo exato vs abaixo de meio centavo em commissionForBaseCents.
    expect(commissionForBaseCents({ baseCents: 150, ratePercent: 3 })).toBe(5);
    expect(commissionForBaseCents({ baseCents: 149, ratePercent: 3 })).toBe(4);
  });

  it('devolve null quando referralCommissionPercent falta, é 0 ou inválido (373(3))', () => {
    expect(calculatePlannerCommissionExample({ pricing: DEFAULT_PUBLIC_PRICING })).toBeNull();
    expect(
      calculatePlannerCommissionExample({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 0 },
      }),
    ).toBeNull();
    expect(
      calculatePlannerCommissionExample({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: -10 },
      }),
    ).toBeNull();
    expect(
      calculatePlannerCommissionExample({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: Number.NaN },
      }),
    ).toBeNull();
    // Sugestão 1 do Crivo no I4: acima de 100% recusa e cai na versão sem número; 100% vale.
    expect(
      calculatePlannerCommissionExample({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 150 },
      }),
    ).toBeNull();
    expect(
      calculatePlannerCommissionExample({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 100 },
      })?.totalCommissionCents,
    ).toBe(52110);
  });

  it('calcula o desconto de indicação na ativação (10% = R$ 14,90; 0% = 0)', () => {
    expect(referralDiscountCents({ pricing: DEFAULT_PUBLIC_PRICING })).toBe(1490);
    expect(
      referralDiscountCents({
        pricing: { ...DEFAULT_PUBLIC_PRICING, referralDiscountPercent: 0 },
      }),
    ).toBe(0);
    // Meio centavo na ativação: 150 * 3 / 100 = 4,50 → 5.
    expect(
      referralDiscountCents({
        pricing: { ...DEFAULT_PUBLIC_PRICING, activationCents: 150, referralDiscountPercent: 3 },
      }),
    ).toBe(5);
  });
});
