# Changelog

## 0.1.0 — Initial Build
- Complete first-person 3D fighter jet combat loop with VX-9 Wraith cockpit and exterior models.
- Veyra Expanse high-altitude environment with layered cloud sea, cumulonimbus towers, lightning storm cells, ion clouds, suspended Solis platform, Storm Harvester spire, and orbital lift megastructure.
- Fixed-timestep deterministic flight model (`1/60s`), ballistic lead solver, guided missiles with flare decoy spoofing, directional shields, and charged Ion Pulse.
- Six distinct enemy archetypes plus multi-phase Archon-IX Dreadwing boss with targetable components.
- All four playable campaign operations (`Redline`, `Cloudbreak`, `Ion Divide`, `Black Zenith`).
- Mobile-native landscape touch controls with independent pointer IDs, plus keyboard, mouse, gamepad, and optional gyroscope support.
- Versioned pilot profile persistence (`schemaVersion: 2`), hangar upgrades with explicit trade-offs, procedural Web Audio, PWA manifest, and offline service worker.
- Unit test suite (`src/game/simulation.test.ts`).
