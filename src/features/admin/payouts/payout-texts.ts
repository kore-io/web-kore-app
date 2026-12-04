import type { TFunction } from 'i18next';
import type {
  AdminHeldCommissionResponse,
  AdminPayoutResponse,
} from '../../../shared/api/generated/model';
import { formatCents, formatRulePrice } from '../../../shared/money';
import { hourOf, shortDay } from '../wedding/wedding-texts';

/*
 * Os textos da fila de Repasses (Backoffice - cobrança RN09; Repasse RN05 e RN06; Voz, páginas
 * 11 e 12; decisões 284(3), 318 e 424). Os valores e o que o Liberar faz vêm da API.
 */

type T = TFunction<'admin'>;

/** A linha do motivo de uma comissão que reteve o repasse. */
function commissionReason({ t, item }: { t: T; item: AdminHeldCommissionResponse }) {
  const couple = item.coupleNames?.replace(' & ', ' e ') ?? t('billing.erased');
  const values = { couple, value: formatCents({ cents: item.amountCents }) };
  if (item.status === 'reversed') return t('payoutQueue.reason.reversed', values);
  if (item.status === 'held') return t(`payoutQueue.reason.${item.heldBy ?? 'refund'}`, values);
  return item.blockReason === 'wedding_blocked' && item.coupleNames
    ? t('payoutQueue.reason.weddingBlocked', values)
    : t('payoutQueue.reason.blocked', values);
}

/** Por que o repasse está retido: uma linha por causa (424). */
export function holdLines({ t, payout, now }: { t: T; payout: AdminPayoutResponse; now: Date }) {
  const lines = payout.heldCommissions.map((item) => commissionReason({ t, item }));
  const from = payout.pixKeyActiveFrom;
  if (from) {
    lines.push(
      t('payoutQueue.reason.pixKeyChangeFrom', {
        date: shortDay({ at: from, now }),
        time: hourOf(from),
      }),
    );
  } else if (payout.holdReason === 'pix_key_change') {
    lines.push(t('payoutQueue.reason.pixKeyChange'));
  }
  if (payout.holdReason === 'referrer_blocked') lines.push(t('payoutQueue.reason.referrerBlocked'));
  return lines;
}

/** As comissões que o Liberar tira do repasse: as estornadas e as bloqueadas. */
const leaving = (payout: AdminPayoutResponse) =>
  payout.heldCommissions.filter((item) => item.status !== 'held');

/** O texto do Dialog do Liberar, pelo que sai do repasse. */
export function releaseDescription({ t, payout }: { t: T; payout: AdminPayoutResponse }) {
  const value = formatCents({ cents: payout.releaseAmountCents ?? payout.amountCents });
  const [only, ...others] = leaving(payout);
  if (!only) return t('payoutQueue.release.same', { value });
  if (others.length > 0) return t('payoutQueue.release.withoutSeveral', { value });
  return t(
    only.status === 'reversed'
      ? 'payoutQueue.release.withoutReversed'
      : 'payoutQueue.release.withoutBlocked',
    { value },
  );
}

/**
 * "Abaixo de R$ 50 depois do estorno" (ou "do bloqueio", quando há comissão bloqueada); sem
 * nenhuma comissão ter saído, foi o mínimo que subiu (438(2)).
 */
export function belowMinimum({
  t,
  payout,
  minimumCents,
}: {
  t: T;
  payout: AdminPayoutResponse;
  minimumCents: number;
}) {
  const out = leaving(payout);
  const cause = out.some((item) => item.status === 'blocked')
    ? 'belowBlock'
    : out.length > 0
      ? 'belowRefund'
      : 'belowNothing';
  return t(`payoutQueue.release.${cause}`, { minimum: formatRulePrice({ cents: minimumCents }) });
}

/** Por que o Liberar está desabilitado (424(4)). */
export function releaseBlockText({ t, payout }: { t: T; payout: AdminPayoutResponse }) {
  const block = payout.releaseBlock;
  if (!block) return null;
  switch (block.reason) {
    case 'below_minimum':
      return belowMinimum({ t, payout, minimumCents: block.minimumCents });
    case 'held':
      return t('payoutQueue.release.held');
    case 'referrer_blocked':
      return t('payoutQueue.release.referrerBlocked');
    case 'pix_key_change':
      return t('payoutQueue.release.keyChange');
  }
}
