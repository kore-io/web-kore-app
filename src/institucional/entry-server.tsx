import { renderToString } from 'react-dom/server';
import {
  buildHeadersFile,
  buildRobotsTxt,
  buildSitemapXml,
  isProductionBuild,
} from './build-artifacts';
import { InstitutionalApp } from './institutional-app';
import { applyPrerenderHtml } from './prerender-html';
import { pageMeta, parseInstitutionalRoute, PRERENDER_ROUTES } from './routes';

/** Lista de rotas que o build pré-renderiza em HTML estático (decisão 372). */
export const prerenderRoutes = PRERENDER_ROUTES;

/** Gera o HTML completo de uma rota do Institucional com conteúdo e metadados de SEO. */
export function renderInstitutionalPage({
  template,
  pathname,
  indexable = false,
}: {
  template: string;
  pathname: string;
  indexable?: boolean;
}): string {
  const route = parseInstitutionalRoute({ pathname });
  const appHtml = renderToString(<InstitutionalApp pathname={pathname} />);
  const meta = pageMeta({ route });
  // A página 404 nunca é indexável nem emite canonical/og:url (decisão 393).
  const effectiveIndexable = route === 'notFound' ? false : indexable;
  return applyPrerenderHtml({ template, appHtml, meta, indexable: effectiveIndexable });
}

export { buildHeadersFile, buildRobotsTxt, buildSitemapXml, isProductionBuild };
