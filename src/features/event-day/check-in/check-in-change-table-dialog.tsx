import { Alert, Button, Dialog, Input, Radio, Spinner } from '@kore-io/design';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useCheckInControllerTablesV1 } from '../../../shared/api/generated/event-day/event-day';
import type { CheckInTableResponse } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { normalizeQuery } from '../seating/seating-helpers';

const UNSEAT_VALUE = '__unseat__';

export interface CheckInChangeTableTarget {
  guestId: string;
  displayName: string;
  currentTableId: string | null;
}

/**
 * Dialog "Mudar {nome} de mesa" do Check-in (CI RN11; Pena 76 e 77):
 * carrega `GET …/check-in/tables` (aberto à equipe, casal e cerimonialista), traz "Sem mesa"
 * no topo, busca por nome, aviso de excesso sem travar e o vazio "Ainda não há mesas.".
 */
export function CheckInChangeTableDialog({
  weddingId,
  target,
  submitting,
  returnFocusRef,
  onClose,
  onConfirm,
}: {
  weddingId: string;
  target: CheckInChangeTableTarget | null;
  submitting: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: (table: CheckInTableResponse | null) => void;
}) {
  if (!target) return null;
  return (
    <CheckInChangeTableDialogInner
      weddingId={weddingId}
      target={target}
      submitting={submitting}
      {...(returnFocusRef && { returnFocusRef })}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function CheckInChangeTableDialogInner({
  weddingId,
  target,
  submitting,
  returnFocusRef,
  onClose,
  onConfirm,
}: {
  weddingId: string;
  target: CheckInChangeTableTarget;
  submitting: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: (table: CheckInTableResponse | null) => void;
}) {
  const { t } = useTranslation('eventDay');
  const tablesQuery = useCheckInControllerTablesV1(weddingId);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');

  const tables = tablesQuery.data?.data ?? [];
  const needle = normalizeQuery({ value: search });
  const visibleTables = tables.filter((table) => {
    if (table.id === target.currentTableId) return false;
    if (!needle) return true;
    return normalizeQuery({ value: table.name }).includes(needle);
  });

  const selectedTable =
    selectedId && selectedId !== UNSEAT_VALUE
      ? (tables.find((table) => table.id === selectedId) ?? null)
      : null;
  const overCapacity = selectedTable !== null && selectedTable.occupied + 1 > selectedTable.seats;
  const showUnseatOption = target.currentTableId !== null;
  const canConfirm =
    !submitting &&
    !tablesQuery.isPending &&
    !tablesQuery.isError &&
    ((showUnseatOption && selectedId === UNSEAT_VALUE) ||
      (selectedTable !== null && visibleTables.includes(selectedTable)));

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      role="dialog"
      {...(returnFocusRef && { returnFocusRef })}
      title={t('checkIn.changeTableDialog.title', { name: target.displayName })}
      actions={
        <>
          <Button
            type="button"
            variant="secondary"
            className="kore-check-in__touch-btn"
            onClick={onClose}
          >
            {t('checkIn.changeTableDialog.cancel')}
          </Button>
          <Button
            type="button"
            className="kore-check-in__touch-btn"
            disabled={!canConfirm}
            aria-busy={submitting || undefined}
            onClick={() => onConfirm(selectedId === UNSEAT_VALUE ? null : selectedTable)}
          >
            {t('checkIn.changeTableDialog.confirm')}
          </Button>
        </>
      }
    >
      {tablesQuery.isPending ? (
        <div className="kore-check-in__dialog-loading">
          <Spinner label={t('seating.loading')} />
        </div>
      ) : tablesQuery.isError ? (
        <LoadErrorNotice onRetry={() => void tablesQuery.refetch()} />
      ) : tables.length === 0 ? (
        <div className="kore-check-in__dialog-empty">
          <p className="kore-check-in__dialog-empty-title">
            {t('checkIn.changeTableDialog.noTablesTitle')}
          </p>
          <p className="kore-check-in__dialog-empty-desc">
            {t('checkIn.changeTableDialog.noTablesDescription')}
          </p>
          {showUnseatOption && (
            <div
              className="kore-check-in__choose-list"
              role="radiogroup"
              aria-label={t('checkIn.changeTableDialog.title', { name: target.displayName })}
            >
              <Radio
                name="check-in-choose-table"
                value={UNSEAT_VALUE}
                checked={selectedId === UNSEAT_VALUE}
                onChange={() => setSelectedId(UNSEAT_VALUE)}
              >
                {t('seating.chooseDialog.noTable')}
              </Radio>
            </div>
          )}
        </div>
      ) : (
        <div className="kore-check-in__choose">
          <Input
            type="search"
            aria-label={t('seating.chooseDialog.searchPlaceholder')}
            placeholder={t('seating.chooseDialog.searchPlaceholder')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div
            className="kore-check-in__choose-list"
            role="radiogroup"
            aria-label={t('checkIn.changeTableDialog.title', { name: target.displayName })}
          >
            {showUnseatOption && (
              <Radio
                name="check-in-choose-table"
                value={UNSEAT_VALUE}
                checked={selectedId === UNSEAT_VALUE}
                onChange={() => setSelectedId(UNSEAT_VALUE)}
              >
                {t('seating.chooseDialog.noTable')}
              </Radio>
            )}
            {visibleTables.map((table) => (
              <Radio
                key={table.id}
                name="check-in-choose-table"
                value={table.id}
                checked={selectedId === table.id}
                onChange={() => setSelectedId(table.id)}
              >
                {t('seating.chooseDialog.option', {
                  name: table.name,
                  occupied: table.occupied,
                  seats: table.seats,
                })}
              </Radio>
            ))}
          </div>
          {visibleTables.length === 0 && !showUnseatOption && (
            <p className="kore-check-in__choose-empty">{t('seating.chooseDialog.empty')}</p>
          )}
          {overCapacity && selectedTable && (
            <Alert tone="warning">
              {t('seating.chooseDialog.overWarning', {
                table: selectedTable.name,
                seats: selectedTable.seats,
              })}
            </Alert>
          )}
        </div>
      )}
    </Dialog>
  );
}
