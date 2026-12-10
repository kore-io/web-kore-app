import { Alert, Button, Dialog, Input, Radio } from '@kore-io/design';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  SeatingGuestResponse,
  SeatingTableResponse,
} from '../../../shared/api/generated/model';
import { normalizeQuery, projectedTableOccupancy } from './seating-helpers';

const UNSEAT_VALUE = '__unseat__';

export interface ChooseTableDialogProps {
  open: boolean;
  tables: readonly SeatingTableResponse[];
  /** Pessoas que serão sentadas ou movidas (usadas para avisar se a mesa passa dos lugares). */
  movingGuests: readonly Pick<SeatingGuestResponse, 'tableId' | 'ageGroup'>[];
  /** Mesa atual, quando estamos mudando uma pessoa de mesa (exibe "Sem mesa" no topo). */
  currentTableId?: string | null;
  /** True quando aberto pelo "Mudar de mesa" de alguém já sentado (Pena 12 e 76). */
  changing?: boolean;
  submitting: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
  onConfirm: (table: SeatingTableResponse | null) => void;
}

/**
 * Dialog "Escolher a mesa" (MM RN04, RN05 e RN06; Pena 11 e 12; molde MoveGuestDialog):
 * busca pelo nome, "Sem mesa" no topo (quando permitido), lista com "{mesa} · {x} de {y} lugares"
 * e aviso de excesso sem bloquear (soft cap).
 */
export function ChooseTableDialog({
  open,
  tables,
  movingGuests,
  currentTableId = null,
  changing = false,
  submitting,
  returnFocusRef,
  onClose,
  onConfirm,
}: ChooseTableDialogProps) {
  if (!open) return null;
  return (
    <ChooseTableDialogInner
      tables={tables}
      movingGuests={movingGuests}
      currentTableId={currentTableId}
      changing={changing}
      submitting={submitting}
      {...(returnFocusRef && { returnFocusRef })}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

function ChooseTableDialogInner({
  tables,
  movingGuests,
  currentTableId = null,
  changing = false,
  submitting,
  returnFocusRef,
  onClose,
  onConfirm,
}: Omit<ChooseTableDialogProps, 'open'>) {
  const { t } = useTranslation('eventDay');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>('');

  const needle = normalizeQuery({ value: search });
  const visibleTables = tables.filter((table) => {
    if (changing && table.id === currentTableId) return false;
    if (!needle) return true;
    return normalizeQuery({ value: table.name }).includes(needle);
  });

  const selectedTable =
    selectedId && selectedId !== UNSEAT_VALUE
      ? (tables.find((table) => table.id === selectedId) ?? null)
      : null;
  const overCapacity =
    selectedTable !== null &&
    projectedTableOccupancy({ table: selectedTable, movingGuests }) > selectedTable.seats;
  const canConfirm =
    !submitting &&
    (selectedId === UNSEAT_VALUE ||
      (selectedTable !== null && visibleTables.includes(selectedTable)));

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      role="dialog"
      {...(returnFocusRef && { returnFocusRef })}
      title={t('seating.chooseDialog.title')}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('seating.chooseDialog.cancel')}
          </Button>
          <Button
            type="button"
            disabled={!canConfirm}
            aria-busy={submitting || undefined}
            onClick={() => onConfirm(selectedId === UNSEAT_VALUE ? null : selectedTable)}
          >
            {changing ? t('seating.chooseDialog.confirmChange') : t('seating.chooseDialog.confirm')}
          </Button>
        </>
      }
    >
      <div className="kore-seating__choose">
        <Input
          type="search"
          aria-label={t('seating.chooseDialog.searchPlaceholder')}
          placeholder={t('seating.chooseDialog.searchPlaceholder')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div
          className="kore-seating__choose-list"
          role="radiogroup"
          aria-label={t('seating.chooseDialog.title')}
        >
          {changing && (
            <Radio
              name="seating-choose-table"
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
              name="seating-choose-table"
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
        {visibleTables.length === 0 && (
          <p className="kore-seating__choose-empty">{t('seating.chooseDialog.empty')}</p>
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
    </Dialog>
  );
}
