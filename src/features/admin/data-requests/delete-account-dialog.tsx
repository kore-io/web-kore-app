import { Alert, Button, Checkbox, Dialog, Input, Textarea, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getAdminDataSubjectControllerListV1QueryKey,
  getAdminInsightsControllerAlertsV1QueryKey,
  useAdminDataSubjectControllerRequestDeletionV1,
} from '../../../shared/api/generated/admin/admin';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { dayMonthIn, dayMonthTimeIn, oneDot } from '../../../shared/date-texts';
import { useRequestLock } from '../../../shared/hooks/use-request-lock';
import { isReauthRequired } from '../../access/reauth';
import { dayIn } from '../../billing/payments/payments-texts';
import { formatTaxId } from '../../planner/payout-data/tax-id';
import { useAdminReauth } from '../layout/use-admin-reauth';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { REASON_MAX, REASON_MIN } from '../referrer/reason-dialog';
import { useReturnFocus } from '../wedding/use-return-focus';
import { BRASILIA } from '../wedding/wedding-texts';

const DIGITS = 4;
const TAX_ID_MAX = 20;

/** O que o Admin confere com a pessoa, conforme o que a conta tem (RN18; D10). */
export type DeletionChecks =
  { kind: 'couple'; weddingId: string; payerCheck: boolean } | { kind: 'referrer'; taxId: boolean };

const REFUSALS = [
  'CHECKS_REQUIRED',
  'CHECKS_FAILED',
  'LAST_ADMIN',
  'ACCOUNT_DELETION_NOT_ALLOWED',
  'ACCOUNT_DELETION_SCHEDULED',
  'RECENT_ACCESS_CHANGE',
  'USER_NOT_FOUND',
] as const;
type Refusal = { code: (typeof REFUSALS)[number]; availableAt?: string };

/**
 * Excluir a conta de quem pediu pelo canal de privacidade ou não consegue entrar (Conta RN18):
 * as conferências, o motivo e o dia em que o pedido chegou. O mesmo pedido do app, com os
 * mesmos 7 dias; quem confere é o servidor.
 */
