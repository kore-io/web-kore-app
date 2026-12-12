import { Alert, Badge, Button, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Check, QrCode, Users, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getCheckInControllerBoardV1QueryKey,
  getCheckInControllerTablesV1QueryKey,
  getSeatingControllerGetV1QueryKey,
  useCheckInControllerArrivalsV1,
  useCheckInControllerArriveV1,
  useCheckInControllerUndoV1,
  useSeatingControllerSeatV1,
} from '../../../shared/api/generated/event-day/event-day';
import type {
  CheckInGuestResponse,
  CheckInPartyResponse,
  CheckInSourceBodyVia,
  CheckInTableResponse,
} from '../../../shared/api/generated/model';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { dayAndTimeIn } from '../../../shared/date-texts';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isWriteLocked, useErrorMessage } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import {
  CheckInChangeTableDialog,
  type CheckInChangeTableTarget,
} from './check-in-change-table-dialog';
import {
  CHECK_IN_RETRY_DELAYS_MS,
  formatBatchArrivalsToast,
  isCheckInNetworkError,
  isNamedConfirmedGuest,
  sortPartyGuestsConfirmedFirst,
  type CheckInWriteState,
} from './check-in-helpers';

type PendingGuestState = 'submitting' | 'retrying';

interface OfflineRetryAction {
  run: () => void;
}

function rsvpBadgeTone(status: CheckInGuestResponse['rsvpStatus']) {
  if (status === 'confirmed') return 'success' as const;
  if (status === 'pending') return 'warning' as const;
  return 'danger' as const;
}

/**
 * Cartão do grupo aberto no Check-in (CI RN09, RN11, RN12, RN13, RN15 e RN17;
 * Pena 59, 65–67, 74, 76–80, 87 e 2026-12-10 #10; decisões 408(2), 430 e 462).
 */
