import { useTranslation } from 'react-i18next';
import type { PublicSiteResponse } from '../../shared/api/generated/model';
import { SiteText } from './site-text';

/**
 * O agradecimento depois da festa (Agradecimento RN01 e RN07; decisões 473 e 484(1)): o bloco
 * logo abaixo do topo, com o texto do casal ou, sem ele, o do Kore, e os nomes assinando.
 * Texto simples, sempre escapado, com as quebras de linha.
 */
export function ThankYou({ site }: { site: PublicSiteResponse }) {
  const { t } = useTranslation('publicSite');
  return (
    <section className="kore-site-thanks" aria-labelledby="kore-site-thanks-title">
      <div className="kore-site-thanks__inner">
        <h2 id="kore-site-thanks-title" className="kore-site-thanks__title">
          {t('thankYou.title')}
        </h2>
        <SiteText
          className="kore-site-thanks__text"
          text={site.thankYouMessage ?? t('thankYou.default')}
        />
        <p className="kore-site-thanks__names">{site.names}</p>
      </div>
    </section>
  );
}
