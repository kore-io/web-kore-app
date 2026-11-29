import { useTranslation } from 'react-i18next';
import { startSiteHref } from '../links';
import { PriceComparator } from '../pricing/price-comparator';
import {
  DEFAULT_PUBLIC_PRICING,
  pricingTextValues,
  type PublicPricing,
} from '../pricing/public-pricing';
import { institutionalPaths } from '../routes';

export interface ComparePageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
  today?: string | undefined;
}

/**
 * Rota direta `/comparar` pré-renderizada (Navegação; decisão 376(5a)): abre o mesmo bloco
 * da calculadora e comparador "Quanto custa cada opção?" com link de volta para `/precos`.
 */
export function ComparePage({ env, pricing = DEFAULT_PUBLIC_PRICING, today }: ComparePageProps) {
  const { t } = useTranslation('institutional');
  const startUrl = startSiteHref(env);
  const values = pricingTextValues({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper kore-inst-page-header">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-page-header__copy">
            <h1 className="kore-inst-page-header__title">{t('comparator.title')}</h1>
            <p className="kore-inst-page-header__subtitle">
              {t('comparator.comparePageSubtitle', { monthly: values.monthly })}
            </p>
            <div>
              <a className="kore-inst-section__link" href={institutionalPaths.pricing}>
                {t('comparator.seePricingLink')}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <PriceComparator pricing={pricing} today={today} hideHeading />
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--champagne">
        <div className="kore-inst-band__inner kore-inst-band__inner--center">
          <div className="kore-inst-section__header kore-inst-section__header--center">
            <h2 className="kore-inst-section__title">{t('home.finalCta.title')}</h2>
            <p className="kore-inst-section__description">{t('home.finalCta.description')}</p>
          </div>
          <a className="kore-inst__cta kore-inst__cta--lg" href={startUrl}>
            {t('home.finalCta.cta')}
          </a>
        </div>
      </section>
    </>
  );
}
