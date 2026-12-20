# IONSTORM: SKYFRONT

> **Own the storm. Break the formation.**

A mobile-first, first-person 3D fighter jet combat game and installable PWA built with Next.js 15, React 19, TypeScript, Three.js, Zustand, and procedural Web Audio.

## Features

- **VX-9 Wraith Interceptor & Cockpit:** Detailed composite procedural airframe and first-person cockpit with angled canopy frame, nose cone, HUD combiner glass, animated control stick, throttle lever, master caution bar, and glowing MFD displays.
- **Arcade-Simulation Flight Model:** Deterministic fixed-timestep (`1/60s`) physics featuring quaternion orientation, thrust, afterburner reserve, drag, lift, Angle of Attack, G-load, energy retention, stall/overspeed envelope, coordinated turns, and auto-level assists.
- **Tactile Combat Loop:** Swept-segment nose cannon with heat management, predictive lead-intercept indicator, lock-on guided missiles with turn-rate limits and seeker FOV loss, charged Ion Pulse for breaking shields, decoy flares that spoof incoming enemy missiles, and Shield Burst.
- **Six Enemy Archetypes & Multi-Phase Boss:** Vesper Scout, Kestrel Interceptor, Halberd Lance, Aegis Shielded Fighter (directional frontal shield arc), Mirage Phantom (active camouflage bursts), Bastion Guardian (destructible defense pods), and **Archon-IX Dreadwing** (3 phases + 3 targetable ion generators/relay).
- **Four Complete Campaign Operations:**
  1. **OP-01 Redline** — Training sortie, calibration rings, first drone dogfight, and extraction gate.
  2. **OP-02 Cloudbreak** — Defend the Solis Transit Platform amid lightning squalls and coordinated drone waves.
  3. **OP-03 Ion Divide** — Fly with wingman Viper-2, neutralize Phantom flankers, and destroy the Storm Harvester Spire.
  4. **OP-04 Black Zenith** — Battle Archon-IX Dreadwing at the base of the Veyra orbital lift.
- **Mobile-Native Multi-Touch & Desktop Controls:** Independent pointer IDs for simultaneous steering, throttle with afterburner detent, cannon, missile, ion, flares, shield burst, and target cycle. Supports keyboard/mouse, Gamepad API, optional calibrated gyroscope, handedness toggle, sensitivity/dead-zone sliders, and Haptics.
- **Versioned Local Progression:** Offline-capable `localStorage` pilot profile (`schemaVersion: 2`) with safe migration, campaign medals, credits, records, and hangar upgrades with explicit trade-offs.

## Controls

| Action | Touch (Landscape) | Keyboard / Mouse |
| --- | --- | --- |
| Pitch / Bank Roll | Left virtual stick | `W/A/S/D` or Arrow keys |
| Rudder Yaw | Coordinated turn assist | `Z` / `X` |
| Throttle / Afterburner | Left vertical rail (`AB` detent) | `+`/`-` or `Shift` (Afterburner) |
| Airbrake | — | `Ctrl` or `B` |
| Nose Cannon | `FIRE` button | `Space` or Left Click |
| Guided Missile | `MSL` button | `E` or Right Click |
| Charged Ion Pulse | `ION` button | `Q` |
| Decoy Flares | `FLR` button | `F` |
| Shield Burst | `SHD` button | `C` |
| Cycle Target | `TGT` button or tap radar | `T` or `Tab` |
| Camera Mode | Top-right camera button | `V` |
| Mute / Pause | Top-right utility icons | `M` / `Esc` or `P` |

## Architecture

```
src/game/
  types.ts        Core entity, flight, weapon, AI, mission, HUD, and save types
  flight.ts       Deterministic fixed-step quaternion flight dynamics
  weapons.ts      Lead solver, lock-on, missile guidance, flares, shields
  ai.ts           6 enemy archetypes, Archon-IX boss, state machine & token pool
  missions.ts     All 4 seeded campaign operations & wave definitions
  profile.ts      Versioned localStorage save migration & trade-off upgrades
  audio.ts        100% procedural Web Audio API synthesizer
  input.ts        Unified multi-touch, keyboard, mouse, gamepad & gyro hub
  textures.ts     Procedural CanvasTexture PBR & MFD display generator
  models.ts       Composite Three.js aircraft, cockpit, boss & structure builders
  engine.ts       Three.js renderer, pools, cameras, hazards & software-GL pacing
  store.ts        Zustand UI state & throttled HUD snapshot bridge
```

## Development & Tests

```bash
npm install
npm run dev
npx --yes tsx --test src/game/simulation.test.ts
npm run lint
npm run build
```

## Deployment Notes

This repository builds cleanly with zero required environment variables (`npm run build`). To publish on GitHub & Vercel under `devtechedge/ionstorm-air-combat`:

1. Create public repository `devtechedge/ionstorm-air-combat` with default branch `main`.
2. Push this codebase to `origin main`.
3. Import the repository into the **Devtechedge** Vercel team as `ionstorm-air-combat` to enable automatic production deployments from `main`.
