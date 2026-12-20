import { expect, test } from '@playwright/test';

test.describe('IONSTORM: SKYFRONT smoke', () => {
  test('title screen shows the command deck', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('img', { name: 'IONSTORM: SKYFRONT' })).toBeVisible();
    for (const name of ['Deploy', 'Operations', 'Hangar', 'Settings']) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
  });

  test('operations drawer lists all four campaign operations', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Operations' }).click();

    await expect(page.getByRole('heading', { name: 'Campaign Operations' })).toBeVisible();
    for (const name of ['Redline', 'Cloudbreak', 'Ion Divide', 'Black Zenith']) {
      await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    }
  });

  test('OP-01 boots the cockpit HUD', async ({ page }) => {
    await page.goto('/?autostart=1&mission=redline');

    await expect(page.getByTestId('hud-speed')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('hud-alt')).toBeVisible();
  });

  test('portrait phone shows the landscape hint', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await expect(page.getByText(/landscape/i).first()).toBeVisible();
  });
});
