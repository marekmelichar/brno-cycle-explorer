# Brno Cycle Explorer: notes for Claude

npm workspaces monorepo: `apps/web` (React + MapLibre), `apps/api` (Fastify), `packages/shared`
(types), `packages/geo` (pure geometry), `packages/ride` (pure logic of a ride, no browser). See README.md for features and configuration.

## Verification workflow

Default path (do this on every change):

1. Run `npm run typecheck` and `npm test` (vitest) before every commit/push.
2. **Do not run the e2e suite** (Playwright, ~5–7 min) unless the user asks for it. The owner
   chose speed over the e2e safety net; neither CI nor the deploy runs it either. In the summary,
   say that e2e was not run.
3. When the user asks for e2e: run only the tests that cover the change (`-g "<test name>"`,
   `--project=<project>`), or the full suite (`npm run test:e2e`) if they ask for it.

Rules:

- Never skip, disable, loosen or `.only` a test to get green.
- The suite calls live services (OpenFreeMap, BRouter, Valhalla, city ArcGIS, MET Norway,
  AWS terrain tiles). If a test fails because a service is down or slow, re-run only that test.
  If it still fails, report it as an external failure with the error. Do not count it as a pass.
- Still add or extend an e2e test for every new user-visible feature (new `data-testid`s for new
  controls). Screenshots go to `tests/screenshots/` (gitignored). Look at the relevant ones
  before reporting UI work as done.
- Report results plainly: counts passed/failed, and which tests ran.
- CI (`.github/workflows/tests.yml`) does **not** run the e2e suite (manual runs only,
  Actions → Tests → Run workflow). Pull requests and the deploy gate on typecheck, unit tests and
  build.

## Running e2e in a cloud session

Details: [docs/CLOUD_SESSIONS.md](docs/CLOUD_SESSIONS.md). In short:

```bash
(NODE_USE_ENV_PROXY=1 npm run dev > /tmp/dev.log 2>&1 &)
```

```bash
PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --trace off
```

- `NODE_USE_ENV_PROXY=1` is required: without it the API's `fetch` ignores the proxy and every
  external call fails with `fetch failed`.
- Playwright reuses the running dev server on port 5173; check `curl localhost:5173/api/health`
  first.
- Use the pre-installed Chromium; never run `playwright install`.
- Headless 3D (terrain) is slow (~1.6 s/frame): don't wait for full map idle with 3D on.

## Other conventions

- `mobile/` (Expo, trial app) has its own `package.json` and lockfile and is not an npm workspace, so the web
  build and deploy do not depend on it. After changing it, run also `npm run typecheck` there. See
  [mobile/README.md](mobile/README.md).
- UI texts are in `apps/web/src/i18n/cs.ts` and `en.ts`; add every key to both (the types
  enforce parity).
- The OSM cycling overlay is data built outside the app (`tiles/`, README "Cycling layer"). Surface
  rules live in `packages/geo/src/surface-rules.json`; a missing surface is always `unknown`.
- New external hosts must be added to the cloud environment and, for browser requests, to the
  CSP in `apps/web/nginx.conf`.
