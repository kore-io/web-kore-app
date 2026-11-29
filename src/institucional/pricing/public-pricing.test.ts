import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PUBLIC_PRICING,
  fetchPublicPricing,
  isValidPublicPricing,
  pricingTextValues,
  twelveMonthsExample,
  type PublicPricing,
} from './public-pricing';

describe('preço público do Site Institucional (RN01, RN07 e decisão 377)', () => {
  it('busca GET /v1/pricing sem credenciais (credentials: omit)', async () => {
    const serverPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      activationCents: 15900,
      referralCommissionPercent: 20,
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(serverPricing), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await fetchPublicPricing({
      apiUrl: 'https://api-homolog.kore.com.br/',
      fetchImpl: fetchMock,
    });

    expect(result).toEqual(serverPricing);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://api-homolog.kore.com.br/v1/pricing');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
  });

  it('devolve null sem quebrar quando apiUrl falta, a rede falha ou o payload é inválido', async () => {
    expect(await fetchPublicPricing({ apiUrl: '' })).toBeNull();

    const failStatus = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('erro', { status: 500 }));
    expect(
      await fetchPublicPricing({ apiUrl: 'http://localhost:3000', fetchImpl: failStatus }),
    ).toBeNull();

    const networkError = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('offline'));
    expect(
      await fetchPublicPricing({ apiUrl: 'http://localhost:3000', fetchImpl: networkError }),
    ).toBeNull();

    const badPayload = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ activationCents: -10 }), { status: 200 }));
    expect(
      await fetchPublicPricing({ apiUrl: 'http://localhost:3000', fetchImpl: badPayload }),
    ).toBeNull();
  });

  it('valida forma do payload incluindo referralCommissionPercent opcional e zero', () => {
    expect(isValidPublicPricing(DEFAULT_PUBLIC_PRICING)).toBe(true);
    expect(isValidPublicPricing({ ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 0 })).toBe(
      true,
    );
    expect(isValidPublicPricing({ ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: 20 })).toBe(
      true,
    );
    expect(isValidPublicPricing({ ...DEFAULT_PUBLIC_PRICING, referralCommissionPercent: -5 })).toBe(
      false,
    );
    expect(isValidPublicPricing({ ...DEFAULT_PUBLIC_PRICING, monthlyCents: 0 })).toBe(false);
    expect(isValidPublicPricing(null)).toBe(false);
  });

  it('calcula o exemplo de 12 meses com teto (2026-11) e sem teto', () => {
    const defaultExample = twelveMonthsExample({ pricing: DEFAULT_PUBLIC_PRICING });
    expect(defaultExample).toEqual({
      months: 12,
      tableCents: 49700,
      capped: true,
      totalCents: 44900,
      pixCents: 43553,
    });

    const formatted = pricingTextValues({ pricing: DEFAULT_PUBLIC_PRICING });
    expect(formatted.activation).toBe('R$\u00a0149');
    expect(formatted.monthly).toBe('R$\u00a029');
    expect(formatted.cap).toBe('R$\u00a0449');
    expect(formatted.exampleTable).toBe('R$\u00a0497');
    expect(formatted.exampleTotal).toBe('R$\u00a0449');
    expect(formatted.examplePix).toBe('R$\u00a0435,53');
    expect(formatted.exampleCapped).toBe(true);
    expect(formatted.interestPercent).toBe('3,99%');
    expect(formatted.interestFixed).toBe('R$\u00a00,49');
    expect(formatted.interestFrom).toBe('7');

    const uncappedPricing: PublicPricing = {
      ...DEFAULT_PUBLIC_PRICING,
      capCents: 60000,
    };
    const uncapped = twelveMonthsExample({ pricing: uncappedPricing });
    expect(uncapped).toEqual({
      months: 12,
      tableCents: 49700,
      capped: false,
      totalCents: 49700,
      pixCents: 48209,
    });

    // Sugestão 2 do Crivo no I2: meio centavo exato no desconto do Pix arredonda para cima
    // (50 * 3 / 100 = 1,50 → desconto de 2 centavos; 49 * 3 / 100 = 1,47 → 1 centavo).
    const halfCentUp = twelveMonthsExample({
      pricing: { ...DEFAULT_PUBLIC_PRICING, capCents: 50, pixDiscountPercent: 3 },
    });
    expect(halfCentUp.pixCents).toBe(48);

    const belowHalfCent = twelveMonthsExample({
      pricing: { ...DEFAULT_PUBLIC_PRICING, capCents: 49, pixDiscountPercent: 3 },
    });
    expect(belowHalfCent.pixCents).toBe(48);
  });
});
