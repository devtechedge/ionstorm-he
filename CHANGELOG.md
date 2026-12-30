# Changelog

All notable changes to **IONSTORM: SKYFRONT** are documented in this file.

## [0.6.1] - Adaptive performance and FPS readout

### Added
- **GPU tier detection (`src/game/performance.ts`)**: one WebGL probe reads the unmasked renderer, vendor and max texture size to classify software, low, mid and high GPUs; low and mid tiers cap the pixel-ratio ceiling from the quality preset.
- **Dynamic resolution scaling**: a hysteresis controller tracks unclamped frame time, steps render scale between 50% and 100% in 10% increments with a 2 s warmup and 1.5 s cooldown, and applies the new pixel ratio to the renderer and HDR composer. Toggle under Settings as `Adaptive Res`; `?scale=0` disables it and `?scale=1` forces it on software GL for A/B testing.
- **In-flight performance readout**: FPS, frame time, render scale and GPU tier in the top-right HUD with colour-coded thresholds, toggleable as `FPS Counter` in Settings. `window.__ionstorm.getPerformance()` exposes the same numbers plus the GPU renderer string under `?debug=1`.

### Verified
- 57 unit tests (six new performance tests), lint, typecheck, production build, and Playwright 5/5 locally under SwiftShader.

## [0.6.0] - Realism overhaul

### Added
- **Physically based sky**: a single-scattering Rayleigh + Mie + ozone atmosphere is raymarched into an HDR equirect map per mission mood (dawn, squall, dusk, upper atmosphere with stars) and drives the sky dome, ocean reflections, ambient light and PBR environment reflections.
- **Real terrain**: a 200k-vertex heightfield (islands inside the arena, mountain ranges beyond 3.9 km) with slope and altitude materials (sand, grass, forest, strata-banded rock, snow), three scales of detail normals, baked soft sun shadows and cavity occlusion.
- **Ocean**: 22 analytic directional swell components (nothing tiles) plus fine ripple layers, Fresnel sky reflection, roughness-aware sun glitter, shallow-water colour, shoreline foam and crest whitecaps.
- **Clouds**: depth-sorted billboard puffs with a normal-mapped billow atlas, cluster-level sun shading, noise-eroded edges and a cirrus layer.
- **Aerial perspective** shared by terrain, ocean, clouds, jets, enemies and structures: height fog whose in-scatter colour is the sky at the horizon in the view azimuth.
- **HDR post-processing** on the Balanced and High presets: 4x MSAA float target, bloom and ACES tone mapping; a sun shadow map follows the player jet on High.
- **Terrain collision**: islands and ridges are solid (terrain impact ends the sortie) and AI keeps a hard floor above the ground.
- **Sprite particles**: additive HDR glows and lit smoke for explosions, missile trails, engine exhaust and high-G wingtip vapour.

### Changed
- **Jets**: the VX-9 Wraith fuselage is a lofted superellipse body with a dielectric radome and gold-tinted canopy; hull, hostile and structure materials use panel-line normal maps, roughness/metalness maps and sky reflections.
- **Structures**: plated towers, arches, pylons and platform with painted deck markings, cargo modules, a control tower, edge lights, emissive guide strips and ion point lights; towers and pylons reach down to the sea surface.
- **Rain curtains** are streaked, animated shafts instead of flat translucent cylinders.
- **Chase camera** sits closer (17 m) so the airframe reads on screen.

### Verified
- 51 unit tests (including a new terrain and tileable-noise suite), Playwright 5/5 locally, no page errors in any mission, and the composer path (`?post=1`) renders without shader errors.

## [0.5.1] - Control refinement

### Added
- **Mouse virtual-stick steering (on by default)**: the pointer's offset from the screen centre steers the jet while flying (cursor on the reticle is wings level, further out banks or pitches); toggle it under Flight Assists in Settings. Keyboard and gamepad still work and add on top.
- **Settings toggle for mouse steering** and a refreshed title hint line.

