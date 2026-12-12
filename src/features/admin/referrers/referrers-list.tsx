import { shownName } from '../../../shared/deleted-account';
import { Badge } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { paths } from '../../../app/paths';
import type { AdminReferrerRowResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { formatCents } from '../../../shared/money';
import { ReferrerBadge } from './referrer-badge';

/**
 * A lista de Cerimonialistas (Backoffice - cobrança RN08; Voz, página 11): Nome · E-mail ·
 * Cidades · Casais trazidos · Comissão disponível · Já recebido · Status. A tag Repasse pedido e
 * o valor em repasse só vêm para o Admin (decisões 69 e 423(1)). Cartões até 1279.
 */
export function ReferrersList({ referrers }: { referrers: AdminReferrerRowResponse[] }) {
  const { t } = useTranslation('admin');
  const { search } = useLocation();
  const header = {
    name: t('referrers.columns.name'),
    email: t('referrers.columns.email'),
    cities: t('referrers.columns.cities'),
    couples: t('referrers.columns.couples'),
    available: t('referrers.columns.available'),
    received: t('referrers.columns.received'),
    status: t('referrers.columns.status'),
  };
  const columns = [
    { id: 'name', header: header.name },
    { id: 'email', header: header.email },
    { id: 'cities', header: header.cities, size: { minRem: 6, maxPx: 160 } },
    { id: 'couples', header: header.couples, size: { minRem: 4, maxPx: 72 } },
    { id: 'available', header: header.available, size: { minRem: 8, maxPx: 160 } },
    { id: 'received', header: header.received, size: { minRem: 6, maxPx: 104 } },
    { id: 'status', header: header.status, size: { minRem: 6, maxPx: 96 } },
  ];
  return (
    <DataTable
      label={t('nav.planners')}
      columns={columns}
      wide
      className="kore-admin-referrers__table"
    >
      {referrers.map((referrer) => (
        <DataTableRow key={referrer.id}>
          <DataTableCell primary>
            <span className="kore-admin-referrers__name">
              <Link
                className="kore-admin-referrers__link"
                to={paths.adminPlanner.replace(':id', referrer.id)}
                // A busca vai junto, para o Voltar a Cerimonialistas manter os filtros.
                state={{ list: search }}
              >
                {shownName(referrer)}
              </Link>
              {referrer.payoutRequested && (
                <Badge tone="warning">{t('referrers.payoutRequested')}</Badge>
              )}
            </span>
          </DataTableCell>
          <DataTableCell label={header.email} className="kore-admin-referrers__text">
            {referrer.email}
          </DataTableCell>
          <DataTableCell label={header.cities} className="kore-admin-referrers__text">
            {referrer.cities.join(', ') || '—'}
          </DataTableCell>
          <DataTableCell label={header.couples}>{referrer.couplesCount}</DataTableCell>
          <DataTableCell label={header.available}>
            <span className="kore-admin-referrers__money">
              <span>{formatCents({ cents: referrer.balances.availableCents })}</span>
              {Boolean(referrer.balances.inPayoutCents) && (
                <span className="kore-admin-referrers__caption">
                  {t('referrers.inPayout', {
                    value: formatCents({ cents: referrer.balances.inPayoutCents ?? 0 }),
                  })}
                </span>
              )}
            </span>
          </DataTableCell>
          <DataTableCell label={header.received}>
            {formatCents({ cents: referrer.balances.receivedCents })}
          </DataTableCell>
          <DataTableCell label={header.status}>
            <ReferrerBadge status={referrer.status} />
          </DataTableCell>
        </DataTableRow>
      ))}
    </DataTable>
  );
}
