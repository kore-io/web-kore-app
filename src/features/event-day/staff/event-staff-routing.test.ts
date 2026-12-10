import { describe, expect, it } from 'vitest';
import type { MeEventStaffAccessResponse } from '../../../shared/api/generated/model';
import {
  coupleSentenceName,
  eventStaffTopbarSwitchAction,
  partitionEventStaffAccesses,
  relativeEventDayLabel,
} from './event-staff-routing';

const makeAccess = (
  weddingId: string,
  state: MeEventStaffAccessResponse['state'],
): MeEventStaffAccessResponse => ({
  weddingId,
  state,
  windowStart: '2026-11-13T03:00:00Z',
  windowEnd: '2026-11-15T15:00:00Z',
  wedding: {
    names: 'Ana & Marcos',
    eventDate: '2026-11-14',
    timezone: 'America/Sao_Paulo',
    city: 'Campinas',
    state: 'SP',
  },
});

describe('event-staff-routing (W3; EE RN05, RN12; Meus casamentos RN15; decisões 410(2) e 460 #9)', () => {
  it('particiona acessos por estado preservando a ordem da API', () => {
    const result = partitionEventStaffAccesses({
      accesses: [
        makeAccess('w1', 'open'),
        makeAccess('w2', 'upcoming'),
        makeAccess('w3', 'suspended'),
        makeAccess('w4', 'open'),
      ],
    });
    expect(result.open.map((a) => a.weddingId)).toEqual(['w1', 'w4']);
    expect(result.upcoming.map((a) => a.weddingId)).toEqual(['w2']);
    expect(result.suspended.map((a) => a.weddingId)).toEqual(['w3']);
  });

  it('troca & por e no nome do casal em frase', () => {
    expect(coupleSentenceName({ names: 'Ana & Marcos' })).toBe('Ana e Marcos');
  });

  it('calcula Amanhã / Hoje / Ontem na janela do fuso do casamento (São Paulo e Manaus)', () => {
    // Casamento 14/11/2026 em America/Sao_Paulo (UTC-3): 13/11 00h = 03:00Z .. 15/11 12h = 15:00Z.
    const spWindow = { start: '2026-11-13T03:00:00Z', end: '2026-11-15T15:00:00Z' };
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-13T03:00:00Z') })).toBe(
      'tomorrow',
    );
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-14T02:59:59Z') })).toBe(
      'tomorrow',
    );
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-14T03:00:00Z') })).toBe(
      'today',
    );
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-15T02:59:59Z') })).toBe(
      'today',
    );
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-15T03:00:00Z') })).toBe(
      'yesterday',
    );
    expect(relativeEventDayLabel({ window: spWindow, now: new Date('2026-11-15T14:59:59Z') })).toBe(
      'yesterday',
    );

    // Casamento 14/11/2026 em America/Manaus (UTC-4): 13/11 00h = 04:00Z .. 15/11 12h = 16:00Z.
    const manausWindow = { start: '2026-11-13T04:00:00Z', end: '2026-11-15T16:00:00Z' };
    expect(
      relativeEventDayLabel({ window: manausWindow, now: new Date('2026-11-14T03:30:00Z') }),
    ).toBe('tomorrow');
    expect(
      relativeEventDayLabel({ window: manausWindow, now: new Date('2026-11-14T04:00:00Z') }),
    ).toBe('today');
  });

  it('decide a ação de volta da Topbar da equipe (Pena 2026-12-10 #9)', () => {
    expect(eventStaffTopbarSwitchAction({ profileCount: 1, openCount: 1 })).toBe('switch_profile');
    expect(eventStaffTopbarSwitchAction({ profileCount: 2, openCount: 3 })).toBe('switch_profile');
    expect(eventStaffTopbarSwitchAction({ profileCount: 0, openCount: 2 })).toBe('switch_wedding');
    expect(eventStaffTopbarSwitchAction({ profileCount: 0, openCount: 1 })).toBeNull();
  });
});
