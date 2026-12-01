import { describe, expect, it } from 'vitest';
import { isFiltering, listParams, readView, writeView } from './weddings-params';

const ID = '11111111-1111-4111-8111-111111111111';

describe('os filtros de Casamentos no endereço', () => {
  it.each([['status=draft'], ['rsvp=from_50'], ['eventDate=2026-11-14'], [`referrerId=${ID}`]])(
    '%s é filtro ligado',
    (search) => {
      expect(isFiltering(readView(new URLSearchParams(search)))).toBe(true);
    },
  );

  it('só a página não é filtro', () => {
    expect(isFiltering(readView(new URLSearchParams('page=3')))).toBe(false);
  });

  it('o indicador vai ao endereço e à API', () => {
    const view = readView(new URLSearchParams(`referrerId=${ID}&page=2`));
    expect(writeView(view).toString()).toBe(`referrerId=${ID}&page=2`);
    expect(listParams(view)).toEqual({ page: 2, referrerId: ID });
  });
});
