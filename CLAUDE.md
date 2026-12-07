# Brno Cycle Explorer: notes for Claude

npm workspaces monorepo: `apps/web` (React + MapLibre), `apps/api` (Fastify), `packages/shared`
(types), `packages/geo` (pure geometry). See README.md for features and configuration.

## Verification workflow

Default path (do this on every change):

1. **While building:** run `npm run typecheck`, `npm test` (vitest), and only the e2e tests that
   cover what you touched, with `-g "<test name>"` and `--project=<project>`.
2. **Last step before every commit/push:** run the **full** e2e suite once
   (`npm run test:e2e`, about 7 min). Do not push UI-affecting changes without it.
3. Changes to docs only, or to backend code that no browser test exercises: typecheck + vitest
   are enough. Say in the summary that e2e was skipped and why.

Rules:

- Never skip, disable, loosen or `.only` a test to get green.
- The suite calls live services (OpenFreeMap, BRouter, Valhalla, city ArcGIS, MET Norway,
  AWS terrain tiles). If a test fails because a service is down or slow, re-run only that test.
  If it still fails, report it as an external failure with the error. Do not count it as a pass.
- Add or extend an e2e test for every new user-visible feature (new `data-testid`s for new
  controls). Screenshots go to `tests/screenshots/` (gitignored). Look at the relevant ones
  before reporting UI work as done.
- Report results plainly: counts passed/failed, and which tests ran.
- CI (`.github/workflows/tests.yml`) does **not** run the e2e suite (too slow; manual runs only,
  Actions → Tests → Run workflow). Pull requests and the deploy gate on typecheck, unit tests and
  build, so the local full run above is the only e2e check: never skip it before pushing.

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

- UI texts are in `apps/web/src/i18n/cs.ts` and `en.ts`; add every key to both (the types
  enforce parity).
- New external hosts must be added to the cloud environment and, for browser requests, to the
  CSP in `apps/web/nginx.conf`.
