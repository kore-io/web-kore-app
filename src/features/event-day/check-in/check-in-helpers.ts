import type { TFunction } from 'i18next';
import type {
  CheckInArrivalsResponse,
  CheckInBoardResponse,
  CheckInBoardResponseMode,
  CheckInBoardResponseReason,
  CheckInGuestResponse,
} from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import type { WriteLockKind } from '../../billing/lifecycle/blocked';

/**
 * Intervalos de nova tentativa em memória numa queda curta de rede (CI RN13; decisão 407(3)):
 * 3 tentativas em ~1 minuto (5 s, 15 s e 40 s), sem persistir nada no aparelho.
 */
export const CHECK_IN_RETRY_DELAYS_MS = [5_000, 15_000, 40_000] as const;

/** Falha de rede sem resposta HTTP da API (erro de transporte/fetch). */
export function isCheckInNetworkError(error: unknown): boolean {
  return !(error instanceof ApiError);
}

/**
 * Diz se a pessoa conta como confirmada no Check-in (CI RN09 e RN10; decisões 407(4) e 480(1)):
 * vaga sem nome (`name === null`) nunca é tratada como confirmada no placar nem no lote.
 */
export function isNamedConfirmedGuest(
  guest: Pick<CheckInGuestResponse, 'rsvpStatus' | 'name'>,
): boolean {
  return guest.rsvpStatus === 'confirmed' && guest.name !== null;
}

/**
 * Ordena as pessoas do cartão do grupo com confirmados primeiro (CI Telas: "confirmados primeiro"),
 * preservando a ordem relativa vinda da API dentro de cada faixa.
 */
export function sortPartyGuestsConfirmedFirst(
  guests: readonly CheckInGuestResponse[],
): CheckInGuestResponse[] {
  return [
    ...guests.filter((guest) => isNamedConfirmedGuest(guest)),
    ...guests.filter((guest) => !isNamedConfirmedGuest(guest)),
  ];
}

/**
 * Texto do Toast de "Marcar todos os confirmados" (Pena 66; CI RN09):
 * ex.: "3 chegadas marcadas.", "2 chegadas marcadas. 1 já estava marcada.".
 */
export function formatBatchArrivalsToast({
  t,
  response,
}: {
  t: TFunction<'eventDay'>;
  response: Pick<CheckInArrivalsResponse, 'marked' | 'skipped'>;
}): string | null {
  const markedCount = response.marked.length;
  const alreadyCount = response.skipped.filter(
    (item) => item.reason === 'already_checked_in',
  ).length;

  if (markedCount > 0 && alreadyCount > 0) {
    return t('checkIn.batch.combined', {
      marked: t('checkIn.batch.marked', { count: markedCount }),
      already: t('checkIn.batch.already', { count: alreadyCount }),
    });
  }
  if (markedCount > 0) {
    return t('checkIn.batch.marked', { count: markedCount });
  }
  if (alreadyCount > 0) {
    return t('checkIn.batch.already', { count: alreadyCount });
  }
  return null;
}

/**
 * Frase principal do placar de chegadas com os extremos exatos da Pena 69 (CI RN10).
 */
export function formatScoreboardHeadline({
  t,
  confirmedArrived,
  confirmedTotal,
}: {
  t: TFunction<'eventDay'>;
  confirmedArrived: number;
  confirmedTotal: number;
}): string {
  if (confirmedTotal <= 0) return t('checkIn.scoreboard.emptyConfirmed');
  if (confirmedArrived <= 0) {
    return t('checkIn.scoreboard.zero', { total: confirmedTotal });
  }
  if (confirmedTotal === 1 && confirmedArrived === 1) {
    return t('checkIn.scoreboard.oneOfOne');
  }
  if (confirmedArrived >= confirmedTotal) {
    return t('checkIn.scoreboard.all', { total: confirmedTotal });
  }
  if (confirmedArrived === 1) {
    return t('checkIn.scoreboard.oneOfMany', { total: confirmedTotal });
  }
  return t('checkIn.scoreboard.partial', {
    arrived: confirmedArrived,
    total: confirmedTotal,
  });
}

