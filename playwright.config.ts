import { defineConfig, devices } from '@playwright/test';

// Point E2E_BASE_URL at a deployed alias to run the suite against production; the local
// standalone server is only started when no external base URL is supplied.
const externalBaseUrl = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  // The 0.6.0 world (sky bake, 200k-vertex terrain, ocean shader) takes ~9 s to load per
  // mission under software GL, so the five-mission spec needs more than the old 60 s budget.
  timeout: 150_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: externalBaseUrl || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: {
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer:
    externalBaseUrl || process.env.E2E_SKIP_SERVER
      ? undefined
      : {
          command: 'node scripts/start-standalone.mjs',
          url: 'http://localhost:3000',
          reuseExistingServer: !process.env.CI,
          timeout: 90_000,
        },
});
