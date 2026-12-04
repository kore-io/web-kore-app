import { Button, Dialog, Textarea, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminInsightsControllerAlertsV1QueryKey,
  getAdminWeddingsControllerDetailV1QueryKey,
  getAdminWeddingsControllerListV1QueryKey,
  useAdminWeddingsControllerBlockV1,
  useAdminWeddingsControllerUnblockV1,
} from '../../../shared/api/generated/admin/admin';
import type { AdminWeddingRowResponse } from '../../../shared/api/generated/model';
import { ApiError } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { STATUS_OPTIONS } from './weddings-params';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

/** O motivo, sem os espaços das pontas, como a API conta. */
const REASON_MIN = 10;
const REASON_MAX = 500;

/**
 * Bloquear e Desbloquear um casamento (Backoffice - acesso RN05; Voz, página 05; decisões 68
 * e 388): Admin e suporte, com o motivo obrigatório, que fica no log.
 */
export function WeddingBlockDialog({
  wedding,
  returnFocusRef,
  onClose,
}: {
  /** O casamento como estava ao abrir: o Dialog não muda de ação se ele for relido. */
  wedding: Pick<AdminWeddingRowResponse, 'id' | 'coupleNames' | 'blocked'> &
    Partial<Pick<AdminWeddingRowResponse, 'status'>>;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const formId = useId();
  const [reason, setReason] = useState('');
  const action = wedding.blocked ? 'unblock' : 'block';

  function finish() {
    void queryClient.invalidateQueries({ queryKey: getAdminWeddingsControllerListV1QueryKey() });
    void queryClient.invalidateQueries({
      queryKey: getAdminWeddingsControllerDetailV1QueryKey(wedding.id),
    });
    // O Bloquear do alerta some no casamento já bloqueado (415(11)).
    void queryClient.invalidateQueries({ queryKey: getAdminInsightsControllerAlertsV1QueryKey() });
    onClose();
  }
  const mutation = {
    onSuccess: () => {
      showToast({ tone: 'success', message: t(`weddings.${action}.done`) });
      finish();
    },
    onError: (error: unknown) => {
      showError();
      // Alguém chegou antes (409) ou o casamento sumiu (404): a tela relê (316(17)). Nas
      // outras falhas, o Dialog fica, com o motivo, para tentar de novo.
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) finish();
    },
  };
  const block = useAdminWeddingsControllerBlockV1({ mutation });
  const unblock = useAdminWeddingsControllerUnblockV1({ mutation });
  const request = useOneRequest(wedding.blocked ? unblock : block);
  const short = reason.trim().length < REASON_MIN;
  // O status guardado, para onde o desbloqueio volta.
  const previous = STATUS_OPTIONS.find((status) => status === wedding.status);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (short || request.isPending) return;
    request.mutate({ id: wedding.id, data: { reason: reason.trim() } });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !request.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t(`weddings.${action}.title`, { couple: wedding.coupleNames })}
      description={t(`weddings.${action}.description`, {
        status: previous ? t(`weddings.status.${previous}`) : wedding.status,
      })}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={request.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={wedding.blocked ? 'primary' : 'destructive'}
            disabled={short || request.isPending}
            aria-busy={request.isPending || undefined}
          >
            {t(`weddings.${action}.confirm`)}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit}>
        <FormField label={t('weddings.reason.label')} hint={t('weddings.reason.hint')}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              rows={3}
              required
              value={reason}
              maxLength={REASON_MAX}
              onChange={(event) => setReason(event.target.value)}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
      </form>
    </Dialog>
  );
}
