import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { amountText } from '../../features/gifts/list/gift-draft';
import type { DeclareGiftBody, GiftSignerResponse } from '../../shared/api/generated/model';
import {
  checkDeclaration,
  MESSAGE_MAX,
  rememberedGiftSigner,
  type DeclarationErrors,
  type SendError,
} from './declaration';

/**
 * O passo "3. Contem para o casal" (Presentes informados RN03; decisão 431(4)): quem assina,
 * o valor, que segue o passo 1 até o grupo escrever outro, a mensagem e o Já fiz o Pix. O que
 * foi escrito fica na tela depois de uma recusa e depois do Desfazer (431(5)).
 */
export function DeclareStep({
  slug,
  signers,
  suggestedCents,
  failure,
  sending,
  onSend,
}: {
  slug: string;
  signers: readonly GiftSignerResponse[];
  suggestedCents: number | null;
  failure: { fields: DeclarationErrors } | { notice: SendError } | null;
  sending: boolean;
  onSend: (body: DeclareGiftBody) => void;
}) {
  const { t } = useTranslation('publicSite');
  const headingId = useId();
  const ids = {
    signerName: useId(),
    signerHelp: useId(),
    signerError: useId(),
    amount: useId(),
    amountHint: useId(),
    message: useId(),
    messageCount: useId(),
    messageError: useId(),
  };
  const [signer, setSigner] = useState(() =>
    rememberedGiftSigner({ slug, ids: signers.map((guest) => guest.id) }),
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<DeclarationErrors>({});
  const form = useRef<HTMLFormElement>(null);
  const amount = typed ?? (suggestedCents === null ? '' : amountText({ cents: suggestedCents }));
  // Quem saiu do grupo deixa de estar marcado quando a lista é relida (SIGNER_INVALID).
  const chosen = signers.some((guest) => guest.id === signer) ? signer : null;
  const fields = failure && 'fields' in failure ? failure.fields : {};
  const shown: DeclarationErrors = { ...fields, ...errors };

  useEffect(() => {
    if (!failure || !('fields' in failure)) return;
    form.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"] input, [aria-invalid="true"]')
      ?.focus();
  }, [failure]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = checkDeclaration({ draft: { signer: chosen, amount, message } });
    if ('errors' in result) {
      setErrors(result.errors);
      const target = result.errors.signer
        ? `input[name="${ids.signerName}"]`
        : result.errors.amount
          ? `[id="${ids.amount}"]`
          : `[id="${ids.message}"]`;
      form.current?.querySelector<HTMLElement>(target)?.focus();
      return;
    }
    setErrors({});
    onSend(result.body);
  }

  const clear = (field: keyof DeclarationErrors) =>
    setErrors((current) => ({ ...current, [field]: undefined }));

  return (
    <form
      ref={form}
      className="kore-site-gift-dialog__step"
      aria-labelledby={headingId}
      noValidate
      onSubmit={submit}
    >
      <h3 id={headingId} className="kore-site-gift-dialog__step-title">
        {t('gifts.declare.title')}
      </h3>
      <fieldset
        className="kore-site-rsvp__signer"
        aria-invalid={shown.signer ? true : undefined}
        aria-describedby={shown.signer ? `${ids.signerError} ${ids.signerHelp}` : ids.signerHelp}
      >
        <legend className="kore-site-rsvp__name">{t('gifts.declare.signer')}</legend>
        <div className="kore-site-rsvp__pills">
          {signers.map((guest) => (
            <label
              key={guest.id}
              className="kore-site-rsvp__option"
              data-checked={chosen === guest.id}
            >
              <input
                type="radio"
                name={ids.signerName}
                className="kore-site-rsvp__radio"
                checked={chosen === guest.id}
                onChange={() => {
                  setSigner(guest.id);
                  clear('signer');
                }}
              />
              {/* Só o primeiro nome, como no Confirmar presença (232(5)). */}
              {guest.name.split(' ')[0]}
            </label>
          ))}
        </div>
        {shown.signer && (
          <p id={ids.signerError} className="kore-site-rsvp__error" role="alert">
            {t(`gifts.declare.errors.${shown.signer}`)}
          </p>
        )}
        <p id={ids.signerHelp} className="kore-site-rsvp__help">
          {t('gifts.declare.signerHelp')}
        </p>
      </fieldset>

      <div className="kore-site-rsvp__field">
        <label className="kore-site-rsvp__label" htmlFor={ids.amount}>
          {t('gifts.declare.amount')}
        </label>
        <input
          id={ids.amount}
          className="kore-site-rsvp__input"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          aria-invalid={shown.amount ? true : undefined}
          aria-describedby={ids.amountHint}
          onChange={(event) => {
            setTyped(event.target.value);
            clear('amount');
          }}
        />
        <p
          id={ids.amountHint}
          className={shown.amount ? 'kore-site-rsvp__error' : 'kore-site-rsvp__help'}
          {...(shown.amount && { role: 'alert' })}
        >
          {shown.amount ? t(`gifts.declare.errors.${shown.amount}`) : t('gifts.declare.amountHelp')}
        </p>
      </div>

      <div className="kore-site-rsvp__field">
        <label className="kore-site-rsvp__label" htmlFor={ids.message}>
          {t('gifts.declare.message')}
        </label>
        <textarea
          id={ids.message}
          className="kore-site-rsvp__input kore-site-gift-dialog__message"
          rows={4}
          placeholder={t('gifts.declare.messagePlaceholder')}
          value={message}
          aria-invalid={shown.message ? true : undefined}
          aria-describedby={
            shown.message ? `${ids.messageError} ${ids.messageCount}` : ids.messageCount
          }
          onChange={(event) => {
            setMessage(event.target.value);
            clear('message');
          }}
        />
        {shown.message && (
          <p id={ids.messageError} className="kore-site-rsvp__error" role="alert">
            {t(`gifts.declare.errors.${shown.message}`)}
          </p>
        )}
        <p id={ids.messageCount} className="kore-site-rsvp__help">
          {t('gifts.declare.counter', { n: message.trim().length, max: MESSAGE_MAX })}
        </p>
      </div>

      {failure && 'notice' in failure && (
        <p className="kore-site-rsvp__notice" role="alert">
          {t(`gifts.declare.errors.${failure.notice}`)}
        </p>
      )}
      <button
        type="submit"
        className="kore-site-rsvp__submit"
        disabled={sending}
        aria-busy={sending}
      >
        {sending && <span className="kore-site-rsvp__spinner" aria-hidden="true" />}
        {t('gifts.declare.send')}
      </button>
    </form>
  );
}
