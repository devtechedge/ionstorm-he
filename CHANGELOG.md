# Changelog

All notable changes to **IONSTORM: SKYFRONT** are documented in this file.

## [0.4.0] - OVERDRIVE IV

### Added
- **Sub-system missile resolution (`src/game/collision.ts`, `src/game/engine.ts`)**: proximity-fused missile blasts resolve to the nearest live sub-system within fuse + hitbox radius, so missiles can destroy Archon-IX ion generators, the dorsal shield relay and Guardian defense nodes. Component hits deal 90% of the raw damage to the component and bleed only 40% to hull/shield.
- **Off-screen contact cues (`src/game/hud.ts`, `components/FlightHud.tsx`)**: contacts outside the frame or behind the camera collapse to rotated frame-edge arrows, and both radar scopes mark contacts above or below the aircraft with altitude ticks.
- **Time-of-flight enemy gun lead (`src/game/weapons.ts`, `src/game/engine.ts`)**: enemy guns lead by distance / projectile speed scaled by track quality instead of a fixed 0.25 s, with range-based dispersion.
- **Formation spawns and arena boundary (`src/game/missionDirector.ts`, `src/game/ai.ts`)**: wave members fill a 2-D formation disc with an altitude layer, and retreating aircraft turn back at the 3400 m arena boundary.
- **Unit coverage for input and HUD helpers**: `src/game/input.test.ts` and `src/game/hud.test.ts` run alongside the simulation suite.

### Changed
- **30 Hz HUD updates**: target diamonds, lead pip and objectives refresh at 30 Hz instead of ~10.5 Hz.
- **Portrait combat auto-pause**: rotating to portrait freezes the sortie behind a rotate-to-landscape dialog and rotating back resumes the same mission.
- **Touch ergonomics**: the virtual stick measures deflection from a floating thumb origin, and the throttle rail mirrors the real aircraft throttle while it is not being dragged.
- **AI energy fight**: enemy wing-alignment cohesion is lowered and auto-trim lift is gated to low-AoA level cruise, so hard turns carry real velocity inertia.
- **GPU and RNG hygiene**: enemy, structure and hazard rigs dispose their geometries and materials when removed, flares share one geometry/material, and camera shake plus flare sparks use a separate visual RNG so render timing cannot advance seeded simulation rolls.
- **Replay fidelity**: playback reconstructs the KO tumble from the recorded `koTimer`.
- **Toolchain**: Node 22 (`.nvmrc`), pinned Bun via `packageManager` and CI, `eslint-config-next` 15.5.31 matching Next 15, build-time linting enabled, unused template files and dependencies removed (`hooks/use-mobile.ts`, `lib/utils.ts`, `clsx`, `tailwind-merge`, `autoprefixer`), lockfile workspace name fixed.
- **PWA and metadata**: landscape manifest orientation, `display_override`, language, categories, raster icon metadata and a v3 service worker cache that precaches the maskable icon.
- **CI**: Bun install cache, Playwright browser cache, concurrency cancellation, 25-minute job timeout, pinned Bun 1.4.4, and a portable standalone server script (`scripts/start-standalone.mjs`) that also honours `E2E_BASE_URL` for running the suite against a deployed alias.
- **Docs**: added `CONTRIBUTING.md`, issue templates, a pull request template, and marked the OVERDRIVE II plan as historical.

### Fixed
- Held mouse and gamepad missile buttons re-launched a missile every frame; missiles are now edge-triggered and mouse cannon fire is released on a window-level `mouseup` or blur.
- Reaching the extraction gate finished the mission before the objective graph updated, so the debrief could report the extract objective as incomplete on a completed sortie.
- `prefer-const` lint findings in `src/game/flight.ts` and `src/game/missionDirector.ts` surfaced by the matching Next 15 lint config.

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

## [0.2.0] - OVERDRIVE II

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
