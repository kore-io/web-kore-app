import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatRulePrice } from '../../shared/money';
import { startSiteHref } from '../links';
import { calculatePublicationQuote, capStartsAtMonths } from '../pricing/calculator';
import { PriceComparator } from '../pricing/price-comparator';
import {
  DEFAULT_PUBLIC_PRICING,
  pricingTextValues,
  type PublicPricing,
} from '../pricing/public-pricing';

export interface PricingPageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
  today?: string | undefined;
}

const PLAN_ITEMS = [
  'site',
  'guests',
  'whatsapp',
  'dashboard',
  'gifts',
  'eventDay',
  'access',
] as const;

/**
 * Página Preços do Site Institucional (Navegação; Preço e cotação RN01 a RN03, RN07 e RN08;
 * decisões 127, 376(6) e 378): Plano único, arrependimento de 7 dias e bloco lado a lado da
 * calculadora e comparador "Quanto custa cada opção?".
 */
export function PricingPage({ env, pricing = DEFAULT_PUBLIC_PRICING, today }: PricingPageProps) {
  const { t } = useTranslation('institutional');
  const startUrl = startSiteHref(env);
  const values = pricingTextValues({ pricing });

  const q6 = calculatePublicationQuote({ months: 6, hasReferral: false, pricing });
  const q9 = calculatePublicationQuote({ months: 9, hasReferral: false, pricing });
  const q12 = calculatePublicationQuote({ months: 12, hasReferral: false, pricing });
  const capMonths = capStartsAtMonths({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper kore-inst-page-header">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-page-header__copy">
            <h1 className="kore-inst-page-header__title">{t('pricing.title')}</h1>
            <p className="kore-inst-page-header__subtitle">{t('pricing.subtitle')}</p>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-plan">
            <div className="kore-inst-plan__summary">
              <p className="kore-inst-plan__label">{t('pricing.plan.label')}</p>
              <h2 className="kore-inst-plan__headline">
                {t('pricing.plan.headline', {
                  activation: values.activation,
                  monthly: values.monthly,
                })}
              </h2>
              <p className="kore-inst-plan__examples">
                {t('pricing.plan.examples', {
                  m6: formatRulePrice({ cents: q6.cardTotalCents }),
                  m9: formatRulePrice({ cents: q9.cardTotalCents }),
                  m12: formatRulePrice({ cents: q12.cardTotalCents }),
                })}
              </p>
              <p className="kore-inst-plan__cap">
                {t('pricing.plan.capLine', {
                  cap: values.cap,
                  capMonths: String(capMonths),
                  pixDiscount: values.pixDiscount,
                })}
              </p>
              <p className="kore-inst-plan__installments">
                {t('pricing.plan.installments', values)}
              </p>
              <a className="kore-inst__cta kore-inst__cta--lg" href={startUrl}>
                {t('pricing.plan.cta')}
              </a>
            </div>

            <div className="kore-inst-plan__included">
              <h3 className="kore-inst-plan__included-title">{t('pricing.plan.includedTitle')}</h3>
              <ul className="kore-inst-plan__list">
                {PLAN_ITEMS.map((key) => (
                  <li key={key} className="kore-inst-plan__item">
                    <Check
                      className="kore-inst-plan__check"
                      size={18}
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                    <span>{t(`pricing.plan.items.${key}`)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="kore-inst-plan__refund">{t('pricing.plan.refund')}</p>
        </div>
      </section>

      <section id="comparar" className="kore-inst-band kore-inst-band--muted">
        <div className="kore-inst-band__inner">
          <PriceComparator pricing={pricing} today={today} />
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