export interface CheckInWriteState {
  isTestMode: boolean;
  isReadOnly: boolean;
  /** Motivo do modo de teste (para a faixa fixa), quando `isTestMode` é verdadeiro. */
  testReason: Extract<
    CheckInBoardResponseReason,
    'before_window' | 'after_window' | 'draft' | 'expired' | 'no_date'
  > | null;
  /** Trava para "Chegou" e "Marcar todos os confirmados" (modo de teste ou read_only). */
  checkInDisabled: boolean;
  checkInReason: string | null;
  /** Trava para "Mudar de mesa" e "Tirar da mesa" (read_only: bloqueado, exclusão, suporte). */
  tableDisabled: boolean;
  tableReason: string | null;
}

function readOnlyReasonText({
  reason,
  t,
}: {
  reason: 'support' | 'blocked' | 'deletion_scheduled';
  t: TFunction<'eventDay'>;
}): string {
  if (reason === 'support') return t('checkIn.locks.support');
  if (reason === 'blocked') return t('checkIn.locks.blocked');
  return t('checkIn.locks.deletion');
}

function writeLockToReason(
  kind: WriteLockKind,
): 'support' | 'blocked' | 'deletion_scheduled' | null {
  if (kind === 'support') return 'support';
  if (kind === 'blocked') return 'blocked';
  if (kind === 'deletion') return 'deletion_scheduled';
  return null;
}

/**
 * Consolida o estado de escrita do Check-in (CI RN02, RN03, RN11 e RN12; Pena 72 e 80):
 * - Em `read_only` (suporte, bloqueio, exclusão agendada): trava Chegou, Marcar todos e Mudar de mesa;
 * - Em `test` (antes/depois da janela, rascunho, expirado, sem data): faixa de modo de teste e
 *   trava em Chegou e Marcar todos (Mudar de mesa segue liberado para quem não está em read_only).
 */
export function resolveCheckInWriteState({
  mode,
  reason,
  writeLockKind,
  t,
}: {
  mode: CheckInBoardResponseMode | undefined;
  reason: CheckInBoardResponseReason | undefined;
  writeLockKind: WriteLockKind;
  t: TFunction<'eventDay'>;
}): CheckInWriteState {
  const lockReason =
    reason === 'support' || reason === 'blocked' || reason === 'deletion_scheduled'
      ? reason
      : writeLockToReason(writeLockKind);

  if (mode === 'read_only' || lockReason !== null) {
    const resolved = lockReason ?? 'blocked';
    const text = readOnlyReasonText({ reason: resolved, t });
    return {
      isTestMode: false,
      isReadOnly: true,
      testReason: null,
      checkInDisabled: true,
      checkInReason: text,
      tableDisabled: true,
      tableReason: text,
    };
  }

  if (mode === 'test') {
    const testReason =
      reason === 'before_window' ||
      reason === 'after_window' ||
      reason === 'draft' ||
      reason === 'expired' ||
      reason === 'no_date'
        ? reason
        : 'before_window';
    return {
      isTestMode: true,
      isReadOnly: false,
      testReason,
      checkInDisabled: true,
      checkInReason: t('checkIn.testMode.disabledReason'),
      tableDisabled: false,
      tableReason: null,
    };
  }

  return {
    isTestMode: false,
    isReadOnly: false,
    testReason: null,
    checkInDisabled: false,
    checkInReason: null,
    tableDisabled: false,
    tableReason: null,
  };
}

/** Tipo de resumo vindo do `GET …/check-in` ou atualizado pelo `POST …/check-in/lookup`. */
export type CheckInModeInfo = Pick<CheckInBoardResponse, 'mode' | 'reason' | 'window' | 'slug'>;
