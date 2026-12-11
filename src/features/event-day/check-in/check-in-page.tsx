import {
  Alert,
  Badge,
  Button,
  Input,
  Progress,
  SegmentedControl,
  Spinner,
  Switch,
  useToast,
} from '@kore-io/design';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, FileDown } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useArea, useAreaPaths } from '../../../app/area';
import {
  getCheckInControllerBoardV1QueryKey,
  getCheckInControllerPartyV1QueryOptions,
  getSeatingControllerGetV1QueryKey,
  useCheckInControllerLookupV1,
  useCheckInControllerSearchV1,
  useSeatingControllerGetV1,
  useSeatingControllerSettingsV1,
} from '../../../shared/api/generated/event-day/event-day';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import type {
  CheckInBoardResponseMode,
  CheckInBoardResponseReason,
  CheckInPartyResponse,
  CheckInSourceBodyVia,
  SeatingResponse,
} from '../../../shared/api/generated/model';
import { useSiteControllerGetV1 } from '../../../shared/api/generated/site/site';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { formatEventWindowPoint } from '../../collaborators/event-staff-texts';
import { downloadExport } from '../../guests/export-download';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { formatScoreboardHeadline, resolveCheckInWriteState } from './check-in-helpers';
import { CheckInListsPanel } from './check-in-lists-panel';
import { CheckInPartyCard } from './check-in-party-card';
import type { QrFrameDecoder } from './qr-decoder';
import { QrScanner, type QrScannerStatus } from './qr-scanner';
import { parseCheckInQrToken } from './qr-url';
import { useCheckInBoard } from './use-check-in-board';

type SubTab = 'checkIn' | 'lists';

interface OpenPartyState {
  party: CheckInPartyResponse;
  via: CheckInSourceBodyVia;
  modeOverride?: CheckInBoardResponseMode;
  reasonOverride?: CheckInBoardResponseReason;
}

const SEARCH_DEBOUNCE_MS = 250;

/**
 * Rota do Check-in (CI RN01–RN09, RN11–RN13, RN15–RN17; decisões 405–408, 410(3), 430, 459, 462).
 * Carregada sob demanda (`React.lazy`) para manter o leitor de QR e `jsqr` fora do bundle inicial.
 */
export function CheckInPage({
  staffMode = false,
  decoderFactory,
  siteUrl,
}: {
  staffMode?: boolean;
  decoderFactory?: () => Promise<QrFrameDecoder>;
  siteUrl?: string;
}) {
  const { weddingId: paramWeddingId } = useParams();
  const area = useArea();
  const active = useActiveWedding();
  const writeLock = useWriteLock();
  const me = useMeControllerMeV1();

  const weddingId = staffMode ? paramWeddingId : active.weddingId;
  const audience: Audience = staffMode ? 'planner' : active.audience;

  const supportSite = useSiteControllerGetV1(weddingId ?? '', {
    query: { enabled: Boolean(!staffMode && area.support && weddingId) },
  });

  const timezone = staffMode
    ? (me.data?.eventStaffAccesses?.find((item) => item.weddingId === weddingId)?.wedding
        .timezone ?? null)
    : area.support
      ? (supportSite.data?.timezone ?? null)
      : (me.data?.memberships.find((item) => item.weddingId === weddingId)?.timezone ?? null);

  if (!weddingId) return null;

  return (
    <CheckInWorkspace
      weddingId={weddingId}
      audience={audience}
      staffMode={staffMode}
      timezone={timezone}
      writeLockKind={staffMode ? null : writeLock.kind}
      {...(decoderFactory && { decoderFactory })}
      {...(siteUrl !== undefined && { siteUrl })}
    />
  );
}

export default CheckInPage;

