import { useTranslation } from 'react-i18next';
import { startSiteHref } from '../links';
import {
  DEFAULT_PUBLIC_PRICING,
  pricingTextValues,
  type PublicPricing,
} from '../pricing/public-pricing';
import { institutionalPaths } from '../routes';

export interface HowItWorksPageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
}

const STEP_KEYS = ['build', 'publish', 'send', 'track', 'gifts'] as const;

/**
 * Página Como funciona do Site Institucional (Navegação; Preço e cotação RN07 e RN08;
 * decisões 338(15), 339 e 378): 5 passos no infinitivo, cartão do exemplo de 12 meses no
 * passo Publicar e convite final.
 */
export function HowItWorksPage({ env, pricing = DEFAULT_PUBLIC_PRICING }: HowItWorksPageProps) {
  const { t } = useTranslation('institutional');
  const startUrl = startSiteHref(env);
  const values = pricingTextValues({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper kore-inst-page-header">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-page-header__copy">
            <h1 className="kore-inst-page-header__title">{t('howItWorks.title')}</h1>
            <p className="kore-inst-page-header__subtitle">{t('howItWorks.subtitle')}</p>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <ol className="kore-inst-hiw-list">
            {STEP_KEYS.map((key, index) => (
              <li
                key={key}
                className={
                  key === 'publish'
                    ? 'kore-inst-hiw-item kore-inst-hiw-item--with-example'
                    : 'kore-inst-hiw-item'
                }
              >
                <div className="kore-inst-hiw-item__main">
                  <span className="kore-inst-hiw-item__number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className="kore-inst-hiw-item__body">
                    <h2 className="kore-inst-hiw-item__title">
                      {t(`howItWorks.steps.${key}.title`)}
                    </h2>
                    <p className="kore-inst-hiw-item__description">
                      {t(`howItWorks.steps.${key}.description`, values)}
                    </p>
                  </div>
                </div>

                {key === 'publish' && (
                  <aside className="kore-inst-hiw-example">
                    <p className="kore-inst-hiw-example__label">{t('howItWorks.example.label')}</p>
                    <h3 className="kore-inst-hiw-example__title">
                      {t('howItWorks.example.title')}
                    </h3>
                    <p className="kore-inst-hiw-example__formula">
                      {t('howItWorks.example.formula', values)}
                    </p>
                    <p className="kore-inst-hiw-example__result">
                      {values.exampleCapped
                        ? t('howItWorks.example.resultCapped', values)
                        : t('howItWorks.example.resultUncapped', values)}
                    </p>
                    <a className="kore-inst-hiw-example__link" href={institutionalPaths.pricing}>
                      {t('howItWorks.example.link')}
                    </a>
                  </aside>
                )}
              </li>
            ))}
          </ol>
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
