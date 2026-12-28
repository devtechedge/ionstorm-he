// Captures the README screenshots from a running build (local standalone server by default,
// or the production alias with CAPTURE_BASE_URL).
// Usage: bun run build && bun run shots   (or CAPTURE_BASE_URL=https://... bun run shots)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'screenshots');
const baseUrl = process.env.CAPTURE_BASE_URL || process.env.E2E_BASE_URL || 'http://localhost:3000';
const viewport = { width: 1600, height: 900 };
const settleMs = Number(process.env.CAPTURE_SETTLE_MS || 3500);

fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (err) => errors.push(String(err)));

const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, name) });
  console.log('captured', name);
};

await page.goto(baseUrl + '/', { waitUntil: 'load' });
await page.locator('canvas').waitFor({ timeout: 60000 });
await page.waitForTimeout(settleMs);
await shot('01-title-screen.png');

await page.getByRole('button', { name: 'Operations' }).click();
await page.getByTestId('menu-content').waitFor();
await page.waitForTimeout(600);
await shot('03-operations.png');

await page.getByRole('button', { name: 'hangar', exact: true }).click();
await page.waitForTimeout(600);
await shot('04-hangar.png');
await page.getByRole('button', { name: 'Close panel' }).click();

await page.goto(baseUrl + '/?autostart=1&mission=redline', { waitUntil: 'load' });
await page.getByTestId('hud-speed').waitFor({ timeout: 60000 });
await page.waitForTimeout(settleMs);
await shot('02-cockpit-hud.png');

const camBtn = page.locator('button[aria-label^="Switch camera mode"]');
for (let i = 0; i < 2; i++) {
  await camBtn.click();
  await page.waitForTimeout(300);
}
await page.waitForTimeout(1200);
await shot('05-wing-view.png');

console.log('page errors:', JSON.stringify(errors));
await browser.close();
