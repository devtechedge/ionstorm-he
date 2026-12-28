# IONSTORM: SKYFRONT - OVERDRIVE II Engineering Plan

> **Historical plan, kept for reference.** This document records the original OVERDRIVE II
> engineering plan (shipped as v0.2.0 and extended through v0.3.0 and v0.4.0). The audit
> notes in sections 1 to 3 describe the prototype as it stood before that work: the package
> is now `ionstorm-he` with a committed `bun.lock` and MIT `LICENSE`, the repository has
> full git history with CI, and `src/game/engine.ts` is longer than the figure quoted below.
> Read it as the starting scope, not as current repository state.

## 1. Repository Audit Summary

Audited on the current workspace (`package.json` name `ai-studio-applet`, Next.js 15 App Router, React 19, TypeScript 5.9, Three.js 0.187, Zustand 5.1, Tailwind CSS v4). Note: no `.git` metadata or remote CLI credentials are mounted in this container; CI workflows, package scripts, and deployment docs are updated for `devtechedge/ionstorm-he` / Vercel project `ionstorm-air-combat` (`main`).

### Confirmed Real Gaps in Prototype
1. **Flight Model (`src/game/flight.ts`)**: Velocity is exponentially snapped toward the nose vector every frame (`alignAlpha`) and re-normalized to scalar `nextSpeed`. It lacks explicit lift/drag curves (`CL(α)`, `CD0 + k·CL²`), dynamic pressure `q = ½ρV²`, altitude-dependent air density, sideslip damping, world-space gravity integration, and true high-G energy bleed.
2. **Enemy Flight & AI (`src/game/ai.ts`)**: Enemies rotate toward a waypoint and overwrite `velocity = fwd * speed`. No aerodynamic energy state, no tactical fighter maneuvers (yo-yo, scissors, break turn, lag/lead pursuit, bracket, missile evasion), no radar sensor track quality or target memory, and friendly wingman `Viper-2` cannot receive player tactical commands.
3. **Weapons & Hitboxes (`src/game/weapons.ts`, `src/game/engine.ts`)**:
   - Missiles steer with basic lead-pursuit clamping rather than Proportional Navigation (`PN`).
   - Flares spoof unconditionally inside a fixed sphere without heat/aspect probability.
   - Component hitboxes test unrotated local offsets against projectile origin rather than swept segments against quaternion-rotated component boxes/spheres.
   - Relay rings and extraction gates use simple spherical proximity instead of oriented plane-crossing checks.
4. **Mission Director (`src/game/missions.ts`, `src/game/engine.ts`)**: `WaveDef.trigger === 'objective'` and `WaveDef.delaySec` exist in types but are ignored by `evaluateWaves()`.
5. **Environments & Weather**: All four operations reuse the exact same cloud ocean with different palette tints. Cloud volumes, wind shear, turbulence, lightning telegraphs, and ion interference have no gameplay effect or distinct mission landmarks.
6. **Aircraft, Cockpit & MFDs (`src/game/models.ts`, `src/game/textures.ts`)**: Exterior jets use simple primitive blocks/cylinders; cockpit MFDs display static placeholder canvases instead of live simulation data.
7. **Replay Mode**: `cameraMode === 'replay'` only orbits the live aircraft with no recorded history, playback, scrubbing, or event markers.
8. **Mobile Ergonomics (`app/globals.css`, `components/TouchControls.tsx`, `src/game/input.ts`)**: Global `touch-action: none` on `html, body` can impair scrolling on touch drawers; no rotate-to-landscape guard on portrait gameplay; no iOS `DeviceOrientationEvent.requestPermission()` flow; no airbrake button, control opacity slider, or wingman command bar.
9. **Monolithic Engine (`src/game/engine.ts`, ~2,340 lines)**: Mixes simulation, collision, mission progression, environment generation, rendering, live HUD projection, and camera choreography. Uses `Math.random()` inside particle/audio bursts rather than deterministic seeded RNG for gameplay events.
10. **Engineering Tooling**: Missing `typecheck`, `test`, `test:e2e`, `verify` scripts, MIT `LICENSE`, `.github/workflows/ci.yml`, and Playwright E2E smoke suite.

