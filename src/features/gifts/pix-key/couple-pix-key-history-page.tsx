import { Badge, Button, EmptyState, PageHeader, Spinner, type BadgeTone } from '@kore-io/design';
import { History, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import { usePixKeyControllerReadV1 } from '../../../shared/api/generated/gifts/gifts';
import type { WeddingPixKeyHistoryItem } from '../../../shared/api/generated/model';
import { DataTable, DataTableCell, DataTableRow } from '../../../shared/components/data-table';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { dayAndTimeIn } from '../../../shared/date-texts';
import { useWeddingTimezone } from '../../../shared/use-wedding-timezone';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';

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
 * Histórico de trocas da chave Pix do casal (`/app/presentes/chave-pix/historico`; G1 RN15;
 * decisões 375 T1, 380 e 396(4)): tabela (cartões no celular) com Data · Quem pediu · Chave
 * antiga · Chave nova · Situação e Voltar. A colaboradora não vê o histórico (RN01).
 */
export function CouplePixKeyHistoryPage() {
  const { weddingId, role } = useActiveWedding();
  if (!weddingId) return null;
  return <CouplePixKeyHistoryView weddingId={weddingId} isOwner={role === 'owner'} />;
}

function CouplePixKeyHistoryView({ weddingId, isOwner }: { weddingId: string; isOwner: boolean }) {
  const area = useAreaPaths();
  const { t } = useTranslation('gifts');
  const navigate = useNavigate();
  const timezone = useWeddingTimezone({ weddingId });
  const pixKey = usePixKeyControllerReadV1(weddingId);

  const header = {
    date: t('pixKey.history.date'),
    requestedBy: t('pixKey.history.requestedBy'),
    old: t('pixKey.history.old'),
    newKey: t('pixKey.history.new'),
    status: t('pixKey.history.status'),
  };

  const backButton = (
    <Button
      variant="secondary"
      className="kore-pix-key__back"
      onClick={() => void navigate(area.giftsPixKey)}
    >
      {t('pixKey.back')}
    </Button>
  );

  if (pixKey.isError) {
    return (
      <div className="kore-pix-key">
        <PageHeader title={t('pixKey.history.title')} />
        <LoadErrorNotice onRetry={() => void pixKey.refetch()} />
        {backButton}
      </div>
    );
  }

  if (!pixKey.data) {
    return (
      <div className="kore-pix-key">
        <PageHeader title={t('pixKey.history.title')} />
        <div className="kore-pix-key__loading">
          <Spinner label={t('pixKey.loading')} />
        </div>
      </div>
    );
  }

  if (pixKey.data.restricted) {
    return (
      <div className="kore-pix-key">
        <PageHeader title={t('pixKey.history.title')} />
        <EmptyState icon={<Lock />} title={t('pixKey.restricted')} />
        {backButton}
      </div>
    );
  }

  if (!isOwner || pixKey.data.history === null) {
    return (
      <div className="kore-pix-key">
        <PageHeader title={t('pixKey.history.title')} />
        <p className="kore-pix-key__hint">{t('pixKey.collaboratorChange')}</p>
        {backButton}
      </div>
    );
  }

  const items = pixKey.data.history;

  return (
    <div className="kore-pix-key">
      <PageHeader title={t('pixKey.history.title')} />
      {items.length === 0 ? (
        <EmptyState icon={<History />} title={t('pixKey.history.empty')} />
      ) : (
        <DataTable
          className="kore-pix-key__history-table"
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
                {item.requestedByName ?? '—'}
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
      )}
      {backButton}
    </div>
  );
}
