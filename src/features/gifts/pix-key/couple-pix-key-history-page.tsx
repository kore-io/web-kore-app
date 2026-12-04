import { Button, EmptyState, PageHeader, Spinner } from '@kore-io/design';
import { History, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useArea, useAreaPaths } from '../../../app/area';
import { usePixKeyControllerReadV1 } from '../../../shared/api/generated/gifts/gifts';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { useWeddingTimezone } from '../../../shared/use-wedding-timezone';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';
import { PixKeyHistoryTable } from './pix-key-history-table';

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
  const { support } = useArea();
  const { t } = useTranslation('gifts');
  const navigate = useNavigate();
  const timezone = useWeddingTimezone({ weddingId });
  const pixKey = usePixKeyControllerReadV1(weddingId);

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

  // No Ver como o casal, o Admin vê o histórico como o casal (RN12).
  if ((!isOwner && !support) || pixKey.data.history === null) {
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
        <PixKeyHistoryTable items={items} timezone={timezone} />
      )}
      {backButton}
    </div>
  );
}
