import { shownName } from '../../../shared/deleted-account';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdminPaymentDetailResponse,
  CommissionPartsResponse,
} from '../../../shared/api/generated/model';
import { partsBadge, splitParts } from '../../../shared/commission-parts';
import { CommissionParts } from '../../../shared/components/commission-parts';
import { numericDate } from '../../../shared/date-texts';
import { ValueList, ValueRow } from '../../../shared/components/value-list';
import { formatCents } from '../../../shared/money';
import { dateOf, dateTimeOf, methodOf } from './payment-texts';
import { shortDay } from '../wedding/wedding-texts';
import { PaymentStatusBadge } from './payment-status';

const NO_DATA = '—';
const COMMISSION_STATUSES = [
  'pending',
  'available',
  'paid',
  'reversed',
  'blocked',
  'held',
] as const;
const ORIGINS = ['couple', 'admin', 'automatic', 'chargeback', 'manual'] as const;

/**
 * As linhas do detalhe do pagamento, na ordem da RN04 (decisões 419(8) a (13)). Os descontos
 * e os juros só aparecem quando há; a Ativação, só na publicação.
 */
export function PaymentRows({ payment }: { payment: AdminPaymentDetailResponse }) {
  const { t } = useTranslation('admin');
  const row = (key: RowKey, value: ReactNode) => (
    <ValueRow key={key} label={t(`billing.detail.rows.${key}`)} value={value} />
  );
  const money = (cents: number | null) => (cents === null ? NO_DATA : formatCents({ cents }));
  const discount = (key: RowKey, cents: number) =>
    cents > 0 && row(key, formatCents({ cents: -cents }));

  const { status, refund, dispute, commission, referrer } = payment;
  const origin = ORIGINS.find((item) => item === (refund.origin ?? payment.refundOrigin));
  const originText = origin
    ? refund.reason && (origin === 'admin' || origin === 'manual')
      ? t(`billing.detail.originWithReason.${origin}`, { reason: refund.reason })
      : t(`billing.detail.origin.${origin}`)
    : undefined;
  const commissionStatus = COMMISSION_STATUSES.find((item) => item === commission?.status);
  const notApplied = !payment.applied && (status === 'paid' || status === 'refund_requested');

  return (
    <ValueList className="kore-admin-billing__detail">
      {row(
        'couple',
        <Link
          className="kore-admin-billing__link"
          to={`${paths.adminArea}/casamentos/${payment.weddingId}`}
        >
          {payment.coupleNames ?? t('billing.erased')}
        </Link>,
      )}
      {row('kind', t(`billing.kind.${payment.kind}`))}
      {row('months', payment.monthsCovered)}
      {row(
        'period',
        payment.periodStart && payment.periodEnd
          ? t('billing.detail.period', {
              from: numericDate(payment.periodStart),
              to: numericDate(payment.periodEnd),
            })
          : NO_DATA,
      )}
      {payment.kind === 'publication' && row('activation', money(payment.activationListCents))}
      {discount('capDiscount', payment.capDiscountCents)}
      {discount('referralDiscount', payment.referralDiscountCents)}
      {discount('pixDiscount', payment.pixDiscountCents)}
      {row('monthly', money(payment.monthlyListCents))}
      {payment.installmentInterestCents > 0 &&
        row('interest', money(payment.installmentInterestCents))}
      {row('amount', money(payment.amountCents))}
      {row('gatewayFee', money(payment.gatewayFeeCents))}
      {row('net', money(payment.netCents))}
      {row('method', methodOf({ t, payment }))}
      {row(
        'status',
        <span className="kore-admin-billing__status-line">
          <PaymentStatusBadge status={status} />
          {status === 'canceled' && <span>{t('billing.detail.canceled')}</span>}
          {notApplied && <span>{t('billing.detail.notApplied')}</span>}
        </span>,
      )}
      {row('paidAt', payment.paidAt ? dateOf(payment.paidAt) : NO_DATA)}
      {status === 'disputed' &&
        dispute.deadline &&
        row('deadline', t('billing.detail.deadline', { date: numericDate(dispute.deadline) }))}
      {status === 'refunded' &&
        row(
          'refundedAt',
          [refund.refundedAt && dateOf(refund.refundedAt), originText]
            .filter(Boolean)
            .join(' · ') || NO_DATA,
        )}
      {status === 'refund_requested' &&
        refund.origin === 'automatic' &&
        originText &&
        row('origin', originText)}
      {status === 'refund_requested' && refund.failedAt && (
        <>
          {row('attempts', refund.attempts)}
          {row('lastError', refund.lastError ?? NO_DATA)}
          {row('failedAt', dateTimeOf({ t, at: refund.failedAt }))}
        </>
      )}
      {row(
        'payer',
        payment.payerTaxIdLast4
          ? t('billing.detail.payer', { last4: payment.payerTaxIdLast4 })
          : NO_DATA,
      )}
      {row('referrer', referrer ? shownName(referrer) : t('billing.detail.noReferrer'))}
      {row(
        'commission',
        commission
          ? t('billing.detail.commission', {
              value: formatCents({ cents: commission.amountCents }),
              rate: commission.ratePercent,
            })
          : NO_DATA,
      )}
      {commissionStatus &&
        row(
          'commissionStatus',
          <CommissionStatus status={commissionStatus} parts={splitParts(commission?.parts)} />,
        )}
      {row('gatewayId', payment.gatewayPaymentId ?? NO_DATA)}
    </ValueList>
  );
}

/** O status da comissão e, no cartão parcelado, as partes dela (524). */
function CommissionStatus({
  status,
  parts,
}: {
  status: (typeof COMMISSION_STATUSES)[number];
  parts: CommissionPartsResponse | null;
}) {
  const { t } = useTranslation(['admin', 'common']);
  const [now] = useState(() => new Date());
  if (!parts) return t(`billing.commissionStatus.${status}`);
  const badge = partsBadge({ status, parts });
  return (
    <span className="kore-admin-billing__commission">
      {badge ? t(`common:commissionParts.badge.${badge}`) : t(`billing.commissionStatus.${status}`)}
      <CommissionParts
        status={status}
        parts={parts}
        day={(at) => shortDay({ at, now })}
        late={t('referrer.commissions.latePart')}
      />
    </span>
  );
}

type RowKey =
  | 'couple'
  | 'kind'
  | 'months'
  | 'period'
  | 'activation'
  | 'capDiscount'
  | 'referralDiscount'
  | 'pixDiscount'
  | 'monthly'
  | 'interest'
  | 'amount'
  | 'gatewayFee'
  | 'net'
  | 'method'
  | 'status'
  | 'deadline'
  | 'refundedAt'
  | 'origin'
  | 'attempts'
  | 'lastError'
  | 'failedAt'
  | 'paidAt'
  | 'payer'
  | 'referrer'
  | 'commission'
  | 'commissionStatus'
  | 'gatewayId';
