import { Button, Dialog, Textarea, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { supportViewBase } from '../../../app/area';
import {
  getAdminWeddingsControllerDetailV1QueryKey,
  getAdminWeddingsControllerListV1QueryKey,
  useSupportSessionsControllerStartV1,
} from '../../../shared/api/generated/admin/admin';
import { getMeControllerMeV1QueryKey } from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const REASON_MIN = 10;
const REASON_MAX = 500;

/**
 * Abrir o Ver como o casal (Backoffice - acesso RN08; Voz, página 09; decisões 77 e 403(10)):
 * Admin e suporte, com o motivo, que fica no log. Aberta a sessão, vai às telas do casal.
 */
export function ViewAsDialog({
  weddingId,
  couple,
  returnFocusRef,
  onClose,
}: {
  weddingId: string;
  /** "Ana e Marcos", como nas frases (decisão 318(7)). */
  couple: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const formId = useId();
  const [reason, setReason] = useState('');
  const start = useOneRequest(
    useSupportSessionsControllerStartV1({
      mutation: {
        // A área lê a sessão do /me: ele é relido antes de abrir.
        onSuccess: async () => {
          await queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
          void navigate(supportViewBase({ weddingId }));
        },
        onError: (error: unknown) => {
          // O casal deixou de ter dono nesse meio-tempo: a ficha e a lista relidas desabilitam
          // o botão e o item.
          const noOwner = apiErrorCode({ error }) === 'NO_OWNER';
          if (noOwner) showToast({ tone: 'danger', message: t('wedding.viewAs.noOwner') });
          else showError();
          if (noOwner || (error instanceof ApiError && error.status === 404)) {
            void queryClient.invalidateQueries({
              queryKey: getAdminWeddingsControllerDetailV1QueryKey(weddingId),
            });
            void queryClient.invalidateQueries({
              queryKey: getAdminWeddingsControllerListV1QueryKey(),
            });
            onClose();
          }
        },
      },
    }),
  );
  const disabled = reason.trim().length < REASON_MIN || start.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    start.mutate({ id: weddingId, data: { reason: reason.trim() } });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !start.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('wedding.viewAs.title', { couple })}
      description={t('wedding.viewAs.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={start.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={start.isPending || undefined}
          >
            {t('wedding.viewAs.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit}>
        <FormField label={t('weddings.reason.label')} hint={t('wedding.viewAs.hint')}>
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
