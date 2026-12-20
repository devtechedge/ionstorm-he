# IONSTORM: SKYFRONT — OVERDRIVE III

> **Own the storm. Break the formation.**

A mobile-first, first-person 3D fighter-jet combat game and installable PWA built with Next.js 15, React 19, TypeScript, Three.js, Zustand, and procedural Web Audio.

## Features

- **VX-9 Wraith Interceptor & Live Cockpit MFDs:** Sculpted procedural airframe (chines, pitot nose, dorsal blade, canopy bow arch, pylons, nav strobes, exhaust rings) with first-person cockpit instrumentation and live-updating canvas MFDs (radar + RWR arcs, artificial horizon with G/AoA/Mach, and system gauges).
- **Shared Simplified Aerodynamic Force Model:** Deterministic fixed-timestep (`1/60s`) physics with altitude-varying air density, dynamic pressure, angle of attack, lift curve with stall separation, parasite/induced/airbrake/wave drag, gravity, per-axis rotational inertia & damping, wind/turbulence, energy retention, overspeed envelope, and interpolated rendering between simulation steps. Enemy aircraft share the same aerodynamic force foundation with archetype-specific mass, thrust, wing area, drag, stall speed, and G limits. *(Note: this is an accessible simplified aerodynamic model tuned for high-speed mobile dogfighting, not full 6-DOF CFD.)*
- **True Pro-Nav Missiles, RWR & Quaternion-Rotated OBB Collisions:** Proportional Navigation guidance with boost/sustain/coast phases, seeker gimbal/range loss, seeded-RNG flare decoy spoof probability, directional RWR threat arcs, swept quaternion-rotated OBB slab-intersection hitboxes for boss/guardian sub-systems, and oriented plane-crossing checks for relay rings and extraction gates.
- **Tactical BFM AI & Five Wingman Commands:** Six enemy archetypes plus **Archon-IX Dreadwing** (3 phases with destructible shield generators and power relay that measurably affect shield regen and fire cadence). AI computes closure rate, aspect angle, energy, sideslip, and stall limits alongside BFM maneuvers (`pure_pursuit`, `lead_pursuit`, `lag_pursuit`, `high_yo_yo`, `low_yo_yo`, `break_turn`, `scissors`, `bracket`, `missile_evade`), sensor memory (`trackQuality`), real `targetHpRatio` evaluation, and countermeasures. Wingman **Viper-2** responds to `ATK`, `CVR`, `FREE`, `FORM`, and `DEF` commands (`1`–`5` or HUD bar).
- **Four Distinct Campaign Operations & Mission Director:**
  1. **OP-01 Redline** — Training sortie with skyway arches, calibration rings, first dogfight, and extraction gate.
  2. **OP-02 Cloudbreak** — Defend the Solis Transit Platform amid rain-curtain squall shafts and lightning telegraphs.
  3. **OP-03 Ion Divide** — Fly with wingman Viper-2 beneath an overhead collector halo ring and conduit struts to destroy the Storm Harvester Spire.
  4. **OP-04 Black Zenith** — High-altitude thinner-air engagement beneath a 220-star zenith field and lift-tether trusses against Archon-IX Dreadwing.
- **Faithful Bounded Combat Replay System:** Memory-bounded 30-second (`450`-frame @ 15 Hz) ring buffer independently reconstructing player (including rudder yaw), enemies (including destroyed boss components, boss phase, cloak, and KO timers), wingman, missiles, projectiles, and structures—without reading live simulation state—with play/pause, timeline scrubber, clickable combat event markers, variable playback speed (`0.25x`–`2x`), and `chase` / `cockpit` / `orbit` replay cameras.
- **Mobile-Native Touch & Desktop Controls:** Independent multi-touch pointers, adjustable control opacity, airbrake hold (`BRK`), portrait rotate-to-landscape guard during active combat, iOS gyroscope permission handling, Gamepad API, keyboard/mouse, and offline-capable versioned `localStorage` pilot progression (`schemaVersion: 2`).

## Controls

| Action | Touch (Landscape) | Keyboard / Mouse |
| --- | --- | --- |
| Pitch / Bank Roll | Left virtual stick | `W/A/S/D` or Arrow keys |
| Rudder Yaw | Coordinated turn assist | `Z` / `X` |
| Throttle / Afterburner | Left vertical rail (`AB` detent) | `+`/`-` or `Shift` (Afterburner) |
| Airbrake | `BRK` button | `Ctrl` or `B` |
| Nose Cannon | `FIRE` button | `Space` or Left Click |
| Guided Missile | `MSL` button | `E` or Right Click |
| Charged Ion Pulse | `ION` button | `Q` |
| Decoy Flares | `FLR` button | `F` |
| Shield Burst | `SHD` button | `C` |
| Wingman Command | `ATK`/`CVR`/`FREE`/`FORM`/`DEF` bar | `1`–`5` |
| Cycle Target | `TGT` button or tap radar | `T` or `Tab` |
| Camera Mode | Top-right camera button (`cockpit`/`chase`/`wing`/`orbit`) | `V` |
| Mute / Pause | Top-right utility icons | `M` / `Esc` or `P` |

## Architecture

```
src/game/
  types.ts            Core entity, flight, weapon, AI, mission, replay & HUD types
  rng.ts              Deterministic Mulberry32 PRNG utilities
  flight.ts           Simplified aerodynamic force model & quaternion helpers
  collision.ts        Swept segments, rotated component hitboxes & oriented gate planes
  weapons.ts          Lead solver, RWR bearings, Pro-Nav missiles & flare probability
  ai.ts               6 enemy archetypes, Archon-IX boss, BFM maneuvers & wingman AI
  missionDirector.ts  Wave triggers, objective dependency graph, bonuses & weather
  missions.ts         All 4 seeded campaign operations
  environment.ts      Distinct per-mission procedural atmospheres & landmarks
  replay.ts           Bounded ring-buffer flight & combat recorder
  profile.ts          Versioned localStorage save migration & trade-off upgrades
  audio.ts            Procedural Web Audio API synthesizer
  input.ts            Unified multi-touch, keyboard, mouse, gamepad & iOS gyro hub
  textures.ts         Procedural CanvasTexture PBR & live cockpit MFD updates
  models.ts           Composite Three.js VX-9 Wraith, cockpit, boss & structures
  engine.ts           Three.js renderer, pools, weather/fog, VFX & replay playback
  store.ts            Zustand UI state & throttled HUD/replay bridge
```

## Verification

Standardized on **Bun** (`bun.lock`) to match the Vercel build environment:

```bash
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun run test
bun run build
bun run test:e2e
```

Run static checks, unit tests, and build together with `bun run verify`. GitHub Actions CI runs the same Bun pipeline plus Playwright Chromium smoke tests on pushes and pull requests to `main` (`.github/workflows/ci.yml`).

## Repository & Deployment Notes

- **Repository:** `https://github.com/devtechedge/ionstorm-he` (`main`)
- **Existing Vercel project:** `ionstorm-air-combat` (team: `Devtechedge`)
- Zero required runtime environment variables; builds cleanly with `bun run build`.
- To publish updates from your local machine, push this branch to `origin main` on `devtechedge/ionstorm-he` so GitHub Actions and the existing Vercel connection deploy automatically.
