import { Button } from '@kore-io/design';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import { useSiteControllerGetV1 } from '../../../shared/api/generated/site/site';
import { useWriteLock } from '../../billing/lifecycle/blocked';
import type { Audience } from '../../guests/hooks/use-active-wedding';

/**
 * O cartão "O agradecimento do site" (Agradecimento RN08; decisão 484(12)): no pós-evento,
 * enquanto o texto no ar é o do Kore, que ele mostra; o botão leva ao item do Editor. Quem vê
 * o Dashboard (donos e colaboradora) edita o site (`manage_site`).
 */
export function ThankYouCard({
  weddingId,
  audience,
  lockReasonId,
}: {
  weddingId: string;
  audience: Audience;
  /** Onde o Dashboard escreve o motivo da trava, uma vez (decisão 434(4)). */
  lockReasonId: string;
}) {
  const { t } = useTranslation('dashboard');
  const { t: tPublic } = useTranslation('publicSite');
  const area = useAreaPaths();
  const navigate = useNavigate();
  const lock = useWriteLock();
  const titleId = useId();
  const site = useSiteControllerGetV1(weddingId);
  if (!site.data || site.data.thankYouMessage !== null) return null;
  return (
    <section className="kore-dashboard__card kore-dashboard__card--full" aria-labelledby={titleId}>
      <h2 id={titleId} className="kore-dashboard__card-title">
        {t('thankYou.title')}
      </h2>
      <p className="kore-dashboard__card-text">{t(`thankYou.text.${audience}`)}</p>
      <blockquote className="kore-dashboard__quote">{tPublic('thankYou.default')}</blockquote>
      <div className="kore-dashboard__card-actions">
        <Button
          size="sm"
          variant="secondary"
          disabled={lock.locked}
          {...(lock.locked && { 'aria-describedby': lockReasonId })}
          onClick={() => void navigate(area.siteSection({ section: 'agradecimento' }))}
        >
          {t('thankYou.action')}
        </Button>
      </div>
    </section>
  );
}
