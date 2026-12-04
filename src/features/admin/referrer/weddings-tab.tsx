import { EmptyState } from '@kore-io/design';
import { Heart } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { paths } from '../../../app/paths';
import type { AdminWeddingRowResponse } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { NO_DATA } from '../wedding/wedding-texts';
import { AdminWeddingBadge } from '../weddings/wedding-badge';
import { TabContent } from './tab-content';

const ORIGINS = [
  'created_by_planner',
  'referral_link',
  'admin_reassigned',
  'invited_before_payment',
] as const;

/** A aba Casamentos: Casal · Origem · Status (Voz, página 11; decisão 423(8)). */
export function WeddingsTab({ referrerId }: { referrerId: string }) {
  const { t } = useTranslation('admin');
  return (
    <TabContent
      referrerId={referrerId}
      tab="weddings"
      pick={(detail) => detail.weddings}
      loading={t('referrer.weddings.loading')}
      pagination={t('referrer.weddings.pagination')}
    >
      {(weddings) =>
        weddings.total === 0 ? (
          <EmptyState icon={<Heart />} title={t('referrer.weddings.empty')} titleAs="h2" />
        ) : (
          <Weddings weddings={weddings.items} />
        )
      }
    </TabContent>
  );
}

function Weddings({ weddings }: { weddings: AdminWeddingRowResponse[] }) {
  const { t } = useTranslation('admin');
  const header = {
    couple: t('referrer.weddings.columns.couple'),
    origin: t('referrer.weddings.columns.origin'),
    status: t('referrer.weddings.columns.status'),
  };
  const columns = [
    { id: 'couple', header: header.couple },
    { id: 'origin', header: header.origin },
    { id: 'status', header: header.status, size: { minRem: 10, maxPx: 200 } },
  ];
  return (
    <DataTable label={t('referrer.tabs.weddings')} columns={columns}>
      {weddings.map((wedding) => {
        const origin = ORIGINS.find((item) => item === wedding.referralSource);
        return (
          <DataTableRow key={wedding.id}>
            <DataTableCell primary>
              <Link
                className="kore-admin-referrer__link"
                to={paths.adminWedding.replace(':id', wedding.id)}
              >
                {wedding.coupleNames}
              </Link>
            </DataTableCell>
            <DataTableCell label={header.origin}>
              {origin ? t(`referrer.weddings.origin.${origin}`) : NO_DATA}
            </DataTableCell>
            <DataTableCell label={header.status}>
              <AdminWeddingBadge status={wedding.displayStatus} />
            </DataTableCell>
          </DataTableRow>
        );
      })}
    </DataTable>
  );
}
