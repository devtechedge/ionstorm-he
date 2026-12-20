/**
 * IONSTORM: SKYFRONT — OVERDRIVE II
 * Playwright end-to-end smoke test suite.
 *
 * Run against a live local server (http://localhost:3000) with Playwright installed:
 *   npx playwright test tests/e2e/smoke.spec.ts
 *
 * Or execute individual checks via playwright-cli.
 */

export const SMOKE_SCENARIOS = [
  {
    name: 'Desktop title screen renders with Play CTA and zero errors',
    viewport: { width: 1920, height: 1080 },
    url: 'http://localhost:3000/',
    expectVisibleText: ['IONSTORM', 'Launch'],
  },
  {
    name: 'Operations briefing opens and displays all four distinct sorties',
    viewport: { width: 1440, height: 900 },
    url: 'http://localhost:3000/',
    expectVisibleText: ['Redline', 'Cloudbreak', 'Ion Divide', 'Black Zenith'],
  },
  {
    name: 'OP-01 Redline launches into cockpit HUD with RWR and telemetry',
    viewport: { width: 1920, height: 1080 },
    url: 'http://localhost:3000/?autostart=1&mission=redline',
    expectVisibleText: ['SPD', 'ALT', 'HDG', 'VSI'],
  },
  {
    name: 'OP-02 Cloudbreak renders distinct cobalt storm squall environment',
    viewport: { width: 1440, height: 900 },
    url: 'http://localhost:3000/?autostart=1&mission=cloudbreak',
    expectVisibleText: ['Solis Transit Platform'],
  },
  {
    name: 'OP-03 Ion Divide renders wingman command bar',
    viewport: { width: 1440, height: 900 },
    url: 'http://localhost:3000/?autostart=1&mission=ion_divide',
    expectVisibleText: ['ATK', 'CVR', 'FORM'],
  },
  {
    name: 'OP-04 Black Zenith spawns Archon-IX Dreadwing boss',
    viewport: { width: 1920, height: 1080 },
    url: 'http://localhost:3000/?autostart=1&mission=black_zenith',
    expectVisibleText: ['ARCHON-IX'],
  },
  {
    name: 'Mobile landscape exposes touch controls and airbrake button',
    viewport: { width: 844, height: 390 },
    url: 'http://localhost:3000/?autostart=1&mission=redline',
    expectVisibleText: ['FIRE', 'MSL', 'BRK'],
  },
  {
    name: 'Portrait mobile shows rotate-to-landscape guard during active combat',
    viewport: { width: 390, height: 844 },
    url: 'http://localhost:3000/?autostart=1&mission=redline',
    expectVisibleText: ['Rotate to Landscape'],
  },
] as const;

export type SmokeScenario = (typeof SMOKE_SCENARIOS)[number];
