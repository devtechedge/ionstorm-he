# Changelog

All notable changes to **IONSTORM: SKYFRONT** are documented in this file.

## [0.2.0] — OVERDRIVE II

### Added
- **Simplified aerodynamic force model (`src/game/flight.ts`)**: altitude-dependent air density, dynamic pressure, lift curve with stall separation, parasite/induced/airbrake/wave drag, per-axis rotational inertia & damping, wind/turbulence sampling, and previous-vs-current state interpolation.
- **Swept collision & oriented gates (`src/game/collision.ts`)**: rotated world-space component hitboxes for Archon-IX and Guardian sub-systems plus directional aperture checks for relay rings and extraction gates.
- **Pro-Nav missiles & RWR (`src/game/weapons.ts`)**: True Proportional Navigation with boost/sustain/coast phases, seeker FOV/range loss, seeded-RNG flare decoy spoofing, and directional RWR threat arcs on the boresight HUD.
- **Tactical BFM AI & wingman commands (`src/game/ai.ts`)**: BFM maneuver selection, sensor track memory, measurable Archon-IX component destruction effects, and 5 wingman commands (`1`–`5` keys or compact HUD bar).
- **Mission director & distinct environments (`src/game/missionDirector.ts`, `src/game/environment.ts`)**: `objective` wave triggers with `delaySec`, objective dependency unlocking (`dependsOn`), end-of-mission score bonuses, mission weather sampling (cloud opacity, ion interference, wind shear), and unique per-mission atmosphere palettes.
- **Bounded combat replay (`src/game/replay.ts`, `components/ReplayBar.tsx`)**: 30-second ring buffer (`450` frames @ 15 Hz) with play/pause, timeline scrubbing, clickable event markers, variable speed, and `chase` / `cockpit` / `orbit` replay cameras.
- **Live cockpit MFDs & mobile polish**: live-updating canvas MFDs (radar + RWR, artificial horizon, gauges), `BRK` airbrake touch button, `controlOpacity` slider, iOS gyroscope permission prompt, portrait rotate-to-landscape guard during active combat, and `.touch-game` / `.touch-scroll` scoping.
- **CI, licensing & smoke tests**: `.github/workflows/ci.yml`, `LICENSE` (MIT), `tests/e2e/smoke.spec.ts`, and expanded unit test suite in `src/game/simulation.test.ts`.

### Changed
- Renamed `CameraMode` value `'replay'` to `'orbit'` to distinguish the free orbit camera from the replay playback state; `migrateProfile` transparently upgrades legacy saved settings.
- Updated `package.json` name to `ionstorm-air-combat` and added `typecheck`, `test`, `test:e2e`, and `verify` scripts.

## [0.1.0] — Initial Prototype
- Initial Next.js 15 + Three.js VX-9 Wraith prototype, 4 campaign missions, 6 enemy archetypes, Archon-IX boss, touch controls, Web Audio synthesizer, and versioned `localStorage` pilot profile.