function CheckInWorkspace({
  weddingId,
  audience,
  staffMode,
  timezone,
  writeLockKind,
  decoderFactory,
  siteUrl,
}: {
  weddingId: string;
  audience: Audience;
  staffMode: boolean;
  timezone: string | null;
  writeLockKind: ReturnType<typeof useWriteLock>['kind'];
  decoderFactory?: () => Promise<QrFrameDecoder>;
  siteUrl?: string;
}) {
  const { t } = useTranslation('eventDay');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const writeLock = useWriteLock();
  const paths = useAreaPaths();
  const queryClient = useQueryClient();
  const qrLockId = useId();
  const qrSettingsLock = useRequestLock();
  // Decisão 459(8) e 466: o lembrete no Check-in baixa a Lista da portaria direto (vale bloqueado, só fecha no suporte).
  const doorListDownload = useOneRequest(
    useMutation({
      mutationFn: downloadExport,
      onError: () =>
        showToast({
          tone: 'danger',
          message: `${tAccess('alerts.generic.title')}. ${tAccess('alerts.generic.description')}`,
        }),
    }),
  );

  // Decisão 478: no Ver como o casal, o placar carrega uma vez e não faz polling.
  const board = useCheckInBoard({ weddingId, poll: writeLockKind !== 'support' });
  const lookup = useCheckInControllerLookupV1();
  const seating = useSeatingControllerGetV1(weddingId, { query: { enabled: !staffMode } });
  const updateSettings = useSeatingControllerSettingsV1();

  const [subTab, setSubTab] = useState<SubTab>('checkIn');
  const [scannerStatus, setScannerStatus] = useState<QrScannerStatus>('idle');
  const [startSignal, setStartSignal] = useState(0);
  const [openParty, setOpenParty] = useState<OpenPartyState | null>(null);
  const [openingParty, setOpeningParty] = useState(false);
  const [partyLoadError, setPartyLoadError] = useState(false);
  const [lookupError, setLookupError] = useState<'rate_limited' | 'generic' | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const trimmedSearch = searchInput.trim();
  // A partir de 2 letras (RN08) e só quando o termo digitado já assentou, para não mostrar o
  // resultado do termo antigo.
  const activeQuery =
    trimmedSearch.length >= 2 && trimmedSearch === debouncedQuery ? debouncedQuery : '';

  const search = useCheckInControllerSearchV1(
    weddingId,
    { q: activeQuery },
    {
      query: {
        enabled: activeQuery !== '',
        retry: false,
      },
    },
  );

  const focusSearch = useCallback(() => {
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);
  }, []);

  const handleDecodedQr = useCallback(
    async (rawText: string) => {
      setLookupError(null);
      setPartyLoadError(false);

      const token = parseCheckInQrToken({
        raw: rawText,
        ...(board.data !== undefined && { expectedSlug: board.data.slug }),
        ...(siteUrl !== undefined && { siteUrl }),
      });

      if (!token) {
        setScannerStatus('invalid_qr');
        focusSearch();
        return;
      }

      setOpeningParty(true);
      try {
        const result = await lookup.mutateAsync({ weddingId, data: { token } });
        setOpenParty({
          party: {
            partyId: result.partyId,
            partyName: result.partyName,
            guests: result.guests,
          },
          via: 'qr',
          modeOverride: result.mode,
          reasonOverride: result.reason,
        });
        setScannerStatus('idle');
        if (
          board.data &&
          (result.mode !== board.data.mode || result.reason !== board.data.reason)
        ) {
          void queryClient.invalidateQueries({
            queryKey: getCheckInControllerBoardV1QueryKey(weddingId),
          });
        }
      } catch (error) {
        const code = apiErrorCode({ error });
        if (code === 'CHECK_IN_QR_INVALID') {
          setScannerStatus('invalid_qr');
          focusSearch();
          return;
        }
        if (code === 'RATE_LIMITED') {
          setLookupError('rate_limited');
          setScannerStatus('idle');
          focusSearch();
          return;
        }
        if (code === 'WEDDING_NOT_FOUND' || (error instanceof ApiError && error.status === 401)) {
          return;
        }
        setLookupError('generic');
        setScannerStatus('idle');
      } finally {
        setOpeningParty(false);
      }
    },
    [board.data, focusSearch, lookup, queryClient, siteUrl, weddingId],
  );

  const handleSelectSearchParty = useCallback(
    async (partyId: string) => {
      setLookupError(null);
      setPartyLoadError(false);
      setOpeningParty(true);
      try {
        const party = await queryClient.fetchQuery({
          ...getCheckInControllerPartyV1QueryOptions(weddingId, partyId),
          staleTime: 0,
        });
        setOpenParty({ party, via: 'search' });
        setScannerStatus((prev) => (prev === 'active' || prev === 'starting' ? 'idle' : prev));
      } catch (error) {
        if (
          apiErrorCode({ error }) === 'WEDDING_NOT_FOUND' ||
          (error instanceof ApiError && error.status === 401)
        ) {
          return;
        }
        setPartyLoadError(true);
      } finally {
        setOpeningParty(false);
      }
    },
    [queryClient, weddingId],
  );

  const handleRefreshOpenParty = useCallback(async () => {
    if (!openParty) return;
    try {
      const refreshed = await queryClient.fetchQuery({
        ...getCheckInControllerPartyV1QueryOptions(weddingId, openParty.party.partyId),
        staleTime: 0,
      });
      setOpenParty((current) => (current ? { ...current, party: refreshed } : null));
    } catch {
      // Mantém o estado atual se a releitura falhar.
    }
  }, [openParty, queryClient, weddingId]);

  const handleToggleQrOnSite = useCallback(
    (checked: boolean) => {
      qrSettingsLock.run(() => {
        updateSettings.mutate(
          { weddingId, data: { showQrOnSite: checked } },
          {
            onSuccess: (updated) => {
              queryClient.setQueryData<SeatingResponse>(
                getSeatingControllerGetV1QueryKey(weddingId),
                (current) => (current ? { ...current, settings: updated } : current),
              );
              void queryClient.invalidateQueries({
                queryKey: getSeatingControllerGetV1QueryKey(weddingId),
              });
            },
            onError: (error) => {
              showToast({ tone: 'danger', message: errorMessage(error) });
            },
            onSettled: () => qrSettingsLock.release(),
          },
        );
      });
    },
    [errorMessage, qrSettingsLock, queryClient, showToast, updateSettings, weddingId],
  );

  const handleOpenPartyFromLists = useCallback(
    (partyId: string) => {
      setSubTab('checkIn');
      void handleSelectSearchParty(partyId);
    },
    [handleSelectSearchParty],
  );

  if (board.isPending) {
    return (
      <div className="kore-check-in__loading">
        <Spinner label={t('checkIn.loading')} />
      </div>
    );
  }

  if (board.isError || !board.data) {
    return <LoadErrorNotice onRetry={() => void board.refetch()} />;
  }

  const boardData = board.data;
  const effectiveMode = openParty?.modeOverride ?? boardData.mode;
  const effectiveReason =
    openParty?.modeOverride !== undefined ? (openParty.reasonOverride ?? null) : boardData.reason;

  const writeState = resolveCheckInWriteState({
    mode: effectiveMode,
    reason: effectiveReason,
    writeLockKind,
    t,
  });

  const testBannerDescription = (() => {
    if (!writeState.isTestMode || !writeState.testReason) return null;
    if (writeState.testReason === 'before_window' && boardData.window) {
      return t('checkIn.testMode.beforeWindow', {
        start: formatEventWindowPoint({ at: boardData.window.start, timezone, withAs: false }),
        end: formatEventWindowPoint({ at: boardData.window.end, timezone, withAs: false }),
      });
    }
    if (writeState.testReason === 'after_window' && boardData.window) {
      return t('checkIn.testMode.afterWindow', {
        end: formatEventWindowPoint({ at: boardData.window.end, timezone, withAs: true }),
      });
    }
    if (writeState.testReason === 'draft') return t('checkIn.testMode.draft');
    if (writeState.testReason === 'expired') return t('checkIn.testMode.expired');
    if (writeState.testReason === 'no_date') {
      return t(`checkIn.testMode.noDate.${audience}`);
    }
    return null;
  })();

  const searchRateLimited =
    search.isError && apiErrorCode({ error: search.error }) === 'RATE_LIMITED';
  const searchResults = search.data?.data ?? [];
  const canScanNext = scannerStatus !== 'no_camera' && scannerStatus !== 'denied';

  const scoreboardHeadline = formatScoreboardHeadline({
    t,
    confirmedArrived: boardData.confirmedArrived,
    confirmedTotal: boardData.confirmedTotal,
  });
  const progressValue =
    boardData.confirmedTotal > 0
      ? Math.min(100, Math.round((boardData.confirmedArrived / boardData.confirmedTotal) * 100))
      : 0;

  const qrHelpText = boardData.window
    ? t('checkIn.qrSetting.help', {
        start: formatEventWindowPoint({ at: boardData.window.start, timezone, withAs: false }),
        end: formatEventWindowPoint({ at: boardData.window.end, timezone, withAs: false }),
      })
    : t('checkIn.qrSetting.noDate');
  const qrLocked = !staffMode && writeLock.locked;
  const isSupport = writeLockKind === 'support';

  return (
    <div className="kore-check-in">
      {!staffMode && (
        <section className="kore-check-in__controls" aria-label={t('checkIn.qrSetting.label')}>
          <div className="kore-check-in__qr-setting">
            <Switch
              checked={seating.data?.settings.showQrOnSite ?? false}
              disabled={
                qrLocked || seating.isPending || seating.isError || updateSettings.isPending
              }
              {...lockedProps({ locked: qrLocked, id: qrLockId })}
              onChange={(event) => handleToggleQrOnSite(event.target.checked)}
            >
              {t('checkIn.qrSetting.label')}
            </Switch>
            <p className="kore-check-in__qr-help">{qrHelpText}</p>
            <WriteLockReason id={qrLockId} />
          </div>
          <div className="kore-check-in__door-reminder">
            <p className="kore-check-in__door-text">{t(`checkIn.doorListReminder.${audience}`)}</p>
            <Button
              type="button"
              variant="secondary"
              className="kore-check-in__touch-btn"
              disabled={isSupport || doorListDownload.isPending}
              {...(isSupport && { 'aria-describedby': qrLockId })}
              onClick={() => {
                if (isSupport) return;
                doorListDownload.mutate({
                  weddingId,
                  params: { format: 'door_list' },
                });
              }}
            >
              <FileDown aria-hidden="true" strokeWidth={1.75} />
              {t('checkIn.doorListReminder.action')}
            </Button>
          </div>
        </section>
      )}

      <div className="kore-check-in__subtabs">
        <SegmentedControl<SubTab>
          label={t('checkIn.subTabs.label')}
          value={subTab}
          onChange={(next) => {
            setSubTab(next);
            if (next !== 'checkIn') {
              setScannerStatus((prev) =>
                prev === 'active' || prev === 'starting' ? 'idle' : prev,
              );
            }
          }}
          options={[
            { value: 'checkIn', label: t('checkIn.subTabs.checkIn') },
            { value: 'lists', label: t('checkIn.subTabs.lists') },
          ]}
        />
      </div>

      {writeState.isTestMode && (
        <Alert tone="warning" title={t('checkIn.testMode.title')}>
          <div className="kore-check-in__alert-body">
            {testBannerDescription && (
              <p className="kore-check-in__alert-text">{testBannerDescription}</p>
            )}
            {!staffMode && audience === 'couple' && writeState.testReason === 'no_date' && (
              <div className="kore-check-in__alert-actions">
                <Button asChild variant="secondary" className="kore-check-in__touch-btn">
                  <Link to={paths.site}>{t('checkIn.testMode.noDate.coupleLink')}</Link>
                </Button>
              </div>
            )}
          </div>
        </Alert>
      )}

      {subTab === 'checkIn' ? (
        <div className="kore-check-in__content">
          {openParty ? (
            <CheckInPartyCard
              weddingId={weddingId}
              party={openParty.party}
              via={openParty.via}
              audience={audience}
              timezone={timezone}
              writeState={writeState}
              canScanNext={canScanNext}
              onPartyChange={(nextParty) =>
                setOpenParty((current) => (current ? { ...current, party: nextParty } : null))
              }
              onRefreshParty={handleRefreshOpenParty}
              onScanNext={() => {
                setOpenParty(null);
                setLookupError(null);
                setStartSignal((value) => value + 1);
              }}
              onClose={() => {
                setOpenParty(null);
                setLookupError(null);
              }}
            />
          ) : (
            <>
              <QrScanner
                audience={audience}
                status={scannerStatus}
                onStatusChange={setScannerStatus}
                onDecoded={(raw) => void handleDecodedQr(raw)}
                forceStop={false}
                startSignal={startSignal}
                {...(decoderFactory && { decoderFactory })}
              />

              {lookupError === 'rate_limited' && (
                <Alert tone="warning">{t(`checkIn.errors.lookupRateLimited.${audience}`)}</Alert>
              )}
              {lookupError === 'generic' && (
                <LoadErrorNotice onRetry={() => setLookupError(null)} />
              )}
            </>
          )}

          {openingParty && (
            <div className="kore-check-in__loading">
              <Spinner label={t('checkIn.loading')} />
            </div>
          )}

          {partyLoadError && <LoadErrorNotice onRetry={() => setPartyLoadError(false)} />}

          <section className="kore-check-in__search" aria-label={t('checkIn.search.placeholder')}>
            <Input
              ref={searchInputRef}
              type="search"
              aria-label={t('checkIn.search.placeholder')}
              placeholder={t('checkIn.search.placeholder')}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />

            {activeQuery.length >= 2 && (
              <div className="kore-check-in__search-body">
                {search.isFetching ? (
                  <p className="kore-check-in__search-status" role="status">
                    {t('checkIn.search.loading')}
                  </p>
                ) : searchRateLimited ? (
                  <Alert tone="warning">{t(`checkIn.errors.searchRateLimited.${audience}`)}</Alert>
                ) : search.isError ? (
                  <LoadErrorNotice onRetry={() => void search.refetch()} />
                ) : searchResults.length === 0 ? (
                  <p className="kore-check-in__search-empty">{t('checkIn.search.empty')}</p>
                ) : (
                  <ul
                    className="kore-check-in__search-list"
                    aria-label={t('checkIn.search.resultsAria')}
                  >
                    {searchResults.map((item) => {
                      const person = item.name ?? t('checkIn.party.companion');
                      const table = item.tableName ?? t('checkIn.party.noTable');
                      return (
                        <li key={item.guestId} className="kore-check-in__search-item">
                          <button
                            type="button"
                            className="kore-check-in__search-btn"
                            onClick={() => void handleSelectSearchParty(item.partyId)}
                          >
                            <span className="kore-check-in__search-line">
                              {t('checkIn.search.row', {
                                person,
                                party: item.partyName,
                                table,
                              })}
                            </span>
                            <span className="kore-check-in__search-badges">
                              {item.checkedInAt && (
                                <Badge tone="success" icon={<Check strokeWidth={2.2} />}>
                                  {t('checkIn.party.arrivedButton')}
                                </Badge>
                              )}
                              <Badge
                                tone={
                                  item.rsvpStatus === 'confirmed'
                                    ? 'success'
                                    : item.rsvpStatus === 'pending'
                                      ? 'warning'
                                      : 'danger'
                                }
                              >
                                {t(`checkIn.party.rsvp.${item.rsvpStatus}`)}
                              </Badge>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="kore-check-in__lists-tab">
          <section className="kore-check-in__board" aria-live="polite">
            {boardData.confirmedTotal > 0 ? (
              <Progress value={progressValue} label={scoreboardHeadline} />
            ) : (
              <p className="kore-check-in__board-headline">{scoreboardHeadline}</p>
            )}
            {boardData.unconfirmedArrived > 0 && (
              <p className="kore-check-in__board-unconfirmed">
                {t(
                  boardData.confirmedTotal > 0
                    ? 'checkIn.scoreboard.unconfirmed'
                    : 'checkIn.scoreboard.unconfirmedOnly',
                  { count: boardData.unconfirmedArrived },
                )}
              </p>
            )}
          </section>
          <CheckInListsPanel
            weddingId={weddingId}
            board={boardData}
            onSelectParty={handleOpenPartyFromLists}
          />
        </div>
      )}
    </div>
  );
}
