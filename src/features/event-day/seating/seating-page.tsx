import {
  ActionMenu,
  Badge,
  Button,
  Checkbox,
  EmptyState,
  Input,
  Progress,
  SegmentedControl,
  StatCard,
  Switch,
  useToast,
} from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronDown, LayoutGrid, Users } from 'lucide-react';
import { useId, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import {
  getSeatingControllerGetV1QueryKey,
  useSeatingControllerAcknowledgeV1,
  useSeatingControllerAssignV1,
  useSeatingControllerGetV1,
  useSeatingControllerSeatV1,
  useSeatingControllerSettingsV1,
} from '../../../shared/api/generated/event-day/event-day';
import type {
  AssignSeatsResponse,
  SeatingAttentionResponse,
  SeatingGuestResponse,
  SeatingResponse,
  SeatingTableResponse,
} from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import {
  lockedProps,
  useErrorMessage,
  useWriteLock,
  WriteLockReason,
} from '../../billing/lifecycle/blocked';
import { useActiveWedding, type Audience } from '../../guests/hooks/use-active-wedding';
import { AttentionSection } from './attention-section';
import { ChooseTableDialog } from './choose-table-dialog';
import { RemoveTableDialog } from './remove-table-dialog';
import {
  MAX_ASSIGN_BATCH,
  MAX_SEATING_TABLES,
  countPeopleInTable,
  filterTables,
  formatBatchSeatToast,
  groupUnseatedGuests,
  guestDisplayName,
} from './seating-helpers';
import { TableFormDialog } from './table-form-dialog';

const DESKTOP_QUERY = '(min-width: 64rem)';

const subscribeDesktop = (onStoreChange: () => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onStoreChange);
  return () => query.removeEventListener('change', onStoreChange);
};

const getDesktopSnapshot = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DESKTOP_QUERY).matches
    : true;

/**
 * Diz se a tela está na largura de desktop (>= 1024 px): no celular (< 1024), cada cartão de mesa
 * abre e fecha para evitar listas muito compridas (decisões 407 e 463(1)).
 */
function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, getDesktopSnapshot, () => true);
}

type MobileTab = 'unseated' | 'tables';

type ChooseTarget =
  | {
      kind: 'single';
      guest: {
        guestId: string;
        name: string | null;
        tableId: string | null;
        ageGroup: SeatingGuestResponse['ageGroup'];
      };
      changing: boolean;
    }
  | { kind: 'batch'; guests: readonly SeatingGuestResponse[] };

/**
 * Dia do evento › Mapa de mesas (MM RN01 a RN10, RN13 e RN14; decisões 405–410, 459 e 460):
 * totais, chave "Mostrar a mesa no site", Precisa de atenção, busca única, lista "Sem mesa"
 * com seleção em lote e grade de mesas.
 */
export function SeatingPage() {
  const { weddingId, audience } = useActiveWedding();
  if (!weddingId) return null;
  return <SeatingBoard weddingId={weddingId} audience={audience} />;
}

