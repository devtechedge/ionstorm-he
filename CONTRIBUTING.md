# Contributing to IONSTORM: SKYFRONT

Thanks for taking a look. Bug reports, balance notes and focused pull requests are welcome.

## Getting set up

- Node.js 22+ (see `.nvmrc`) or Bun 1.4.x. Bun is the package manager of record (`bun.lock`).
- A browser with WebGL2 support.

```bash
bun install
bun run dev        # http://localhost:3000
```

## Before opening a pull request

Run the same checks CI runs:

```bash
bun run typecheck  # tsc --noEmit
bun run lint       # eslint
bun run test       # unit tests (simulation, input and HUD helpers)
bun run build      # production build, also lints and type-checks
bunx playwright install chromium   # once per machine
bun run test:e2e   # Playwright smoke suite against the standalone production build
```

`bun run verify` runs typecheck, lint, unit tests and the production build in one go.

To run the browser suite against a deployed alias instead of a local build, set `E2E_BASE_URL`:

```bash
E2E_BASE_URL=https://ionstorm-air-combat-devtechedge1.vercel.app bun run test:e2e
```

## What makes a good change here

- **One concern per pull request.** Keep simulation changes, UI changes and docs separate where practical.
- **Gameplay changes come with a unit test.** Pure helpers live in `src/game/flight.ts`,
  `collision.ts`, `weapons.ts`, `ai.ts`, `missionDirector.ts`, `hud.ts` and `replay.ts`;
  add assertions to `src/game/simulation.test.ts` (or a sibling `*.test.ts`) so a fix cannot regress silently.
- **The simulation stays deterministic.** Use the seeded RNG (`createSeededRng`) for anything that
  affects gameplay; visual-only randomness belongs in the engine's visual RNG.
- **Procedural assets only.** Models, textures, MFD displays and audio are generated at runtime
  from Three.js primitives, canvas textures and the Web Audio API. Do not add external asset fetches.
- **Public docs use plain hyphens**, not em dashes. In-game labels are exempt.
- **No backend.** Progression is stored locally (`localStorage`, schema version 2); keep it that way.

## Manual play-testing

Load the title screen at 1440x900 and 844x390 (mobile landscape) and confirm:

1. All five operations launch from the Operations panel and show their objectives in the HUD.
2. Cannon, missiles, ion pulse, flares, shield burst and the wingman bar respond on desktop and touch.
3. Rotating a phone to portrait pauses the sortie behind the rotate-to-landscape dialog and resumes on rotation.
4. The pause menu can open Settings and start Combat Replay playback with scrubbing.

## Reporting bugs

Open an issue using the bug report template. Include the operation, device/browser, what you
expected and what happened, plus a screenshot if the problem is visual. For security issues,
follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

By contributing you agree that your contributions are licensed under the MIT License (see [LICENSE](LICENSE)).
