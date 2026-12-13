import { Button } from '@kore-io/design';
import type { TFunction } from 'i18next';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AdminReferrerClosingResponse,
  AdminReferrerHeaderResponse,
} from '../../../shared/api/generated/model';
import { Panel } from '../../../shared/components/panel';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { shownName } from '../../../shared/deleted-account';
import { formatCents } from '../../../shared/money';
import { fullDay } from '../wedding/wedding-texts';
import { ClosingKeyDialog } from './closing-key-dialog';

/** Onde o Admin cadastra a chave (decisão 494): sem repasse aberto e com o que receber parado. */
const needsKey = ({ state, reason }: AdminReferrerClosingResponse) =>
  state === 'no_pix_key' || (state === 'checking' && reason !== 'open_payout');

/** O que falta sair: com ou sem o primeiro repasse, e sem data quando há parcela atrasada (524(4)). */
function waitingInstallments({
  closing: { expectedDate, firstPayoutPaid },
  t,
}: {
  closing: AdminReferrerClosingResponse;
  t: TFunction<'admin'>;
}): string {
  if (!expectedDate) {
    return t(
      `referrer.closing.waiting_installments.${firstPayoutPaid ? 'afterFirstLate' : 'noFirstLate'}`,
    );
  }
  return t(`referrer.closing.waiting_installments.${firstPayoutPaid ? 'afterFirst' : 'noFirst'}`, {
    date: fullDay(expectedDate),
  });
}

/**
 * O Repasse de encerramento de quem saiu (Conta RN15; decisões 493 e 494): em que pé está, o
 * saldo, há quanto tempo, e o Cadastrar chave Pix.
 */
export function ClosingPanel({
  referrer,
  closing,
}: {
  referrer: AdminReferrerHeaderResponse;
  closing: AdminReferrerClosingResponse;
}) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(false);
  const { state, reason, balanceCents, since, stalledSince } = closing;
  const situation =
    state === 'checking'
      ? t(`referrer.closing.checking.${reason ?? 'unknown'}`)
      : state === 'waiting_installments'
        ? waitingInstallments({ closing, t })
        : t(`referrer.closing.${state}`);
  return (
    <Panel title={t('referrer.closing.title')}>
      {/* Depois do cadastro, o botão some: o foco fica aqui. */}
      <div ref={area} tabIndex={-1} className="kore-admin-referrer__closing">
        {state === 'waiting_installments' && (
          <p className="kore-admin-referrer__closing-state">
            {t('referrer.closing.waiting_installments.title')}
          </p>
        )}
        <p>{situation}</p>
        <ValueList>
          <ValueRow
            label={t('referrer.closing.balance')}
            value={formatCents({ cents: balanceCents })}
          />
        </ValueList>
        {state !== 'paid' && (
          <p className="kore-admin-referrer__meta">
            {stalledSince
              ? t('referrer.closing.stalled', { date: fullDay(stalledSince) })
              : t('referrer.closing.since', { date: fullDay(since) })}
          </p>
        )}
        {needsKey(closing) && (
          <Button
            ref={button}
            variant="secondary"
            className="kore-admin-referrer__correct"
            onClick={() => setAsking(true)}
          >
            {t('referrer.closing.pixKey.button')}
          </Button>
        )}
      </div>
      {asking && (
        <ClosingKeyDialog
          referrerId={referrer.id}
          name={shownName(referrer)}
          returnFocusRef={button}
          onDone={() => area.current?.focus()}
          onClose={() => setAsking(false)}
        />
      )}
    </Panel>
  );
}
