import { Button, Dialog, Input, Radio, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersControllerAdjustV1 } from '../../../shared/api/generated/admin/admin';
import { ApiError } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { parseAdjustment } from './adjustment-amount';
import { REASON_MAX, REASON_MIN } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

/**
 * Ajustar comissão (Backoffice - cobrança RN08; decisão 423(13) e (15)): somar ou descontar um
 * valor, com o motivo. Somar pede a sessão recente.
 */
export function AdjustmentDialog({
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
  const [add, setAdd] = useState(true);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [refused, setRefused] = useState(false);
  const lock = useRequestLock();
  const adjust = useAdminReferrersControllerAdjustV1({
    mutation: {
      onSuccess: () => {
        showToast({ tone: 'success', message: t('referrer.adjust.done') });
        refresh();
        onClose();
      },
      onError: (error: unknown) => {
        lock.release();
        if (isReauthRequired({ error })) return reauth();
        showError();
        if (error instanceof ApiError && error.status === 404) {
          refresh();
          onClose();
        }
      },
    },
  });
  const disabled = amount.trim() === '' || reason.trim().length < REASON_MIN || adjust.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const cents = parseAdjustment(amount);
    if (cents === null) return setRefused(true);
    lock.run(() =>
      adjust.mutate({
        id: referrerId,
        data: { amountCents: add ? cents : -cents, reason: reason.trim() },
      }),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !adjust.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('referrer.adjust.title', { name })}
      description={t('referrer.adjust.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={adjust.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={adjust.isPending || undefined}
          >
            {t('referrer.adjust.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-referrer__form" noValidate onSubmit={submit}>
        <div
          role="radiogroup"
          aria-label={t('referrer.adjust.button')}
          className="kore-admin-referrer__signs"
        >
          <Radio name={`${formId}-sign`} checked={add} onChange={() => setAdd(true)}>
            {t('referrer.adjust.add')}
          </Radio>
          <Radio name={`${formId}-sign`} checked={!add} onChange={() => setAdd(false)}>
            {t('referrer.adjust.subtract')}
          </Radio>
        </div>
        <FormField
          label={t('referrer.adjust.amount')}
          {...(refused && { hint: t('referrer.adjust.invalid'), hintTone: 'danger' as const })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              inputMode="decimal"
              autoComplete="off"
              required
              value={amount}
              invalid={invalid}
              onChange={(event) => {
                setAmount(event.target.value);
                setRefused(false);
              }}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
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
