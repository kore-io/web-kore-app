import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { GIFT_MAX_CENTS, GIFT_MIN_CENTS, parseAmount } from '../../features/gifts/list/gift-draft';
import { QrBlobImage } from '../../features/gifts/pix-key/qr-blob-image';
import type {
  GiftPixCodeResponse,
  GiftSignerResponse,
  PublicGiftResponse,
} from '../../shared/api/generated/model';
import type { IdempotencyKeys } from '../../shared/idempotency';
import { formatRulePrice } from '../../shared/money';
import { useRequestLock } from '../../shared/hooks/use-request-lock';
import { InformedState, PreviousDeclaration, Withdrawn } from './declaration-states';
import { DeclareStep } from './declare-step';
import { useDeclarations } from './use-declarations';
import type { SendError, WithdrawError } from './declaration';
import { usePixCode, type PixCodeError, type PixCodeRequest } from './use-pix-code';

/** Os erros que dizem que a lista ou o site mudaram: ao fechar, a página os relê (RN10). */
const CHANGED: readonly string[] = [
  'giftNotFound',
  'giftLeft',
  'declarationGone',
  'noKey',
  'siteGone',
  'linkInvalid',
] satisfies (PixCodeError | SendError | WithdrawError)[];

/**
 * O modal Dar presente (Presentes no site RN05 a RN07 e RN10; decisão 421(2)): `<dialog>`
 * nativo, com o foco no título; o Esc e o Fechar o fecham. No item, o código sai ao abrir;
 * na cota, só no Gerar código Pix, e mudar o valor tira o código anterior da tela. Para o
 * grupo identificado, o passo 3 avisa o casal, e o estado informado toma o lugar dos passos.
 */
