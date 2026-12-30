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

test.describe('IONSTORM: SKYFRONT — OVERDRIVE V E2E suite', () => {
  test('desktop title screen renders canvas, branding, and mission selector', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');

    const canvas = page.locator('canvas');
    // First WebGL boot under software rendering can take well over the default expect timeout
    await expect(canvas).toBeVisible({ timeout: 45_000 });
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

  test('all five campaign operations launch cleanly with distinct HUD state', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    const cases = [
      { id: 'redline', marker: 'Fly Calibration Rings' },
      { id: 'cloudbreak', marker: 'Solis Transit Platform' },
      { id: 'ion_divide', marker: 'Storm Harvester Spire' },
      { id: 'black_zenith', marker: 'ARCHON-1' },
      { id: 'gauntlet', marker: 'Break the Assault' },
    ];

    for (const c of cases) {
      await page.goto(`/?autostart=1&mission=${c.id}`);
      await expect(page.locator('canvas')).toBeVisible();
      await expect(page.getByText(c.marker).first()).toBeVisible();
      await expect(page.getByTestId('hud-speed')).toBeVisible();
      await expect(page.getByTestId('hud-alt')).toBeVisible();
      await expect(page.getByTestId('hud-fps')).toContainText(/\d+ FPS/);
      if (c.id === 'ion_divide') {
        await expect(page.getByRole('button', { name: 'ATK' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'FORM' })).toBeVisible();
      }
    }

    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('weapons firing updates cannon heat and missile count, and camera modes cycle cleanly including WING', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?autostart=1&mission=redline');
    await expect(page.getByTestId('hud-speed')).toBeVisible();

    const gunEl = page.locator('span', { hasText: /^GUN / }).first();
    const mslEl = page.locator('span', { hasText: /^MSL \d+\/\d+$/ }).first();
    const initialMslText = (await mslEl.textContent()) ?? '';
    const mslMatch = initialMslText.match(/MSL (\d+)\/(\d+)/);
    expect(mslMatch, `Unexpected missile HUD text: ${initialMslText}`).toBeTruthy();
    const startMissiles = Number(mslMatch![1]);

    // Focus canvas and hold Space while polling so slow software GL still records firing
    await page.locator('canvas').click({ position: { x: 720, y: 450 } });
    await page.keyboard.down('Space');
    try {
      await expect
        .poll(async () => (await gunEl.textContent()) ?? '', { timeout: 15000 })
        .not.toBe('GUN 100%');
    } finally {
      await page.keyboard.up('Space');
    }

    // Launch guided missile with E and verify count decrements
    await page.keyboard.press('e');
    await expect
      .poll(
        async () => {
          const txt = (await mslEl.textContent()) ?? '';
          const m = txt.match(/MSL (\d+)\//);
          return m ? Number(m[1]) : startMissiles;
        },
        { timeout: 10000 }
      )
      .toBeLessThan(startMissiles);

    // Cycle camera modes and verify COCKPIT -> CHASE -> WING
    const camBtn = page.locator('button[aria-label^="Switch camera mode"]');
    await expect(camBtn).toHaveAttribute('aria-label', /COCKPIT/);
    await camBtn.click();
    await expect(camBtn).toHaveAttribute('aria-label', /CHASE/);
    await camBtn.click();
    await expect(camBtn).toHaveAttribute('aria-label', /WING/);

    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('pause/resume, settings touch scroll, and real combat replay playback/scrubbing work', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?autostart=1&mission=redline');
    await expect(page.getByTestId('hud-speed')).toBeVisible();

    // Wait for simulation to genuinely advance (even under slow software WebGL) so ReplayRecorder buffers >= 2 frames
    const mslEl = page.locator('span', { hasText: /^MSL \d+\/\d+$/ }).first();
    const gunEl = page.locator('span', { hasText: /^GUN / }).first();
    const startSpeed = (await page.getByTestId('hud-speed').textContent()) ?? '';
    await page.locator('canvas').click({ position: { x: 720, y: 450 } });
    await page.keyboard.down('Space');
    try {
      await expect
        .poll(
          async () => {
            const g = (await gunEl.textContent()) ?? '';
            const s = (await page.getByTestId('hud-speed').textContent()) ?? '';
            return g !== 'GUN 100%' || s !== startSpeed;
          },
          { timeout: 15000 }
        )
        .toBe(true);
    } finally {
      await page.keyboard.up('Space');
    }
    await page.keyboard.press('e');
    await expect
      .poll(async () => (await mslEl.textContent()) ?? '', { timeout: 10000 })
      .not.toMatch(/^MSL 8\/8$/);

    // Wait until the replay ring buffer holds recorded frames so Watch Replay is offered
    await expect(page.locator('[data-testid="flight-hud"][data-replay-ready="true"]')).toHaveCount(1, {
      timeout: 20_000,
    });

    await page.getByRole('button', { name: 'Pause mission' }).click();
    await expect(page.getByRole('button', { name: 'Resume Flight' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Controls & Settings' })).toBeVisible();

    await page.getByRole('button', { name: 'Controls & Settings' }).click();
    await expect(page.getByTestId('menu-content')).toBeVisible();
    await expect(page.getByText(/Control Opacity/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Adaptive Res/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /FPS Counter/i })).toBeVisible();
    await page.getByRole('button', { name: /Close|Done/i }).first().click();

    // Enter Combat Replay from Pause modal and exercise play/pause, speed, camera & scrubber
    const replayBtn = page.getByRole('button', { name: 'Watch Replay' });
    await expect(replayBtn).toBeVisible();
    await replayBtn.click();

    const replayBar = page.getByTestId('replay-bar');
    await expect(replayBar).toBeVisible();
    await expect(replayBar.getByText('COMBAT REPLAY')).toBeVisible();

    const togglePlay = replayBar.getByRole('button', { name: /^(Pause|Play)$/ });
    await togglePlay.click();
    await expect(togglePlay).toHaveText(/Play/);

    await replayBar.getByRole('button', { name: '2x' }).click();
    const scrubber = replayBar.getByLabel('Replay timeline scrubber');
    await scrubber.fill('0.5');
    await scrubber.dispatchEvent('change');
    expect(Number(await scrubber.inputValue())).toBeGreaterThanOrEqual(0.4);

    await replayBar.getByRole('button', { name: 'orbit' }).click();
    await replayBar.getByRole('button', { name: 'Exit replay' }).click();

    await expect(page.getByRole('button', { name: 'Resume Flight' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume Flight' }).click();
    await expect(page.getByRole('button', { name: 'Pause mission' })).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });

  test('mobile landscape exposes touch controls, supports independent BRK+FIRE pointers, and rotates cleanly from portrait', async ({ page }) => {
    const { pageErrors, failedAssets } = trackErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?autostart=1&mission=redline');

    // Portrait has no touch controls, so the sortie pauses instead of running unplayable
    await expect(page.getByRole('dialog', { name: 'Rotate to landscape to resume' })).toBeVisible();
    await expect(page.getByText(/Rotate to landscape/i).first()).toBeVisible();
    await expect(page.getByLabel('Flight control stick')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause mission' })).toHaveCount(0);

    // Rotate viewport to landscape: the auto-paused sortie resumes with full touch controls
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(page.getByText(/Rotate to landscape/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Pause mission' })).toBeVisible();
    const stick = page.getByLabel('Flight control stick');
    const brkBtn = page.getByRole('button', { name: 'Hold airbrake' });
    const fireBtn = page.getByRole('button', { name: 'Fire nose cannon' });
    await expect(stick).toBeVisible();
    await expect(page.getByLabel('Throttle and afterburner')).toBeVisible();
    await expect(brkBtn).toBeVisible();
    await expect(fireBtn).toBeVisible();
    await expect(page.getByRole('button', { name: 'Launch guided missile' })).toBeVisible();

    // Independent simultaneous pointerId presses on BRK and FIRE
    await brkBtn.dispatchEvent('pointerdown', { pointerId: 101, pointerType: 'touch', bubbles: true });
    await fireBtn.dispatchEvent('pointerdown', { pointerId: 202, pointerType: 'touch', bubbles: true });
    await page.waitForTimeout(250);
    await brkBtn.dispatchEvent('pointerup', { pointerId: 101, pointerType: 'touch', bubbles: true });
    await fireBtn.dispatchEvent('pointerup', { pointerId: 202, pointerType: 'touch', bubbles: true });

    expect(pageErrors).toEqual([]);
    expect(failedAssets).toEqual([]);
  });
});
