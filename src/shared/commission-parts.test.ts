import { describe, expect, it } from 'vitest';
import { commissionParts, twelveParts } from '../../tests/commission-parts';
import { hasLatePart, partsBadge, partsLines, splitParts } from './commission-parts';

/* As partes de uma comissão (decisões 524 e 526; textos da Pena, itens 1 e 2). */

const keys = (status: string, parts = twelveParts()) =>
  partsLines({ status, parts }).map((line) => line.key);

describe('as partes de uma comissão', () => {
  it('sem as partes da API, no ajuste ou com uma só, a linha não muda', () => {
    expect(splitParts(undefined)).toBeNull();
    expect(splitParts(null)).toBeNull();
    expect(splitParts(commissionParts())).toBeNull();
    expect(splitParts(commissionParts({ total: 2 }))?.total).toBe(2);
    expect(hasLatePart(undefined)).toBe(false);
    expect(hasLatePart(commissionParts({ late: true }))).toBe(true);
  });

  it('"Liberando em partes" quando uma já está disponível, em repasse ou paga (526(1))', () => {
    const none = { received: 1, availableCents: 0 };
    const badge = (overrides: object, status = 'pending') =>
      partsBadge({ status, parts: twelveParts({ ...none, ...overrides }) });
    expect(badge({})).toBeNull();
    expect(badge({ availableCents: 1 })).toBe('releasing');
    expect(badge({ inPayoutCents: 1 })).toBe('releasing');
    expect(badge({ paidCents: 1 })).toBe('releasing');
    expect(badge({ paidCents: 1 }, 'available')).toBeNull();
    expect(badge({ paidCents: 1 }, 'held')).toBeNull();
    expect(badge({ paidCents: 1 }, 'paid')).toBe('paid');
  });

  it('o Disponível primeiro, e nenhuma linha com valor zero', () => {
    expect(keys('pending', twelveParts({ inPayoutCents: 1, paidCents: 1 }))).toEqual([
      'available',
      'inPayout',
      'paid',
      'pending',
      'next',
      'progress',
    ]);
    expect(keys('pending', twelveParts({ received: 0, availableCents: 0 }))).toEqual([
      'pending',
      'next',
      'progressNone',
    ]);
    expect(
      keys('available', twelveParts({ received: 12, pendingCents: 0, nextReleaseAt: null })),
    ).toEqual(['available', 'progressAll']);
    expect(keys('paid')).toEqual(['allPaid']);
  });

  it('atrasada: no lugar da próxima parte ou acima dela, se houver outra data', () => {
    expect(keys('pending', twelveParts({ late: true }))).toEqual([
      'available',
      'pending',
      'late',
      'next',
      'progress',
    ]);
    expect(keys('pending', twelveParts({ late: true, nextReleaseAt: null }))).toEqual([
      'available',
      'pending',
      'late',
      'progress',
    ]);
  });

  it.each(['held', 'blocked', 'reversed'])(
    '%s: só o que já saiu, sem prometer o resto',
    (status) => {
      expect(keys(status, twelveParts({ late: true }))).toEqual([]);
      expect(keys(status, twelveParts({ inPayoutCents: 561, paidCents: 561 }))).toEqual([
        'inPayout',
        'paid',
      ]);
    },
  );
});
