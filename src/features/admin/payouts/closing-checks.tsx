import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type { AdminClosingCheckResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { shownName } from '../../../shared/deleted-account';
import { formatCents } from '../../../shared/money';
import { fullDay, NO_DATA } from '../wedding/wedding-texts';

/**
 * "Encerramento em conferência" (Conta RN15; decisão 493): quem saiu com saldo que ainda não
 * virou repasse, em qualquer aba da fila.
 */
export function ClosingChecks({ checks }: { checks: AdminClosingCheckResponse[] }) {
  const { t } = useTranslation('admin');
  if (checks.length === 0) return null;
  const header = {
    referrer: t('payoutQueue.columns.referrer'),
    reason: t('payoutQueue.columns.reason'),
    balance: t('payoutQueue.closingChecks.balance'),
    since: t('payoutQueue.closingChecks.since'),
  };
  const reason = (check: AdminClosingCheckResponse) => {
    if (check.state === 'no_pix_key') return t('payoutQueue.closingChecks.noPixKey');
    return check.reason ? t(`closingReasons.${check.reason}`) : NO_DATA;
  };
  return (
    <section className="kore-admin-payouts__checks" aria-labelledby="kore-closing-checks">
      <h2 id="kore-closing-checks" className="kore-admin-payouts__heading">
        {t('payoutQueue.closingChecks.title')}
      </h2>
      <p className="kore-admin-payouts__meta">{t('payoutQueue.closingChecks.description')}</p>
      <DataTable
        label={t('payoutQueue.closingChecks.title')}
        columns={[
          { id: 'referrer', header: header.referrer },
          { id: 'reason', header: header.reason },
          { id: 'balance', header: header.balance, size: { minRem: 6, maxPx: 120 } },
          { id: 'since', header: header.since, size: { minRem: 7, maxPx: 144 } },
        ]}
      >
        {checks.map((check) => (
          <DataTableRow key={check.referrerId}>
            <DataTableCell primary>
              <Link
                className="kore-admin-payouts__link"
                to={paths.adminPlanner.replace(':id', check.referrerId)}
              >
                {shownName(check)}
              </Link>
            </DataTableCell>
            <DataTableCell label={header.reason} className="kore-admin-payouts__wrap">
              {reason(check)}
            </DataTableCell>
            <DataTableCell label={header.balance}>
              {formatCents({ cents: check.balanceCents })}
            </DataTableCell>
            <DataTableCell label={header.since}>{fullDay(check.since)}</DataTableCell>
          </DataTableRow>
        ))}
      </DataTable>
    </section>
  );
}
