import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Terceira entrada do web-kore-app: o Site Institucional (decisão 372; ADR-10).
 * Sem PWA e indexável (sem `X-Robots-Tag: noindex`); no local, porta 5175.
 */
export const institutionalHeaders = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL('./institucional', import.meta.url)),
  envDir: projectRoot,
  publicDir: fileURLToPath(new URL('./institucional/public', import.meta.url)),
  plugins: [react(), tailwindcss()],
  server: { port: 5175, strictPort: true, headers: institutionalHeaders },
  preview: { port: 5175, strictPort: true, headers: institutionalHeaders },
  build: {
    outDir: fileURLToPath(new URL('./dist-institucional', import.meta.url)),
    emptyOutDir: true,
    // As fontes vão sempre como arquivo, nunca como `data:` no CSS (CSP `font-src 'self'`).
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
});
