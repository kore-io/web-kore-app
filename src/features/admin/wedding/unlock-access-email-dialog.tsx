import { Alert, Button, Dialog, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  useAdminReferrersControllerUnlockAccessEmailV1,
  useAdminWeddingsControllerUnlockAccessEmailV1,
} from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { dayMonthTimeIn } from '../../../shared/date-texts';
import { FormField } from '../../../shared/components/form-field';
import { isReauthRequired } from '../../access/reauth';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { useReturnFocus } from './use-return-focus';
import { BRASILIA } from './wedding-texts';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const REASON_MIN = 10;
const REASON_MAX = 500;

/** De quem é a trava: do casamento (as pessoas donas) ou do indicador. */
export type AccessEmailLockOwner = { kind: 'wedding' | 'referrer'; id: string };

/**
 * Liberar a trava da troca do e-mail de acesso (Backoffice - acesso RN09; Conta RN07; decisões
 * 253(1) e 400): só o Admin, com o motivo, uma vez por casamento ou indicador a cada 24 h.
 */
export function UnlockAccessEmailDialog({
  owner,
  openerRef,
  fallbackRef,
  refresh,
  onClose,
}: {
  owner: AccessEmailLockOwner;
  openerRef: RefObject<HTMLButtonElement | null>;
  /** O bloco, para o foco quando o botão some. */
  fallbackRef: RefObject<HTMLElement | null>;
  /** Relê a ficha; o Dialog fecha com ela relida. */
  refresh: () => unknown;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const formId = useId();
  const focus = useReturnFocus({ opener: openerRef, fallback: fallbackRef });
  const [reason, setReason] = useState('');
  /** Desde quando dá para liberar de novo, depois da recusa por ter liberado há pouco. */
  const [availableAt, setAvailableAt] = useState<string | null>(null);
  const mutation = {
    // A trava sai da ficha, com o botão: o foco vai para o bloco.
    onSuccess: async () => {
      showToast({ tone: 'success', message: t('wedding.accessEmail.unlock.done') });
      focus.abandon();
      await refresh();
      onClose();
    },
    onError: (error: unknown) => {
      if (isReauthRequired({ error })) return reauth();
      const code = apiErrorCode({ error });
      if (code === 'UNLOCK_TOO_SOON') {
        const next = (error as ApiError<{ availableAt?: string }>).body.availableAt;
        if (next) return setAvailableAt(next);
      }
      if (code === 'NOT_LOCKED') {
        showToast({ tone: 'danger', message: t(`${owner.kind}.accessEmail.unlock.notLocked`) });
      } else {
        showError();
        // Nas outras falhas, o Dialog fica, com o motivo, para tentar de novo.
        if (!(error instanceof ApiError && (error.status === 404 || error.status === 403))) return;
      }
      focus.abandon();
      void refresh();
      onClose();
    },
  };
  const weddingUnlock = useAdminWeddingsControllerUnlockAccessEmailV1({ mutation });
  const referrerUnlock = useAdminReferrersControllerUnlockAccessEmailV1({ mutation });
  const unlock = useOneRequest(owner.kind === 'wedding' ? weddingUnlock : referrerUnlock);
  const disabled = reason.trim().length < REASON_MIN || availableAt !== null || unlock.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    unlock.mutate({ id: owner.id, data: { reason: reason.trim() } });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !unlock.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={focus.ref}
      title={t('wedding.accessEmail.unlock.title')}
      description={t(`${owner.kind}.accessEmail.unlock.description`)}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={unlock.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={unlock.isPending || undefined}
          >
            {t('wedding.accessEmail.unlock.button')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-access-email" noValidate onSubmit={submit}>
        <FormField
          label={t('weddings.reason.label')}
          hint={t(
            owner.kind === 'wedding' ? 'wedding.accessEmail.unlock.hint' : 'weddings.reason.hint',
          )}
        >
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
        {availableAt && (
          <Alert tone="warning" role="alert">
            {t(`${owner.kind}.accessEmail.unlock.tooSoon`, {
              when: dayMonthTimeIn({ at: availableAt, timezone: BRASILIA, now: new Date() }),
            })}
          </Alert>
        )}
      </form>
    </Dialog>
  );
}
