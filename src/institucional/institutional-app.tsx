import { useEffect } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { institutionalI18n } from './i18n';
import { InstitutionalLayout } from './layout/institutional-layout';
import { ComparePage } from './pages/compare-page';
import { FaqPage } from './pages/faq-page';
import { HomePage } from './pages/home-page';
import { HowItWorksPage } from './pages/how-it-works-page';
import { NotFoundPage } from './pages/not-found-page';
import { PlannersPage } from './pages/planners-page';
import { PricingPage } from './pages/pricing-page';
import {
  DEFAULT_PUBLIC_PRICING,
  usePublicPricing,
  type PublicPricing,
} from './pricing/public-pricing';
import {
  buildReferralRedirectUrl,
  extractRawReferralSegment,
  isReferralPath,
} from './referral-redirect';
import { parseInstitutionalRoute, type InstitutionalRouteKind } from './routes';

export interface InstitutionalAppProps {
  /** Caminho atual (no SSR e nos testes vem por prop; no navegador lê `window.location`). */
  pathname?: string | undefined;
  /** Query string atual (nos testes vem por prop; no navegador lê `window.location.search`). */
  search?: string | undefined;
  env?: Partial<ImportMetaEnv> | undefined;
  /** Sobrescreve o `GET /v1/pricing` nos testes e no SSR sem disparar rede. */
  initialPricing?: PublicPricing | undefined;
  fetchImpl?: typeof fetch;
  /** Data de referência `AAAA-MM-DD` da calculadora (injetada nos testes, sem relógio real). */
  today?: string | undefined;
  /** Sobrescreve o redirecionamento no cliente (usado nos testes de fallback de `/i/{código}`). */
  onRedirect?: ((url: string) => void) | undefined;
}

function ReferralRedirectFallback({
  targetUrl,
  onRedirect,
}: {
  targetUrl: string;
  onRedirect?: ((url: string) => void) | undefined;
}) {
  const { t } = useTranslation('institutional');

  useEffect(() => {
    if (onRedirect) {
      onRedirect(targetUrl);
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.replace(targetUrl);
    }
  }, [onRedirect, targetUrl]);

  return (
    <section className="kore-inst-band kore-inst-band--paper">
      <div className="kore-inst-band__inner kore-inst-band__inner--center">
        <a className="kore-inst__cta kore-inst__cta--lg" href={targetUrl}>
          {t('nav.createSite')}
        </a>
      </div>
    </section>
  );
}

function renderRoutePage({
  route,
  env,
  pricing,
  today,
}: {
  route: InstitutionalRouteKind;
  env?: Partial<ImportMetaEnv> | undefined;
  pricing: PublicPricing;
  today?: string | undefined;
}) {
  switch (route) {
    case 'howItWorks':
      return <HowItWorksPage env={env} pricing={pricing} />;
    case 'pricing':
      return <PricingPage env={env} pricing={pricing} today={today} />;
    case 'compare':
      return <ComparePage env={env} pricing={pricing} today={today} />;
    case 'planners':
      return <PlannersPage env={env} pricing={pricing} />;
    case 'faq':
      return <FaqPage env={env} pricing={pricing} />;
    case 'home':
      return <HomePage env={env} pricing={pricing} />;
    case 'notFound':
    default:
      return <NotFoundPage />;
  }
}

/**
 * Entrada React do Site Institucional (decisão 372). Renderiza a moldura comum e a página da
 * rota atual com os valores públicos do `GET /v1/pricing` (RN07; decisão 377), além do fallback
 * no cliente para `/i/{código}` caso o servidor estático não tenha redirecionado com 302.
 */
export function InstitutionalApp({
  pathname,
  search,
  env,
  initialPricing,
  fetchImpl,
  today,
  onRedirect,
}: InstitutionalAppProps = {}) {
  const resolvedPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const resolvedSearch = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const referralFallback = isReferralPath({ pathname: resolvedPath });
  const route = parseInstitutionalRoute({ pathname: resolvedPath });
  const skipPricingFetch = referralFallback || route === 'notFound';
  const { pricing } = usePublicPricing({
    env,
    initialPricing: skipPricingFetch ? DEFAULT_PUBLIC_PRICING : initialPricing,
    ...(fetchImpl ? { fetchImpl } : {}),
  });

  if (referralFallback) {
    const targetUrl = buildReferralRedirectUrl({
      rawCode: extractRawReferralSegment({ pathname: resolvedPath }),
      searchParams: resolvedSearch,
      appUrl: (env ?? import.meta.env).VITE_APP_URL,
    });
    return (
      <I18nextProvider i18n={institutionalI18n}>
        <InstitutionalLayout currentRoute="home" env={env}>
          <ReferralRedirectFallback targetUrl={targetUrl} onRedirect={onRedirect} />
        </InstitutionalLayout>
      </I18nextProvider>
    );
  }

  return (
    <I18nextProvider i18n={institutionalI18n}>
      <InstitutionalLayout currentRoute={route} env={env}>
        {renderRoutePage({ route, env, pricing, today })}
      </InstitutionalLayout>
    </I18nextProvider>
  );
}
