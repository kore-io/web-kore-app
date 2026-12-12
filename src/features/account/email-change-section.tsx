import { useFrozenAction } from './freeze/use-account-freeze';
import { ActionReason } from './freeze/frozen-notice';
import { Alert, Button, CodeInput, Input } from '@kore-io/design';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MeUserResponse } from '../../shared/api/generated/model';
import { FormField } from '../../shared/components/form-field';
import { dayMonthTimeIn } from '../../shared/date-texts';
import { CODE_LENGTH, formatCountdown } from '../access/components/sign-in-code-step';
import { useEmailChange } from './use-email-change';

/**
 * A troca do e-mail de acesso (Conta RN01; Pena W1), na Minha conta e em Configurações ›
 * Acesso: o e-mail atual, o e-mail novo, o código que chega nele e o aviso de trocado. Sem
 * `emailChange` (conta que não troca por aqui), a seção não aparece; com `availableAt`, o
 * botão fica `aria-disabled` com a data (o limite de 7 dias).
 */
export function EmailChangeSection({ user }: { user: MeUserResponse }) {
  const { t } = useTranslation('account');
  const { t: tAccess } = useTranslation('access');
  const change = useEmailChange({ currentEmail: user.email });
  const freeze = useFrozenAction();
  const [code, setCode] = useState('');
  const [lastResetKey, setLastResetKey] = useState(change.codeResetKey);
  if (change.codeResetKey !== lastResetKey) {
    setLastResetKey(change.codeResetKey);
    setCode('');
  }
  if (!user.emailChange) return null;

  const { availableAt, cancelableUntil } = user.emailChange;
  const now = new Date();
  const when = (at: string) => dayMonthTimeIn({ at, timezone: null, now });
  const tooSoon = availableAt !== null && Date.parse(availableAt) > now.getTime();

  function submitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tooSoon) return;
    const typed = new FormData(event.currentTarget).get('email');
    change.submitEmail({ email: typeof typed === 'string' ? typed : '' });
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (code.length === CODE_LENGTH) change.submitCode({ code });
  }

  const notice = change.notice && (
    <Alert
      tone={change.notice.tone}
      role="alert"
      {...(change.notice.title !== undefined && { title: change.notice.title })}
    >
      {change.notice.text}
    </Alert>
  );

  if (change.step === 'done') {
    // O prazo vem do /me relido depois da troca; antes dele, a linha não aparece.
    const until =
      cancelableUntil !== null && Date.parse(cancelableUntil) > now.getTime()
        ? cancelableUntil
        : null;
    return (
      <section className="kore-account__section" aria-labelledby="kore-email-change-done">
        <h2 id="kore-email-change-done" className="kore-account__title">
          {t('emailChange.done.title')}
        </h2>
        <Alert tone="success" role="status">
          {t('emailChange.done.description', { email: change.changedEmail })}
        </Alert>
        <p className="kore-account__text">{t('emailChange.done.cancelable')}</p>
        {until && (
          <p className="kore-account__text">
            {t('emailChange.done.limits', { dateTime: when(until) })}
          </p>
        )}
      </section>
    );
  }

  if (change.step === 'code') {
    const canResend = change.resendSecondsLeft === 0;
    return (
      <section className="kore-account__section" aria-labelledby="kore-email-change-code">
        <h2 id="kore-email-change-code" className="kore-account__title">
          {t('emailChange.code.title')}
        </h2>
        <p className="kore-account__text">
          {t('emailChange.code.description', { email: change.email })}
        </p>
        <form className="kore-account__form" onSubmit={submitCode} noValidate>
          <FormField label={t('emailChange.code.label')}>
            {() => (
              <CodeInput
                length={CODE_LENGTH}
                value={code}
                onValueChange={({ value }) => setCode(value)}
                aria-label={t('emailChange.code.label')}
                digitLabel={({ index, length }) =>
                  tAccess('code.digitLabel', { n: index + 1, length })
                }
                invalid={change.codeInvalid}
              />
            )}
          </FormField>
          {notice}
          <Button
            type="submit"
            size="lg"
            className="kore-account__submit"
            disabled={code.length < CODE_LENGTH || change.submitting}
            {...freeze.props({ id: 'kore-email-change-frozen' })}
          >
            {t('emailChange.code.submit')}
          </Button>
          <ActionReason action={freeze} id="kore-email-change-frozen" />
        </form>
        <div className="kore-account__links">
          <button
            type="button"
            className="kore-account__link"
            disabled={!canResend}
            onClick={change.resend}
            {...freeze.props({ id: 'kore-email-change-frozen' })}
          >
            {canResend || change.resendSecondsLeft === null
              ? tAccess('code.resend')
              : tAccess('code.resendIn', {
                  time: formatCountdown({ seconds: change.resendSecondsLeft }),
                })}
          </button>
          <button type="button" className="kore-account__link" onClick={change.useOtherEmail}>
            {t('emailChange.code.otherEmail')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="kore-account__section" aria-labelledby="kore-email-change">
      <h2 id="kore-email-change" className="kore-account__title">
        {t('emailChange.title')}
      </h2>
      <dl className="kore-account__current">
        <dt className="kore-account__label">{t('emailChange.current')}</dt>
        <dd className="kore-account__value">{user.email}</dd>
      </dl>
      <p className="kore-account__text">{t('emailChange.description')}</p>
      <form className="kore-account__form" onSubmit={submitEmail} noValidate>
        {change.notice ? notice : null}
        <FormField
          label={t('emailChange.newEmail')}
          {...(change.emailError !== undefined && {
            hint: change.emailError,
            hintTone: 'danger' as const,
          })}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              defaultValue={change.email}
              invalid={invalid}
              {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
            />
          )}
        </FormField>
        {tooSoon && availableAt !== null && (
          <p className="kore-account__hint" id="kore-email-change-too-soon">
            {t('emailChange.tooSoon', { dateTime: when(availableAt) })}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="kore-account__submit"
          aria-disabled={tooSoon || undefined}
          {...(tooSoon && { 'aria-describedby': 'kore-email-change-too-soon' })}
          disabled={change.submitting}
          {...freeze.props({
            id: 'kore-email-change-frozen',
            ...(tooSoon && { describedBy: 'kore-email-change-too-soon' }),
          })}
        >
          {t('emailChange.submit')}
        </Button>
        <ActionReason action={freeze} id="kore-email-change-frozen" />
      </form>
    </section>
  );
}
