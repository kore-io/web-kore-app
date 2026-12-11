import { describe, expect, it } from 'vitest';
import { i18n } from '../../../shared/i18n/i18n';
import {
  formatBatchArrivalsToast,
  formatScoreboardHeadline,
  resolveCheckInWriteState,
} from './check-in-helpers';

const t = i18n.getFixedT('pt-BR', 'eventDay');

describe('check-in-helpers (W4; CI RN02, RN03, RN09, RN10, RN12; Pena 66, 69, 72, 80)', () => {
  it('formata o Toast de Marcar todos os confirmados (Pena 66)', () => {
    expect(formatBatchArrivalsToast({ t, response: { marked: ['g1'], skipped: [] } })).toBe(
      '1 chegada marcada.',
    );
    expect(
      formatBatchArrivalsToast({ t, response: { marked: ['g1', 'g2', 'g3'], skipped: [] } }),
    ).toBe('3 chegadas marcadas.');
    expect(
      formatBatchArrivalsToast({
        t,
        response: {
          marked: ['g1', 'g2'],
          skipped: [{ guestId: 'g3', reason: 'already_checked_in' }],
        },
      }),
    ).toBe('2 chegadas marcadas. 1 já estava marcada.');
    expect(
      formatBatchArrivalsToast({
        t,
        response: {
          marked: [],
          skipped: [
            { guestId: 'g1', reason: 'already_checked_in' },
            { guestId: 'g2', reason: 'already_checked_in' },
            { guestId: 'g3', reason: 'not_found' },
          ],
        },
      }),
    ).toBe('2 já estavam marcadas.');
    expect(
      formatBatchArrivalsToast({
        t,
        response: {
          marked: [],
          skipped: [{ guestId: 'g3', reason: 'not_found' }],
        },
      }),
    ).toBeNull();
  });

  it('formata os extremos do placar conforme Pena 69', () => {
    expect(formatScoreboardHeadline({ t, confirmedArrived: 0, confirmedTotal: 12 })).toBe(
      'Nenhum dos 12 confirmados chegou',
    );
    expect(formatScoreboardHeadline({ t, confirmedArrived: 1, confirmedTotal: 12 })).toBe(
      '1 de 12 confirmados chegou',
    );
    expect(formatScoreboardHeadline({ t, confirmedArrived: 1, confirmedTotal: 1 })).toBe(
      '1 de 1 confirmado chegou',
    );
    expect(formatScoreboardHeadline({ t, confirmedArrived: 12, confirmedTotal: 12 })).toBe(
      'Os 12 confirmados chegaram',
    );
    expect(formatScoreboardHeadline({ t, confirmedArrived: 40, confirmedTotal: 96 })).toBe(
      '40 de 96 confirmados chegaram',
    );
    expect(formatScoreboardHeadline({ t, confirmedArrived: 0, confirmedTotal: 0 })).toBe(
      'Ninguém confirmou presença',
    );
  });

  it('resolve corretamente os modos live, test e read_only (RN02, RN03, RN12)', () => {
    expect(
      resolveCheckInWriteState({ mode: 'live', reason: null, writeLockKind: null, t }),
    ).toEqual({
      isTestMode: false,
      isReadOnly: false,
      testReason: null,
      checkInDisabled: false,
      checkInReason: null,
      tableDisabled: false,
      tableReason: null,
    });

    const testState = resolveCheckInWriteState({
      mode: 'test',
      reason: 'before_window',
      writeLockKind: null,
      t,
    });
    expect(testState.isTestMode).toBe(true);
    expect(testState.checkInDisabled).toBe(true);
    expect(testState.checkInReason).toBe('Indisponível no modo de teste.');
    expect(testState.tableDisabled).toBe(false);

    const blocked = resolveCheckInWriteState({
      mode: 'read_only',
      reason: 'blocked',
      writeLockKind: 'blocked',
      t,
    });
    expect(blocked.isTestMode).toBe(false);
    expect(blocked.isReadOnly).toBe(true);
    expect(blocked.checkInDisabled).toBe(true);
    expect(blocked.tableDisabled).toBe(true);
    expect(blocked.checkInReason).toBe('Indisponível enquanto o site está bloqueado.');

    const support = resolveCheckInWriteState({
      mode: 'read_only',
      reason: 'support',
      writeLockKind: 'support',
      t,
    });
    expect(support.checkInReason).toBe('Somente leitura no Ver como o casal.');
    expect(support.tableReason).toBe('Somente leitura no Ver como o casal.');

    // A trava local do suporte vale mesmo com o placar ainda dizendo `live` (RN12).
    const supportOnLiveBoard = resolveCheckInWriteState({
      mode: 'live',
      reason: null,
      writeLockKind: 'support',
      t,
    });
    expect(supportOnLiveBoard.checkInDisabled).toBe(true);
    expect(supportOnLiveBoard.tableDisabled).toBe(true);
    expect(supportOnLiveBoard.checkInReason).toBe('Somente leitura no Ver como o casal.');

    const deletion = resolveCheckInWriteState({
      mode: 'read_only',
      reason: 'deletion_scheduled',
      writeLockKind: 'deletion',
      t,
    });
    expect(deletion.checkInReason).toBe('Indisponível enquanto a exclusão está agendada.');
  });
});
