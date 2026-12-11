import { Alert, Badge, Button, Spinner } from '@kore-io/design';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Check, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkInControllerListsV1 } from '../../../shared/api/generated/event-day/event-day';
import type {
  CheckInBoardResponse,
  CheckInListResponse,
  CheckInSearchResultResponse,
} from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';

function rsvpBadgeTone(status: CheckInSearchResultResponse['rsvpStatus']) {
  if (status === 'confirmed') return 'success' as const;
  if (status === 'pending') return 'warning' as const;
  return 'danger' as const;
}

/**
 * Listas paginadas por cursor "Chegaram (n)" e "Faltam (n)" (CI RN10; Pena 70, 71 e 81;
 * decisão 407(3)):
 * - fixa a `revision` carregada para **não reordenar** nem mover a rolagem enquanto a pessoa lê;
 * - quando `board.revision` muda em segundo plano, exibe a faixa polida `"A lista mudou."` +
 *   botão `"Atualizar"` (`aria-live="polite"`);
 * - cada item abre o cartão do grupo para marcar/desfazer ou mudar de mesa.
 */
export function CheckInListsPanel({
  weddingId,
  board,
  onSelectParty,
}: {
  weddingId: string;
  board: CheckInBoardResponse;
  onSelectParty: (partyId: string) => void;
}) {
  const { t } = useTranslation('eventDay');
  const [snapshot, setSnapshot] = useState<{ weddingId: string; revision: string }>(() => ({
    weddingId,
    revision: board.revision,
  }));

  if (snapshot.weddingId !== weddingId) {
    setSnapshot({ weddingId, revision: board.revision });
  }

  const loadedRevision = snapshot.weddingId === weddingId ? snapshot.revision : board.revision;
  const listChanged = board.revision !== loadedRevision;

  const arrivedQuery = useInfiniteQuery<CheckInListResponse>({
    queryKey: ['check-in-lists', weddingId, 'arrived', loadedRevision],
    initialPageParam: undefined as string | undefined,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ pageParam, signal }) =>
      checkInControllerListsV1(
        weddingId,
        {
          kind: 'arrived',
          ...(typeof pageParam === 'string' && { cursor: pageParam }),
        },
        { signal },
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const missingQuery = useInfiniteQuery<CheckInListResponse>({
    queryKey: ['check-in-lists', weddingId, 'missing', loadedRevision],
    initialPageParam: undefined as string | undefined,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ pageParam, signal }) =>
      checkInControllerListsV1(
        weddingId,
        {
          kind: 'missing',
          ...(typeof pageParam === 'string' && { cursor: pageParam }),
        },
        { signal },
      ),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const arrivedTotal = board.confirmedArrived + board.unconfirmedArrived;
  const missingTotal = Math.max(0, board.confirmedTotal - board.confirmedArrived);
  const arrivedItems = arrivedQuery.data?.pages.flatMap((page) => page.data) ?? [];
  const missingItems = missingQuery.data?.pages.flatMap((page) => page.data) ?? [];

  // Lista congelada vazia sob um título que já passou de zero: o vazio de sempre contradiria o
  // número, então ela aponta o "Atualizar" (decisão 482).
  const emptyText = ({ total, fallback }: { total: number; fallback: string }) =>
    listChanged && total > 0 ? t('checkIn.lists.emptyOutdated') : fallback;

  const initialPending = arrivedQuery.isPending && missingQuery.isPending;

  if (initialPending) {
    return (
      <div className="kore-check-in__loading">
        <Spinner label={t('checkIn.lists.loading')} />
      </div>
    );
  }

  return (
    <div className="kore-check-in__lists">
      {listChanged && (
        <div role="status" aria-live="polite">
          <Alert tone="info">
            <div className="kore-check-in__changed-bar">
              <span className="kore-check-in__changed-text">{t('checkIn.lists.changed')}</span>
              <Button
                type="button"
                variant="secondary"
                className="kore-check-in__touch-btn"
                onClick={() => setSnapshot({ weddingId, revision: board.revision })}
              >
                <RefreshCw aria-hidden="true" strokeWidth={1.75} />
                {t('checkIn.lists.refresh')}
              </Button>
            </div>
          </Alert>
        </div>
      )}

      <div className="kore-check-in__lists-grid">
        <section
          className="kore-check-in__list-section"
          aria-label={t('checkIn.lists.arrivedTitle', { count: arrivedTotal })}
        >
          <h2 className="kore-check-in__list-title">
            {t('checkIn.lists.arrivedTitle', { count: arrivedTotal })}
          </h2>

          {arrivedQuery.isError ? (
            <LoadErrorNotice onRetry={() => void arrivedQuery.refetch()} />
          ) : arrivedQuery.isPending ? (
            <div className="kore-check-in__loading">
              <Spinner label={t('checkIn.lists.loading')} />
            </div>
          ) : arrivedItems.length === 0 ? (
            <p className="kore-check-in__list-empty">
              {emptyText({ total: arrivedTotal, fallback: t('checkIn.lists.emptyArrived') })}
            </p>
          ) : (
            <>
              <ul className="kore-check-in__search-list">
                {arrivedItems.map((item) => {
                  const person = item.name ?? t('checkIn.party.companion');
                  const table = item.tableName ?? t('checkIn.party.noTable');
                  return (
                    <li key={item.guestId} className="kore-check-in__search-item">
                      <button
                        type="button"
                        className="kore-check-in__search-btn"
                        onClick={() => onSelectParty(item.partyId)}
                      >
                        <span className="kore-check-in__search-line">
                          {t('checkIn.search.row', {
                            person,
                            party: item.partyName,
                            table,
                          })}
                        </span>
                        <span className="kore-check-in__search-badges">
                          <Badge tone="success" icon={<Check strokeWidth={2.2} />}>
                            {t('checkIn.party.arrivedButton')}
                          </Badge>
                          <Badge tone={rsvpBadgeTone(item.rsvpStatus)}>
                            {t(`checkIn.party.rsvp.${item.rsvpStatus}`)}
                          </Badge>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {arrivedQuery.hasNextPage && (
                <div className="kore-check-in__load-more">
                  <Button
                    type="button"
                    variant="secondary"
                    className="kore-check-in__touch-btn"
                    disabled={arrivedQuery.isFetchingNextPage}
                    aria-busy={arrivedQuery.isFetchingNextPage || undefined}
                    onClick={() => void arrivedQuery.fetchNextPage()}
                  >
                    {arrivedQuery.isFetchingNextPage
                      ? t('checkIn.loadingMore')
                      : t('checkIn.lists.loadMore')}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>

        <section
          className="kore-check-in__list-section"
          aria-label={t('checkIn.lists.missingTitle', { count: missingTotal })}
        >
          <h2 className="kore-check-in__list-title">
            {t('checkIn.lists.missingTitle', { count: missingTotal })}
          </h2>

          {missingQuery.isError ? (
            <LoadErrorNotice onRetry={() => void missingQuery.refetch()} />
          ) : missingQuery.isPending ? (
            <div className="kore-check-in__loading">
              <Spinner label={t('checkIn.lists.loading')} />
            </div>
          ) : missingItems.length === 0 ? (
            <p className="kore-check-in__list-empty">
              {emptyText({ total: missingTotal, fallback: t('checkIn.lists.emptyMissing') })}
            </p>
          ) : (
            <>
              <ul className="kore-check-in__search-list">
                {missingItems.map((item) => {
                  const person = item.name ?? t('checkIn.party.companion');
                  const table = item.tableName ?? t('checkIn.party.noTable');
                  return (
                    <li key={item.guestId} className="kore-check-in__search-item">
                      <button
                        type="button"
                        className="kore-check-in__search-btn"
                        onClick={() => onSelectParty(item.partyId)}
                      >
                        <span className="kore-check-in__search-line">
                          {t('checkIn.search.row', {
                            person,
                            party: item.partyName,
                            table,
                          })}
                        </span>
                        <span className="kore-check-in__search-badges">
                          <Badge tone={rsvpBadgeTone(item.rsvpStatus)}>
                            {t(`checkIn.party.rsvp.${item.rsvpStatus}`)}
                          </Badge>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {missingQuery.hasNextPage && (
                <div className="kore-check-in__load-more">
                  <Button
                    type="button"
                    variant="secondary"
                    className="kore-check-in__touch-btn"
                    disabled={missingQuery.isFetchingNextPage}
                    aria-busy={missingQuery.isFetchingNextPage || undefined}
                    onClick={() => void missingQuery.fetchNextPage()}
                  >
                    {missingQuery.isFetchingNextPage
                      ? t('checkIn.loadingMore')
                      : t('checkIn.lists.loadMore')}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
