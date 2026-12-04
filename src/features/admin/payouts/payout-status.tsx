import { Badge } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { AdminPayoutResponseStatus } from '../../../shared/api/generated/model';
import { PAYOUT_TONES } from '../../../shared/payout-tones';

/** O selo de um repasse (decisão 318, item 17). */
export function PayoutStatusBadge({ status }: { status: AdminPayoutResponseStatus }) {
  const { t } = useTranslation('admin');
  return <Badge tone={PAYOUT_TONES[status]}>{t(`payoutQueue.status.${status}`)}</Badge>;
}
