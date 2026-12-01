import { defineConfig, devices } from '@playwright/test';

/**
 * E2E da Fase 7 (Presentes, card 78; decisão 396(1)):
 * roda contra a `.api-f7` dedicada (origin/f7, porta 3100, banco `kore_e2e_f7`), com o app
 * na 5183, o site público na 5184 e o Mailpit na 8025 — sem colidir com 3000/5173/5174.
 */
export const F7_APP_ORIGIN = 'http://localhost:5183';
export const F7_SITE_ORIGIN = 'http://localhost:5184';
export const F7_API_ORIGIN = process.env.F7_API_URL ?? 'http://localhost:3100';

export default defineConfig({
  testDir: 'e2e-f7',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: F7_APP_ORIGIN,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    ...devices['Pixel 7'],
  },
  webServer: [
    {
      command: `VITE_API_URL=${F7_API_ORIGIN} pnpm dev --port 5183 --strictPort`,
      url: F7_APP_ORIGIN,
      reuseExistingServer: false,
    },
    {
      command: `VITE_API_URL=${F7_API_ORIGIN} pnpm dev:site --port 5184 --strictPort`,
      url: F7_SITE_ORIGIN,
      reuseExistingServer: false,
    },
  ],
});