export function GiftDialog({
  slug,
  gift,
  visitor,
  signers,
  timezone,
  keys,
  onClose,
}: {
  slug: string;
  gift: PublicGiftResponse;
  visitor: boolean;
  /** Quem pode assinar o aviso; nulo fora do grupo identificado. */
  signers: readonly GiftSignerResponse[] | null;
  timezone: string;
  keys: IdempotencyKeys;
  onClose: () => void;
}) {
  const { t } = useTranslation('publicSite');
  const queryClient = useQueryClient();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [request, setRequest] = useState<PixCodeRequest | null>(
    gift.kind === 'item' ? { amountCents: null, attempt: 0 } : null,
  );
  const { code, generating, error } = usePixCode({ slug, giftId: gift.id, request });
  // Um clique, um pedido (430): cada código conta no limite por IP (Presentes no site RN08),
  // e o segundo clique chega antes de o botão redesenhar desabilitado.
  const asking = useRequestLock();
  useEffect(() => {
    if (!generating) asking.release();
  }, [generating, asking]);

  function ask(next: (current: PixCodeRequest | null) => PixCodeRequest | null) {
    asking.run(() => setRequest(next));
  }
  const [chosenCents, setChosenCents] = useState<number | null>(null);
  const declarations = useDeclarations({ slug, giftId: gift.id, keys });
  const { sent, failure, withdrawError, withdrawn } = declarations;
  const previous =
    gift.myDeclaration && !withdrawn.includes(gift.myDeclaration.id) ? gift.myDeclaration : null;
  const undo = {
    withdrawing: declarations.withdrawing,
    error: withdrawError,
    onWithdraw: declarations.withdraw,
  };

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    title.current?.focus();
  }, []);

  function closed() {
    const failures = [error, failure && 'notice' in failure ? failure.notice : null, withdrawError];
    if (failures.some((one) => one && CHANGED.includes(one))) {
      void queryClient.invalidateQueries({ queryKey: ['public-gifts', slug] });
      void queryClient.invalidateQueries({ queryKey: ['public-site', slug] });
    }
    onClose();
  }

  const again = () => ask((current) => current && { ...current, attempt: current.attempt + 1 });

  return (
    <dialog
      ref={dialog}
      className="kore-site-gift-dialog"
      aria-labelledby={titleId}
      onClose={closed}
    >
      <div className="kore-site-gift-dialog__frame">
        <button
          type="button"
          className="kore-site-gift-dialog__close"
          aria-label={t('gifts.dialog.close')}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </button>
        <h2 ref={title} id={titleId} className="kore-site-gift-dialog__title" tabIndex={-1}>
          {gift.title}
        </h2>
        {gift.description && <p className="kore-site-gift-dialog__text">{gift.description}</p>}

        {/* Escondidos, e não desmontados: o Desfazer volta ao que estava na tela (431(5)). */}
        <div className="kore-site-gift-dialog__steps" hidden={sent !== null}>
          {gift.kind === 'item' ? (
            <section className="kore-site-gift-dialog__step">
              <h3 className="kore-site-gift-dialog__step-title">
                {t('gifts.dialog.confirmValue')}
              </h3>
              <p className="kore-site-gift-dialog__value">
                {gift.amountCents !== null && formatRulePrice({ cents: gift.amountCents })}
              </p>
            </section>
          ) : (
            <AmountStep
              suggestions={gift.suggestedAmountsCents ?? []}
              generating={generating}
              onChange={(amountCents) => {
                // Outro valor é outro pedido, mesmo com o anterior ainda a caminho.
                asking.release();
                setRequest(null);
                setChosenCents(amountCents);
              }}
              onGenerate={(amountCents) => {
                setChosenCents(amountCents);
                ask((current) => ({ amountCents, attempt: (current?.attempt ?? 0) + 1 }));
              }}
            />
          )}

          {request && (
            <section className="kore-site-gift-dialog__step">
              <h3 className="kore-site-gift-dialog__step-title">{t('gifts.dialog.pay')}</h3>
              <p className="kore-site-gift-dialog__text">{t('gifts.dialog.payHelp')}</p>
              {generating && (
                <div className="kore-site-gift-dialog__generating" role="status">
                  <span className="kore-site-gift-dialog__spinner" aria-hidden="true" />
                  <span className="kore-site-rsvp__hidden">{t('gifts.dialog.generating')}</span>
                </div>
              )}
              {error && (
                <>
                  <p className="kore-site-rsvp__notice" role="alert">
                    {t(`gifts.dialog.errors.${error}`)}
                  </p>
                  {(error === 'network' || error === 'rateLimited') && (
                    <button type="button" className="kore-site-rsvp__secondary" onClick={again}>
                      {t('gifts.retry')}
                    </button>
                  )}
                </>
              )}
              {code && !error && <PixCode key={code.copyPaste} code={code} />}
            </section>
          )}
          {signers && (
            <>
              {declarations.justWithdrawn && <Withdrawn key={withdrawn.length} />}
              {previous && (
                <PreviousDeclaration declaration={previous} timezone={timezone} {...undo} />
              )}
              <DeclareStep
                slug={slug}
                signers={signers}
                suggestedCents={gift.kind === 'item' ? gift.amountCents : chosenCents}
                failure={failure}
                sending={declarations.sending}
                onSend={declarations.send}
              />
            </>
          )}
        </div>
        {sent && <InformedState declaration={sent} signers={signers ?? []} {...undo} />}

        {visitor && <p className="kore-site-gift-dialog__visitor">{t('gifts.dialog.visitor')}</p>}
      </div>
    </dialog>
  );
}

