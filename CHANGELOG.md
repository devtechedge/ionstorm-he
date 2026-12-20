# Changelog

All notable changes to **IONSTORM: SKYFRONT** are documented in this file.

## [0.3.0] - OVERDRIVE III

### Added
- **Shared enemy aerodynamic dynamics (`src/game/ai.ts`)**: archetype-specific mass, thrust, wing area, parasite/induced drag, stall speed, AoA, sideslip, turn-induced energy loss, speed-dependent control authority, closure rate, and aspect angle using the shared flight-model coefficients.
- **Faithful combat replay reconstruction (`src/game/replay.ts`, `src/game/engine.ts`)**: records and independently reconstructs player yaw/control surfaces, enemies (including destroyed boss components, boss phase, cloak, and KO timers), wingman, missiles, projectiles (interpolated), and structure visibility without reading live simulation state during playback.
- **Quaternion-rotated OBB component hitboxes (`src/game/collision.ts`)**: `intersectSegmentAABB` and `testSweptComponentOBBHit` transform swept projectile segments into the enemy body frame for exact rectangular component silhouettes.
- **Distinct mission theatre landmarks (`src/game/environment.ts`)**: skyway arches (`redline`), vertical rain-curtain squall shafts (`cloudbreak`), overhead collector halo ring and conduit struts (`ion_divide`), and 220-star zenith field with lift-tether trusses and debris (`black_zenith`).
- **Executable Playwright E2E suite (`playwright.config.ts`, `tests/e2e/smoke.spec.ts`)**: real `@playwright/test` suite verifying Operations launcher, all 4 missions, Viper-2 wingman bar, pause/settings drawer, mobile landscape touch controls + airbrake, and portrait rotate guard. The CI job uploads the report on failure.
- **Repository hardening**: `SECURITY.md` with the threat model and reporting route, Dependabot for Bun and GitHub Actions, generated `robots.txt` and `sitemap.xml`, canonical and Open Graph URL metadata, and overlay hover-reveal scrollbars for the menu panes.

### Fixed
- Fixed `bossSpawned` bug in `src/game/engine.ts` (`this.director.firedWaves.size > 0` replaced with explicit `this.bossSpawned` flag set only when `boss_archon` spawns).
- Fixed hardcoded `targetHpRatio` (`1`) in `stepEnemyAI`, passing real player/target/structure hull ratios and live `airDensityMult`.
- Eliminated per-missile `CylinderGeometry` / `MeshBasicMaterial` GPU memory leak by reusing shared missile geometry/materials and disposing them on shutdown; lightning bolt geometries are now disposed on mission clear.
- Added explicit `pointerId` guards on mobile `BRK` and `FIRE` hold buttons so stray multi-touch events cannot prematurely release them.
- Dependency advisories in `postcss` cleared through an override.

### Changed
- Standardized package management, scripts, CI (`.github/workflows/ci.yml`) and documentation on **Bun** (`bun.lock`, `bun install --frozen-lockfile`), added `@playwright/test` as a devDependency, and removed unused template dependencies.
- The service worker is network-first for navigations and HTML, stale-while-revalidate for hashed assets, with a versioned cache, so a deploy no longer serves a stale app shell.
- Security headers (nosniff, frame deny, referrer, permissions, production CSP) are set in `next.config.ts`.
- Display fonts are self-hosted in `app/fonts` through `next/font/local`, so the build no longer depends on fetching Google Fonts.
- The viewport no longer blocks pinch zoom.


### Added
- **Simplified aerodynamic force model (`src/game/flight.ts`)**: altitude-dependent air density, dynamic pressure, lift curve with stall separation, parasite/induced/airbrake/wave drag, per-axis rotational inertia & damping, wind/turbulence sampling, and previous-vs-current state interpolation.
- **Swept collision & oriented gates (`src/game/collision.ts`)**: rotated world-space component hitboxes for Archon-IX and Guardian sub-systems plus directional aperture checks for relay rings and extraction gates.
- **Pro-Nav missiles & RWR (`src/game/weapons.ts`)**: True Proportional Navigation with boost/sustain/coast phases, seeker FOV/range loss, seeded-RNG flare decoy spoofing, and directional RWR threat arcs on the boresight HUD.
- **Tactical BFM AI & wingman commands (`src/game/ai.ts`)**: BFM maneuver selection, sensor track memory, measurable Archon-IX component destruction effects, and 5 wingman commands (`1`-`5` keys or compact HUD bar).
- **Mission director & distinct environments (`src/game/missionDirector.ts`, `src/game/environment.ts`)**: `objective` wave triggers with `delaySec`, objective dependency unlocking (`dependsOn`), end-of-mission score bonuses, mission weather sampling (cloud opacity, ion interference, wind shear), and unique per-mission atmosphere palettes.
- **Bounded combat replay (`src/game/replay.ts`, `components/ReplayBar.tsx`)**: 30-second ring buffer (`450` frames @ 15 Hz) with play/pause, timeline scrubbing, clickable event markers, variable speed, and `chase` / `cockpit` / `orbit` replay cameras.
- **Live cockpit MFDs & mobile polish**: live-updating canvas MFDs (radar + RWR, artificial horizon, gauges), `BRK` airbrake touch button, `controlOpacity` slider, iOS gyroscope permission prompt, portrait rotate-to-landscape guard during active combat, and `.touch-game` / `.touch-scroll` scoping.
- **CI, licensing & smoke tests**: `.github/workflows/ci.yml`, `LICENSE` (MIT), `tests/e2e/smoke.spec.ts`, and expanded unit test suite in `src/game/simulation.test.ts`.

### Changed
- Renamed `CameraMode` value `'replay'` to `'orbit'` to distinguish the free orbit camera from the replay playback state; `migrateProfile` transparently upgrades legacy saved settings.
- Updated `package.json` with `typecheck`, `test`, `test:e2e`, and `verify` scripts.

## [0.1.0] - Initial Prototype
- Initial Next.js 15 + Three.js VX-9 Wraith prototype, 4 campaign missions, 6 enemy archetypes, Archon-IX boss, touch controls, Web Audio synthesizer, and versioned `localStorage` pilot profile.