## 2. Target Architecture

```text
src/game/
  types.ts             Shared simulation, weather, wingman, RWR, replay & UI types
  rng.ts               Deterministic seeded PRNG (LCG/Mulberry32)
  flight.ts            Simplified aerodynamic force model (ρ(h), q, CL(α), CD, stall, G, energy)
  collision.ts         Swept segment vs rotated sphere/OBB hitboxes + oriented gate plane crossing
  weapons.ts           Pro-Nav missile guidance, seeker cone/range, flare spoof probability, RWR
  ai.ts                Tactical BFM maneuvers, sensor/track model, wingman commands, Archon-IX phases
  missionDirector.ts   Wave triggers (start/time/kills/objective + delaySec), objectives, scoring
  missions.ts          4 seeded operations with distinct landmarks & weather profiles
  environment.ts       Distinct 3D terrain/cloud/landmark generators & weather physics sampling
  replay.ts            Memory-bounded ring buffer recorder/playback (30s @ 15Hz, events, scrub)
  models.ts            Upgraded VX-9 Wraith, cockpit, 6 enemy silhouettes, Archon-IX & structures
  textures.ts          Procedural PBR hull/bump/deck textures + live dynamic MFD canvas updater
  audio.ts             Procedural Web Audio synth (turbine, wind, Pro-Nav launch, RWR, thunder)
  input.ts             Multi-touch, keyboard, mouse, gamepad, iOS gyro permission & wingman commands
  profile.ts           Versioned schemaVersion: 2 localStorage persistence & migration
  store.ts             Zustand UI state bridge (including replay & wingman states)
  engine.ts            Orchestrator: fixed-step sim, state interpolation, Three.js scene, pooling
```

## 3. Priority Sequence & Acceptance Criteria

1. **Aerodynamic Flight & Collision** - Force-based lift/drag/gravity/thrust integration with air-density variation, stall onset/recovery, G-induced drag/energy bleed, overspeed buffet, and rotated component + oriented gate-crossing collision helpers. Verified via deterministic unit tests.
2. **Tactical AI & Wingman** - Archetype-differentiated aerodynamic enemy flight, BFM maneuvers (lead/pure/lag pursuit, high/low yo-yo, break turn, scissors, bracket, disengage, missile evade), sensor memory/track quality, and 5 player wingman orders (`attack_target`, `cover_me`, `engage_nearest`, `regroup`, `defend_objective`).
3. **Weapons & Damage** - Proportional Navigation missiles, seeded flare spoofing probability, directional RWR warning bearings, cannon spread, and observable Archon-IX generator destruction effects (reduced shield regen, fire rate, phase escalation).
4. **Mission Director & Distinct Environments** - Working `start`/`time`/`kills`/`objective` triggers with `delaySec`, oriented gate crossings, unique procedural landmarks per operation, and interactive weather (turbulence, wind shear, cloud visibility, telegraphed lightning, ion interference).
5. **Visual, Cockpit & Live MFD Upgrade** - Sculpted VX-9 Wraith geometry, nav lights, detailed cockpit & animated stick/throttle, live updating radar/horizon/systems MFDs, contrails, debris, and zero console/shader errors.
6. **Mobile Controls, Portrait Guard & Replay** - Clean `touch-action` scoping, rotate-to-landscape prompt during portrait combat, airbrake + opacity + iOS gyro permission flow, wingman tactical chips, and a true ring-buffer replay system with scrub bar, speed control, camera switching, and event markers.
7. **Tooling, CI, Tests & Docs** - Renamed package `ionstorm-air-combat`, full npm scripts, GitHub Actions CI, MIT `LICENSE`, expanded unit tests, Playwright E2E smoke tests, and multi-viewport visual verification (1920×1080, 1440×900, 844×390, 390×844, 360×800).
