import { Alert, Button, Checkbox, Dialog, Input, Textarea, useToast } from '@kore-io/design';
import { useId, useState, type FormEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { useAdminWeddingsControllerChangeAccessEmailV1 } from '../../../shared/api/generated/admin/admin';
import { useMeControllerMeV1 } from '../../../shared/api/generated/me/me';
import { ApiError, apiErrorCode } from '../../../shared/api/http-client';
import { FormField } from '../../../shared/components/form-field';
import { isValidEmail } from '../../access/email';
import { useGenericErrorToast } from '../layout/use-generic-error-toast';
import { useRefreshAccessEmail } from './use-refresh-access-email';
import { useReturnFocus } from './use-return-focus';
import { useOneRequest } from '../../../shared/hooks/use-one-request';

const REASON_MIN = 10;
const REASON_MAX = 500;
const EMAIL_MAX = 254;
const DIGITS = 4;

/** A recusa que fica no Dialog; só a conferência errada deixa tentar de novo. */
type Refusal = 'checksFailed' | 'locked' | 'limit' | 'adminOnly';

/**
 * Trocar o e-mail de acesso de uma pessoa do casal (Backoffice - acesso RN09; Voz; decisões
 * 123 (D7), 253 e 264(A)): as 3 confirmações com o casal (os 4 dígitos só quando há pagamento;
 * quem confere é o servidor), o novo e-mail e o motivo.
 */
export function AccessEmailDialog({
  weddingId,
  userId,
  name,
  payerCheck,
  locked,
  openerRef,
  fallbackRef,
  onClose,
}: {
  weddingId: string;
  userId: string;
  name: string;
  /** Há pagamento: pede os 4 últimos do CPF de quem pagou. */
  payerCheck: boolean;
  /** A troca deste casamento está travada. */
  locked: boolean;
  openerRef: RefObject<HTMLButtonElement | null>;
  /** O bloco, para o foco quando o botão fica desabilitado. */
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation('admin');
  const { t: tAccess } = useTranslation('access');
  const me = useMeControllerMeV1();
  const { showToast } = useToast();
  const showError = useGenericErrorToast();
  const refresh = useRefreshAccessEmail({ weddingId });
  const formId = useId();
  const focus = useReturnFocus({ opener: openerRef, fallback: fallbackRef });
  const [dateAndCity, setDateAndCity] = useState(false);
  const [partnerName, setPartnerName] = useState(false);
  const [digits, setDigits] = useState('');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<'invalid' | 'inUse' | null>(null);
  const [reason, setReason] = useState('');
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const change = useOneRequest(
    useAdminWeddingsControllerChangeAccessEmailV1({
      mutation: {
        // Fecha com a ficha já relida: o foco vai para o que ficou habilitado.
        onSuccess: async () => {
          showToast({ tone: 'success', message: t('wedding.accessEmail.done') });
          // Para o suporte, a próxima troca desta pessoa passa a ser só do Admin.
          if (me.data?.user.platformRole !== 'admin') focus.abandon();
          await refresh();
          onClose();
        },
        onError: (error: unknown) => {
          const code = apiErrorCode({ error });
          if (code === 'EMAIL_IN_USE') return setEmailError('inUse');
          const refused = refusalOf({ error });
          if (refused) {
            setRefusal(refused);
            if (refused === 'locked' || refused === 'adminOnly') focus.abandon();
            void refresh();
            return;
          }
          showError();
          // Há um pagamento que a ficha não mostrava: ela relê e pede os 4 dígitos.
          if (code === 'CHECKS_REQUIRED') void refresh();
          if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
            void refresh();
            onClose();
          }
        },
      },
    }),
  );

  const shown: Refusal | null = locked ? 'locked' : refusal;
  const blocked = shown !== null && shown !== 'checksFailed';
  // O Admin não pede a liberação a si mesmo (decisão 400).
  const message =
    shown === 'locked' && me.data?.user.platformRole === 'admin' ? 'lockedAdmin' : shown;
  const disabled =
    !dateAndCity ||
    !partnerName ||
    (payerCheck && digits.length !== DIGITS) ||
    email.trim() === '' ||
    reason.trim().length < REASON_MIN ||
    blocked ||
    change.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const newEmail = email.trim();
    if (!isValidEmail({ email: newEmail })) return setEmailError('invalid');
    setRefusal(null);
    change.mutate({
      id: weddingId,
      data: {
        userId,
        newEmail,
        checks: { eventDateAndCity: dateAndCity, partnerName },
        ...(payerCheck && { payerLast4: digits }),
        reason: reason.trim(),
      },
    });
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
      description={t('wedding.accessEmail.description')}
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
      <form id={formId} className="kore-admin-access-email" noValidate onSubmit={submit}>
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
        {payerCheck ? (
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
        <FormField
          label={t('wedding.accessEmail.newEmail')}
          {...(emailError && {
            hint:
              emailError === 'inUse'
                ? t('wedding.accessEmail.inUse')
                : tAccess('signIn.emailInvalid'),
            hintTone: 'danger' as const,
          })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              required
              autoComplete="off"
              maxLength={EMAIL_MAX}
              value={email}
              invalid={invalid}
              onChange={(event) => {
                setEmail(event.target.value);
                setEmailError(null);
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
        {message && (
          <Alert tone={message === 'checksFailed' ? 'danger' : 'warning'} role="alert">
            {t(`wedding.accessEmail.${message}`)}
          </Alert>
        )}
      </form>
    </Dialog>
  );
}

/** A recusa com texto próprio; nula no que cai no aviso genérico. */
function refusalOf({ error }: { error: unknown }): Refusal | null {
  const code = apiErrorCode({ error });
  if (code === 'CHECKS_FAILED') return 'checksFailed';
  if (code === 'ACCESS_EMAIL_LOCKED') return 'locked';
  // O 429 do limite diário traz o retryAt; o do limite de requisições, não.
  if (code === 'RATE_LIMITED') {
    return (error as ApiError<{ retryAt?: string }>).body.retryAt ? 'limit' : null;
  }
  // A 2ª troca em 7 dias pedida pelo suporte (402(2)); o ACTION_NOT_ALLOWED é o genérico.
  if (code === 'ACCESS_EMAIL_CHANGE_TOO_SOON') return 'adminOnly';
  return null;
}
