import { Alert, Button, Dialog, Input, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersControllerCorrectTaxIdV1 } from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { formatTaxId, taxIdBody } from '../../planner/payout-data/tax-id';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { REASON_MAX, REASON_MIN } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

type FieldError = 'invalid' | 'inUse';

/** O `400` com o erro no campo `taxId` (`IS_TAX_ID`). */
function isTaxIdRefused(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 400) return false;
  const body = error.body as { errors?: { path?: unknown }[] } | null;
  return body?.errors?.some((item) => item.path === 'taxId') ?? false;
}

/**
 * Corrigir o CPF ou CNPJ de quem indica (Backoffice - cobrança RN08; decisões 74 e 423(14) e
 * (15)): o tipo sai do que se digitou, e a autoindicação roda de novo. Pede a sessão recente.
 */
export function TaxIdDialog({
  referrerId,
  name,
  returnFocusRef,
  onClose,
}: {
  referrerId: string;
  name: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const formId = useId();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const refresh = useRefreshReferrer(referrerId);
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<FieldError | null>(null);
  const lock = useRequestLock();
  const correct = useAdminReferrersControllerCorrectTaxIdV1({
    mutation: {
      onSuccess: () => {
        showToast({ tone: 'success', message: t('referrer.taxId.done') });
        refresh();
        onClose();
      },
      onError: (failure: unknown) => {
        lock.release();
        if (isReauthRequired({ error: failure })) return reauth();
        if (apiErrorCode({ error: failure }) === 'TAX_ID_IN_USE') return setError('inUse');
        // O documento que a API não aceita vem como falha de validação do campo.
        if (isTaxIdRefused(failure)) return setError('invalid');
        showError();
        // A conta foi excluída (403) ou o cadastro sumiu (404): a tela relê.
        if (failure instanceof ApiError && (failure.status === 403 || failure.status === 404)) {
          refresh();
          onClose();
        }
      },
    },
  });
  const disabled = value === '' || reason.trim().length < REASON_MIN || correct.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const body = taxIdBody({ value });
    if (!body) return setError('invalid');
    lock.run(() => correct.mutate({ id: referrerId, data: { ...body, reason: reason.trim() } }));
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !correct.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('referrer.taxId.title', { name })}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={correct.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={correct.isPending || undefined}
          >
            {t('referrer.taxId.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-referrer__form" noValidate onSubmit={submit}>
        <FormField
          label={t('referrer.taxId.label')}
          {...(error && {
            hint: t(`referrer.taxId.${error}`),
            hintTone: 'danger' as const,
          })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              autoComplete="off"
              required
              placeholder="000.000.000-00"
              value={value}
              invalid={invalid}
              onChange={(event) => {
                setValue(formatTaxId({ value: event.target.value }));
                setError(null);
              }}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        <FormField label={t('weddings.reason.label')} hint={t('referrer.taxId.hint')}>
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
        <Alert tone="info">{t('referrer.taxId.notice', { name })}</Alert>
      </form>
    </Dialog>
  );
}
