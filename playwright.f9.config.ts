import { defineConfig, devices } from '@playwright/test';

/**
 * E2E da Fase 9 (Dia do evento, card 81; decisão 459(1)):
 * roda contra a `.api-f9` dedicada (origin/f9, porta 3110, banco `kore_e2e_f9`), com o app
 * na 5193, o site público na 5194 e o Mailpit na 8025 — sem colidir com 3000/5173/5174 nem
 * com a F7 (3100/5183/5184).
 */
export const F9_APP_ORIGIN = 'http://localhost:5193';
export const F9_SITE_ORIGIN = 'http://localhost:5194';
export const F9_API_ORIGIN = process.env.F9_API_URL ?? 'http://localhost:3110';

export default defineConfig({
  testDir: 'e2e-f9',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: F9_APP_ORIGIN,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    ...devices['Pixel 7'],
  },
  webServer: [
    {
      command: `VITE_API_URL=${F9_API_ORIGIN} VITE_SITE_URL=${F9_SITE_ORIGIN} pnpm dev --port 5193 --strictPort`,
      url: F9_APP_ORIGIN,
      reuseExistingServer: false,
    },
    {
      command: `VITE_API_URL=${F9_API_ORIGIN} pnpm dev:site --port 5194 --strictPort`,
      url: F9_SITE_ORIGIN,
      reuseExistingServer: false,
    },
  ],
});
