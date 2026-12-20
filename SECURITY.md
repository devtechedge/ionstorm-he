# Security Policy

## Supported versions

This project is deployed from `main` and has no versioned support window. Security fixes land on `main` and are deployed to the live demo.

| Version | Supported |
| --- | --- |
| Latest `main` | Yes |
| Older commits | No |

## Reporting a vulnerability

Please do not open a public issue for a security problem.

- Preferred: open a private report through GitHub Security Advisories on this repository (Security tab, then "Report a vulnerability").
- Alternative: email devtechedge@gmail.com with a short description, reproduction steps and the affected commit.

You can expect an acknowledgement within a few days. This is a solo-maintained project, so there is no paid bounty program.

## What this application is

IONSTORM: SKYFRONT is a fully client-side game. It is a Next.js app that renders a Three.js scene and stores a pilot profile in the browser's `localStorage`.

There is:

- no server-side application logic and no database,
- no accounts, authentication, cookies or sessions,
- no analytics, trackers or third-party requests at runtime,
- no payments and no user-generated content that leaves the device.

The static assets are hosted on Vercel.

## Threat model

### Assets

- The pilot profile in `localStorage` (callsign, credits, upgrades, settings, records). It is local to the visitor's browser and is never transmitted.
- The integrity of the deployed site served to visitors.

### Trust boundaries

1. Browser to `localStorage`. Saved data is attacker-controlled if the visitor or another script on the same origin writes it.
2. Browser to service worker. `public/sw.js` controls same-origin caching.
3. Browser to WebGL. Shader and buffer input come from first-party code.
4. Build to npm registry. Dependencies are third-party code executed at build and runtime.

### Threats and mitigations

| Threat | Mitigation |
| --- | --- |
| Stored XSS through a tampered save | The profile is parsed as JSON, migrated and validated field by field (`src/game/profile.ts`), and React escapes all rendered text. There is no `dangerouslySetInnerHTML`, `eval` or `new Function` in the source. |
| Script injection through a dependency or browser extension | A production Content-Security-Policy restricts sources to the origin (inline styles and Next bootstrap scripts are the only allowances), plus `nosniff`, `frame-ancestors 'none'` and a strict referrer policy. |
| Clickjacking | `X-Frame-Options: DENY` and `frame-ancestors 'none'`. |
| Malicious cached content in the service worker | The worker only handles same-origin GET requests, uses a versioned cache, is network-first for navigations and HTML, and never caches cross-origin responses. |
| Supply-chain compromise of a package | `bun.lock` is committed, CI installs with `--frozen-lockfile`, Dependabot watches Bun and GitHub Actions dependencies, and secret scanning with push protection is enabled on the repository. |
| Leaked secrets | The app requires no environment variables or secrets at build or runtime. |
| Tampered local save giving an unfair score | Accepted. It only affects the visitor's own device and has no server-side consequence. |

### Residual risks

- The demo is hosted on a `*.vercel.app` alias, which Vercel marks `noindex`. There is no custom domain yet.
- Browser extensions with access to the page can read or change local game state. This is outside the application's control.
- WebGL and GPU driver bugs are outside the application's control. The app shows a fallback screen when the context is lost or unavailable.
- The unit-test and e2e suites are functional checks, not a security audit.

### Out of scope

- Denial of service against the hosting platform.
- Social engineering of the maintainer.
- Vulnerabilities in the visitor's browser, operating system or GPU driver.
