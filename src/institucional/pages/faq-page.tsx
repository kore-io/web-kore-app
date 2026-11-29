import { ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PRIVACY_EMAIL, startSiteHref } from '../links';
import {
  DEFAULT_PUBLIC_PRICING,
  pricingTextValues,
  type PublicPricing,
} from '../pricing/public-pricing';

export interface FaqPageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
}

const STANDARD_FAQ_KEYS = [
  'price',
  'pixDirect',
  'pixSecurity',
  'afterWedding',
  'installments',
  'refund',
] as const;

/**
 * Página FAQ do Site Institucional (Navegação; Preço e cotação RN07 e RN08; textos da Pena
 * aceitos na decisão 378): 7 perguntas em `<details>`/`<summary>` nativos (acessíveis,
 * funcionam sem JavaScript e indexáveis no HTML pré-renderizado).
 */
export function FaqPage({ env, pricing = DEFAULT_PUBLIC_PRICING }: FaqPageProps) {
  const { t } = useTranslation('institutional');
  const startUrl = startSiteHref(env);
  const values = pricingTextValues({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper kore-inst-page-header">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-page-header__copy">
            <h1 className="kore-inst-page-header__title">{t('faq.title')}</h1>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-faq-list">
            {STANDARD_FAQ_KEYS.map((key) => (
              <details key={key} className="kore-inst-faq-item">
                <summary className="kore-inst-faq-item__summary">
                  <span className="kore-inst-faq-item__question">
                    {t(`faq.items.${key}.question`)}
                  </span>
                  <ChevronDown
                    className="kore-inst-faq-item__icon"
                    size={20}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </summary>
                <div className="kore-inst-faq-item__content">
                  <p className="kore-inst-faq-item__answer">
                    {t(`faq.items.${key}.answer`, values)}
                  </p>
                </div>
              </details>
            ))}

            <details className="kore-inst-faq-item">
              <summary className="kore-inst-faq-item__summary">
                <span className="kore-inst-faq-item__question">
                  {t('faq.items.guestData.question')}
                </span>
                <ChevronDown
                  className="kore-inst-faq-item__icon"
                  size={20}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </summary>
              <div className="kore-inst-faq-item__content">
                <p className="kore-inst-faq-item__answer">
                  {t('faq.items.guestData.answerBeforeEmail')}
                  <a className="kore-inst-faq-item__email" href={`mailto:${PRIVACY_EMAIL}`}>
                    {PRIVACY_EMAIL}
                  </a>
                  .
                </p>
              </div>
            </details>
          </div>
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
