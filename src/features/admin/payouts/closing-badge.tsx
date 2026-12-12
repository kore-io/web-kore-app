import { Badge } from '@kore-io/design';
import { useTranslation } from 'react-i18next';

/** O selo do repasse de encerramento (Conta RN15; 496(4)), na fila e na ficha do indicador. */
export function ClosingBadge() {
  const { t } = useTranslation('admin');
  return (
    <span className="kore-admin-payouts__closing">
      <Badge tone="info">{t('payoutQueue.closing.badge')}</Badge>
      <span className="kore-admin-payouts__meta">{t('payoutQueue.closing.badgeHelp')}</span>
    </span>
  );
}
