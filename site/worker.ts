import { handleReferralRedirect, isReferralPath } from '../src/institucional/referral-redirect';
import { handleSitePage, type SitePageEnv } from '../src/site/edge/site-page';

/** Os endereços do ambiente, gravados no build (scripts/deploy/build.mts). */
declare const KORE_EDGE: { APP_URL: string; API_URL: string; IMAGES_ORIGIN: string };

/** `/<slug>`, `/<slug>/confirmar-presenca` e `/<slug>/grupo/<token>` (Site público RN01 e RN06). */
export function isCouplePath({ pathname }: { pathname: string }): boolean {
  const segments = pathname.split('/').filter(Boolean);
  // Endereço de casal não tem ponto: /favicon.ico e /precos.html são arquivos.
  if (segments[0]?.includes('.')) return false;
  if (segments.length === 1) return true;
  if (segments.length === 2) return segments[1] === 'confirmar-presenca';
  return segments.length === 3 && segments[1] === 'grupo';
}

/**
 * O `_worker.js` de kore.com.br (decisão 384): o Institucional e o site do casal no mesmo
 * host. As páginas do Institucional e os arquivos nem chegam aqui (`_routes.json`).
 */
export default {
  async fetch(request: Request, env: Pick<SitePageEnv, 'ASSETS'>): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (isReferralPath({ pathname })) return handleReferralRedirect({ request, env: KORE_EDGE });
      if (isCouplePath({ pathname })) {
        return handleSitePage({ request, env: { ...KORE_EDGE, ASSETS: env.ASSETS } });
      }
    }
    return env.ASSETS.fetch(request);
  },
};
