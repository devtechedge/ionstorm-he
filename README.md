# IONSTORM: SKYFRONT

**Own the storm. Break the formation.**

A mobile-first, first-person 3D fighter-jet combat game and installable PWA built with Next.js 15, React 19, TypeScript, Three.js, Zustand and procedural Web Audio. Fly the VX-9 Wraith through five operations above the Veyra Expanse against six enemy archetypes and the multi-phase Archon-IX Dreadwing.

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

- **Physically based world:** A raymarched Rayleigh/Mie sky baked per mission mood drives the sky dome, ocean reflections, ambient light and PBR environment reflections. A 200k-vertex heightfield (islands inside the arena, mountain ranges beyond 3.9 km) carries slope and altitude materials with baked soft sun shadows, and the ocean uses 22 analytic swell components with Fresnel reflection, sun glitter, shoreline foam and whitecaps. Clouds are depth-sorted puffs with a normal-mapped billow atlas and a cirrus layer, every surface shares the same aerial perspective, and the Balanced/High presets add HDR bloom (plus a sun shadow map on High). Terrain is solid: flying into an island ends the sortie and AI keeps a hard floor above the ground.
- **VX-9 Wraith Interceptor and live cockpit MFDs:** Lofted procedural airframe (superellipse fuselage, dielectric radome, gold-tinted canopy, swept delta wings, canted twin tails, pylons, nav strobes, exhaust rings) with panel-line normal mapping and sky reflections with first-person cockpit instrumentation and live-updating canvas MFDs (radar and RWR arcs, artificial horizon with G/AoA/Mach, and system gauges).
- **Arcade flight model with a fly-by-wire feel:** Deterministic fixed-timestep (`1/60s`) physics with altitude-varying air density, dynamic pressure, angle of attack, lift curve with stall separation, parasite/induced/airbrake/wave drag, gravity, per-axis rotational inertia and damping, wind/turbulence, energy retention and interpolated rendering between simulation steps. With the auto-level assist on, the roll stick selects a held bank angle of up to 72 degrees that levels along the shortest arc when released; an angle-of-attack limiter keeps a full pull at peak lift (up to 13.5 G) instead of mushing into deep stall. Thrust and drag are balanced so level speed tracks the throttle: about 220 m/s at cruise, 262 m/s at military power and 290 m/s in afterburner, and hard turns bleed speed toward corner speed. Enemy aircraft share the same aerodynamic foundation with archetype-specific mass, thrust, wing area, drag, stall speed, G limits and fly-by-wire AoA limiting.
- **True Pro-Nav missiles, RWR and quaternion-rotated OBB collisions:** Proportional Navigation guidance with boost/sustain/coast phases, seeker gimbal and range loss, seeded-RNG flare decoy spoof probability, directional RWR threat arcs, swept quaternion-rotated OBB slab-intersection hitboxes for boss and guardian sub-systems, and oriented plane-crossing checks for relay rings and extraction gates. Proximity-fused missile blasts resolve to the nearest live sub-system, so guided missiles can cripple Archon-IX generators and Guardian defense nodes; a sub-system hit deals most damage to the component and only bleeds a fraction to hull and shield.
- **Tactical BFM AI and five wingman commands:** Six enemy archetypes plus **Archon-IX Dreadwing** (3 phases with destructible shield generators and a power relay that measurably affect shield regen and fire cadence). AI computes closure rate, aspect angle, energy, sideslip and stall limits alongside BFM maneuvers (`pure_pursuit`, `lead_pursuit`, `lag_pursuit`, `high_yo_yo`, `low_yo_yo`, `break_turn`, `scissors`, `bracket`, `missile_evade`), sensor memory (`trackQuality`), real `targetHpRatio` evaluation and countermeasures. Enemy guns solve the quadratic intercept inside a close-range firing cone with track-quality scaled lead and range-based dispersion, hard turns carry velocity inertia instead of snapping to the nose, an energy governor keeps them off minSpeed, wave formations spawn across a 2-D disc with an altitude layer, and retreating aircraft turn back at the arena boundary. Wingman **Viper-2** responds to `ATK`, `CVR`, `FREE`, `FORM` and `DEF` commands (`1`-`5` or the HUD bar).
- **Five operations and a mission director:**
  1. **OP-01 Redline:** Training sortie with skyway arches, calibration rings, first dogfight and extraction gate.
  2. **OP-02 Cloudbreak:** Defend the Solis Transit Platform amid rain-curtain squall shafts and lightning telegraphs.
  3. **OP-03 Ion Divide:** Fly with wingman Viper-2 beneath an overhead collector halo ring and conduit struts to destroy the Storm Harvester Spire.
  4. **OP-04 Black Zenith:** High-altitude thinner-air engagement beneath a 220-star zenith field and lift-tether trusses against Archon-IX Dreadwing.
  5. **OP-05 Gauntlet:** Survival op with twelve kill-triggered waves and 43 hostiles escalating from scouts to twin Bastion Guardians, laced with ion clouds and lightning cells.
