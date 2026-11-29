import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import {
  buildReferralRedirectUrl,
  extractRawReferralSegment,
  isReferralPath,
  REFERRAL_REDIRECT_HEADERS,
} from './src/institucional/referral-redirect';

/**
 * Terceira entrada do web-kore-app: o Site Institucional (decisão 372; ADR-10).
 * Sem PWA e indexável (sem `X-Robots-Tag: noindex`); no local, porta 5175.
 */
export const institutionalHeaders = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

function createReferralMiddleware(appUrl: string | undefined) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const method = req.method?.toUpperCase();
    if ((method !== 'GET' && method !== 'HEAD') || !req.url) {
      next();
      return;
    }
    const parsed = new URL(req.url, 'http://localhost:5175');
    if (!isReferralPath({ pathname: parsed.pathname })) {
      next();
      return;
    }
    const rawCode = extractRawReferralSegment({ pathname: parsed.pathname });
    const location = buildReferralRedirectUrl({
      rawCode,
      searchParams: parsed.searchParams,
      appUrl,
    });
    res.writeHead(302, {
      Location: location,
      ...REFERRAL_REDIRECT_HEADERS,
    });
    res.end();
  };
}

/** Replica localmente (dev e preview na 5175) a Pages Function `institucional/functions/i/[code].ts`. */
function referralRedirectPlugin(appUrl: string | undefined): Plugin {
  const middleware = createReferralMiddleware(appUrl);
  return {
    name: 'kore-institutional-referral-redirect',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig(({ mode }) => {
  const loadedEnv = loadEnv(mode, projectRoot, '');
  const appUrl =
    process.env.APP_URL ?? process.env.VITE_APP_URL ?? loadedEnv.APP_URL ?? loadedEnv.VITE_APP_URL;

  return {
    root: fileURLToPath(new URL('./institucional', import.meta.url)),
    envDir: projectRoot,
    publicDir: fileURLToPath(new URL('./institucional/public', import.meta.url)),
    plugins: [react(), tailwindcss(), referralRedirectPlugin(appUrl)],
    server: { port: 5175, strictPort: true, headers: institutionalHeaders },
    preview: { port: 5175, strictPort: true, headers: institutionalHeaders },
    build: {
      outDir: fileURLToPath(new URL('./dist-institucional', import.meta.url)),
      emptyOutDir: true,
      // As fontes vão sempre como arquivo, nunca como `data:` no CSS (CSP `font-src 'self'`).
      assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    },
  };
});
