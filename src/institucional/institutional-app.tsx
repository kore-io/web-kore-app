import { I18nextProvider } from 'react-i18next';
import { institutionalI18n } from './i18n';
import { InstitutionalLayout } from './layout/institutional-layout';
import { FaqPage } from './pages/faq-page';
import { HomePage } from './pages/home-page';
import { HowItWorksPage } from './pages/how-it-works-page';
import { usePublicPricing, type PublicPricing } from './pricing/public-pricing';
import { parseInstitutionalRoute, type InstitutionalRouteKind } from './routes';

export interface InstitutionalAppProps {
  /** Caminho atual (no SSR e nos testes vem por prop; no navegador lê `window.location`). */
  pathname?: string | undefined;
  env?: Partial<ImportMetaEnv> | undefined;
  /** Sobrescreve o `GET /v1/pricing` nos testes e no SSR sem disparar rede. */
  initialPricing?: PublicPricing | undefined;
  fetchImpl?: typeof fetch;
}

function renderRoutePage({
  route,
  env,
  pricing,
}: {
  route: InstitutionalRouteKind;
  env?: Partial<ImportMetaEnv> | undefined;
  pricing: PublicPricing;
}) {
  switch (route) {
    case 'howItWorks':
      return <HowItWorksPage env={env} pricing={pricing} />;
    case 'faq':
      return <FaqPage env={env} pricing={pricing} />;
    case 'home':
    default:
      return <HomePage env={env} pricing={pricing} />;
  }
}

/**
 * Entrada React do Site Institucional (decisão 372). Renderiza a moldura comum e a página da
 * rota atual com os valores públicos do `GET /v1/pricing` (RN07; decisão 377).
 */
export function InstitutionalApp({
  pathname,
  env,
  initialPricing,
  fetchImpl,
}: InstitutionalAppProps = {}) {
  const resolvedPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const route = parseInstitutionalRoute({ pathname: resolvedPath });
  const { pricing } = usePublicPricing({
    env,
    initialPricing,
    ...(fetchImpl ? { fetchImpl } : {}),
  });

  return (
    <I18nextProvider i18n={institutionalI18n}>
      <InstitutionalLayout currentRoute={route} env={env}>
        {renderRoutePage({ route, env, pricing })}
      </InstitutionalLayout>
    </I18nextProvider>
  );
}