- **Faithful bounded combat replay:** A memory-bounded 30-second (`450`-frame at 15 Hz) ring buffer that independently reconstructs the player (including rudder yaw), enemies (including destroyed boss components, boss phase, cloak and KO tumble), wingman, missiles, projectiles and structures without reading live simulation state, with play/pause, a timeline scrubber, clickable combat event markers, variable playback speed (`0.25x`-`2x`) and `chase` / `cockpit` / `orbit` replay cameras.
- **GPU-tier aware adaptive resolution:** WebGL capability probing classifies the renderer as software, low, mid or high and caps the pixel-ratio ceiling accordingly; a hysteresis controller measures real frame time and steps render scale between 50% and 100% with a cooldown so slow laptops stay playable. An optional in-flight readout shows FPS, frame time, render scale and tier (toggle in Settings), and `?scale=0` fixes resolution for A/B testing while `?debug=1` exposes `window.__ionstorm.getPerformance()`.
- **Readable 30 Hz HUD:** Target diamonds and the ballistic lead pip refresh at 30 Hz; contacts outside the frame or behind the camera collapse to rotated frame-edge arrows, both radar scopes mark contacts above or below the aircraft, and the compass heading, wave counter, afterburner vignette, high-speed indicator and chain meter keep situational awareness up.
- **Mobile-native touch and desktop controls:** Independent multi-touch pointers with a floating stick origin that starts neutral wherever the thumb lands, a throttle rail that mirrors the real aircraft throttle, adjustable control opacity, airbrake hold (`BRK`), automatic pause behind a rotate-to-landscape dialog when the device turns to portrait and resume on rotation, iOS gyroscope permission handling, Gamepad API with edge-triggered missiles, keyboard and mouse, and offline-capable versioned `localStorage` pilot progression (`schemaVersion: 2`).
- **Arcade scoring and combat feedback:** Kills inside a 6 second window chain the score multiplier by +50% per link up to x3; floating score popups, SHIELD DOWN and component-kill callouts, expanding shockwave rings, hit stop and kill banners mark every hit and kill.
- **Adaptive procedural score:** A 16th-note Web Audio sequencer runs a four-bar A-minor progression (kick, snare, hats, octave bass, arpeggio, pad) whose tempo (94 to 124 bpm) and layers rise with combat intensity, alongside the turbine, wind, weapon and RWR synth.
- **No asset pipeline:** Every model, texture, MFD display and sound is generated at runtime from Three.js primitives, canvas textures and the Web Audio API.

## Controls

| Action | Touch (landscape) | Keyboard / Mouse |
| --- | --- | --- |
| Steer (virtual stick) | Left virtual stick | Move the mouse: cursor on the reticle is wings level, further out banks or pitches (Mouse Steering in Settings) |
| Pitch / bank roll | Left virtual stick | `W/A/S/D` or arrow keys (ramped so taps give small corrections) |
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
  missions.ts         All 5 seeded campaign operations
  environment.ts      Per-mission landmarks (towers, arches, rings, debris)
  atmosphere.ts      Raymarched sky bake, sun colour, aerial perspective & material fog patch
  terrain.ts         Deterministic heightfield shared by rendering, collision and AI
  world.ts           Terrain mesh, ocean shader, height texture & world assembly
  clouds.ts          Depth-sorted normal-mapped cloud puffs & cirrus layer
  noise.ts           Tileable noise for detail, wave and erosion textures
  effects.ts         Additive glow & lit smoke sprite batches
  postfx.ts          HDR bloom + ACES output chain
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
