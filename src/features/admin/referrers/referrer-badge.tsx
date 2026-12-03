import { Badge, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { AdminReferrerRowResponseStatus } from '../../../shared/api/generated/model';

const TONES: Record<AdminReferrerRowResponseStatus, BadgeTone> = {
  active: 'success',
  blocked: 'danger',
  inactive: 'neutral',
};

/** O selo de status de quem indica. */
export function ReferrerBadge({ status }: { status: AdminReferrerRowResponseStatus }) {
  const { t } = useTranslation('admin');
  return <Badge tone={TONES[status]}>{t(`referrers.status.${status}`)}</Badge>;
}
