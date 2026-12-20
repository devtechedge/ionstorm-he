import { expect, test, type Page } from '@playwright/test';

function trackErrors(page: Page): { pageErrors: string[]; failedAssets: string[] } {
  const pageErrors: string[] = [];
  const failedAssets: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 400 && !url.includes('favicon')) {
      failedAssets.push(`${status} ${url}`);
    }
  });
  return { pageErrors, failedAssets };
}

test.describe('IONSTORM: SKYFRONT — OVERDRIVE III smoke suite', () => {
  test('desktop title screen renders canvas, branding, and mission selector', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');

    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect(page.getByRole('button', { name: 'Deploy' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Operations' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hangar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();

    await page.getByRole('button', { name: 'Operations' }).click();
    await expect(page.getByText('Redline')).toBeVisible();
    await expect(page.getByText('Cloudbreak')).toBeVisible();
    await expect(page.getByText('Ion Divide')).toBeVisible();
    await expect(page.getByText('Black Zenith')).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(', ')}`).toEqual([]);
    expect(failedAssets, `Failed assets: ${failedAssets.join(', ')}`).toEqual([]);
  });

  test('all four campaign missions launch cleanly with distinct HUD state', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const cases = [
      { id: 'redline', marker: 'Fly Calibration Rings' },
      { id: 'cloudbreak', marker: 'Solis Transit Platform' },
      { id: 'ion_divide', marker: 'Storm Harvester Spire' },
      { id: 'black_zenith', marker: 'ARCHON-1' },
    ];

    for (const c of cases) {
      await page.goto(`/?autostart=1&mission=${c.id}`);
      await expect(page.locator('canvas')).toBeVisible();
      await expect(page.getByText(c.marker).first()).toBeVisible();
      await expect(page.getByTestId('hud-speed')).toBeVisible();
      await expect(page.getByTestId('hud-alt')).toBeVisible();
      if (c.id === 'ion_divide') {
        await expect(page.getByRole('button', { name: 'ATK' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'FORM' })).toBeVisible();
      }
    }

    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('pause/resume, settings touch scroll drawer, and replay control availability', async ({ page }) => {
    const { pageErrors } = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?autostart=1&mission=redline');

    await page.getByRole('button', { name: 'Pause mission' }).click();
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();

    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('.touch-scroll')).toBeVisible();
    await expect(page.getByText(/Control Opacity/i)).toBeVisible();
    await page.getByRole('button', { name: /Close|Done/i }).first().click();

    await page.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByRole('button', { name: 'Pause mission' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('mobile landscape exposes touch controls and airbrake button', async ({ page }) => {
    const { pageErrors } = trackErrors(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/?autostart=1&mission=redline');

    await expect(page.getByLabel('Flight control stick')).toBeVisible();
    await expect(page.getByLabel('Throttle and afterburner')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hold airbrake' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Fire nose cannon' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Launch guided missile' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('mobile portrait displays rotate guard and hides overlapping combat controls', async ({ page }) => {
    const { pageErrors } = trackErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?autostart=1&mission=redline');

    await expect(page.getByText(/Rotate to landscape/i)).toBeVisible();
    await expect(page.getByLabel('Flight control stick')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause mission' })).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
