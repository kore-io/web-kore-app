import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  GiftDeclarationResponse,
  GiftSignerResponse,
  MyGiftDeclarationResponse,
} from '../../shared/api/generated/model';
import { formatRulePrice } from '../../shared/money';
import { declarationDay, type WithdrawError } from './declaration';

interface Withdraw {
  withdrawing: boolean;
  error: WithdrawError | null;
  onWithdraw: (declarationId: string) => void;
}

function UndoButton({ id, withdrawing, onWithdraw }: Omit<Withdraw, 'error'> & { id: string }) {
  const { t } = useTranslation('publicSite');
  return (
    <button
      type="button"
      className="kore-site-gift-dialog__undo"
      disabled={withdrawing}
      aria-busy={withdrawing}
      onClick={() => onWithdraw(id)}
    >
      {t('gifts.declare.undo')}
    </button>
  );
}

function UndoError({ error }: { error: WithdrawError | null }) {
  const { t } = useTranslation('publicSite');
  if (!error) return null;
  return (
    <p className="kore-site-rsvp__notice" role="alert">
      {t(`gifts.declare.undoErrors.${error}`)}
    </p>
  );
}

/** Ao reabrir o presente, o último aviso do grupo com o Desfazer (Presentes informados RN05). */
export function PreviousDeclaration({
  declaration,
  timezone,
  ...undo
}: Withdraw & { declaration: MyGiftDeclarationResponse; timezone: string }) {
  const { t } = useTranslation('publicSite');
  return (
    <div className="kore-site-gift-dialog__previous">
      <p className="kore-site-gift-dialog__text">
        {t('gifts.declare.previous', {
          value: formatRulePrice({ cents: declaration.amountCents }),
          date: declarationDay({ at: declaration.createdAt, timezone }),
        })}
        <span aria-hidden="true"> · </span>
        <UndoButton id={declaration.id} {...undo} />
      </p>
      <UndoError error={undo.error} />
    </div>
  );
}

/** O estado "Dar presente — informado" (RN05; decisões 50, 51 e 396): o resumo e o Desfazer. */
export function InformedState({
  declaration,
  signers,
  ...undo
}: Withdraw & { declaration: GiftDeclarationResponse; signers: readonly GiftSignerResponse[] }) {
  const { t } = useTranslation('publicSite');
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const rows = [
    ['gift', declaration.giftTitle],
    ['amount', formatRulePrice({ cents: declaration.amountCents })],
    ['signer', signers.find((guest) => guest.id === declaration.signedByGuestId)?.name],
    ['message', declaration.message],
  ] as const;
  return (
    <section className="kore-site-gift-dialog__step">
      <h3 ref={title} className="kore-site-gift-dialog__done-title" tabIndex={-1}>
        {t('gifts.declare.done')}
      </h3>
      <dl className="kore-site-gift-dialog__summary">
        {rows.map(
          ([row, value]) =>
            value && (
              <div key={row}>
                <dt>{t(`gifts.declare.summary.${row}`)}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <p className="kore-site-gift-dialog__text">{t('gifts.declare.doneNote')}</p>
      <UndoError error={undo.error} />
      <UndoButton id={declaration.id} {...undo} />
    </section>
  );
}

/** "Aviso desfeito.", acima do passo 3, com o foco (RN05; decisão 431(5)). */
export function Withdrawn() {
  const { t } = useTranslation('publicSite');
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => text.current?.focus(), []);
  return (
    <p ref={text} className="kore-site-gift-dialog__holder" role="status" tabIndex={-1}>
      {t('gifts.declare.withdrawn')}
    </p>
  );
}
