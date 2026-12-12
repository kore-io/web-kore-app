import { Button, Dialog, Input, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminReferrersControllerSetClosingPixKeyV1 } from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { pixKeyBody } from '../../planner/payout-data/pix-key';
import { invalidPixKeyMessage } from '../../planner/payout-data/pix-key-errors';
import { EMPTY_PIX_KEY, PixKeyFields } from '../../planner/payout-data/pix-key-fields';
import { formatTaxId } from '../../planner/payout-data/tax-id';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { REASON_MAX, REASON_MIN } from './reason-dialog';
import { useRefreshReferrer } from './use-refresh-referrer';

const CODES = ['CHECKS_REQUIRED', 'CHECKS_FAILED', 'NOT_CLOSING', 'PAYOUT_OPEN'] as const;

/**
 * Cadastrar a chave do saldo guardado (Conta RN15; 484(4)): o tipo, a chave, o CPF ou CNPJ que
 * precisa conferir com o cadastro e o motivo. Só o Admin; pede a sessão recente. A chave e o
 * documento saem da memória com o Dialog.
 */
export function ClosingKeyDialog({
  referrerId,
  name,
  returnFocusRef,
  onDone,
  onClose,
}: {
  referrerId: string;
  name: string;
  returnFocusRef: RefObject<HTMLElement | null>;
  /** Depois de cadastrar, o botão some: o foco vai para outro lugar. */
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tPlanner } = useTranslation('planner');
  const formId = useId();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const refresh = useRefreshReferrer(referrerId);
  const [pixKey, setPixKey] = useState(EMPTY_PIX_KEY);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [taxId, setTaxId] = useState('');
  const [reason, setReason] = useState('');
  const [refused, setRefused] = useState<string | null>(null);
  const lock = useRequestLock();
  const send = useAdminReferrersControllerSetClosingPixKeyV1({
    // A chave e o documento não ficam no cache das mutações.
    mutation: {
      gcTime: 0,
      onSuccess: () => {
        showToast({ tone: 'success', message: t('referrer.closing.pixKey.done') });
        refresh();
        onDone();
        onClose();
      },
      onError: (error: unknown) => {
        lock.release();
        if (isReauthRequired({ error })) return reauth();
        const code = CODES.find((item) => item === apiErrorCode({ error }));
        if (code) {
          setRefused(t(`referrer.closing.pixKey.errors.${code}`));
          if (code === 'NOT_CLOSING' || code === 'PAYOUT_OPEN') refresh();
          return;
        }
        // A chave que a API não aceita para o tipo.
        if (error instanceof ApiError && (error.status === 400 || error.status === 422)) {
          return setKeyError(invalidPixKeyMessage({ t: tPlanner, keyType: pixKey.keyType }));
        }
        showError();
      },
    },
  });
  const disabled =
    pixKey.key.trim() === '' || taxId === '' || reason.trim().length < REASON_MIN || send.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const body = pixKeyBody({ keyType: pixKey.keyType, value: pixKey.key });
    if (!body) return setKeyError(invalidPixKeyMessage({ t: tPlanner, keyType: pixKey.keyType }));
    setRefused(null);
    lock.run(() =>
      send.mutate({ id: referrerId, data: { ...body, taxId, reason: reason.trim() } }),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !send.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={returnFocusRef}
      title={t('referrer.closing.pixKey.title', { name })}
      description={t('referrer.closing.pixKey.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={send.isPending} onClick={onClose}>
            {t('weddings.reason.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={disabled}
            aria-busy={send.isPending || undefined}
          >
            {t('referrer.closing.pixKey.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-referrer__form" noValidate onSubmit={submit}>
        <PixKeyFields
          keyLabel={t('referrer.closing.pixKey.key')}
          showHelp={false}
          values={pixKey}
          onChange={(values) => {
            setPixKey(values);
            setKeyError(null);
          }}
          error={keyError}
        />
        <FormField
          label={t('referrer.closing.pixKey.taxId')}
          {...(refused && { hint: refused, hintTone: 'danger' as const })}
        >
          {({ id, describedBy }) => (
            <Input
              id={id}
              autoComplete="off"
              required
              value={taxId}
              onChange={(event) => {
                setTaxId(formatTaxId({ value: event.target.value }));
                setRefused(null);
              }}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        <FormField label={t('weddings.reason.label')} hint={t('weddings.reason.privacyHint')}>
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
