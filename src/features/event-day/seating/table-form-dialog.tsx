import { Alert, Button, Dialog, Input, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getSeatingControllerGetV1QueryKey,
  seatingControllerGetV1,
  useSeatingControllerCreateV1,
  useSeatingControllerUpdateV1,
} from '../../../shared/api/generated/event-day/event-day';
import type { SeatingTableResponse } from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';
import { TABLE_NAME_MAX_LENGTH, validateTableForm } from './seating-helpers';

export interface TableFormDialogProps {
  open: boolean;
  weddingId: string;
  audience: Audience;
  /** Mesa em edição; nulo para criar uma nova mesa. */
  table: SeatingTableResponse | null;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/**
 * Dialog Nova mesa / Editar mesa (MM RN03 e RN06; Pena 2, 14, 15, 16, 18 e 19).
 * Na edição, envia `version` e, no `409 SEATING_TABLE_VERSION_CONFLICT`, relê o mapa e atualiza
 * os campos para a pessoa conferir e salvar de novo com a versão nova.
 */
export function TableFormDialog({
  open,
  weddingId,
  audience,
  table,
  returnFocusRef,
  onClose,
}: TableFormDialogProps) {
  if (!open) return null;
  return (
    <TableFormDialogInner
      key={table ? `${table.id}-${table.version}` : 'new'}
      weddingId={weddingId}
      audience={audience}
      table={table}
      {...(returnFocusRef && { returnFocusRef })}
      onClose={onClose}
    />
  );
}

function TableFormDialogInner({
  weddingId,
  audience,
  table,
  returnFocusRef,
  onClose,
}: Omit<TableFormDialogProps, 'open'>) {
  const { t } = useTranslation('eventDay');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const createTable = useOneRequest(useSeatingControllerCreateV1());
  const updateTable = useOneRequest(useSeatingControllerUpdateV1());

  const [name, setName] = useState(table?.name ?? '');
  const [seatsText, setSeatsText] = useState(table ? String(table.seats) : '8');
  const [version, setVersion] = useState(table?.version ?? 1);
  const [nameError, setNameError] = useState<string>();
  const [seatsError, setSeatsError] = useState<string>();
  const [conflictNotice, setConflictNotice] = useState<string>();

  const editing = table !== null;
  const submitting = createTable.isPending || updateTable.isPending;
  const formId = editing ? `kore-seating-edit-${table.id}` : 'kore-seating-new';

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: getSeatingControllerGetV1QueryKey(weddingId) });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConflictNotice(undefined);
    const result = validateTableForm({ name, seatsText });
    if (!result.ok) {
      setNameError(
        result.errors.name === 'empty'
          ? t(`seating.form.errors.nameEmpty.${audience}`)
          : result.errors.name === 'tooLong'
            ? t('seating.form.errors.nameTooLong')
            : undefined,
      );
      setSeatsError(
        result.errors.seats === 'range'
          ? t(`seating.form.errors.seatsRange.${audience}`)
          : undefined,
      );
      return;
    }

    if (!editing) {
      createTable.mutate(
        { weddingId, data: { name: result.name, seats: result.seats } },
        {
          onSuccess: () => {
            void invalidate();
            onClose();
            showToast({ tone: 'success', message: t('seating.toasts.created') });
          },
          onError: (error) => {
            const code = apiErrorCode({ error });
            if (code === 'TABLE_NAME_TAKEN') {
              setNameError(t('seating.form.errors.nameTaken'));
              return;
            }
            if (code === 'TABLE_LIMIT_REACHED') {
              void invalidate();
              onClose();
              showToast({ tone: 'danger', message: t(`seating.tableLimit.${audience}`) });
              return;
            }
            showToast({ tone: 'danger', message: errorMessage(error) });
          },
        },
      );
      return;
    }

    updateTable.mutate(
      {
        weddingId,
        tableId: table.id,
        data: { name: result.name, seats: result.seats, version },
      },
      {
        onSuccess: () => {
          void invalidate();
          onClose();
          showToast({ tone: 'success', message: t('seating.toasts.updated') });
        },
        onError: (error) => {
          const code = apiErrorCode({ error });
          if (code === 'TABLE_NAME_TAKEN') {
            setNameError(t('seating.form.errors.nameTaken'));
            return;
          }
          if (code === 'SEATING_TABLE_VERSION_CONFLICT') {
            setConflictNotice(t(`seating.form.errors.versionConflict.${audience}`));
            void queryClient
              .fetchQuery({
                queryKey: getSeatingControllerGetV1QueryKey(weddingId),
                queryFn: () => seatingControllerGetV1(weddingId),
              })
              .then((fresh) => {
                const latest = fresh.tables.find((item) => item.id === table.id);
                if (latest) {
                  setName(latest.name);
                  setSeatsText(String(latest.seats));
                  setVersion(latest.version);
                } else {
                  setConflictNotice(t(`seating.form.errors.notFound.${audience}`));
                }
              })
              .catch(() => {
                void invalidate();
              });
            return;
          }
          if (code === 'SEATING_TABLE_NOT_FOUND') {
            void invalidate();
            onClose();
            showToast({ tone: 'danger', message: t(`seating.form.errors.notFound.${audience}`) });
            return;
          }
          showToast({ tone: 'danger', message: errorMessage(error) });
        },
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      role="dialog"
      {...(returnFocusRef && { returnFocusRef })}
      title={editing ? t('seating.form.editTitle') : t('seating.form.createTitle')}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('seating.form.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={submitting}
            aria-busy={submitting || undefined}
          >
            {editing ? t('seating.form.editSubmit') : t('seating.form.createSubmit')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={handleSubmit} className="kore-seating__dialog-form">
        {conflictNotice && <Alert tone="warning">{conflictNotice}</Alert>}
        <FormField
          label={t('seating.form.nameLabel')}
          hint={nameError ?? t('seating.form.nameHelp')}
          hintTone={nameError ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="text"
              maxLength={TABLE_NAME_MAX_LENGTH + 10}
              aria-describedby={describedBy}
              invalid={invalid}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(undefined);
              }}
            />
          )}
        </FormField>
        <FormField
          label={t('seating.form.seatsLabel')}
          {...(seatsError && { hint: seatsError, hintTone: 'danger' as const })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="text"
              inputMode="numeric"
              aria-describedby={describedBy}
              invalid={invalid}
              value={seatsText}
              onChange={(event) => {
                setSeatsText(event.target.value);
                setSeatsError(undefined);
              }}
            />
          )}
        </FormField>
      </form>
    </Dialog>
  );
}
