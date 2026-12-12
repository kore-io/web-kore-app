import { defineConfig, devices } from '@playwright/test';

/**
 * E2E do Agradecimento do pós-evento (card 79; W7 e W8): roda contra a `.api-agradecimento`
 * dedicada (branch `agradecimento` da API, porta 3120, banco `kore_e2e_agradecimento`), com o
 * app na 5214, o site público na 5215 e o Mailpit na 8025 — sem colidir com a 3000/5173/5174.
 * A API precisa ter ALLOWED_ORIGINS com a origem do app e SITE_URL com a do site.
 */
export const AGRADECIMENTO_APP_ORIGIN = 'http://localhost:5214';
export const AGRADECIMENTO_SITE_ORIGIN = 'http://localhost:5215';
export const AGRADECIMENTO_API_ORIGIN =
  process.env.AGRADECIMENTO_API_URL ?? 'http://localhost:3120';

export default defineConfig({
  testDir: 'e2e-agradecimento',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: AGRADECIMENTO_APP_ORIGIN,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    ...devices['Pixel 7'],
  },
  webServer: [
    {
      command: `VITE_API_URL=${AGRADECIMENTO_API_ORIGIN} VITE_SITE_URL=${AGRADECIMENTO_SITE_ORIGIN} pnpm dev --port 5214 --strictPort`,
      url: AGRADECIMENTO_APP_ORIGIN,
      reuseExistingServer: false,
    },
    {
      command: `VITE_API_URL=${AGRADECIMENTO_API_ORIGIN} pnpm dev:site --port 5215 --strictPort`,
      url: AGRADECIMENTO_SITE_ORIGIN,
      reuseExistingServer: false,
    },
  ],
});
