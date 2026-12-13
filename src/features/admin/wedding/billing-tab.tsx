import { shownName } from '../../../shared/deleted-account';
import { Button, EmptyState } from '@kore-io/design';
import { CreditCard } from 'lucide-react';
import { useCallback, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type {
  AdminWeddingBillingResponse,
  AdminWeddingPaymentResponse,
} from '../../../shared/api/generated/model';
import { partsBadge, splitParts } from '../../../shared/commission-parts';
import { CommissionParts } from '../../../shared/components/commission-parts';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { formatCents } from '../../../shared/money';
import { dateOf, kindInList, rowDate } from '../billing/payment-texts';
import { PaymentStatusBadge } from '../billing/payment-status';
import { RefundDialog } from '../billing/refund-dialog';
import { refundBlockText } from '../billing/refund-texts';
import { CourtesyDialog } from './courtesy-dialog';
import { TabState } from './tab-state';
import { NO_DATA, shortDay } from './wedding-texts';

const STATUSES = [
  'pending',
  'paid',
  'failed',
  'canceled',
  'refund_requested',
  'refunded',
  'disputed',
] as const;
const COMMISSION_STATUSES = [
  'pending',
  'available',
  'paid',
  'reversed',
  'blocked',
  'held',
] as const;

/**
 * A aba Cobrança do casamento, só do Admin (Cobrança RN02; decisão 420(6), (7) e (18) a (20)):
 * os pagamentos com o Reembolsar, as cortesias abaixo e o Estender como cortesia.
 */
export function BillingTab({ weddingId, couple }: { weddingId: string; couple: string }) {
  const { t } = useTranslation('admin');
  return (
    <TabState weddingId={weddingId} tab="billing" loading={t('wedding.billing.loading')}>
      {(billing) => <Billing weddingId={weddingId} couple={couple} billing={billing} />}
    </TabState>
  );
}

function Billing({
  weddingId,
  couple,
  billing,
}: {
  weddingId: string;
  couple: string;
  billing: AdminWeddingBillingResponse;
}) {
  const { t } = useTranslation('admin');
  const button = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLElement>(null);
  const headingId = useId();
  const [extending, setExtending] = useState(false);
  const [refunding, setRefunding] = useState<string | null>(null);
  const closeRefund = useCallback(() => setRefunding(null), []);

  return (
    <section
      ref={results}
      tabIndex={-1}
      className="kore-admin-wedding__billing"
      aria-labelledby={headingId}
    >
      <div className="kore-admin-wedding__billing-header">
        <h2 id={headingId} className="kore-admin-wedding__billing-title">
          {t('wedding.billing.title')}
        </h2>
        {billing.courtesy && (
          <Button ref={button} variant="secondary" onClick={() => setExtending(true)}>
            {t('courtesy.title')}
          </Button>
        )}
      </div>
      {billing.payments.length === 0 ? (
        <EmptyState icon={<CreditCard />} title={t('wedding.billing.empty')} titleAs="h3" />
      ) : (
        <Payments payments={billing.payments} couple={couple} onRefund={setRefunding} />
      )}
      {billing.courtesies.length > 0 && (
        <ul className="kore-admin-wedding__courtesies">
          {billing.courtesies.map((courtesy) => (
            <li key={courtesy.id} className="kore-admin-wedding__text">
              {courtesy.adminName
                ? t('wedding.billing.courtesyBy', {
                    count: courtesy.months,
                    date: dateOf(courtesy.createdAt),
                    name: courtesy.adminName,
                  })
                : t('wedding.billing.courtesy', {
                    count: courtesy.months,
                    date: dateOf(courtesy.createdAt),
                  })}
            </li>
          ))}
        </ul>
      )}
      {extending && billing.courtesy && (
        <CourtesyDialog
          weddingId={weddingId}
          courtesy={billing.courtesy}
          returnFocusRef={button}
          onClose={() => setExtending(false)}
        />
      )}
      {refunding && (
        // Depois do pedido o botão some ou desabilita: o foco fica na aba.
        <RefundDialog paymentId={refunding} returnFocusRef={results} onClose={closeRefund} />
      )}
    </section>
  );
}

function Payments({
  payments,
  couple,
  onRefund,
}: {
  payments: AdminWeddingPaymentResponse[];
  couple: string;
  onRefund: (paymentId: string) => void;
}) {
  const { t } = useTranslation('admin');
  const header = {
    date: t('wedding.billing.columns.date'),
    kind: t('wedding.billing.columns.kind'),
    amount: t('wedding.billing.columns.amount'),
    method: t('wedding.billing.columns.method'),
    status: t('wedding.billing.columns.status'),
    commission: t('wedding.billing.columns.commission'),
    actions: t('weddings.columns.actions'),
  };
  const columns = [
    { id: 'date', header: header.date, size: { minRem: 6, maxPx: 112 } },
    { id: 'kind', header: header.kind, size: { minRem: 6, maxPx: 160 } },
    { id: 'amount', header: header.amount, size: { minRem: 6, maxPx: 104 } },
    { id: 'method', header: header.method, size: { minRem: 7.5, maxPx: 180 } },
    { id: 'status', header: header.status, size: { minRem: 8.5, maxPx: 152 } },
    // A Comissão fica com o que sobra: em partes, é a célula com mais texto.
    { id: 'commission', header: header.commission },
    // Os mínimos somam 952 px: cabe nos 958 do quadro em 1280, sem rolar por dentro.
    { id: 'actions', header: header.actions, size: { minRem: 8.5, maxPx: 184 } },
  ];
  return (
    <DataTable
      label={t('wedding.billing.title')}
      columns={columns}
      wide
      className="kore-admin-wedding__payments"
    >
      {payments.map((payment) => (
        <DataTableRow key={payment.id}>
          <DataTableCell primary>
            <span className="kore-admin-wedding__payment">
              <span>{dateOf(rowDate(payment))}</span>
              <Link
                className="kore-admin-wedding__code"
                to={paths.adminPayment.replace(':id', payment.id)}
                aria-description={couple}
              >
                {payment.code}
              </Link>
            </span>
          </DataTableCell>
          <DataTableCell label={header.kind}>{kindInList({ t, payment })}</DataTableCell>
          <DataTableCell label={header.amount}>
            {formatCents({ cents: payment.amountCents })}
          </DataTableCell>
          <DataTableCell label={header.method}>
            {payment.method === 'card'
              ? t('wedding.billing.installments', {
                  installments: payment.installments,
                  value: formatCents({ cents: payment.installmentCents }),
                })
              : t('billing.method.pix')}
          </DataTableCell>
          <DataTableCell label={header.status}>
            <Status payment={payment} />
          </DataTableCell>
          <DataTableCell label={header.commission}>
            <Commission payment={payment} />
          </DataTableCell>
          <DataTableCell label={header.actions}>
            <Refund payment={payment} onRefund={onRefund} />
          </DataTableCell>
        </DataTableRow>
      ))}
    </DataTable>
  );
}

/** O selo e, no dinheiro recebido e não aplicado, o que houve (RN02; 419(13)). */
function Status({ payment }: { payment: AdminWeddingPaymentResponse }) {
  const { t } = useTranslation('admin');
  const status = STATUSES.find((item) => item === payment.status);
  const automatic = !payment.applied && payment.refundOrigin === 'automatic';
  return (
    <span className="kore-admin-wedding__payment">
      {status ? <PaymentStatusBadge status={status} /> : NO_DATA}
      {automatic ? (
        <span className="kore-admin-wedding__meta">{t('billing.detail.origin.automatic')}</span>
      ) : (
        status === 'paid' &&
        !payment.applied && (
          <span className="kore-admin-wedding__meta">{t('billing.notApplied')}</span>
        )
      )}
    </span>
  );
}

/** O valor, o indicador e o estado; no cartão parcelado, as partes abaixo (524). */
function Commission({ payment }: { payment: AdminWeddingPaymentResponse }) {
  const { t } = useTranslation(['admin', 'common']);
  const [now] = useState(() => new Date());
  const { commission } = payment;
  if (!commission) return NO_DATA;
  const status = COMMISSION_STATUSES.find((item) => item === commission.status);
  const parts = splitParts(commission.parts);
  const badge = parts && partsBadge({ status: commission.status, parts });
  const text = t('wedding.billing.commission', {
    value: formatCents({ cents: commission.amountCents }),
    name: shownName({
      name: commission.referrerName,
      accountDeleted: commission.referrerNameAccountDeleted,
    }),
    status: badge
      ? t(`common:commissionParts.badge.${badge}`)
      : status
        ? t(`billing.commissionStatus.${status}`)
        : NO_DATA,
  });
  if (!parts) return text;
  return (
    <span className="kore-admin-wedding__commission">
      <span>{text}</span>
      <CommissionParts
        status={commission.status}
        parts={parts}
        day={(at) => shortDay({ at, now })}
        late={t('referrer.commissions.latePart')}
      />
    </span>
  );
}

/** O Reembolsar da linha: com o motivo quando está desabilitado; sem nada, sem o botão. */
function Refund({
  payment,
  onRefund,
}: {
  payment: AdminWeddingPaymentResponse;
  onRefund: (paymentId: string) => void;
}) {
  const { t } = useTranslation('admin');
  const reasonId = useId();
  const block = payment.refundable ? null : payment.refundBlock;
  if (!payment.refundable && !block) return NO_DATA;
  return (
    <span className="kore-admin-wedding__refund">
      <Button
        variant="secondary"
        disabled={!payment.refundable}
        aria-description={payment.code}
        {...(block && { 'aria-describedby': reasonId })}
        onClick={() => onRefund(payment.id)}
      >
        {t('refund.button')}
      </Button>
      {block && (
        <span id={reasonId} className="kore-admin-wedding__meta">
          {refundBlockText({ t, block })}
        </span>
      )}
    </span>
  );
}
