import { defineConfig } from '@playwright/test';

/**
 * E2E do Site Institucional (card 76; decisão 372):
 * sobe apenas a porta 5175 (`build:institucional` + `preview:institucional`), sem tocar nas
 * portas 5173 e 5174, e lê `GET /v1/pricing` da API local em modo só leitura (sem escrita no banco).
 */
export const INSTITUTIONAL_ORIGIN = 'http://localhost:5175';

export default defineConfig({
  testDir: 'e2e-institucional',
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: INSTITUTIONAL_ORIGIN,
    locale: 'pt-BR',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'exec ./node_modules/.bin/vite preview --config vite.institucional.config.ts',
    url: INSTITUTIONAL_ORIGIN,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      VITE_API_URL: process.env.VITE_API_URL ?? 'http://localhost:3000',
      VITE_APP_URL: process.env.VITE_APP_URL ?? 'http://localhost:5173',
      VITE_SITE_URL: process.env.VITE_SITE_URL ?? 'http://localhost:5174',
      VITE_SIMULATOR_ENABLED: process.env.VITE_SIMULATOR_ENABLED ?? 'true',
    },
  },
});
