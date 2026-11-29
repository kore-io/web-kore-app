import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  calculatePublicationQuote,
  capStartsAtMonths,
  compareOptions,
  evaluateCalculatorDates,
  localTodayIso,
  monthsCovered,
  parseIsoDate,
  parseMoneyToCents,
  parsePercentToBasisPoints,
  referralActivationCents,
  TIE_THRESHOLD_CENTS,
} from './calculator';
import { DEFAULT_PUBLIC_PRICING } from './public-pricing';

describe('motor da calculadora e do comparador (RN01, RN02, RN03 e decisão 376(5))', () => {
  it('calcula meses cobertos (RN02) incluindo fim de mês e ano bissexto', () => {
    expect(monthsCovered({ startDate: '2026-08-10', endDate: '2027-02-14' })).toBe(7);
    expect(monthsCovered({ startDate: '2027-01-31', endDate: '2027-02-28' })).toBe(1);
    expect(monthsCovered({ startDate: '2027-01-31', endDate: '2027-03-01' })).toBe(2);
    expect(monthsCovered({ startDate: '2027-02-14', endDate: '2027-05-14' })).toBe(3);
    expect(monthsCovered({ startDate: '2028-02-29', endDate: '2029-02-28' })).toBe(12);
    expect(monthsCovered({ startDate: '2027-11-30', endDate: '2028-02-28' })).toBe(3);
    expect(monthsCovered({ startDate: '2026-09-26', endDate: '2027-09-26' })).toBe(12);
    expect(monthsCovered({ startDate: '2026-09-26', endDate: '2026-09-26' })).toBeNull();
    expect(monthsCovered({ startDate: '2026-09-26', endDate: '2026-09-25' })).toBeNull();
    expect(addMonths({ iso: '2027-01-31', months: 1 })).toBe('2027-02-28');
    expect(addDays({ iso: '2028-02-28', days: 1 })).toBe('2028-02-29');
    expect(parseIsoDate({ iso: '2026-02-30' })).toBeNull();
  });

  it('reproduz toda a tabela da RN01 e mantém invariantes de soma para 1 a 24 meses', () => {
    expect(capStartsAtMonths({ pricing: DEFAULT_PUBLIC_PRICING })).toBe(11);
    expect(referralActivationCents({ pricing: DEFAULT_PUBLIC_PRICING })).toBe(13410);

    const cases: Array<{
      months: number;
      hasReferral: boolean;
      card: number;
      pix: number;
      capped: boolean;
    }> = [
      { months: 1, hasReferral: false, card: 17800, pix: 17266, capped: false },
      { months: 6, hasReferral: false, card: 32300, pix: 31331, capped: false },
      { months: 7, hasReferral: false, card: 35200, pix: 34144, capped: false },
      { months: 7, hasReferral: true, card: 33710, pix: 32699, capped: false },
      { months: 9, hasReferral: false, card: 41000, pix: 39770, capped: false },
      { months: 11, hasReferral: false, card: 44900, pix: 43553, capped: true },
      { months: 12, hasReferral: false, card: 44900, pix: 43553, capped: true },
      { months: 12, hasReferral: true, card: 43410, pix: 42108, capped: true },
    ];

    for (const item of cases) {
      const quote = calculatePublicationQuote({
        months: item.months,
        hasReferral: item.hasReferral,
        pricing: DEFAULT_PUBLIC_PRICING,
      });
      expect(quote.cardTotalCents).toBe(item.card);
      expect(quote.pixTotalCents).toBe(item.pix);
      expect(quote.capped).toBe(item.capped);
    }

    // Propriedade (RN01): total = tabela − teto − indicação, e Pix = cartão − desconto Pix.
    for (let months = 1; months <= 24; months += 1) {
      for (const hasReferral of [false, true]) {
        const quote = calculatePublicationQuote({
          months,
          hasReferral,
          pricing: DEFAULT_PUBLIC_PRICING,
        });
        expect(quote.tableCents).toBe(quote.activationCents + quote.monthlyTotalCents);
        expect(quote.cardTotalCents).toBe(
          quote.tableCents - quote.capDiscountCents - quote.referralDiscountCents,
        );
        expect(quote.pixTotalCents).toBe(quote.cardTotalCents - quote.pixDiscountCents);
      }
    }
  });

  it('valida limites de data (RN03), data do casamento há mais de 12 meses (378) e sem casamento (376(5c))', () => {
    const today = '2026-09-26';

    // Sem datas: exemplo padrão de 12 meses.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '',
        endDate: '',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({ status: 'default', months: 12, endDateMin: null, endDateMax: null });

    // Caso do exemplo da Navegação: hoje 26/09/2026, casamento 14/11/2026, saída 26/09/2027 → 12 meses.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '2026-11-14',
        endDate: '2027-09-26',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({
      status: 'valid',
      months: 12,
      endDateMin: '2026-11-15',
      endDateMax: '2027-11-14',
    });

    // Data de saída igual ao casamento → fora do limite.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '2026-11-14',
        endDate: '2026-11-14',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({
      status: 'end_out_of_range',
      endDateMin: '2026-11-15',
      endDateMax: '2027-11-14',
    });

    // Data de saída depois de casamento + 12 meses → fora do limite.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '2026-11-14',
        endDate: '2027-11-15',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({
      status: 'end_out_of_range',
      endDateMin: '2026-11-15',
      endDateMax: '2027-11-14',
    });

    // Casamento já passou há menos de 12 meses: mínimo vira amanhã.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '2026-05-10',
        endDate: '2026-09-26',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({
      status: 'end_out_of_range',
      endDateMin: '2026-09-27',
      endDateMax: '2027-05-10',
    });

    // Casamento há mais de 12 meses (Pena nota 6, decisão 378).
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '2025-09-26',
        endDate: '',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({
      status: 'event_too_old',
      endDateMin: '2026-09-27',
      endDateMax: '2026-09-26',
    });

    // Sem data do casamento e saída hoje ou no passado (decisão 376(5c)): "—", sem erro.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '',
        endDate: '2026-09-26',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({ status: 'end_not_future' });
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '',
        endDate: '2026-01-01',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({ status: 'end_not_future' });

    // Sem data do casamento e saída futura: calcula livremente sem travar limite de 12 meses.
    expect(
      evaluateCalculatorDates({
        today,
        eventDate: '',
        endDate: '2028-09-26',
        pricing: DEFAULT_PUBLIC_PRICING,
      }),
    ).toEqual({ status: 'valid', months: 24, endDateMin: null, endDateMax: null });
  });

  it('calcula todos os vereditos do comparador e o ponto de equilíbrio (Navegação; 376(5b))', () => {
    // Antes de preencher: "—" e pedido de preenchimento.
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: null,
        feeRateBasisPoints: null,
        feePayer: 'couple',
        paidPlanCents: 0,
      }),
    ).toEqual({
      otherCoupleCents: null,
      feeCents: null,
      guestsFeeCents: 0,
      verdict: { kind: 'incomplete' },
      breakEven: { kind: 'none' },
    });

    // Kore mais barato (R$ 20.000 a 4% = R$ 800 vs R$ 449 → economia R$ 351; equilíbrio R$ 11.225).
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 2000000,
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 0,
      }),
    ).toEqual({
      otherCoupleCents: 80000,
      feeCents: 80000,
      guestsFeeCents: 0,
      verdict: { kind: 'kore_cheaper', savingsCents: 35100 },
      breakEven: { kind: 'amount', cents: 1122500 },
    });

    // Outra opção mais barata (R$ 5.000 a 4% = R$ 200 vs R$ 449 → R$ 249 mais barata).
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 500000,
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 0,
      }),
    ).toEqual({
      otherCoupleCents: 20000,
      feeCents: 20000,
      guestsFeeCents: 0,
      verdict: { kind: 'other_cheaper', savingsCents: 24900, guestsFeeCents: 0 },
      breakEven: { kind: 'amount', cents: 1122500 },
    });

    // Empate na margem (< R$ 10,00 = 1000 centavos, decisão 376(5b)); exatamente R$ 10,00 não empata.
    expect(TIE_THRESHOLD_CENTS).toBe(1000);
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 1147400, // 4% = 45896 → diff = +996 (< 1000)
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).verdict,
    ).toEqual({ kind: 'tie', diffCents: 996 });

    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 1147500, // 4% = 45900 → diff = +1000 (não é empate)
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).verdict,
    ).toEqual({ kind: 'kore_cheaper', savingsCents: 1000 });

    // Taxa paga pelos convidados: custo do casal = 0, convidados pagam R$ 800.
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 2000000,
        feeRateBasisPoints: 400,
        feePayer: 'guests',
        paidPlanCents: 0,
      }),
    ).toEqual({
      otherCoupleCents: 0,
      feeCents: 80000,
      guestsFeeCents: 80000,
      verdict: { kind: 'other_cheaper', savingsCents: 44900, guestsFeeCents: 80000 },
      breakEven: { kind: 'none' },
    });

    // Sem equilíbrio: taxa 0% sem plano pago.
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 2000000,
        feeRateBasisPoints: 0,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).breakEven,
    ).toEqual({ kind: 'other_always_cheaper_zero_no_plan' });

    // Sem equilíbrio: plano pago maior que o Kore → Kore sempre mais barato.
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 0,
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 50000,
      }).breakEven,
    ).toEqual({ kind: 'kore_always_cheaper' });

    // Decisão 390 (Pena I3, nota 3): no empate, não mostrar frases com "sempre".
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 0,
        feeRateBasisPoints: 0,
        feePayer: 'couple',
        paidPlanCents: 44900,
      }),
    ).toEqual({
      otherCoupleCents: 44900,
      feeCents: 0,
      guestsFeeCents: 0,
      verdict: { kind: 'tie', diffCents: 0 },
      breakEven: { kind: 'none' },
    });

    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 2000000,
        feeRateBasisPoints: 0,
        feePayer: 'couple',
        paidPlanCents: 44500,
      }).breakEven,
    ).toEqual({ kind: 'none' });

    // Ponto de equilíbrio com plano pago (R$ 20.000,50 a 3,89% + plano R$ 100 → equilíbrio R$ 8.971,72).
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 2000050,
        feeRateBasisPoints: 389,
        feePayer: 'couple',
        paidPlanCents: 10000,
      }),
    ).toEqual({
      otherCoupleCents: 87802,
      feeCents: 77802,
      guestsFeeCents: 0,
      verdict: { kind: 'kore_cheaper', savingsCents: 42902 },
      breakEven: { kind: 'amount', cents: 897172 },
    });

    // Arredondamento meio para cima da taxa (150 * 300 / 10000 = 4,50 → 5; 149 * 300 / 10000 = 4,47 → 4).
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 150,
        feeRateBasisPoints: 300,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).feeCents,
    ).toBe(5);
    expect(
      compareOptions({
        koreCents: 44900,
        giftsCents: 149,
        feeRateBasisPoints: 300,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).feeCents,
    ).toBe(4);

    // Sem cotação do Kore (data fora do limite): veredito some.
    expect(
      compareOptions({
        koreCents: null,
        giftsCents: 2000000,
        feeRateBasisPoints: 400,
        feePayer: 'couple',
        paidPlanCents: 0,
      }).verdict,
    ).toBeNull();
  });

  it('usa o fuso de São Paulo em localTodayIso independentemente do fuso do aparelho', () => {
    // 01h30 UTC de 27/09/2026 ainda é 22h30 de 26/09/2026 em America/Sao_Paulo.
    expect(localTodayIso({ now: new Date('2026-09-27T01:30:00Z') })).toBe('2026-09-26');
    expect(localTodayIso({ now: new Date('2026-09-27T03:00:00Z') })).toBe('2026-09-27');
  });

  it('converte entradas monetárias e percentuais em pt-BR sem ponto flutuante', () => {
    expect(parseMoneyToCents({ raw: '' })).toBeNull();
    expect(parseMoneyToCents({ raw: '0' })).toBe(0);
    expect(parseMoneyToCents({ raw: '20000' })).toBe(2000000);
    expect(parseMoneyToCents({ raw: '20.000' })).toBe(2000000);
    expect(parseMoneyToCents({ raw: 'R$ 20.000,50' })).toBe(2000050);
    expect(parseMoneyToCents({ raw: '-50' })).toBeNull();
    expect(parseMoneyToCents({ raw: 'abc' })).toBeNull();

    expect(parsePercentToBasisPoints({ raw: '' })).toBeNull();
    expect(parsePercentToBasisPoints({ raw: '0' })).toBe(0);
    expect(parsePercentToBasisPoints({ raw: '4' })).toBe(400);
    expect(parsePercentToBasisPoints({ raw: '3,89%' })).toBe(389);
    expect(parsePercentToBasisPoints({ raw: '4.5' })).toBe(450);
    expect(parsePercentToBasisPoints({ raw: '101' })).toBeNull();
    expect(parsePercentToBasisPoints({ raw: '-1' })).toBeNull();
  });
});