/** O passo 1 da cota (RN06): uma sugestão ou outro valor, e o Gerar código Pix. */
function AmountStep({
  suggestions,
  generating,
  onChange,
  onGenerate,
}: {
  suggestions: readonly number[];
  generating: boolean;
  /** O valor marcado ou escrito, quando vale; o passo 3 o segue (431(4)). */
  onChange: (amountCents: number | null) => void;
  onGenerate: (amountCents: number) => void;
}) {
  const { t } = useTranslation('publicSite');
  const headingId = useId();
  const inputId = useId();
  const errorId = useId();
  const [choice, setChoice] = useState<number | 'other' | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<'amountMissing' | 'amountRange' | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function change(next: { choice: number | 'other'; text: string }) {
    setChoice(next.choice);
    setText(next.text);
    setError(null);
    if (typeof next.choice === 'number') return onChange(next.choice);
    const parsed = parseAmount({ text: next.text });
    onChange(parsed.kind === 'ok' ? parsed.cents : null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (typeof choice === 'number') return onGenerate(choice);
    const parsed = parseAmount({ text: choice === 'other' ? text : '' });
    const failure =
      parsed.kind === 'empty'
        ? 'amountMissing'
        : parsed.kind === 'invalid' ||
            parsed.cents < GIFT_MIN_CENTS ||
            parsed.cents > GIFT_MAX_CENTS
          ? 'amountRange'
          : null;
    setError(failure);
    if (failure) return input.current?.focus();
    if (parsed.kind === 'ok') onGenerate(parsed.cents);
  }

  const options = [...suggestions, 'other' as const];
  return (
    <form className="kore-site-gift-dialog__step" onSubmit={submit} noValidate>
      <h3 id={headingId} className="kore-site-gift-dialog__step-title">
        {t('gifts.dialog.chooseValue')}
      </h3>
      <div
        className="kore-site-gift-dialog__options"
        role="radiogroup"
        aria-labelledby={headingId}
        {...(error && choice === null && { 'aria-describedby': errorId })}
      >
        {options.map((option) => (
          <label key={option} className="kore-site-gift-dialog__option">
            <input
              type="radio"
              name={headingId}
              className="kore-site-rsvp__hidden"
              checked={choice === option}
              onChange={() => change({ choice: option, text })}
            />
            <span>
              {option === 'other'
                ? t('gifts.dialog.otherValue')
                : formatRulePrice({ cents: option })}
            </span>
          </label>
        ))}
      </div>
      {choice === 'other' && (
        <div className="kore-site-rsvp__field">
          <label className="kore-site-rsvp__label" htmlFor={inputId}>
            {t('gifts.dialog.amountField')}
          </label>
          <input
            ref={input}
            id={inputId}
            className="kore-site-rsvp__input"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            aria-invalid={error !== null}
            {...(error && { 'aria-describedby': errorId })}
            onChange={(event) => change({ choice: 'other', text: event.target.value })}
          />
        </div>
      )}
      {error && (
        <p id={errorId} className="kore-site-rsvp__error" role="alert">
          {t(`gifts.dialog.errors.${error}`)}
        </p>
      )}
      <button
        type="submit"
        className="kore-site-rsvp__submit"
        disabled={generating}
        aria-busy={generating}
      >
        {t('gifts.dialog.generate')}
      </button>
    </form>
  );
}

/** O QR em fundo claro, o copia e cola, o Copiar código e o aviso do titular (RN05). */
function PixCode({ code }: { code: GiftPixCodeResponse }) {
  const { t } = useTranslation('publicSite');
  const copyId = useId();
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code.copyPaste);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  }

  return (
    <>
      <QrBlobImage
        svg={code.qrSvg}
        alt={t('gifts.dialog.qrAlt', { value: formatRulePrice({ cents: code.amountCents }) })}
        className="kore-site-gift-dialog__qr"
      />
      <div className="kore-site-rsvp__field">
        <label className="kore-site-rsvp__label" htmlFor={copyId}>
          {t('gifts.dialog.copyPaste')}
        </label>
        <textarea
          id={copyId}
          className="kore-site-rsvp__input kore-site-gift-dialog__code"
          rows={5}
          readOnly
          value={code.copyPaste}
          onFocus={(event) => event.target.select()}
        />
      </div>
      <button type="button" className="kore-site-rsvp__submit" onClick={() => void copyCode()}>
        {copy === 'copied' ? t('gifts.dialog.copied') : t('gifts.dialog.copy')}
      </button>
      <p className="kore-site-rsvp__hidden" aria-live="polite">
        {copy === 'copied' ? t('gifts.dialog.copiedNotice') : ''}
      </p>
      {copy === 'failed' && (
        <p className="kore-site-rsvp__error" role="alert">
          {t('gifts.dialog.copyFailed')}
        </p>
      )}
      <p className="kore-site-gift-dialog__holder">
        {t('gifts.dialog.holder', { name: code.holderName })}
      </p>
    </>
  );
}
