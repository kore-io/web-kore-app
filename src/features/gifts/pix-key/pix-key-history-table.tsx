import { shownName } from '../../../shared/deleted-account';
import { Badge, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { WeddingPixKeyHistoryItem } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { dayAndTimeIn } from '../../../shared/date-texts';

const STATUS_TONES: Record<WeddingPixKeyHistoryItem['status'], BadgeTone> = {
  active: 'success',
  pending_activation: 'warning',
  pending_confirmation: 'warning',
  replaced: 'neutral',
  canceled: 'neutral',
};

function shortDayTimeIn({ at, timezone }: { at: string; timezone: string | null }): string {
  const { date, time } = dayAndTimeIn({ at, timezone });
  return `${date} às ${time}`;
}

/**
 * A tabela do Histórico de trocas (cartões no celular), do casal (G1 RN15) e do Geral do
 * Backoffice (decisão 437(2)).
 */
export function PixKeyHistoryTable({
  items,
  timezone,
  wide = false,
}: {
  items: readonly WeddingPixKeyHistoryItem[];
  timezone: string | null;
  /** No Geral do Backoffice, de 1024 a 1279 px a tabela aperta: cartões até 1280 px. */
  wide?: boolean;
}) {
  const { t } = useTranslation('gifts');
  const header = {
    date: t('pixKey.history.date'),
    requestedBy: t('pixKey.history.requestedBy'),
    old: t('pixKey.history.old'),
    newKey: t('pixKey.history.new'),
    status: t('pixKey.history.status'),
  };

  return (
    <DataTable
      className="kore-pix-key__history-table"
      wide={wide}
      label={t('pixKey.history.title')}
      columns={[
        { id: 'date', header: header.date, size: 'xs' },
        { id: 'requestedBy', header: header.requestedBy, size: 'md' },
        { id: 'old', header: header.old, size: 'md' },
        { id: 'new', header: header.newKey, size: 'md' },
        { id: 'status', header: header.status, size: { minRem: 13.25, maxPx: 260 } },
      ]}
    >
      {items.map((item) => (
        <DataTableRow key={item.id}>
          <DataTableCell primary>
            {dayAndTimeIn({ at: item.requestedAt, timezone }).date}
          </DataTableCell>
          <DataTableCell label={header.requestedBy}>
            {shownName({
              name: item.requestedByName,
              accountDeleted: item.requestedByNameAccountDeleted,
            }) ?? '—'}
          </DataTableCell>
          <DataTableCell label={header.old}>{item.previousKeyMasked ?? '—'}</DataTableCell>
          <DataTableCell label={header.newKey}>
            {item.kind === 'holder' ? (
              <div className="kore-pix-key__history-holder">
                <span>{t('pixKey.history.sameKey')}</span>
                <span className="kore-pix-key__hint">
                  {t('pixKey.history.holderChange', {
                    holder: item.holderName,
                    city: item.city,
                  })}
                </span>
              </div>
            ) : (
              `${item.keyMasked} (${t(`pixKey.fields.typesInline.${item.keyType}`)})`
            )}
          </DataTableCell>
          <DataTableCell label={header.status}>
            <Badge tone={STATUS_TONES[item.status]}>
              {item.status === 'pending_activation'
                ? t('pixKey.status.activeFrom', {
                    date: shortDayTimeIn({
                      at: item.activeFrom ?? item.requestedAt,
                      timezone,
                    }),
                  })
                : t(`pixKey.status.${item.status}`)}
            </Badge>
          </DataTableCell>
        </DataTableRow>
      ))}
    </DataTable>
  );
}
