import { Button, Dialog, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getSeatingControllerGetV1QueryKey,
  useSeatingControllerRemoveV1,
} from '../../../shared/api/generated/event-day/event-day';
import type { SeatingTableResponse } from '../../../shared/api/generated/model';
import { apiErrorCode } from '../../../shared/api/http-client';
import { useOneRequest } from '../../../shared/hooks/use-one-request';
import { useErrorMessage } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';

/**
 * Confirmação de remover mesa (MM RN08; Pena 17 e 18): sem lixeira, quem estava nela volta
 * para "sem mesa".
 */
export function RemoveTableDialog({
  weddingId,
  audience,
  table,
  peopleCount,
  returnFocusRef,
  onClose,
}: {
  weddingId: string;
  audience: Audience;
  table: SeatingTableResponse | null;
  peopleCount: number;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('eventDay');
  const { showToast } = useToast();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const remove = useOneRequest(useSeatingControllerRemoveV1());

  function confirm() {
    if (!table) return;
    remove.mutate(
      { weddingId, tableId: table.id },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({
            queryKey: getSeatingControllerGetV1QueryKey(weddingId),
          });
          onClose();
          showToast({ tone: 'success', message: t('seating.toasts.removed') });
        },
        onError: (error) => {
          onClose();
          if (apiErrorCode({ error }) === 'SEATING_TABLE_NOT_FOUND') {
            void queryClient.invalidateQueries({
              queryKey: getSeatingControllerGetV1QueryKey(weddingId),
            });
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
      open={table !== null}
      onOpenChange={(next) => !next && onClose()}
      role="alertdialog"
      {...(returnFocusRef && { returnFocusRef })}
      title={table ? t('seating.removeDialog.title', { name: table.name }) : ''}
      description={
        peopleCount === 0
          ? t('seating.removeDialog.empty')
          : t('seating.removeDialog.occupied', { count: peopleCount })
      }
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('seating.removeDialog.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={remove.isPending}
            aria-busy={remove.isPending || undefined}
            onClick={confirm}
          >
            {t('seating.removeDialog.confirm')}
          </Button>
        </>
      }
    />
  );
}
