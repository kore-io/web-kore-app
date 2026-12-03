import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { paths } from '../../../app/paths';
import type { AdminPaymentRowResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { numericDay } from '../../billing/payments/payments-texts';
import { formatCents } from '../../../shared/money';
import { DEFAULT_TIMEZONE } from '../../../shared/date-texts';
import { brasiliaDay, dateOf, kindInList, methodOf, rowDate } from './payment-texts';
import { PaymentStatusBadge } from './payment-status';

/**
 * A lista da Cobrança (RN03; Voz, páginas 15 e 16; decisão 419(5) a (7) e (13)): Pagamento ·
 * Casal · Tipo · Valor · Forma · Status · Data, e o código leva ao detalhe. Até 1279, cartões:
 * o casal e o selo, "P-0431 · Publicação · 25/09" e "R$ 308,10 · Pix".
 */
export function PaymentsList({
  payments,
  now,
}: {
  payments: AdminPaymentRowResponse[];
  now: Date;
}) {
  const { t } = useTranslation('admin');
  const { search, state } = useLocation();
  const header = {
    code: t('billing.columns.code'),
    couple: t('billing.columns.couple'),
    kind: t('billing.columns.kind'),
    amount: t('billing.columns.amount'),
    method: t('billing.columns.method'),
    status: t('billing.columns.status'),
    date: t('billing.columns.date'),
  };
  const columns = [
    { id: 'code', header: header.code, size: { minRem: 5.5, maxPx: 112 } },
    { id: 'couple', header: header.couple },
    { id: 'kind', header: header.kind },
    { id: 'amount', header: header.amount, size: { minRem: 6.5, maxPx: 128 } },
    { id: 'method', header: header.method, size: { minRem: 5.5, maxPx: 112 } },
    { id: 'status', header: header.status, size: { minRem: 10, maxPx: 176 } },
    { id: 'date', header: header.date, size: { minRem: 5.5, maxPx: 104 } },
  ];
  return (
    <DataTable
      label={t('nav.billing')}
      columns={columns}
      wide
      className="kore-admin-billing__table"
    >
      {payments.map((payment) => {
        const couple = payment.coupleNames ?? t('billing.erased');
        const kind = kindInList({ t, payment });
        const method = methodOf({ t, payment });
        const amount = formatCents({ cents: payment.amountCents });
        const shortDay = numericDay({
          day: brasiliaDay(rowDate(payment)),
          timezone: DEFAULT_TIMEZONE,
          now,
        });
        return (
          <DataTableRow key={payment.id} interactive>
            <DataTableCell className="kore-admin-billing__meta">
              <Link
                data-row-link
                to={{ pathname: `${paths.adminArea}/cobranca/${payment.id}`, search }}
                state={{ ...(state as object | null), from: payment.id }}
                className="kore-admin-billing__code"
                id={`payment-${payment.id}`}
              >
                {payment.code}
              </Link>
              <span className="kore-admin-billing__card-only">
                {t('billing.cardMeta', { kind, date: shortDay })}
              </span>
            </DataTableCell>
            <DataTableCell primary>{couple}</DataTableCell>
            <DataTableCell label={header.kind} className="kore-admin-billing__table-only">
              {kind}
            </DataTableCell>
            <DataTableCell
              label={header.amount}
              className="kore-admin-billing__meta"
              cardText={t('billing.cardValue', { amount, method })}
            >
              {amount}
            </DataTableCell>
            <DataTableCell label={header.method} className="kore-admin-billing__table-only">
              {method}
            </DataTableCell>
            <DataTableCell>
              <span className="kore-admin-billing__status">
                <PaymentStatusBadge status={payment.status} />
                {payment.status === 'paid' && !payment.applied && (
                  <span className="kore-admin-billing__caption">{t('billing.notApplied')}</span>
                )}
              </span>
            </DataTableCell>
            <DataTableCell label={header.date} className="kore-admin-billing__table-only">
              {dateOf(rowDate(payment))}
            </DataTableCell>
          </DataTableRow>
        );
      })}
    </DataTable>
  );
}