### Changed
- **Keyboard flight inputs ramp**: digital keys now build deflection over about 0.2 s and recentre in about 0.1 s, so a short tap gives a small bank or pitch correction instead of a full-rate lurch.
- **Calmer defaults**: assisted banking holds up to 72 degrees (roll gain 3.8, max roll rate 2.9 rad/s), max pitch rate 1.45 rad/s with snappier damping, coordinated-turn yaw assist trimmed from 0.88 to 0.5 and the G limit from 16 to 13.5, so holding a bank alone no longer swings the nose around and small corrections stay small.
- **One repository for the game**: `devtechedge/ionstorm-air-combat` is archived with a README banner and description pointing at `devtechedge/ionstorm-he`, the single active repository and live build.

## [0.5.0] - OVERDRIVE V

### Added
- **OP-05 Gauntlet survival operation**: twelve kill-triggered waves and 43 hostiles escalating from scout probes to twin Bastion Guardians, with ion clouds, lightning cells and its own medal thresholds and unlock reward.
- **Arcade kill chain, popups and shockwaves**: every kill inside a 6 second window adds +50% to the score multiplier (up to x3), with floating score popups, SHIELD DOWN and component-kill callouts, expanding shockwave rings on kills, component breaks and boss phase shifts, a wave counter, an afterburner speed vignette and a high-speed indicator.
- **Adaptive procedural score (`src/game/audio.ts`)**: a 16th-note Web Audio sequencer runs a four-bar A-minor progression (kick, snare, hats, octave bass, arpeggio, pad) whose tempo (94 to 124 bpm) and layers follow combat intensity; noise bursts reuse one shared audio buffer.
- **Richer wave rosters**: Redline (14 hostiles), Cloudbreak (16), Ion Divide (12 plus the harvester) and Black Zenith (8 escorts plus timed waves) with rebalanced medal thresholds, duration labels and a test asserting every kill target and wave trigger is reachable from a mission's own waves.
- **Local playtest handle (`?debug=1`)**: exposes the engine on `window.__ionstorm` so scripted QA can read flight state and drive inputs.

### Fixed
- **Auto-level rolled the wrong way**: releasing the roll stick added roll in the wrong direction, rolling into a knife edge and sticking inverted past 90 degrees. The roll stick now selects a held bank angle (up to 78 degrees) that levels along the shortest arc when released.
- **Banked pulls collapsed into deep stall**: a full pull rotated the nose far past critical angle of attack so lift dropped away. A fly-by-wire AoA limiter holds the wing near CLmax inside a 16 G limit, giving 30-40 deg/s sustained turns.
- **Throttle and afterburner had no effect on speed**: the old speed clamp capped every throttle setting at 305 m/s. Thrust and drag are now balanced so level speed tracks throttle (about 220 / 262 / 290 m/s for cruise / military / afterburner).
- **Arena turnback never turned back**: the soft perimeter had an inverted sign and produced zero bias when flying straight out, so the jet left the arena and stalled kilometres away. It now rotates airframe and velocity back toward the centre at a rate that grows outside the 3400 m radius.
- **Compass heading was mirrored**: turning right decreased the heading readout. Heading now follows the compass and RWR convention (north 0, east 90).
- **Enemy fighters stalled themselves at minSpeed**: their nose outran the velocity vector through turns, pegging AoA and stall drag. A fly-by-wire AoA limiter and an energy governor keep them in the fight.
- **Enemy guns missed almost everything**: lead used a flat distance / speed estimate clamped at 1.5 s. Fire is now gated on a solved quadratic intercept inside a close-range cone with track-quality lead, and enemy projectile damage with 3/4/5 simultaneous attackers keeps pressure on the player; shield regen is slower (4.2/s after 4 s).
- **Player aim assist used the wrong muzzle speed** (so shots landed short of the lead pip) and only helped inside a 10 degree cone; it now matches the HUD lead pip, widens to 17 degrees, cannon rounds are larger and missile lock is faster (0.85 s).
- **Gun accuracy counted missile hits** in the debrief; accuracy now counts cannon and ion rounds only.
- **Enemy speeds and turn rates matched the reworked player envelope** (scouts 212 m/s, interceptors 258, phantoms 280, guardians 128, Archon-IX 168).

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