export function CheckInPartyCard({
  weddingId,
  party,
  via,
  audience,
  timezone,
  writeState,
  canScanNext,
  onPartyChange,
  onRefreshParty,
  onScanNext,
  onClose,
}: {
  weddingId: string;
  party: CheckInPartyResponse;
  via: CheckInSourceBodyVia;
  audience: Audience;
  timezone: string | null;
  writeState: CheckInWriteState;
  canScanNext: boolean;
  onPartyChange: (next: CheckInPartyResponse) => void;
  onRefreshParty: () => Promise<void>;
  onScanNext: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('eventDay');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();

  // networkMode: 'always' impede o React Query de pausar a mutação offline (CI RN13):
  // a queda curta tenta 3 vezes em memória (5 s, 15 s, 40 s) e, ao falhar, mostra "Sem internet"
  // sem disparar um PUT sozinho quando o aparelho volta online.
  const arrive = useCheckInControllerArriveV1({ mutation: { networkMode: 'always' } });
  const undo = useCheckInControllerUndoV1({ mutation: { networkMode: 'always' } });
  const batchArrivals = useCheckInControllerArrivalsV1({ mutation: { networkMode: 'always' } });
  const seat = useSeatingControllerSeatV1({ mutation: { networkMode: 'always' } });
  const batchLock = useRequestLock();
  const seatLock = useRequestLock();

  const [pendingByGuest, setPendingByGuest] = useState<Record<string, PendingGuestState>>({});
  const [batchState, setBatchState] = useState<PendingGuestState | null>(null);
  const [offlineRetry, setOfflineRetry] = useState<OfflineRetryAction | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [changeTarget, setChangeTarget] = useState<CheckInChangeTableTarget | null>(null);
  const [seatPending, setSeatPending] = useState(false);

  const inFlightGuestsRef = useRef<Set<string>>(new Set());
  const retryTimersRef = useRef<Set<number>>(new Set());
  const cancelledRef = useRef(false);
  const partyRef = useRef(party);
  const partyHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const changeReturnRef = useRef<HTMLElement | null>(null);

  const checkInReasonId = useId();
  const tableReasonId = useId();
  const noConfirmedReasonId = useId();
  const declinedReasonId = useId();

  useEffect(() => {
    partyRef.current = party;
  }, [party]);

  useEffect(() => {
    cancelledRef.current = false;
    // CI Telas (Grupo lido): ao abrir o cartão, o foco vai para o nome do grupo.
    partyHeadingRef.current?.focus();
    const timers = retryTimersRef.current;
    return () => {
      cancelledRef.current = true;
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, [party.partyId]);

  const waitRetryDelay = useCallback(
    (ms: number) =>
      new Promise<boolean>((resolve) => {
        const timerId = window.setTimeout(() => {
          retryTimersRef.current.delete(timerId);
          resolve(!cancelledRef.current);
        }, ms);
        retryTimersRef.current.add(timerId);
      }),
    [],
  );

  const invalidateBoard = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: getCheckInControllerBoardV1QueryKey(weddingId),
    });
  }, [queryClient, weddingId]);

  const handleCheckInHttpError = useCallback(
    ({ error, action }: { error: unknown; action: 'mark' | 'undo' }) => {
      const code = apiErrorCode({ error });
      if (code === 'CHECK_IN_CLOSED') {
        invalidateBoard();
        showToast({ tone: 'danger', message: t(`checkIn.errors.closed.${audience}`) });
        return;
      }
      if (isWriteLocked(error)) {
        invalidateBoard();
        showToast({ tone: 'danger', message: errorMessage(error) });
        return;
      }
      if (code === 'WEDDING_NOT_FOUND' || (error instanceof ApiError && error.status === 401)) {
        return;
      }
      showToast({
        tone: 'danger',
        message: action === 'mark' ? t('checkIn.errors.mark') : t('checkIn.errors.undo'),
      });
    },
    [audience, errorMessage, invalidateBoard, showToast, t],
  );

  const runToggleArrival = useCallback(
    async ({ guest }: { guest: CheckInGuestResponse }) => {
      if (inFlightGuestsRef.current.has(guest.guestId)) return;
      inFlightGuestsRef.current.add(guest.guestId);
      setOfflineRetry(null);
      setPendingByGuest((prev) => ({ ...prev, [guest.guestId]: 'submitting' }));

      const isUndo = guest.checkedInAt !== null;
      const displayName = guest.name ?? t('checkIn.party.companion');

      const attemptOnce = async () => {
        if (isUndo) {
          await undo.mutateAsync({
            weddingId,
            guestId: guest.guestId,
            params: { via },
          });
          return null;
        }
        return arrive.mutateAsync({
          weddingId,
          guestId: guest.guestId,
          data: { via },
        });
      };

      try {
        for (let attempt = 0; attempt <= CHECK_IN_RETRY_DELAYS_MS.length; attempt += 1) {
          try {
            const result = await attemptOnce();
            if (cancelledRef.current) return;
            const current = partyRef.current;
            const updatedGuests = current.guests.map((item) => {
              if (item.guestId !== guest.guestId) return item;
              if (result === null) {
                return { ...item, checkedInAt: null, checkedInBy: null };
              }
              return {
                ...item,
                checkedInAt: result.checkedInAt,
                checkedInBy: result.checkedInBy,
              };
            });
            onPartyChange({ ...current, guests: updatedGuests });
            invalidateBoard();
            if (result === null) {
              setAnnouncement(t('checkIn.party.announcedUndone', { name: displayName }));
            } else {
              const time = dayAndTimeIn({ at: result.checkedInAt, timezone }).time;
              setAnnouncement(t('checkIn.party.announcedArrived', { name: displayName, time }));
            }
            return;
          } catch (error) {
            if (cancelledRef.current) return;
            if (!isCheckInNetworkError(error)) {
              handleCheckInHttpError({ error, action: isUndo ? 'undo' : 'mark' });
              return;
            }
            const delay = CHECK_IN_RETRY_DELAYS_MS[attempt];
            if (delay === undefined) {
              setOfflineRetry({
                run: () => {
                  const latest =
                    partyRef.current.guests.find((item) => item.guestId === guest.guestId) ?? guest;
                  void runToggleArrival({ guest: latest });
                },
              });
              return;
            }
            setPendingByGuest((prev) => ({ ...prev, [guest.guestId]: 'retrying' }));
            const shouldContinue = await waitRetryDelay(delay);
            if (!shouldContinue) return;
          }
        }
      } finally {
        inFlightGuestsRef.current.delete(guest.guestId);
        if (!cancelledRef.current) {
          setPendingByGuest((prev) => {
            if (!(guest.guestId in prev)) return prev;
            return Object.fromEntries(
              Object.entries(prev).filter(([key]) => key !== guest.guestId),
            );
          });
        }
      }
    },
    [
      arrive,
      handleCheckInHttpError,
      invalidateBoard,
      onPartyChange,
      t,
      timezone,
      undo,
      via,
      waitRetryDelay,
      weddingId,
    ],
  );

  const confirmedGuests = party.guests.filter((guest) => isNamedConfirmedGuest(guest));
  const hasConfirmed = confirmedGuests.length > 0;

  const runMarkAllConfirmed = useCallback(() => {
    void batchLock.hold(async () => {
      const guestIds = partyRef.current.guests
        .filter((guest) => isNamedConfirmedGuest(guest))
        .map((guest) => guest.guestId);
      if (guestIds.length === 0) return;
      setOfflineRetry(null);
      setBatchState('submitting');

      try {
        for (let attempt = 0; attempt <= CHECK_IN_RETRY_DELAYS_MS.length; attempt += 1) {
          try {
            const response = await batchArrivals.mutateAsync({
              weddingId,
              data: { guestIds, via },
            });
            if (cancelledRef.current) return;
            invalidateBoard();
            await onRefreshParty();
            const toastMessage = formatBatchArrivalsToast({ t, response });
            if (toastMessage) {
              showToast({ tone: 'success', message: toastMessage });
            }
            return;
          } catch (error) {
            if (cancelledRef.current) return;
            if (!isCheckInNetworkError(error)) {
              handleCheckInHttpError({ error, action: 'mark' });
              return;
            }
            const delay = CHECK_IN_RETRY_DELAYS_MS[attempt];
            if (delay === undefined) {
              setOfflineRetry({
                run: () => {
                  runMarkAllConfirmed();
                },
              });
              return;
            }
            setBatchState('retrying');
            const shouldContinue = await waitRetryDelay(delay);
            if (!shouldContinue) return;
          }
        }
      } finally {
        if (!cancelledRef.current) setBatchState(null);
      }
    });
  }, [
    batchArrivals,
    batchLock,
    handleCheckInHttpError,
    invalidateBoard,
    onRefreshParty,
    showToast,
    t,
    via,
    waitRetryDelay,
    weddingId,
  ]);

  const runSeatChange = useCallback(
    ({
      guestId,
      displayName,
      table,
      fromDialog,
    }: {
      guestId: string;
      displayName: string;
      table: CheckInTableResponse | null;
      fromDialog: boolean;
    }) => {
      void seatLock.hold(async () => {
        setSeatPending(true);
        try {
          await seat.mutateAsync({
            weddingId,
            guestId,
            data: { tableId: table ? table.id : null },
          });
          if (cancelledRef.current) return;
          const current = partyRef.current;
          onPartyChange({
            ...current,
            guests: current.guests.map((item) =>
              item.guestId === guestId
                ? { ...item, table: table ? { id: table.id, name: table.name } : null }
                : item,
            ),
          });
          if (fromDialog) setChangeTarget(null);
          invalidateBoard();
          void queryClient.invalidateQueries({
            queryKey: getCheckInControllerTablesV1QueryKey(weddingId),
          });
          void queryClient.invalidateQueries({
            queryKey: getSeatingControllerGetV1QueryKey(weddingId),
          });
          showToast({
            tone: 'success',
            message: table
              ? t('checkIn.changeTableDialog.toastMoved', { name: displayName, table: table.name })
              : t('checkIn.changeTableDialog.toastUnseated', { name: displayName }),
          });
        } catch (error) {
          if (cancelledRef.current) return;
          const code = apiErrorCode({ error });
          if (code === 'SEATING_TABLE_NOT_FOUND') {
            void queryClient.invalidateQueries({
              queryKey: getCheckInControllerTablesV1QueryKey(weddingId),
            });
            showToast({ tone: 'danger', message: t(`checkIn.errors.tableNotFound.${audience}`) });
            return;
          }
          if (isWriteLocked(error)) {
            invalidateBoard();
            showToast({ tone: 'danger', message: errorMessage(error) });
            return;
          }
          if (code === 'GUEST_DECLINED') {
            showToast({
              tone: 'danger',
              message: t(`checkIn.party.declinedTableReason.${audience}`),
            });
            return;
          }
          if (code === 'WEDDING_NOT_FOUND' || (error instanceof ApiError && error.status === 401)) {
            return;
          }
          showToast({ tone: 'danger', message: t('checkIn.errors.changeTable') });
        } finally {
          if (!cancelledRef.current) setSeatPending(false);
        }
      });
    },
    [
      audience,
      errorMessage,
      invalidateBoard,
      onPartyChange,
      queryClient,
      seat,
      seatLock,
      showToast,
      t,
      weddingId,
    ],
  );

  const orderedGuests = sortPartyGuestsConfirmedFirst(party.guests);
  const hasDeclinedGuest = orderedGuests.some((guest) => guest.rsvpStatus === 'declined');
  const markAllDisabled = writeState.checkInDisabled || !hasConfirmed || batchState !== null;
  const markAllDescribedBy = !hasConfirmed
    ? noConfirmedReasonId
    : writeState.checkInDisabled
      ? checkInReasonId
      : undefined;

  return (
    <section className="kore-check-in__party" aria-label={party.partyName}>
      <div className="kore-check-in__party-header">
        <h2 ref={partyHeadingRef} tabIndex={-1} className="kore-check-in__party-title">
          {party.partyName}
        </h2>
      </div>

      {offlineRetry && (
        <Alert tone="danger" title={t('checkIn.network.offlineTitle')}>
          <div className="kore-check-in__alert-body">
            <p className="kore-check-in__alert-text">
              {t(`checkIn.network.offlineDescription.${audience}`)}
            </p>
            <div className="kore-check-in__alert-actions">
              <Button
                type="button"
                variant="secondary"
                className="kore-check-in__touch-btn"
                onClick={() => offlineRetry.run()}
              >
                {t('checkIn.network.retry')}
              </Button>
            </div>
          </div>
        </Alert>
      )}

      <div className="kore-check-in__batch">
        <Button
          type="button"
          variant="secondary"
          className="kore-check-in__touch-btn"
          disabled={markAllDisabled}
          aria-busy={batchState !== null || undefined}
          aria-describedby={markAllDescribedBy}
          onClick={() => runMarkAllConfirmed()}
        >
          <Users aria-hidden="true" strokeWidth={1.75} />
          {t('checkIn.party.markAllConfirmed')}
        </Button>
        {batchState === 'retrying' && (
          <p className="kore-check-in__retrying" role="status">
            {t('checkIn.network.retrying')}
          </p>
        )}
        {!hasConfirmed && (
          <p id={noConfirmedReasonId} className="kore-check-in__reason">
            {t(`checkIn.party.noConfirmedReason.${audience}`)}
          </p>
        )}
        {hasConfirmed && writeState.checkInDisabled && writeState.checkInReason && (
          <p id={checkInReasonId} className="kore-check-in__reason">
            {writeState.checkInReason}
          </p>
        )}
      </div>

      <ul className="kore-check-in__guest-list">
        {orderedGuests.map((guest) => {
          const displayName = guest.name ?? t('checkIn.party.companion');
          const tableLabel = guest.table?.name ?? t('checkIn.party.noTable');
          const guestPending = pendingByGuest[guest.guestId];
          const isArrived = guest.checkedInAt !== null;
          const isDeclined = guest.rsvpStatus === 'declined';
          const arrivalStamp =
            guest.checkedInAt !== null
              ? t('checkIn.party.arrivedStamp', {
                  time: dayAndTimeIn({ at: guest.checkedInAt, timezone }).time,
                  by: guest.checkedInBy?.accountDeleted
                    ? t('checkIn.party.deletedAccount')
                    : (guest.checkedInBy?.name ?? t('checkIn.party.deletedAccount')),
                })
              : null;

          const changeTableDisabled = writeState.tableDisabled || isDeclined || seatPending;
          const changeTableDescribedBy = writeState.tableDisabled
            ? tableReasonId
            : isDeclined
              ? declinedReasonId
              : undefined;

          return (
            <li key={guest.guestId} className="kore-check-in__guest-row">
              <div className="kore-check-in__guest-info">
                <div className="kore-check-in__guest-top">
                  <span className="kore-check-in__guest-name">{displayName}</span>
                  <Badge tone={rsvpBadgeTone(guest.rsvpStatus)}>
                    {t(`checkIn.party.rsvp.${guest.rsvpStatus}`)}
                  </Badge>
                </div>
                <p className="kore-check-in__guest-table">{tableLabel}</p>
                {arrivalStamp && <p className="kore-check-in__guest-stamp">{arrivalStamp}</p>}
                {guestPending === 'retrying' && (
                  <p className="kore-check-in__retrying" role="status">
                    {t('checkIn.network.retrying')}
                  </p>
                )}
              </div>

              <div className="kore-check-in__guest-actions">
                <Button
                  type="button"
                  variant={isArrived ? 'primary' : 'secondary'}
                  className="kore-check-in__arrive-btn"
                  aria-pressed={isArrived}
                  aria-label={t('checkIn.party.arrivedAria', { name: displayName })}
                  aria-busy={guestPending !== undefined || undefined}
                  aria-describedby={writeState.checkInDisabled ? checkInReasonId : undefined}
                  disabled={writeState.checkInDisabled || guestPending !== undefined}
                  onClick={() => void runToggleArrival({ guest })}
                >
                  <Check aria-hidden="true" strokeWidth={2.2} />
                  {t('checkIn.party.arrivedButton')}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  className="kore-check-in__touch-btn"
                  aria-label={t('checkIn.party.changeTableAria', { name: displayName })}
                  aria-describedby={changeTableDescribedBy}
                  disabled={changeTableDisabled}
                  onClick={(event) => {
                    changeReturnRef.current = event.currentTarget;
                    setChangeTarget({
                      guestId: guest.guestId,
                      displayName,
                      currentTableId: guest.table?.id ?? null,
                    });
                  }}
                >
                  <ArrowRightLeft aria-hidden="true" strokeWidth={1.75} />
                  {t('checkIn.party.changeTable')}
                </Button>

                {isDeclined && guest.table !== null && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="kore-check-in__touch-btn"
                    aria-label={t('checkIn.party.removeFromTableAria', { name: displayName })}
                    aria-describedby={writeState.tableDisabled ? tableReasonId : undefined}
                    disabled={writeState.tableDisabled || seatPending}
                    aria-busy={seatPending || undefined}
                    onClick={() =>
                      runSeatChange({
                        guestId: guest.guestId,
                        displayName,
                        table: null,
                        fromDialog: false,
                      })
                    }
                  >
                    {t('checkIn.party.removeFromTable')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {!hasConfirmed && writeState.checkInDisabled && writeState.checkInReason && (
        <p id={checkInReasonId} className="kore-check-in__reason">
          {writeState.checkInReason}
        </p>
      )}
      {writeState.tableDisabled && writeState.tableReason && (
        <p id={tableReasonId} className="kore-check-in__reason">
          {writeState.tableReason}
        </p>
      )}
      {!writeState.tableDisabled && hasDeclinedGuest && (
        <p id={declinedReasonId} className="kore-check-in__reason">
          {t(`checkIn.party.declinedTableReason.${audience}`)}
        </p>
      )}

      <div className="kore-check-in__party-footer">
        {canScanNext && (
          <Button
            type="button"
            size="lg"
            className="kore-check-in__primary-touch"
            onClick={onScanNext}
          >
            <QrCode aria-hidden="true" strokeWidth={1.75} />
            {t('checkIn.party.scanNext')}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          className="kore-check-in__touch-btn"
          onClick={onClose}
        >
          <X aria-hidden="true" strokeWidth={1.75} />
          {t('checkIn.party.close')}
        </Button>
      </div>

      <div className="kore-check-in__live" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <CheckInChangeTableDialog
        weddingId={weddingId}
        target={changeTarget}
        submitting={seatPending}
        returnFocusRef={changeReturnRef}
        onClose={() => setChangeTarget(null)}
        onConfirm={(table) => {
          if (!changeTarget) return;
          runSeatChange({
            guestId: changeTarget.guestId,
            displayName: changeTarget.displayName,
            table,
            fromDialog: true,
          });
        }}
      />
    </section>
  );
}
