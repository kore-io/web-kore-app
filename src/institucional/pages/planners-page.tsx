import { BadgePercent, LayoutDashboard, Palette } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCents } from '../../shared/money';
import { plannerSignUpHref } from '../links';
import {
  calculatePlannerCommissionExample,
  referralDiscountCents,
} from '../pricing/planner-commission';
import { DEFAULT_PUBLIC_PRICING, type PublicPricing } from '../pricing/public-pricing';

export interface PlannersPageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
}

const RATE_FORMAT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/**
 * Página Para cerimonialistas do Site Institucional (Navegação; Voz; Preço e cotação RN08;
 * decisões 28, 339(2), 371, 373, 374(2) e 378):
 * - No HTML pré-renderizado (`referralCommissionPercent` ausente) e quando a comissão padrão é 0
 *   ou não pôde ser lida, exibe a chamada neutra sem percentual e sem o exemplo em reais.
 * - Com `referralCommissionPercent > 0` lido do `GET /v1/pricing`, exibe `{n}%` e o exemplo
 *   calculado com o mesmo percentual (nunca `"20%"` fixo nem `"30 dias"`).
 */
export function PlannersPage({ env, pricing = DEFAULT_PUBLIC_PRICING }: PlannersPageProps) {
  const { t } = useTranslation('institutional');
  const signUpUrl = plannerSignUpHref(env);
  const example = calculatePlannerCommissionExample({ pricing });
  const rateText = example ? RATE_FORMAT.format(example.ratePercent) : null;
  const discountCents = referralDiscountCents({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper kore-inst-page-header">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-planners-hero">
            <h1 className="kore-inst-page-header__title">{t('planners.hero.title')}</h1>
            <p className="kore-inst-page-header__subtitle">{t('planners.hero.subtitle')}</p>
            <a className="kore-inst__cta kore-inst__cta--lg" href={signUpUrl}>
              {t('planners.hero.cta')}
            </a>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-diff-grid">
            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <LayoutDashboard size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">{t('planners.benefits.panel.title')}</h2>
              <p className="kore-inst-diff-card__description">
                {t('planners.benefits.panel.description')}
              </p>
            </article>

            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <Palette size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">{t('planners.benefits.site.title')}</h2>
              <p className="kore-inst-diff-card__description">
                {t('planners.benefits.site.description')}
              </p>
            </article>

            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <BadgePercent size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">
                {t('planners.benefits.commission.title')}
              </h2>
              <p className="kore-inst-diff-card__description">
                {t('planners.benefits.commission.description')}
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--muted">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-planners-commission">
            <div className="kore-inst-planners-commission__copy">
              <h2 className="kore-inst-section__title">
                {rateText
                  ? t('planners.commission.headlineWithRate', { rate: rateText })
                  : t('planners.commission.headlineNeutral')}
              </h2>
              {discountCents > 0 && (
                <p className="kore-inst-section__description">
                  {t('planners.commission.discountLine', {
                    discountPercent: RATE_FORMAT.format(pricing.referralDiscountPercent),
                    discountAmount: formatCents({ cents: discountCents }),
                  })}
                </p>
              )}
            </div>

            {example && (
              <div className="kore-inst-planners-example">
                <p className="kore-inst-planners-example__lead">
                  {t('planners.commission.exampleSite', {
                    siteBase: formatCents({ cents: example.siteBaseCents }),
                    siteCommission: formatCents({ cents: example.siteCommissionCents }),
                  })}
                </p>
                <dl className="kore-inst-planners-example__rows">
                  <div className="kore-inst-planners-example__row">
                    <dt className="kore-inst-planners-example__term">
                      {t('planners.commission.exampleExtensionLabel', {
                        extensionBase: formatCents({ cents: example.extensionBaseCents }),
                      })}
                    </dt>
                    <dd className="kore-inst-planners-example__value">
                      {formatCents({ cents: example.extensionCommissionCents })}
                    </dd>
                  </div>
                  <div className="kore-inst-planners-example__row kore-inst-planners-example__row--total">
                    <dt className="kore-inst-planners-example__total-term">
                      {t('planners.commission.exampleTotalLabel')}
                    </dt>
                    <dd className="kore-inst-planners-example__total-value">
                      {formatCents({ cents: example.totalCommissionCents })}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--paper">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-section__header">
            <h2 className="kore-inst-section__title">{t('planners.howItWorks.title')}</h2>
            <p className="kore-inst-section__description">{t('planners.howItWorks.subtitle')}</p>
          </div>

          <ol className="kore-inst-steps">
            <li className="kore-inst-step">
              <span className="kore-inst-step__number" aria-hidden="true">
                1
              </span>
              <h3 className="kore-inst-step__title">
                {t('planners.howItWorks.steps.bring.title')}
              </h3>
              <p className="kore-inst-step__description">
                {t('planners.howItWorks.steps.bring.description')}
              </p>
            </li>

            <li className="kore-inst-step">
              <span className="kore-inst-step__number" aria-hidden="true">
                2
              </span>
              <h3 className="kore-inst-step__title">
                {t('planners.howItWorks.steps.publish.title')}
              </h3>
              <p className="kore-inst-step__description">
                {t('planners.howItWorks.steps.publish.description')}
              </p>
            </li>

            <li className="kore-inst-step">
              <span className="kore-inst-step__number" aria-hidden="true">
                3
              </span>
              <h3 className="kore-inst-step__title">
                {t('planners.howItWorks.steps.commission.title')}
              </h3>
              <p className="kore-inst-step__description">
                {rateText
                  ? t('planners.howItWorks.steps.commission.descriptionWithRate', {
                      rate: rateText,
                    })
                  : t('planners.howItWorks.steps.commission.descriptionNeutral')}
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--champagne">
        <div className="kore-inst-band__inner kore-inst-band__inner--center">
          <div className="kore-inst-section__header kore-inst-section__header--center">
            <h2 className="kore-inst-section__title">{t('planners.hero.title')}</h2>
            <p className="kore-inst-section__description">{t('planners.hero.subtitle')}</p>
          </div>
          <a className="kore-inst__cta kore-inst__cta--lg" href={signUpUrl}>
            {t('planners.hero.cta')}
          </a>
        </div>
      </section>
    </>
  );
}
