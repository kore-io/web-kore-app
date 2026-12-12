import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CloudOff, Clock, Globe, Link } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicSiteResponse } from '../shared/api/generated/model';
import { PartyEntryCard } from './components/party-entry-card';
import { PreviewBar } from './components/preview-bar';
import { SiteHero } from './components/site-hero';
import { SiteLayout } from './components/site-layout';
import { SiteSections } from './components/site-sections';
import { SystemPage } from './components/system-page';
import { ThankYou } from './components/thank-you';
import { loadSiteFonts } from './fonts';
import { SiteGifts } from './gifts/site-gifts';
import { parseSiteRoute, rsvpPath } from './route';
import { RsvpPage } from './rsvp/rsvp-page';
import { useRsvp } from './rsvp/use-rsvp';
import { applySiteTheme } from './theme';
import { usePartySession } from './use-party-session';
import { SimulatorPage } from './simulator/simulator-page';
import { usePreviewSession } from './use-preview-session';
import { usePublicSite } from './use-public-site';
import type { SiteOff } from './site-off';

/** O site do casal (Site público): o endereço, os estados e o Início. */
export function SiteApp({
  pathname = window.location.pathname,
  search = window.location.search,
}: {
  pathname?: string;
  search?: string;
}) {
  const [queryClient] = useState(() => new QueryClient());
  const route = parseSiteRoute(pathname);
  const previewToken = new URLSearchParams(search).get('previa');
  return (
    <QueryClientProvider client={queryClient}>
      {route.kind === 'simulator' ? (
        <SimulatorPage search={search} />
      ) : route.kind === 'none' ? (
        <NotFoundPage />
      ) : route.kind === 'site' && previewToken ? (
        <PreviewEntry slug={route.slug} token={previewToken} />
      ) : route.kind === 'party' ? (
        <PartyEntry slug={route.slug} token={route.token} />
      ) : route.kind === 'rsvp' ? (
        <SitePage slug={route.slug} view="rsvp" />
      ) : (
        <SitePage slug={route.slug} />
      )}
    </QueryClientProvider>
  );
}

function NotFoundPage() {
  const { t } = useTranslation('publicSite');
  return (
    <SystemPage
      icon={<Globe />}
      title={t('states.notFound.title')}
      description={t('states.notFound.description')}
    />
  );
}

/**
 * O site fora do ar (Data de saída RN08, B1; Bloqueado RN05, Penpot 03 "Site bloqueado"): o
 * ícone Globe, uma frase só, sem nome nem dado do casal e sem botão. O bloqueado não diz que
 * foi bloqueado.
 */
function SiteOffPage({ kind }: { kind: SiteOff }) {
  const { t } = useTranslation('publicSite');
  return <SystemPage icon={<Globe />} title={t(`states.${kind}.title`)} />;
}

function DraftPage() {
  const { t } = useTranslation('publicSite');
  return (
    <SystemPage
      icon={<Clock />}
      title={t('states.draft.title')}
      description={t('states.draft.description')}
    />
  );
}

function LoadErrorPage({ retry }: { retry: () => void }) {
  const { t } = useTranslation('publicSite');
  return (
    <SystemPage
      icon={<CloudOff />}
      title={t('states.loadError.title')}
      description={t('states.loadError.description')}
      action={
        <button type="button" className="kore-site-system__action" onClick={retry}>
          {t('states.loadError.retry')}
        </button>
      }
    />
  );
}

/** O link do grupo (RN06): troca o token pelo cookie e, então, abre o site. */
function PartyEntry({ slug, token }: { slug: string; token: string }) {
  const { t } = useTranslation('publicSite');
  const entry = usePartySession({ slug, token });
  if (entry.state === 'loading') return <SiteSkeleton />;
  if (entry.state === 'draft') return <DraftPage />;
  if (entry.state === 'notFound') return <NotFoundPage />;
  if (entry.state === 'expired' || entry.state === 'unavailable') {
    return <SiteOffPage kind={entry.state} />;
  }
  if (entry.state === 'linkInvalid') {
    return (
      <SystemPage
        icon={<Link />}
        title={t('states.linkInvalid.title')}
        description={t('states.linkInvalid.description')}
      />
    );
  }
  if (entry.state === 'error') return <LoadErrorPage retry={entry.retry} />;
  return <SitePage slug={entry.slug} />;
}