function SeatingBoard({ weddingId, audience }: { weddingId: string; audience: Audience }) {
  const { t } = useTranslation('eventDay');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const area = useAreaPaths();
  const lock = useWriteLock();

  const seating = useSeatingControllerGetV1(weddingId);
  const toggleSettings = useSeatingControllerSettingsV1();
  const settingsLock = useRequestLock();
  const seatOne = useOneRequest(useSeatingControllerSeatV1());
  const assignBatch = useSeatingControllerAssignV1();
  const batchLock = useRequestLock();
  const acknowledge = useOneRequest(useSeatingControllerAcknowledgeV1());
  const isDesktop = useIsDesktop();

  const [search, setSearch] = useState('');
  const [mobileTab, setMobileTab] = useState<MobileTab>('unseated');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [expandedTableIds, setExpandedTableIds] = useState<ReadonlySet<string>>(new Set());
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [formState, setFormState] = useState<{ open: boolean; table: SeatingTableResponse | null }>(
    {
      open: false,
      table: null,
    },
  );
  const [removingTable, setRemovingTable] = useState<SeatingTableResponse | null>(null);
  const [chooseTarget, setChooseTarget] = useState<ChooseTarget | null>(null);
  const [busyGuestId, setBusyGuestId] = useState<string | null>(null);

  const lockId = useId();
  const limitId = useId();
  const switchHelpId = useId();

  const data = seating.data;

  const tableById = useMemo(() => {
    const map = new Map<string, SeatingTableResponse>();
    for (const table of data?.tables ?? []) {
      map.set(table.id, table);
    }
    return map;
  }, [data?.tables]);

  const guestsByTable = useMemo(() => {
    const map = new Map<string, SeatingGuestResponse[]>();
    for (const guest of data?.guests ?? []) {
      if (!guest.tableId) continue;
      const list = map.get(guest.tableId);
      if (list) list.push(guest);
      else map.set(guest.tableId, [guest]);
    }
    return map;
  }, [data?.guests]);

  const unseatedAll = useMemo(
    () => (data?.guests ?? []).filter((guest) => guest.tableId === null),
    [data?.guests],
  );

  const unseatedGroups = useMemo(
    () => groupUnseatedGuests({ guests: data?.guests ?? [], query: search, t }),
    [data?.guests, search, t],
  );

  const visibleTables = useMemo(
    () => filterTables({ tables: data?.tables ?? [], guestsByTable, query: search, t }),
    [data?.tables, guestsByTable, search, t],
  );

  const validSelectedGuests = useMemo(
    () => unseatedAll.filter((guest) => selectedIds.has(guest.guestId)),
    [unseatedAll, selectedIds],
  );

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getSeatingControllerGetV1QueryKey(weddingId) });

  function toggleShowOnSite(checked: boolean) {
    settingsLock.run(() => {
      toggleSettings.mutate(
        { weddingId, data: { showTableOnSite: checked } },
        {
          onSuccess: (updated) => {
            queryClient.setQueryData<SeatingResponse>(
              getSeatingControllerGetV1QueryKey(weddingId),
              (current) => (current ? { ...current, settings: updated } : current),
            );
            void invalidate();
          },
          onError: (error) => {
            showToast({ tone: 'danger', message: errorMessage(error) });
          },
          onSettled: () => settingsLock.release(),
        },
      );
    });
  }

  function handleUnseatGuest({
    guestId,
    name,
    tableId,
  }: {
    guestId: string;
    name: string | null;
    tableId: string;
  }) {
    const tableName = tableById.get(tableId)?.name ?? '';
    const displayName = guestDisplayName({ name, t });
    setBusyGuestId(guestId);
    seatOne.mutate(
      { weddingId, guestId, data: { tableId: null } },
      {
        onSuccess: () => {
          void invalidate();
          showToast({
            tone: 'success',
            message: t('seating.toasts.unseatedOne', { name: displayName, table: tableName }),
          });
        },
        onError: (error) => {
          showToast({ tone: 'danger', message: errorMessage(error) });
        },
        onSettled: () => setBusyGuestId(null),
      },
    );
  }

  function handleAcknowledge(item: SeatingAttentionResponse) {
    setBusyGuestId(item.guestId);
    acknowledge.mutate(
      { weddingId, guestId: item.guestId },
      {
        onSuccess: () => {
          void invalidate();
        },
        onError: (error) => {
          showToast({ tone: 'danger', message: errorMessage(error) });
        },
        onSettled: () => setBusyGuestId(null),
      },
    );
  }

  function handleConfirmTable(table: SeatingTableResponse | null) {
    if (!chooseTarget) return;
    if (chooseTarget.kind === 'single') {
      const { guest } = chooseTarget;
      const displayName = guestDisplayName({ name: guest.name, t });
      const previousTableName = guest.tableId ? (tableById.get(guest.tableId)?.name ?? '') : '';
      seatOne.mutate(
        { weddingId, guestId: guest.guestId, data: { tableId: table?.id ?? null } },
        {
          onSuccess: () => {
            void invalidate();
            setChooseTarget(null);
            showToast({
              tone: 'success',
              message: table
                ? t('seating.toasts.seatedOne', { name: displayName, table: table.name })
                : t('seating.toasts.unseatedOne', { name: displayName, table: previousTableName }),
            });
          },
          onError: (error) => {
            const code = apiErrorCode({ error });
            setChooseTarget(null);
            void invalidate();
            if (code === 'GUEST_DECLINED') {
              showToast({ tone: 'danger', message: t('seating.guest.declinedReason') });
              return;
            }
            if (code === 'SEATING_TABLE_NOT_FOUND') {
              showToast({
                tone: 'danger',
                message: t(`seating.form.errors.notFound.${audience}`),
              });
              return;
            }
            showToast({ tone: 'danger', message: errorMessage(error) });
          },
        },
      );
      return;
    }

    const allIds = chooseTarget.guests.map((guest) => guest.guestId);
    const chunks: string[][] = [];
    for (let offset = 0; offset < allIds.length; offset += MAX_ASSIGN_BATCH) {
      chunks.push(allIds.slice(offset, offset + MAX_ASSIGN_BATCH));
    }
    void batchLock.hold(async () => {
      setBatchSubmitting(true);
      const seated: string[] = [];
      const skipped: AssignSeatsResponse['skipped'] = [];
      try {
        for (const guestIds of chunks) {
          const part = await assignBatch.mutateAsync({
            weddingId,
            data: { tableId: table?.id ?? null, guestIds },
          });
          seated.push(...part.seated);
          skipped.push(...part.skipped);
        }
        void invalidate();
        setChooseTarget(null);
        setSelectedIds(new Set());
        showToast({
          tone: seated.length === 0 && skipped.length > 0 ? 'danger' : 'success',
          message: formatBatchSeatToast({
            result: { seated, skipped },
            tableName: table?.name ?? null,
            t,
          }),
        });
      } catch (error) {
        const code = apiErrorCode({ error });
        setChooseTarget(null);
        void invalidate();
        if (code === 'SEATING_TABLE_NOT_FOUND') {
          showToast({
            tone: 'danger',
            message: t(`seating.form.errors.notFound.${audience}`),
          });
          return;
        }
        showToast({ tone: 'danger', message: errorMessage(error) });
      } finally {
        setBatchSubmitting(false);
      }
    });
  }

  function toggleTableExpanded(tableId: string) {
    setExpandedTableIds((current) => {
      const next = new Set(current);
      if (next.has(tableId)) next.delete(tableId);
      else next.add(tableId);
      return next;
    });
  }

  function toggleGuestSelection(guestId: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(guestId);
      else next.delete(guestId);
      return next;
    });
  }

  function togglePartySelection(guests: readonly SeatingGuestResponse[], checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const guest of guests) {
        if (checked) next.add(guest.guestId);
        else next.delete(guest.guestId);
      }
      return next;
    });
  }

  if (seating.isError) {
    return (
      <div className="kore-seating">
        <LoadErrorNotice onRetry={() => void seating.refetch()} />
      </div>
    );
  }

  if (!data) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={t('seating.loading')}
        className="kore-seating__skeleton"
      >
        <span className="kore-seating__skeleton-bar" aria-hidden="true" />
        <div className="kore-seating__skeleton-cards" aria-hidden="true">
          <span className="kore-seating__skeleton-card" />
          <span className="kore-seating__skeleton-card" />
          <span className="kore-seating__skeleton-card" />
        </div>
        <span className="kore-seating__skeleton-bar" aria-hidden="true" />
      </div>
    );
  }

  const atLimit = data.tables.length >= MAX_SEATING_TABLES;
  const noGuestsAtAll = data.guests.length === 0 && data.attention.length === 0;
  const noTables = data.tables.length === 0;
  const newTableDisabled = lock.locked || atLimit;
  const newTableDescribedBy = lock.locked ? lockId : atLimit ? limitId : undefined;
  const switchDescribedBy = lock.locked ? `${switchHelpId} ${lockId}` : switchHelpId;

  return (
    <div className="kore-seating">
      <div className="kore-seating__bar">
        <div className="kore-seating__switch-block">
          <Switch
            checked={data.settings.showTableOnSite}
            disabled={toggleSettings.isPending || lock.locked}
            aria-describedby={switchDescribedBy}
            onChange={(event) => toggleShowOnSite(event.target.checked)}
          >
            {t('seating.showOnSite.label')}
          </Switch>
          <p id={switchHelpId} className="kore-seating__switch-help">
            {t('seating.showOnSite.help')} {t('seating.showOnSite.liveHelp')}
          </p>
        </div>
        <div className="kore-seating__primary-action">
          <Button
            type="button"
            disabled={newTableDisabled}
            {...(newTableDescribedBy && { 'aria-describedby': newTableDescribedBy })}
            onClick={() => setFormState({ open: true, table: null })}
          >
            {t('seating.newTable')}
          </Button>
          {!lock.locked && atLimit && (
            <p id={limitId} className="kore-seating__limit-reason">
              {t(`seating.tableLimit.${audience}`)}
            </p>
          )}
        </div>
      </div>

      <WriteLockReason id={lockId} className="kore-seating__lock" />

      <div className="kore-seating__totals">
        <StatCard label={t('seating.totals.seated')} value={data.totals.seated} />
        <StatCard label={t('seating.totals.unseated')} value={data.totals.unseated} />
        <StatCard label={t('seating.totals.freeSeats')} value={data.totals.freeSeats} />
      </div>

      <AttentionSection
        items={data.attention}
        tableById={tableById}
        lockId={lockId}
        busyGuestId={busyGuestId}
        onRemoveFromTable={(item) =>
          handleUnseatGuest({ guestId: item.guestId, name: item.name, tableId: item.tableId })
        }
        onChangeTable={(item) =>
          setChooseTarget({
            kind: 'single',
            guest: {
              guestId: item.guestId,
              name: item.name,
              tableId: item.tableId,
              ageGroup:
                data.guests.find((guest) => guest.guestId === item.guestId)?.ageGroup ?? null,
            },
            changing: true,
          })
        }
        onAcknowledge={handleAcknowledge}
      />

      {noTables && noGuestsAtAll ? (
        <EmptyState
          icon={<Users />}
          title={t(`seating.empty.noGuests.title.${audience}`)}
          description={t('seating.empty.noGuests.description')}
          action={
            <Button type="button" onClick={() => void navigate(area.guests)}>
              {t('seating.empty.noGuests.action')}
            </Button>
          }
        />
      ) : noTables ? (
        <EmptyState
          icon={<LayoutGrid />}
          title={t(`seating.empty.noTables.title.${audience}`)}
          description={t(`seating.empty.noTables.description.${audience}`)}
          action={
            <Button
              type="button"
              onClick={() => setFormState({ open: true, table: null })}
              {...lockedProps({ locked: lock.locked, id: lockId })}
            >
              {t('seating.newTable')}
            </Button>
          }
        />
      ) : (
        <>
          <div className="kore-seating__search-row">
            <Input
              type="search"
              className="kore-seating__search"
              aria-label={t('seating.searchPlaceholder')}
              placeholder={t('seating.searchPlaceholder')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="kore-seating__mobile-switch">
              <SegmentedControl<MobileTab>
                label={t('seating.mobileTabs.label')}
                value={mobileTab}
                onChange={setMobileTab}
                options={[
                  { value: 'unseated', label: t('seating.mobileTabs.unseated') },
                  { value: 'tables', label: t('seating.mobileTabs.tables') },
                ]}
              />
            </div>
          </div>

          <div className="kore-seating__board">
            <section
              className={
                mobileTab === 'unseated'
                  ? 'kore-seating__panel kore-seating__unseated'
                  : 'kore-seating__panel kore-seating__unseated kore-seating__panel--hidden-mobile'
              }
              aria-label={t('seating.mobileTabs.unseated')}
            >
              <h2 className="kore-seating__panel-title">{t('seating.mobileTabs.unseated')}</h2>

              {validSelectedGuests.length > 0 && (
                <div className="kore-seating__selection-bar">
                  <p className="kore-seating__selection-count" role="status">
                    {t('seating.selection.count', { count: validSelectedGuests.length })}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setChooseTarget({ kind: 'batch', guests: validSelectedGuests })}
                    {...lockedProps({ locked: lock.locked, id: lockId })}
                  >
                    {t('seating.selection.seat')}
                  </Button>
                </div>
              )}

              {noGuestsAtAll ? (
                <EmptyState
                  icon={<Users />}
                  title={t(`seating.empty.noGuests.title.${audience}`)}
                  description={t('seating.empty.noGuests.description')}
                  action={
                    <Button type="button" onClick={() => void navigate(area.guests)}>
                      {t('seating.empty.noGuests.action')}
                    </Button>
                  }
                />
              ) : unseatedAll.length === 0 ? (
                <p className="kore-seating__empty-text">{t('seating.empty.allSeated')}</p>
              ) : unseatedGroups.length === 0 ? (
                <p className="kore-seating__empty-text">{t('seating.chooseDialog.empty')}</p>
              ) : (
                <ul className="kore-seating__party-list">
                  {unseatedGroups.map((group) => {
                    const allSelected = group.guests.every((guest) =>
                      selectedIds.has(guest.guestId),
                    );
                    const someSelected =
                      !allSelected && group.guests.some((guest) => selectedIds.has(guest.guestId));
                    return (
                      <li key={group.partyId} className="kore-seating__party-card">
                        <div className="kore-seating__party-header">
                          <Checkbox
                            checked={allSelected}
                            indeterminate={someSelected}
                            disabled={lock.locked}
                            aria-label={t('seating.guest.selectAria', { name: group.partyName })}
                            onChange={(event) =>
                              togglePartySelection(group.guests, event.target.checked)
                            }
                          >
                            <span className="kore-seating__party-name">{group.partyName}</span>
                          </Checkbox>
                        </div>
                        <ul className="kore-seating__guest-list">
                          {group.guests.map((guest) => {
                            const displayName = guestDisplayName({ name: guest.name, t });
                            return (
                              <li key={guest.guestId} className="kore-seating__guest-row">
                                <div className="kore-seating__guest-main">
                                  <Checkbox
                                    checked={selectedIds.has(guest.guestId)}
                                    disabled={lock.locked}
                                    aria-label={t('seating.guest.selectAria', {
                                      name: displayName,
                                    })}
                                    onChange={(event) =>
                                      toggleGuestSelection(guest.guestId, event.target.checked)
                                    }
                                  >
                                    <span className="kore-seating__guest-name">{displayName}</span>
                                  </Checkbox>
                                  <GuestBadges guest={guest} />
                                </div>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  aria-label={t('seating.guest.seatAria', { name: displayName })}
                                  onClick={() =>
                                    setChooseTarget({
                                      kind: 'single',
                                      guest,
                                      changing: false,
                                    })
                                  }
                                  {...lockedProps({ locked: lock.locked, id: lockId })}
                                >
                                  {t('seating.guest.seat')}
                                </Button>
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section
              className={
                mobileTab === 'tables'
                  ? 'kore-seating__panel kore-seating__tables'
                  : 'kore-seating__panel kore-seating__tables kore-seating__panel--hidden-mobile'
              }
              aria-label={t('seating.mobileTabs.tables')}
            >
              <h2 className="kore-seating__panel-title">{t('seating.mobileTabs.tables')}</h2>

              {visibleTables.length === 0 ? (
                <p className="kore-seating__empty-text">{t('seating.chooseDialog.empty')}</p>
              ) : (
                <div className="kore-seating__tables-grid">
                  {visibleTables.map((table) => {
                    const seated = guestsByTable.get(table.id) ?? [];
                    const hasBaby = seated.some((guest) => guest.ageGroup === 'baby');
                    const overflow = table.occupied - table.seats;
                    const isFull = overflow === 0;
                    const isOver = overflow > 0;
                    const occupancyText = t('seating.table.occupancy', {
                      occupied: table.occupied,
                      seats: table.seats,
                    });
                    const collapsible = !isDesktop && seated.length > 0;
                    const expanded =
                      !collapsible || search.trim().length > 0 || expandedTableIds.has(table.id);
                    const bodyId = `kore-seating-table-${table.id}`;
                    return (
                      <article key={table.id} className="kore-seating__table-card">
                        <div className="kore-seating__table-header">
                          {collapsible ? (
                            <h3 className="kore-seating__table-heading">
                              <button
                                type="button"
                                className="kore-seating__table-toggle"
                                aria-expanded={expanded}
                                {...(expanded && { 'aria-controls': bodyId })}
                                onClick={() => toggleTableExpanded(table.id)}
                              >
                                <span className="kore-seating__table-toggle-text">
                                  {table.name}
                                </span>
                                <ChevronDown
                                  aria-hidden="true"
                                  className={
                                    expanded
                                      ? 'kore-seating__table-chevron kore-seating__table-chevron--open'
                                      : 'kore-seating__table-chevron'
                                  }
                                />
                              </button>
                            </h3>
                          ) : (
                            <h3 className="kore-seating__table-name">{table.name}</h3>
                          )}
                          <ActionMenu
                            label={t('seating.table.menuAria', { name: table.name })}
                            groups={[
                              [
                                {
                                  id: 'edit',
                                  label: t('seating.table.edit'),
                                  disabled: lock.locked,
                                  ...(lock.reason && { disabledReason: lock.reason }),
                                  onSelect: () => setFormState({ open: true, table }),
                                },
                                {
                                  id: 'remove',
                                  label: t('seating.table.remove'),
                                  destructive: true,
                                  disabled: lock.locked,
                                  ...(lock.reason && { disabledReason: lock.reason }),
                                  onSelect: () => setRemovingTable(table),
                                },
                              ],
                            ]}
                          />
                        </div>

                        <div className="kore-seating__table-occupancy">
                          <div className="kore-seating__table-occupancy-row">
                            <span className="kore-seating__table-occupancy-text">
                              {occupancyText}
                            </span>
                            {isFull && (
                              <Badge tone="neutral" icon={<Check strokeWidth={2.4} />}>
                                {t('seating.table.full')}
                              </Badge>
                            )}
                            {isOver && (
                              <Badge
                                tone="warning"
                                className="kore-seating__over-badge"
                                icon={<AlertTriangle strokeWidth={2.4} />}
                              >
                                {t('seating.table.over', { count: overflow })}
                              </Badge>
                            )}
                          </div>
                          <Progress
                            value={table.occupied}
                            max={table.seats}
                            label={table.name}
                            valueText={occupancyText}
                            hideHeader
                          />
                        </div>

                        {expanded && seated.length > 0 && (
                          <div id={bodyId}>
                            <ul className="kore-seating__seated-list">
                              {seated.map((guest) => {
                                const displayName = guestDisplayName({ name: guest.name, t });
                                return (
                                  <li key={guest.guestId} className="kore-seating__seated-row">
                                    <div className="kore-seating__seated-who">
                                      <span className="kore-seating__guest-name">
                                        {displayName}
                                      </span>
                                      <GuestBadges guest={guest} />
                                    </div>
                                    <ActionMenu
                                      label={t('seating.guest.actionsAria', { name: displayName })}
                                      groups={[
                                        [
                                          {
                                            id: 'change',
                                            label: t('seating.guest.changeTable'),
                                            disabled: lock.locked,
                                            ...(lock.reason && { disabledReason: lock.reason }),
                                            onSelect: () =>
                                              setChooseTarget({
                                                kind: 'single',
                                                guest,
                                                changing: true,
                                              }),
                                          },
                                          {
                                            id: 'remove',
                                            label: t('seating.guest.removeFromTable'),
                                            disabled: lock.locked,
                                            ...(lock.reason && { disabledReason: lock.reason }),
                                            onSelect: () =>
                                              handleUnseatGuest({
                                                guestId: guest.guestId,
                                                name: guest.name,
                                                tableId: table.id,
                                              }),
                                          },
                                        ],
                                      ]}
                                    />
                                  </li>
                                );
                              })}
                            </ul>
                            {hasBaby && (
                              <p className="kore-seating__baby-note">
                                {t('seating.table.babyNote')}
                              </p>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </>
      )}

      <TableFormDialog
        open={formState.open}
        weddingId={weddingId}
        audience={audience}
        table={formState.table}
        onClose={() => setFormState({ open: false, table: null })}
      />

      <RemoveTableDialog
        weddingId={weddingId}
        audience={audience}
        table={removingTable}
        peopleCount={
          removingTable
            ? countPeopleInTable({
                tableId: removingTable.id,
                guests: data.guests,
                attention: data.attention,
              })
            : 0
        }
        onClose={() => setRemovingTable(null)}
      />

      <ChooseTableDialog
        open={chooseTarget !== null}
        tables={data.tables}
        movingGuests={
          chooseTarget?.kind === 'single'
            ? [chooseTarget.guest]
            : chooseTarget?.kind === 'batch'
              ? chooseTarget.guests
              : []
        }
        currentTableId={chooseTarget?.kind === 'single' ? chooseTarget.guest.tableId : null}
        changing={chooseTarget?.kind === 'single' && chooseTarget.changing}
        submitting={seatOne.isPending || batchSubmitting}
        onClose={() => setChooseTarget(null)}
        onConfirm={handleConfirmTable}
      />
    </div>
  );
}

/** Selos do convidado no Mapa de mesas (Pena 8 e 9): Pendente e Bebê. */
function GuestBadges({ guest }: { guest: SeatingGuestResponse }) {
  const { t } = useTranslation('eventDay');
  if (guest.rsvpStatus !== 'pending' && guest.ageGroup !== 'baby') return null;
  return (
    <span className="kore-seating__badges">
      {guest.rsvpStatus === 'pending' && <Badge tone="warning">{t('seating.guest.pending')}</Badge>}
      {guest.ageGroup === 'baby' && <Badge tone="neutral">{t('seating.guest.baby')}</Badge>}
    </span>
  );
}
