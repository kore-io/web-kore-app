import { Divider, Progress } from '@kore-io/design';
import { MessageCircle, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isSimulatorEnabled, startSiteHref } from '../links';
import {
  DEFAULT_PUBLIC_PRICING,
  pricingTextValues,
  type PublicPricing,
} from '../pricing/public-pricing';
import { institutionalPaths } from '../routes';

export interface HomePageProps {
  env?: Partial<ImportMetaEnv> | undefined;
  pricing?: PublicPricing | undefined;
}

const STEP_KEYS = ['build', 'publish', 'send', 'track', 'gifts'] as const;
const FAQ_SUMMARY_KEYS = ['price', 'pixDirect', 'installments', 'refund'] as const;

/**
 * Início do Site Institucional (Navegação; Preço e cotação RN08; Dados de exemplo; textos da
 * Pena aceitos na decisão 378). Sem casal fictício: mostra só pedaços do produto sem nomes.
 */
export function HomePage({ env, pricing = DEFAULT_PUBLIC_PRICING }: HomePageProps) {
  const { t } = useTranslation('institutional');
  const simulatorOn = isSimulatorEnabled(env);
  const startUrl = startSiteHref(env);
  // Decisão 378 (nota 1 da Pena): com o Simule desligado, o botão vira "Criar nosso site".
  const primaryCtaLabel = simulatorOn ? t('home.hero.cta') : t('nav.createSite');
  const values = pricingTextValues({ pricing });

  return (
    <>
      <section className="kore-inst-band kore-inst-band--paper">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-hero">
            <div className="kore-inst-hero__copy">
              <h1 className="kore-inst-hero__title">{t('home.hero.title')}</h1>
              <p className="kore-inst-hero__subtitle">{t('home.hero.subtitle')}</p>
              <a className="kore-inst__cta kore-inst__cta--lg" href={startUrl}>
                {primaryCtaLabel}
              </a>
            </div>

            <div className="kore-inst-hero__preview">
              <div className="kore-inst-hero__piece">
                <p className="kore-inst-hero__piece-label">{t('home.hero.previewInviteLabel')}</p>
                <p className="kore-inst-hero__balloon">{t('home.hero.previewInviteBalloon')}</p>
              </div>

              <Divider />

              <div className="kore-inst-hero__piece">
                <p className="kore-inst-hero__piece-label">
                  {t('home.hero.previewConfirmedLabel')}
                </p>
                <p className="kore-inst-hero__metric-value">
                  {t('home.hero.previewConfirmedValue')}
                </p>
                <Progress
                  value={96}
                  max={142}
                  label={t('home.hero.previewConfirmedValue')}
                  hideHeader
                />
              </div>

              <Divider />

              <div className="kore-inst-hero__piece">
                <p className="kore-inst-hero__piece-label">{t('home.hero.previewPixLabel')}</p>
                <div className="kore-inst-hero__pix">
                  <ShieldCheck
                    className="kore-inst-hero__pix-icon"
                    size={20}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <p className="kore-inst-hero__pix-text">{t('home.hero.previewPixText')}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--white">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-diff-grid">
            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <Users size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">{t('home.differentials.rsvp.title')}</h2>
              <p className="kore-inst-diff-card__description">
                {t('home.differentials.rsvp.description')}
              </p>
            </article>

            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <MessageCircle size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">
                {t('home.differentials.whatsapp.title')}
              </h2>
              <p className="kore-inst-diff-card__description">
                {t('home.differentials.whatsapp.description')}
              </p>
            </article>

            <article className="kore-inst-diff-card">
              <span className="kore-inst-diff-card__icon" aria-hidden="true">
                <ShieldCheck size={22} strokeWidth={1.75} />
              </span>
              <h2 className="kore-inst-diff-card__title">
                {t('home.differentials.zeroFee.title')}
              </h2>
              <p className="kore-inst-diff-card__description">
                {t('home.differentials.zeroFee.description')}
              </p>
            </article>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--muted">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-section__header">
            <h2 className="kore-inst-section__title">{t('home.compare.title')}</h2>
            <p className="kore-inst-section__description">{t('home.compare.description')}</p>
          </div>

          <div className="kore-inst-compare-grid">
            <article className="kore-inst-compare-card kore-inst-compare-card--kore">
              <h3 className="kore-inst-compare-card__title">{t('home.compare.koreCardTitle')}</h3>
              <p className="kore-inst-compare-card__price kore-inst-compare-card__price--kore">
                {t('home.compare.korePrice')}
              </p>
              <p className="kore-inst-compare-card__detail">{t('home.compare.koreDetail')}</p>
            </article>

            <article className="kore-inst-compare-card">
              <h3 className="kore-inst-compare-card__title">{t('home.compare.otherCardTitle')}</h3>
              <p className="kore-inst-compare-card__price">{t('home.compare.otherPrice')}</p>
              <p className="kore-inst-compare-card__meta">
                <span>{t('home.compare.otherDetailLabel')}</span>
                <span className="kore-inst-compare-card__meta-value">
                  {t('home.compare.otherDetailValue')}
                </span>
              </p>
            </article>
          </div>

          <div className="kore-inst-compare-verdict">
            <p className="kore-inst-compare-verdict__text">{t('home.compare.verdict')}</p>
            <a className="kore-inst-compare-verdict__link" href={institutionalPaths.pricing}>
              {t('home.compare.link')}
            </a>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--paper">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-section__header">
            <h2 className="kore-inst-section__title">{t('howItWorks.title')}</h2>
            <p className="kore-inst-section__description">{t('howItWorks.subtitle')}</p>
          </div>

          <ol className="kore-inst-steps">
            {STEP_KEYS.map((key, index) => (
              <li key={key} className="kore-inst-step">
                <span className="kore-inst-step__number" aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className="kore-inst-step__title">{t(`howItWorks.steps.${key}.title`)}</h3>
                <p className="kore-inst-step__description">
                  {t(`howItWorks.steps.${key}.description`, values)}
                </p>
              </li>
            ))}
          </ol>

          <div className="kore-inst-section__footer">
            <a className="kore-inst-section__link" href={institutionalPaths.howItWorks}>
              {t('nav.howItWorks')}
            </a>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--muted">
        <div className="kore-inst-band__inner">
          <div className="kore-inst-section__header">
            <h2 className="kore-inst-section__title">{t('faq.title')}</h2>
          </div>

          <dl className="kore-inst-faq-summary">
            {FAQ_SUMMARY_KEYS.map((key) => (
              <div key={key} className="kore-inst-faq-summary__item">
                <dt className="kore-inst-faq-summary__question">
                  {t(`faq.items.${key}.question`)}
                </dt>
                <dd className="kore-inst-faq-summary__answer">
                  {t(`faq.items.${key}.answer`, values)}
                </dd>
              </div>
            ))}
          </dl>

          <div className="kore-inst-section__footer">
            <a className="kore-inst-section__link" href={institutionalPaths.faq}>
              {t('nav.faq')}
            </a>
          </div>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--champagne">
        <div className="kore-inst-band__inner kore-inst-band__inner--center">
          <div className="kore-inst-section__header kore-inst-section__header--center">
            <h2 className="kore-inst-section__title">{t('home.simulator.title')}</h2>
            <p className="kore-inst-section__description">
              {simulatorOn
                ? t('home.simulator.descriptionSimulatorOn')
                : t('home.simulator.descriptionSimulatorOff')}
            </p>
          </div>
          <a className="kore-inst__cta kore-inst__cta--lg" href={startUrl}>
            {primaryCtaLabel}
          </a>
        </div>
      </section>

      <section className="kore-inst-band kore-inst-band--paper">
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