export function DeleteAccountDialog({
  userId,
  name,
  checks,
  openerRef,
  fallbackRef,
  onDone,
  onClose,
}: {
  userId: string;
  name: string;
  checks: DeletionChecks;
  openerRef: RefObject<HTMLButtonElement | null>;
  /** Para o foco quando o botão some. */
  fallbackRef: RefObject<HTMLElement | null>;
  /** Relê a tela que abriu o diálogo. */
  onDone: () => unknown;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const reauth = useAdminReauth();
  const queryClient = useQueryClient();
  const formId = useId();
  const focus = useReturnFocus({ opener: openerRef, fallback: fallbackRef });
  const [dateAndCity, setDateAndCity] = useState(false);
  const [partnerName, setPartnerName] = useState(false);
  const [digits, setDigits] = useState('');
  const [taxId, setTaxId] = useState('');
  const [reason, setReason] = useState('');
  const [receivedAt, setReceivedAt] = useState('');
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // Quem é do casal e também indica tem o documento conferido, e a ficha do casamento não diz
  // disso: a recusa por falta de conferência mostra o campo.
  const [askTaxId, setAskTaxId] = useState(false);
  // Hoje em Brasília, o mesmo dia que a API usa para recusar o futuro.
  const [today] = useState(() => dayIn({ at: new Date().toISOString(), timezone: BRASILIA }));
  const future = receivedAt > today;

  /** A tela atrás, a fila e os alertas passam a dizer do pedido. */
  const reread = () =>
    Promise.all([
      onDone(),
      queryClient.invalidateQueries({ queryKey: getAdminDataSubjectControllerListV1QueryKey() }),
      queryClient.invalidateQueries({ queryKey: getAdminInsightsControllerAlertsV1QueryKey() }),
    ]);

  const lock = useRequestLock();
  const request = useAdminDataSubjectControllerRequestDeletionV1({
    mutation: {
      onSuccess: async ({ accessEndsAt }) => {
        const date = dayMonthIn({ at: accessEndsAt, timezone: BRASILIA, now: new Date() });
        showToast({
          tone: 'success',
          message: oneDot(t('accountDeletion.done', { date })),
        });
        // O botão dá lugar ao estado do pedido.
        focus.abandon();
        await reread();
        onClose();
      },
      onError: (error: unknown) => {
        lock.release();
        if (isReauthRequired({ error })) return reauth();
        const code = REFUSALS.find((item) => item === apiErrorCode({ error }));
        if (!code) return showError();
        const availableAt = (error as ApiError<{ availableAt?: string }>).body?.availableAt;
        // Sem a data não há o que dizer da janela do Cancelar: o aviso genérico.
        if (code === 'RECENT_ACCESS_CHANGE' && !availableAt) return showError();
        setRefusal({ code, ...(availableAt && { availableAt }) });
        if (code === 'CHECKS_REQUIRED' && checks.kind === 'couple') setAskTaxId(true);
        // A ficha estava velha: relê, e o diálogo fica com o aviso.
        if (code !== 'CHECKS_FAILED' && code !== 'LAST_ADMIN') void reread();
      },
    },
  });

  // Pela ficha do indicador, faltar conferência quer dizer que a pessoa também tem um casamento,
  // e as conferências dele só existem na ficha do casamento (decisão 489).
  const elsewhere = checks.kind === 'referrer' && refusal?.code === 'CHECKS_REQUIRED';
  // O que não muda com outra tentativa fecha o envio.
  const blocked =
    elsewhere ||
    (refusal !== null && refusal.code !== 'CHECKS_FAILED' && refusal.code !== 'CHECKS_REQUIRED');
  const checked =
    checks.kind === 'couple'
      ? dateAndCity && partnerName && (!checks.payerCheck || digits.length === DIGITS)
      : !checks.taxId || taxId.trim() !== '';
  const disabled =
    !checked || reason.trim().length < REASON_MIN || future || blocked || request.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    setRefusal(null);
    lock.run(() =>
      request.mutate({
        id: userId,
        data: {
          reason: reason.trim(),
          ...(checks.kind === 'couple'
            ? {
                weddingId: checks.weddingId,
                checks: { eventDateAndCity: dateAndCity, partnerName },
                ...(checks.payerCheck && { payerLast4: digits }),
                ...(taxId.trim() && { taxId: taxId.trim() }),
              }
            : checks.taxId && { taxId: taxId.trim() }),
          ...(receivedAt && { receivedAt }),
        },
      }),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !request.isPending) onClose();
      }}
      role="dialog"
      stackActions
      returnFocusRef={focus.ref}
      title={t('accountDeletion.title', { name })}
      description={t('accountDeletion.description')}
      actions={
        <>
          <Button type="button" variant="secondary" disabled={request.isPending} onClick={onClose}>
            {t('accountDeletion.cancel')}
          </Button>
          <Button
            type="submit"
            variant="destructive"
            form={formId}
            disabled={disabled}
            aria-busy={request.isPending || undefined}
          >
            {t('accountDeletion.confirm')}
          </Button>
        </>
      }
    >
      <form id={formId} className="kore-admin-access-email" noValidate onSubmit={submit}>
        {checks.kind === 'couple' && (
          <>
            <div className="kore-admin-access-email__checks">
              <Checkbox
                checked={dateAndCity}
                onChange={(event) => setDateAndCity(event.target.checked)}
              >
                {t('wedding.accessEmail.dateAndCity')}
              </Checkbox>
              <Checkbox
                checked={partnerName}
                onChange={(event) => setPartnerName(event.target.checked)}
              >
                {t('wedding.accessEmail.partnerName')}
              </Checkbox>
            </div>
            {checks.payerCheck ? (
              <FormField label={t('wedding.accessEmail.digits')}>
                {({ id }) => (
                  <Input
                    id={id}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    value={digits}
                    onChange={(event) =>
                      setDigits(event.target.value.replace(/\D/g, '').slice(0, DIGITS))
                    }
                  />
                )}
              </FormField>
            ) : (
              <p className="kore-admin-wedding__text">{t('wedding.accessEmail.noPayment')}</p>
            )}
          </>
        )}
        {(askTaxId || (checks.kind === 'referrer' && checks.taxId)) && (
          <FormField label={t('accountDeletion.taxId')}>
            {({ id }) => (
              <Input
                id={id}
                required={!askTaxId}
                autoComplete="off"
                maxLength={TAX_ID_MAX}
                value={taxId}
                onChange={(event) => setTaxId(formatTaxId({ value: event.target.value }))}
              />
            )}
          </FormField>
        )}
        <FormField label={t('accountDeletion.reason')} hint={t('weddings.reason.privacyHint')}>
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
        <FormField
          label={t('accountDeletion.receivedAt')}
          optionalText={t('accountDeletion.optional')}
          hint={t(future ? 'accountDeletion.receivedAtFuture' : 'accountDeletion.receivedAtHint')}
          hintTone={future ? 'danger' : 'neutral'}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              max={today}
              value={receivedAt}
              invalid={invalid}
              onChange={(event) => setReceivedAt(event.target.value)}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        {refusal && (
          <Alert tone={refusal.code === 'RECENT_ACCESS_CHANGE' ? 'warning' : 'danger'} role="alert">
            {refusal.code === 'RECENT_ACCESS_CHANGE' && refusal.availableAt
              ? oneDot(
                  t('accountDeletion.error.RECENT_ACCESS_CHANGE', {
                    dateTime: dayMonthTimeIn({
                      at: refusal.availableAt,
                      timezone: BRASILIA,
                      now: new Date(),
                    }),
                  }),
                )
              : t(
                  elsewhere
                    ? 'accountDeletion.error.CHECKS_REQUIRED_REFERRER'
                    : `accountDeletion.error.${refusal.code}`,
                )}
          </Alert>
        )}
      </form>
    </Dialog>
  );
}
