import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const containerShell = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const useSystemShell = !process.env.CI && fs.existsSync(containerShell);

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: useSystemShell ? containerShell : undefined,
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
  webServer: process.env.E2E_SKIP_SERVER
    ? undefined
    : {
        command:
          'node -e "const fs=require(\'node:fs\'); if(fs.existsSync(\'.next/standalone/server.js\')){ fs.cpSync(\'.next/static\',\'.next/standalone/.next/static\',{recursive:true}); if(fs.existsSync(\'public\')) fs.cpSync(\'public\',\'.next/standalone/public\',{recursive:true}); } process.exit(0)" && HOSTNAME=127.0.0.1 PORT=3000 node .next/standalone/server.js',
        url: 'http://127.0.0.1:3000',
        reuseExistingServer: !process.env.CI,
        timeout: 90_000,
      },
});
