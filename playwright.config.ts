import { defineConfig, devices } from "@playwright/test";

/**
 * E2E do Lavô — roda em um servidor isolado, com banco de arquivo próprio.
 *
 * O webServer recria o fixture local em `.data/e2e/db.json` antes de subir, e a
 * aplicação lê esse diretório. Nenhum teste toca no banco de produção
 * (`DATABASE_URL`) nem no `.data/db.json` do desenvolvimento.
 *
 * Não iniciar este comando junto da suíte do Vitest: `npm run test` é
 * unit/integração. `npm run test:e2e` sobe o servidor isolado e executa
 * apenas `tests/e2e`.
 */
const E2E_PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3101);
const E2E_BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${E2E_PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL: E2E_BASE_URL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: `npx tsx scripts/seed.ts --dir .data/e2e && npm run dev -- --port ${E2E_PORT}`,
    url: `${E2E_BASE_URL}/entrar`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "pipe",
    stderr: "pipe",
    env: {
      // Banco de arquivo isolado: nunca usa o Postgres do .env.local.
      LAVO_DB_PROVIDER: "file",
      LAVO_DATA_DIR: ".data/e2e",
      LAVO_LOGIN_EMAIL_LIMIT: "40",
      LAVO_LOGIN_IP_LIMIT: "200",
    },
  },
});