/** A prévia (Pré-visualização RN03 e RN04): troca o token pelo cookie e abre o site. */
function PreviewEntry({ slug, token }: { slug: string; token: string }) {
  const { t } = useTranslation('publicSite');
  const entry = usePreviewSession({ slug, token });
  if (entry.state === 'loading') return <SiteSkeleton />;
  if (entry.state === 'expired' || entry.state === 'unavailable') {
    return <SiteOffPage kind={entry.state} />;
  }
  if (entry.state === 'invalid') {
    return (
      <SystemPage
        icon={<Link />}
        title={t('states.previewInvalid.title')}
        description={t('states.previewInvalid.description')}
      />
    );
  }
  if (entry.state === 'error') return <LoadErrorPage retry={entry.retry} />;
  return <SitePage slug={entry.slug} />;
}

type SiteView = 'home' | 'rsvp';

function SitePage({ slug, view = 'home' }: { slug: string; view?: SiteView }) {
  const { state, site, retry } = usePublicSite({ slug });
  if (state === 'loading') return <SiteSkeleton />;
  if (state === 'notFound') return <NotFoundPage />;
  if (state === 'draft') return <DraftPage />;
  if (state === 'expired' || state === 'unavailable') return <SiteOffPage kind={state} />;
  if (state === 'error' || !site) return <LoadErrorPage retry={retry} />;
  if (view === 'rsvp' && !site.viewer.party) return <BackToHome slug={slug} />;
  return <SiteHome site={site} view={view} />;
}

/** Sem o cookie do grupo (ou da prévia como grupo), o Confirmar presença volta ao Início. */
function BackToHome({ slug }: { slug: string }) {
  useEffect(() => {
    window.location.replace(`/${slug}`);
  }, [slug]);
  return <SiteSkeleton />;
}

/**
 * A faixa do grupo (RN01): "Convite para {grupo}" e o Confirmar presença, que leva à página
 * do RSVP; no pós-evento (Penpot B3) e depois da festa (a prévia em Depois), sem o botão.
 */
function PartyBanner({ site }: { site: PublicSiteResponse }) {
  const { t } = useTranslation('publicSite');
  const rsvp = useRsvp({ slug: site.slug, enabled: site.viewer.party !== null });
  if (!site.viewer.party) return null;
  return (
    <div className="kore-site__party">
      <p className="kore-site__party-text">{t('party.banner', { name: site.viewer.party.name })}</p>
      {site.phase !== 'after' && rsvp.data && rsvp.data.state !== 'post_event' && (
        <a className="kore-site__party-action" href={rsvpPath(site.slug)}>
          {t('rsvp.open')}
        </a>
      )}
    </div>
  );
}

/** O Início do site (ou o Confirmar presença), com a Aparência do casal no documento. */
function SiteHome({ site, view }: { site: PublicSiteResponse; view: SiteView }) {
  const { appearance } = site;
  const now = new Date();
  // A fase e a janela vêm do servidor; o relógio do aparelho não decide (473(3); 477).
  const after = site.phase === 'after';
  const inWindow = site.inEventWindow;
  const rsvp = useRsvp({ slug: site.slug, enabled: site.viewer.party !== null });
  const rsvpHref =
    !after && rsvp.data && rsvp.data.state !== 'post_event' ? rsvpPath(site.slug) : null;
  useEffect(() => {
    applySiteTheme({ appearance });
    void loadSiteFonts(appearance.fontPairKey);
  }, [appearance]);
  return (
    <SiteLayout
      site={site}
      banner={
        <>
          {site.viewer.kind === 'preview' && <PreviewBar site={site} />}
          <PartyBanner site={site} />
        </>
      }
    >
      {view === 'rsvp' ? (
        <RsvpPage slug={site.slug} now={now} />
      ) : (
        <>
          {inWindow && <PartyEntryCard site={site} />}
          <SiteHero site={site} now={now} rsvpHref={rsvpHref} />
          {after && <ThankYou site={site} />}
          {!inWindow && <PartyEntryCard site={site} />}
          <SiteSections sections={site.sections} gifts={<SiteGifts site={site} />} />
        </>
      )}
    </SiteLayout>
  );
}

/** Enquanto carrega (RN01): a Topbar e o Hero em blocos, sem texto. */
function SiteSkeleton() {
  return (
    <div className="kore-site-skeleton" aria-busy="true">
      <div className="kore-site-skeleton__topbar" />
      <div className="kore-site-skeleton__hero" />
    </div>
  );
}
