# IONSTORM: SKYFRONT

**Own the storm. Break the formation.**

A mobile-first, first-person 3D fighter-jet combat game and installable PWA built with Next.js 15, React 19, TypeScript, Three.js, Zustand and procedural Web Audio. Fly the VX-9 Wraith through four campaign operations above the Veyra Expanse against six enemy archetypes and the multi-phase Archon-IX Dreadwing.

[![Live Demo](https://img.shields.io/badge/live_demo-play_now-f5a524?style=for-the-badge)](https://ionstorm-air-combat-devtechedge1.vercel.app)
[![CI](https://github.com/devtechedge/ionstorm-he/actions/workflows/ci.yml/badge.svg)](https://github.com/devtechedge/ionstorm-he/actions/workflows/ci.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-WebGL-000000?logo=three.js&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-22c55e)

## Live Demo

**https://ionstorm-air-combat-devtechedge1.vercel.app**

> Runs entirely in the browser with no backend. Pilot progression, credits and hangar upgrades live in `localStorage` on your device, so they survive reloads but reset when site data is cleared. Play in landscape: touch, keyboard/mouse and gamepad are all supported.

## Screenshots

| Title screen | Cockpit HUD |
| --- | --- |
| ![Title screen](docs/screenshots/01-title-screen.png) | ![Cockpit HUD](docs/screenshots/02-cockpit-hud.png) |

| Campaign operations | Hangar loadout |
| --- | --- |
| ![Operations](docs/screenshots/03-operations.png) | ![Hangar](docs/screenshots/04-hangar.png) |

![Wing camera over the Veyra Expanse](docs/screenshots/05-wing-view.png)

## Features

- **VX-9 Wraith Interceptor and live cockpit MFDs:** Sculpted procedural airframe (chines, pitot nose, dorsal blade, canopy bow arch, pylons, nav strobes, exhaust rings) with first-person cockpit instrumentation and live-updating canvas MFDs (radar and RWR arcs, artificial horizon with G/AoA/Mach, and system gauges).
- **Shared simplified aerodynamic force model:** Deterministic fixed-timestep (`1/60s`) physics with altitude-varying air density, dynamic pressure, angle of attack, lift curve with stall separation, parasite/induced/airbrake/wave drag, gravity, per-axis rotational inertia and damping, wind/turbulence, energy retention, overspeed envelope, and interpolated rendering between simulation steps. Enemy aircraft share the same aerodynamic foundation with archetype-specific mass, thrust, wing area, drag, stall speed and G limits. (An accessible simplified model tuned for high-speed mobile dogfighting, not full 6-DOF CFD.)
- **True Pro-Nav missiles, RWR and quaternion-rotated OBB collisions:** Proportional Navigation guidance with boost/sustain/coast phases, seeker gimbal and range loss, seeded-RNG flare decoy spoof probability, directional RWR threat arcs, swept quaternion-rotated OBB slab-intersection hitboxes for boss and guardian sub-systems, and oriented plane-crossing checks for relay rings and extraction gates. Proximity-fused missile blasts resolve to the nearest live sub-system, so guided missiles can cripple Archon-IX generators and Guardian defense nodes; a sub-system hit deals most damage to the component and only bleeds a fraction to hull and shield.
- **Tactical BFM AI and five wingman commands:** Six enemy archetypes plus **Archon-IX Dreadwing** (3 phases with destructible shield generators and a power relay that measurably affect shield regen and fire cadence). AI computes closure rate, aspect angle, energy, sideslip and stall limits alongside BFM maneuvers (`pure_pursuit`, `lead_pursuit`, `lag_pursuit`, `high_yo_yo`, `low_yo_yo`, `break_turn`, `scissors`, `bracket`, `missile_evade`), sensor memory (`trackQuality`), real `targetHpRatio` evaluation and countermeasures. Enemy guns lead by real time of flight with range-based dispersion, hard turns carry velocity inertia instead of snapping to the nose, wave formations spawn across a 2-D disc with an altitude layer, and retreating aircraft turn back at the arena boundary. Wingman **Viper-2** responds to `ATK`, `CVR`, `FREE`, `FORM` and `DEF` commands (`1`-`5` or the HUD bar).
- **Four distinct campaign operations and a mission director:**
  1. **OP-01 Redline:** Training sortie with skyway arches, calibration rings, first dogfight and extraction gate.
  2. **OP-02 Cloudbreak:** Defend the Solis Transit Platform amid rain-curtain squall shafts and lightning telegraphs.
  3. **OP-03 Ion Divide:** Fly with wingman Viper-2 beneath an overhead collector halo ring and conduit struts to destroy the Storm Harvester Spire.
  4. **OP-04 Black Zenith:** High-altitude thinner-air engagement beneath a 220-star zenith field and lift-tether trusses against Archon-IX Dreadwing.
- **Faithful bounded combat replay:** A memory-bounded 30-second (`450`-frame at 15 Hz) ring buffer that independently reconstructs the player (including rudder yaw), enemies (including destroyed boss components, boss phase, cloak and KO tumble), wingman, missiles, projectiles and structures without reading live simulation state, with play/pause, a timeline scrubber, clickable combat event markers, variable playback speed (`0.25x`-`2x`) and `chase` / `cockpit` / `orbit` replay cameras.
- **Readable 30 Hz HUD:** Target diamonds and the ballistic lead pip refresh at 30 Hz; contacts outside the frame or behind the camera collapse to rotated frame-edge arrows, and both radar scopes mark contacts above or below the aircraft.
- **Mobile-native touch and desktop controls:** Independent multi-touch pointers with a floating stick origin that starts neutral wherever the thumb lands, a throttle rail that mirrors the real aircraft throttle, adjustable control opacity, airbrake hold (`BRK`), automatic pause behind a rotate-to-landscape dialog when the device turns to portrait and resume on rotation, iOS gyroscope permission handling, Gamepad API with edge-triggered missiles, keyboard and mouse, and offline-capable versioned `localStorage` pilot progression (`schemaVersion: 2`).
- **No asset pipeline:** Every model, texture, MFD display and sound is generated at runtime from Three.js primitives, canvas textures and the Web Audio API.

## Controls

| Action | Touch (landscape) | Keyboard / Mouse |
| --- | --- | --- |
| Pitch / bank roll | Left virtual stick | `W/A/S/D` or arrow keys |
| Rudder yaw | Coordinated turn assist | `Z` / `X` |
| Throttle / afterburner | Left vertical rail (`AB` detent) | `+` / `-` or `Shift` (afterburner) |
| Airbrake | `BRK` button | `Ctrl` or `B` |
| Nose cannon | `FIRE` button | `Space` or left click |
| Guided missile | `MSL` button | `E` or right click |
| Charged ion pulse | `ION` button | `Q` |
| Decoy flares | `FLR` button | `F` |
| Shield burst | `SHD` button | `C` |
| Wingman command | `ATK`/`CVR`/`FREE`/`FORM`/`DEF` bar | `1`-`5` |
| Cycle target | `TGT` button or tap radar | `T` or `Tab` |
| Camera mode | Top-right camera button (`COCKPIT`/`CHASE`/`WING`/`TAC`/`ORBIT`) | `V` |
| Mute / pause | Top-right utility icons | `M` / `Esc` or `P` |

## Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router) |
| UI | React 19, Tailwind CSS 4, lucide-react |
| 3D rendering | Three.js (WebGL) |
| State | Zustand |
| Audio | Web Audio API, fully procedural |
| Language | TypeScript 5.9 |
| Tests | Bun test runner for simulation, input and HUD unit tests, Playwright for browser smoke |

## Getting started

Requires Node.js 22+ (see `.nvmrc`) or Bun 1.4+, and a browser with WebGL.

```bash
bun install
bun run dev        # http://localhost:3000
```

Other scripts:

```bash
bun run typecheck  # tsc --noEmit
bun run lint       # eslint
bun run test       # unit tests (simulation, input, HUD)
bun run build      # production build (also lints and type-checks)
bun run verify     # typecheck, lint, test and build together
bun run test:e2e   # Playwright smoke suite against the standalone build
bun run shots      # refresh docs/screenshots from a running build (CAPTURE_BASE_URL=https://... for the live alias)
```

Run `bunx playwright install chromium` once before the e2e suite; `bun run test:e2e` builds nothing itself, so run `bun run build` first or point `E2E_BASE_URL` at a deployed alias to test production. `bun.lock` is committed for reproducible installs. GitHub Actions runs the verification pipeline and the Playwright smoke suite on every push and pull request to `main` (`.github/workflows/ci.yml`).

## Contributing

Bug reports, balance notes and focused pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the local setup, the checks CI runs and the conventions for simulation changes.

## Security

This is a fully client-side game with no accounts or backend. The threat model and the private reporting route are in [SECURITY.md](SECURITY.md).

## Architecture

```
src/game/
  types.ts            Core entity, flight, weapon, AI, mission, replay & HUD types
  rng.ts              Deterministic Mulberry32 PRNG utilities
  flight.ts           Simplified aerodynamic force model & quaternion helpers
  collision.ts        Swept segments, rotated component hitboxes, proximity blast resolution & oriented gate planes
  weapons.ts          Lead solver, time-of-flight gun lead, RWR bearings, Pro-Nav missiles & flare probability
  ai.ts               6 enemy archetypes, Archon-IX boss, BFM maneuvers, arena boundary & wingman AI
  missionDirector.ts  Wave triggers, formation offsets, objective dependency graph, bonuses & weather
  missions.ts         All 4 seeded campaign operations
  environment.ts      Distinct per-mission procedural atmospheres & landmarks
  replay.ts           Bounded ring-buffer flight & combat recorder
  hud.ts              Screen anchor helper for on-screen and frame-edge HUD contacts
  profile.ts          Versioned localStorage save migration & trade-off upgrades
  audio.ts            Procedural Web Audio API synthesizer
  input.ts            Unified multi-touch, keyboard, mouse, gamepad & iOS gyro hub
  textures.ts         Procedural CanvasTexture PBR & live cockpit MFD updates
  models.ts           Composite Three.js VX-9 Wraith, cockpit, boss & structures
  engine.ts           Three.js renderer, pools, weather/fog, VFX, HUD emit & replay playback
  store.ts            Zustand UI state & throttled HUD/replay bridge
```

Unit tests live next to the simulation code (`src/game/simulation.test.ts`, `input.test.ts`, `hud.test.ts`); browser smoke tests live in `tests/e2e/smoke.spec.ts`.

## License

MIT - see [LICENSE](LICENSE).
