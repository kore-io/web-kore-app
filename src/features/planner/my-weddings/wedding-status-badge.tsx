import { Badge, type BadgeTone } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import type { DisplayStatus } from './my-weddings-filters';

/**
 * As cores do Status no Penpot 03: Publicado em verde, Pós-evento em azul, os de espera em
 * amarelo; o Aguardando pagamento também em amarelo (decisão 316(15); Navegação).
 */
const TONES: Record<DisplayStatus, BadgeTone> = {
  awaiting_couple: 'warning',
  draft: 'neutral',
  awaiting_payment: 'warning',
  published: 'success',
  post_event: 'info',
  grace: 'warning',
  expired: 'neutral',
};

/** O status do casamento em Meus casamentos (RN02; o bloqueado mostra o de sempre, 84). */
export function WeddingStatusBadge({ status }: { status: DisplayStatus }) {
  const { t } = useTranslation('planner');
  return <Badge tone={TONES[status]}>{t(`myWeddings.status.${status}`)}</Badge>;
}
