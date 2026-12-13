import { defineConfig, devices } from '@playwright/test';

/** Fumaça do login no CI (decisão 506): roda pelo scripts/e2e-ci/rodar-suite.sh smoke. */
export default defineConfig({
  testDir: 'e2e-smoke',
  workers: 1,
  reporter: [['list']],
  timeout: 90_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    actionTimeout: 30_000,
    ...devices['Pixel 7'],
  },
  webServer: {
    command: 'pnpm dev --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: false,
  },
});
