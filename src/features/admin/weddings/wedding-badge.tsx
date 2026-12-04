import { Badge, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { AdminWeddingRowResponseDisplayStatus } from '../../../shared/api/generated/model';

/** As cores dos selos de casamento (Voz; Navegação do Backoffice): o Bloqueado em vermelho. */
const TONES: Record<AdminWeddingRowResponseDisplayStatus, BadgeTone> = {
  awaiting_couple: 'warning',
  draft: 'neutral',
  awaiting_payment: 'warning',
  published: 'success',
  grace: 'warning',
  post_event: 'info',
  expired: 'neutral',
  blocked: 'danger',
};

/** O selo de status de um casamento no Backoffice. */
export function AdminWeddingBadge({ status }: { status: AdminWeddingRowResponseDisplayStatus }) {
  const { t } = useTranslation('admin');
  return <Badge tone={TONES[status]}>{t(`weddings.status.${status}`)}</Badge>;
}
