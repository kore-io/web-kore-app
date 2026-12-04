import { describe, expect, it } from 'vitest';
import {
  currentMonth,
  monthName,
  monthOptions,
  monthPeriod,
  readPaymentsView,
  writePaymentsView,
} from './payments-params';

const NOW = new Date('2026-10-01T02:30:00Z');

describe('o mês e os filtros da Cobrança no endereço (decisão 419(3))', () => {
  it('o mês corrente é o de Brasília, não o de UTC', () => {
    expect(currentMonth(NOW)).toBe('2026-09');
    expect(currentMonth(new Date('2026-10-01T03:00:00Z'))).toBe('2026-10');
  });

  it('oferece o mês corrente e os 24 anteriores', () => {
    const options = monthOptions(NOW);
    expect(options).toHaveLength(25);
    expect(options[0]).toBe('2026-09');
    expect(options[9]).toBe('2025-12');
    expect(options.at(-1)).toBe('2024-09');
    expect(monthName('2025-12')).toBe('dezembro de 2025');
  });

  it('o mês inteiro em Brasília, também em dezembro e fevereiro', () => {
    expect(monthPeriod('2026-09')).toEqual({
      from: '2026-09-01T03:00:00.000Z',
      to: '2026-10-01T02:59:59.999Z',
    });
    expect(monthPeriod('2025-12').to).toBe('2026-01-01T02:59:59.999Z');
    expect(monthPeriod('2028-02').to).toBe('2028-03-01T02:59:59.999Z');
  });

  it('lê o que é válido e ignora o resto', () => {
    const view = readPaymentsView({
      search: new URLSearchParams('month=2026-08&status=disputed&kind=extension&method=pix&page=3'),
      now: NOW,
    });
    expect(view).toEqual({
      month: '2026-08',
      status: 'disputed',
      kind: 'extension',
      method: 'pix',
      page: 3,
    });
    expect(writePaymentsView({ view, now: NOW }).toString()).toBe(
      'month=2026-08&status=disputed&kind=extension&method=pix&page=3',
    );
    for (const query of ['month=2027-01', 'month=2020-01', 'status=x&kind=y&method=z&page=0']) {
      expect(readPaymentsView({ search: new URLSearchParams(query), now: NOW })).toEqual({
        month: '2026-09',
        page: 1,
      });
    }
    expect(writePaymentsView({ view: { month: '2026-09', page: 1 }, now: NOW }).toString()).toBe(
      '',
    );
  });
});
