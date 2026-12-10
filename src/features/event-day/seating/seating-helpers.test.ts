import { describe, expect, it } from 'vitest';
import { i18n } from '../../../shared/i18n/i18n';
import type {
  SeatingAttentionResponse,
  SeatingGuestResponse,
  SeatingTableResponse,
} from '../../../shared/api/generated/model';
import {
  countPeopleInTable,
  filterTables,
  formatBatchSeatToast,
  groupUnseatedGuests,
  projectedTableOccupancy,
  validateTableForm,
} from './seating-helpers';

const t = i18n.getFixedT('pt-BR', 'eventDay');

const guest = (overrides: Partial<SeatingGuestResponse> = {}): SeatingGuestResponse => ({
  guestId: 'g1',
  partyId: 'p1',
  partyName: 'Família Moreira',
  name: 'Sandra Moreira',
  rsvpStatus: 'confirmed',
  isPlusOne: false,
  ageGroup: 'adult',
  tableId: null,
  ...overrides,
});

const table = (overrides: Partial<SeatingTableResponse> = {}): SeatingTableResponse => ({
  id: 't1',
  name: 'Mesa 4',
  seats: 8,
  occupied: 6,
  version: 1,
  ...overrides,
});

describe('seating-helpers (MM RN03 a RN08)', () => {
  it('valida nome (1 a 40) e lugares (1 a 50) no formulário da mesa', () => {
    expect(validateTableForm({ name: '   ', seatsText: '8' })).toEqual({
      ok: false,
      errors: { name: 'empty' },
    });
    expect(validateTableForm({ name: 'a'.repeat(41), seatsText: '8' })).toEqual({
      ok: false,
      errors: { name: 'tooLong' },
    });
    expect(validateTableForm({ name: 'Mesa 1', seatsText: '0' })).toEqual({
      ok: false,
      errors: { seats: 'range' },
    });
    expect(validateTableForm({ name: 'Mesa 1', seatsText: '51' })).toEqual({
      ok: false,
      errors: { seats: 'range' },
    });
    expect(validateTableForm({ name: 'Mesa 1', seatsText: '4.5' })).toEqual({
      ok: false,
      errors: { seats: 'range' },
    });
    expect(validateTableForm({ name: '  Padrinhos  ', seatsText: '10' })).toEqual({
      ok: true,
      name: 'Padrinhos',
      seats: 10,
    });
  });

  it('agrupa convidados sem mesa por grupo e busca sem acento por nome, acompanhante ou grupo', () => {
    const guests = [
      guest({
        guestId: 'g1',
        partyId: 'p1',
        partyName: 'Família José',
        name: 'Sandra',
        tableId: null,
      }),
      guest({
        guestId: 'g2',
        partyId: 'p1',
        partyName: 'Família José',
        name: null,
        isPlusOne: true,
        tableId: null,
      }),
      guest({ guestId: 'g3', partyId: 'p2', partyName: 'Amigos', name: 'Bruno', tableId: 't1' }),
    ];
    expect(groupUnseatedGuests({ guests, query: '', t })).toHaveLength(1);
    expect(groupUnseatedGuests({ guests, query: 'jose', t })[0]?.guests).toHaveLength(2);
    expect(groupUnseatedGuests({ guests, query: 'acompanhante', t })[0]?.guests).toHaveLength(1);
    expect(groupUnseatedGuests({ guests, query: 'bruno', t })).toHaveLength(0);
  });

  it('filtra mesas pelo nome da mesa ou por convidado/grupo sentado nela', () => {
    const tables = [table({ id: 't1', name: 'Padrinhos' }), table({ id: 't2', name: 'Mesa 2' })];
    const guestsByTable = new Map<string, SeatingGuestResponse[]>([
      ['t2', [guest({ guestId: 'g1', name: 'Luísa', partyName: 'Família Silva', tableId: 't2' })]],
    ]);
    expect(
      filterTables({ tables, guestsByTable, query: 'padrinho', t }).map((item) => item.id),
    ).toEqual(['t1']);
    expect(
      filterTables({ tables, guestsByTable, query: 'luisa', t }).map((item) => item.id),
    ).toEqual(['t2']);
    expect(
      filterTables({ tables, guestsByTable, query: 'silva', t }).map((item) => item.id),
    ).toEqual(['t2']);
  });

  it('conta pessoas únicas na mesa sem duplicar quem voltou da lixeira (RN07 e RN08)', () => {
    const guests = [
      guest({ guestId: 'g1', tableId: 't1' }),
      guest({ guestId: 'g2', tableId: 't1' }),
    ];
    const attention: SeatingAttentionResponse[] = [
      {
        guestId: 'g2',
        partyId: 'p1',
        partyName: 'Família',
        name: 'Restaurado',
        isPlusOne: false,
        reason: 'restored',
        tableId: 't1',
      },
      {
        guestId: 'g3',
        partyId: 'p2',
        partyName: 'Outro',
        name: 'Recusado',
        isPlusOne: false,
        reason: 'declined',
        tableId: 't1',
      },
    ];
    expect(countPeopleInTable({ tableId: 't1', guests, attention })).toBe(3);
  });

  it('projeta ocupação ignorando bebês e quem já está na mesma mesa (RN06)', () => {
    const target = table({ id: 't1', seats: 8, occupied: 7 });
    expect(
      projectedTableOccupancy({
        table: target,
        movingGuests: [
          { tableId: null, ageGroup: 'baby' },
          { tableId: 't1', ageGroup: 'adult' },
        ],
      }),
    ).toBe(7);
    expect(
      projectedTableOccupancy({
        table: target,
        movingGuests: [
          { tableId: null, ageGroup: 'adult' },
          { tableId: null, ageGroup: 'child' },
        ],
      }),
    ).toBe(9);
  });

  it('formata o Toast do sentar em lote com todos os motivos de skipped (Pena 18 e 20)', () => {
    expect(
      formatBatchSeatToast({
        result: { seated: ['g1', 'g2'], skipped: [] },
        tableName: 'Mesa 4',
        t,
      }),
    ).toBe('2 pessoas foram para a Mesa 4.');

    expect(
      formatBatchSeatToast({
        result: {
          seated: ['g1', 'g2'],
          skipped: [{ guestId: 'g3', reason: 'declined' }],
        },
        tableName: 'Mesa 4',
        t,
      }),
    ).toBe('2 pessoas foram para a Mesa 4. 1 ficou de fora: recusou a presença.');

    expect(
      formatBatchSeatToast({
        result: {
          seated: ['g1', 'g2'],
          skipped: [
            { guestId: 'g3', reason: 'declined' },
            { guestId: 'g4', reason: 'trashed' },
          ],
        },
        tableName: 'Mesa 4',
        t,
      }),
    ).toBe(
      '2 pessoas foram para a Mesa 4. 2 ficaram de fora: 1 recusou a presença e 1 está na lixeira.',
    );

    expect(
      formatBatchSeatToast({
        result: {
          seated: [],
          skipped: [
            { guestId: 'g3', reason: 'declined' },
            { guestId: 'g4', reason: 'declined' },
          ],
        },
        tableName: 'Mesa 4',
        t,
      }),
    ).toBe('Ninguém foi para a Mesa 4. 2 ficaram de fora: recusaram a presença.');

    expect(
      formatBatchSeatToast({
        result: {
          seated: ['g1'],
          skipped: [{ guestId: 'g2', reason: 'not_found' }],
        },
        tableName: 'Mesa 4',
        t,
      }),
    ).toBe('1 pessoa foi para a Mesa 4. 1 ficou de fora: não está mais na lista.');
  });
});
