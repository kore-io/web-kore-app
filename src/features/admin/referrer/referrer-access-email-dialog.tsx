import { Alert, Button, Dialog, Input, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersControllerChangeAccessEmailV1 } from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isValidEmail } from '../../access/email';
import { isReauthRequired } from '../../access/reauth';
import { formatTaxId, taxIdBody } from '../../planner/payout-data/tax-id';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { accessEmailRefusal, type AccessEmailRefusal } from '../wedding/access-email-refusal';
import { NewEmailField } from '../wedding/new-email-field';
import { useReturnFocus } from '../wedding/use-return-focus';
import { REASON_MAX, REASON_MIN } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * Trocar o e-mail de acesso de quem indica (Conta RN07; Voz): o CPF ou CNPJ informado pela
 * pessoa, que só o servidor confere, o novo e-mail e o motivo. O documento sai da memória com o
 * Dialog.
 */
export function ReferrerAccessEmailDialog({
  referrerId,
  name,
  admin,
  locked,
  openerRef,
  fallbackRef,
  onClose,
}: {
  referrerId: string;
  name: string;
  admin: boolean;
  /** A troca desta conta está travada. */
  locked: boolean;
  openerRef: RefObject<HTMLButtonElement | null>;
  /** O bloco, para o foco quando o botão some. */
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const refresh = useRefreshReferrer(referrerId);
  const formId = useId();
  const focus = useReturnFocus({ opener: openerRef, fallback: fallbackRef });
  const [taxId, setTaxId] = useState('');
  const [taxIdInvalid, setTaxIdInvalid] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [refusal, setRefusal] = useState<AccessEmailRefusal | 'noTaxId' | null>(null);
  const lock = useRequestLock();
  const change = useAdminReferrersControllerChangeAccessEmailV1({
    mutation: {
      // O documento não fica no cache das mutações.
      gcTime: 0,
      // Fecha com a ficha já relida.
      onSuccess: async () => {
        showToast({ tone: 'success', message: t('wedding.accessEmail.done') });
        await refresh();
        onClose();
      },
      onError: (error: unknown) => {
        lock.release();
        if (isReauthRequired({ error })) return reauth();
        const code = apiErrorCode({ error });
        if (code === 'EMAIL_IN_USE') return setEmailError(t('referrer.accessEmail.inUse'));
        const refused = code === 'CHECKS_REQUIRED' ? 'noTaxId' : accessEmailRefusal({ error });
        if (refused) {
          setRefusal(refused);
          refresh();
          return;
        }
        showError();
        // A conta foi bloqueada ou excluída, ou não existe mais: o botão sai da ficha.
        if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
          focus.abandon();
          refresh();
          onClose();
        }
      },
    },
  });

  const shown = locked ? 'locked' : refusal;
  const checksFailed = shown === 'checksFailed';
  const disabled =
    taxId === '' ||
    email.trim() === '' ||
    reason.trim().length < REASON_MIN ||
    (shown !== null && !checksFailed) ||
    change.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    // Um número incompleto gastaria uma das 3 conferências que travam a troca.
    if (!taxIdBody({ value: taxId })) return setTaxIdInvalid(true);
    const newEmail = email.trim();
    if (!isValidEmail({ email: newEmail })) return setEmailError(tAccess('signIn.emailInvalid'));
    setRefusal(null);
    lock.run(() =>
      change.mutate({ id: referrerId, data: { taxId, newEmail, reason: reason.trim() } }),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !change.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={focus.ref}
      title={t('wedding.accessEmail.title', { name })}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={change.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={change.isPending || undefined}
          >
            {t('wedding.accessEmail.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-referrer__form" noValidate onSubmit={submit}>
        <FormField
          label={t('referrer.accessEmail.taxId')}
          hint={t(
            taxIdInvalid
              ? 'referrer.taxId.invalid'
              : checksFailed
                ? 'referrer.accessEmail.checksFailed'
                : 'referrer.accessEmail.taxIdHelp',
          )}
          hintTone={taxIdInvalid || checksFailed ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="off"
              required
              value={taxId}
              invalid={invalid}
              onChange={(event) => {
                setTaxId(formatTaxId({ value: event.target.value }));
                setTaxIdInvalid(false);
                if (checksFailed) setRefusal(null);
              }}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        <NewEmailField
          value={email}
          error={emailError}
          onChange={(value) => {
            setEmail(value);
            setEmailError(null);
          }}
        />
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
        {shown !== null && !checksFailed && (
          <Alert tone="warning" role="alert">
            {shown === 'noTaxId'
              ? t('referrer.accessEmail.noTaxId')
              : shown === 'locked'
                ? t(admin ? 'referrer.accessEmail.lockedAdmin' : 'referrer.accessEmail.locked')
                : t(`wedding.accessEmail.${shown}`)}
          </Alert>
        )}
      </form>
    </Dialog>
  );
}
