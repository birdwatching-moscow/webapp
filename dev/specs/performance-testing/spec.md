# Spec: Performance testing with k6 (option 2)

> **Revision 2 (2026-12-14):** YooKassa stub mode allowed; CI job added; staging basic auth; existing `k6/check-email.js` moved under `perf/k6/`. Changes are marked **[R2]**.
>
> **Revision 3 (2026-12-13), after the first staging smoke:** remote runs limit server time (TTFB), a missing detail page fails the run, and a 401 stops it at once with a hint. Marked **[R3]**.

**Goal:** Repeatable k6 load tests for the most important user flows. They show (a) how fast public pages respond under load and (b) that checkout never oversells a walk when many people buy the last seats at the same time (roadmap item 43).

---

## Story

As a developer, I want one command to load-test the public pages and the checkout rush, so that I see slow pages and double-booking before visitors do.

---

## Constraints this design follows

- **Staging and production share one VPS and one Postgres server** (`ecosystem.config.cjs`: ports 3000 and 3001). So heavy load runs **locally only**; staging gets only light runs.
- **Production is never a target.** Every runner refuses the production host.
- **Checkout needs a signed-in USER.** Accounts sign in with an emailed code, so the tests use session cookies made by a script. The app re-checks every session against the DB (`lib/auth/sessionGuard.ts`: user exists, not blocked or deleted, and `sessionVersion` matches), so the test users must be real rows.
- **Checkout rate limit is per user** (`checkout: 10/min`, `enforceRateLimit(userId, …)`). One request per test user stays far below it. No IP tricks are needed.
- **Each successful checkout creates a payment** (`createPayment`). **[R2]** The app has a built-in stub (`YOOKASSA_MODE=stub`, the default in `lib/env.ts`; it is what local `.env.local` and CI use): then nothing reaches YooKassa. In `live` mode only a YooKassa **test-shop** key (`test_…`) is allowed. Only the C winning requests create a payment; the rest stop at the seat check.
- **[R2] Staging is behind HTTP basic auth** (`STAGING_USER` / `STAGING_PASS`, already used by `k6.yml` and Playwright).
- **[R2] Existing k6 work:** `k6/check-email.js` + manual workflow `.github/workflows/k6.yml` (staging, `workflow_dispatch`). It moves to `perf/k6/check-email.js` unchanged so all k6 code lives in one place; `k6.yml` points to the new path.
- **A seat hold lasts `PAYMENT_HOLD_MINUTES` = 15 min**, so every run must start from fresh test data.
- k6 scripts are not Node: they live outside the app and are excluded from `tsc`, ESLint and Vitest discovery. The Node helper scripts are tested with Vitest.

---

## What to build

### Layout

```
perf/
  README.md            # what to run where, safety rules, how to read results
  k6/
    browse.js          # scenario 1: visitor browsing (profiles: smoke | load)
    checkout-rush.js   # scenario 2: N buyers, one walk, C seats
    lib/
      config.js        # BASE_URL, profile, thresholds; production-host guard
      pages.js         # page list + slug discovery from listing HTML
  scripts/
    run-k6.mjs         # runs k6 in Docker (grafana/k6, pinned tag) with the right mounts/env
    seed.ts            # local DB: perf content, N users + cookies, checkout walk
    verify-checkout.ts # local DB: asserts the rush result
    cleanup.ts         # local DB: removes everything perf-tagged
  .data/               # gitignored: users.json (cookies), run metadata
```

### Tagging test data

Everything the scripts create is recognizable and is the only thing they delete:
- users: `perf-user-001@perf.test` … (reserved `.test` domain), role `USER`, `sessionVersion` 0
- walks/expeditions: slug prefix `perf-`; checkout walk slug `perf-checkout-walk`
- one guide: `TeamMember` named `Perf Guide`
- orders/items/tickets: only those of perf users or perf walks

### Safety guard (`perf/k6/lib/config.js` + `perf/scripts/*`)

- `BASE_URL` is required. A host of `birdwatching.moscow` or `www.birdwatching.moscow` (or any value in `PERF_BLOCKED_HOSTS`) → the run aborts before any request.
- The `load` profile and `checkout-rush` run only against `localhost` / `127.0.0.1` / `host.docker.internal`, unless `PERF_ALLOW_REMOTE_LOAD=1` is set for `browse` load (staging before launch). `checkout-rush` has no override.
- The DB scripts (`seed`, `verify-checkout`, `cleanup`) refuse a `DATABASE_URL` whose host isn't `localhost` / `127.0.0.1`.
- **[R2]** `seed` refuses unless payments are safe: `YOOKASSA_MODE` unset or `stub` → OK; `live` → only with a `YOOKASSA_SECRET_KEY` starting with `test_`; any other mode → refused.

### Scenario 1: `browse.js` (visitor browsing)

One iteration = one visitor path:
1. `GET /`
2. `GET /walks`, then pick a random walk slug from the page's links
3. `GET /walks/<slug>`
4. `GET /expeditions`, then pick a random expedition slug
5. `GET /expeditions/<slug>`

Short random think time between steps (1–3 s). Requests are tagged by page (`page:home|walks|walk|expeditions|expedition`). Slugs come from the listing HTML, so it works on local data and on staging content without configuration. If a listing has no items, that step is skipped and counted (`skipped_detail` counter).

| Profile | Executor | Shape | Where |
|---|---|---|---|
| `smoke` | `constant-vus` | 1 VU, 1 min | local or staging, any time |
| `load` | `ramping-arrival-rate` | 0 → 5 visitors/s over 1 min, hold 5 min, ramp down 30 s (≈ 25 page req/s at peak) | local; staging only with `PERF_ALLOW_REMOTE_LOAD=1` and only before launch |

| `ci` **[R2]** | `per-vu-iterations` | 1 VU × 3 visits | CI runner (app built in the job) |

Thresholds (the run fails if broken):
- `http_req_failed` < 1%
- `http_req_duration{page:*}` p(95) < 500 ms, separately for each page tag. **[R2] Not in the `ci` profile:** shared runners are too noisy for latency limits.
- `checks` > 99% (status 200, and the page contains its `<h1>`)

**[R2] Basic auth:** when `STAGING_USER` and `STAGING_PASS` are set, every browse request sends `Authorization: Basic …`.

**[R3] Remote runs.** Total time measured from the tester's machine is mostly network: the first staging smoke had a minimum of ~270 ms per request, against ~45 ms for the same pages locally. So:
- **Latency limit:** for a non-local host it applies to `http_req_waiting` (time to first byte: server time plus one round trip) per page. Local runs keep the limit on `http_req_duration`.
- **Missing detail pages:** `skipped_detail` must be 0 in every profile. A listing without walks or expeditions now fails the run, instead of passing two empty "0 s" limits.
- **Early stop:** `setup()` opens `/` once. A 401 stops the run at once with a hint: "set STAGING_USER and STAGING_PASS" when no credentials were sent, "credentials rejected" when they were. Any other non-200 status (or no answer) stops it with that status.

### Scenario 2: `checkout-rush.js` (N buyers, C seats)

- `seed` creates the walk `perf-checkout-walk`: ACTIVE, starts in 30 days, one ticket type, **capacity C = 10** (`PERF_SEATS`). It also creates **N = 50** users (`PERF_BUYERS`) and their session cookies.
- Cookies are made with `encode` from `next-auth/jwt`: payload `{ id, role: 'USER', sessionVersion: 0, email, name }`, `AUTH_SECRET` from `.env.local`, and salt = the cookie name `authjs.session-token` (local HTTP). They're written to `perf/.data/users.json` along with the walk id, N and C.
- k6 `setup()`:
  - fails with a clear message if `users.json` is missing or its walk id isn't the current one;
  - checks that a cookie is accepted with one side-effect-free request: `POST /api/checkout` with body `{}` → 400 (authenticated, invalid body). A 401 means wrong `AUTH_SECRET`/salt.
- Executor `per-vu-iterations`: N VUs × 1 iteration, all starting together. Each VU posts `POST /api/checkout` `{ walkId, quantity: 1 }` with its own cookie.
- Statuses 200 and 409 are expected (`responseCallback`). Custom counters: `checkout_ok` (200), `checkout_full` (409 `{ code: 'CAPACITY_EXCEEDED' }`), `checkout_other` (anything else).
- Thresholds: `checkout_ok` count == C, `checkout_full` count == N − C, `checkout_other` count == 0, `http_req_duration` p(95) < 1000 ms (**[R2]** the latency threshold is dropped with `PROFILE=ci`; the counts always apply).
- After k6, `verify-checkout.ts` checks the DB for the perf walk:
  - exactly C orders in `PENDING` or `AWAITING_PAYMENT`;
  - item quantities sum to C, which is ≤ the walk's capacity;
  - 0 `Ticket` rows (nothing paid);
  - no user has more than one order.

  It prints PASS/FAIL and exits 1 on FAIL.

### [R2] CI: `.github/workflows/perf.yml`

Runs the checkout rush and a short browse on every PR, against an app built inside the runner. Staging and production are never contacted.

- **Triggers:** `pull_request` into `staging` and `main` (this includes every push to an open PR), plus `workflow_dispatch`.
- **Job steps** (`ubuntu-latest`, `timeout-minutes: 20`):
  1. Postgres 16 runs as a service container, with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/perf`.
  2. Env: `YOOKASSA_MODE=stub`, `AUTH_URL` / `NEXT_PUBLIC_APP_URL` = `http://localhost:3000`, and an `AUTH_SECRET` generated in the job (`openssl rand -hex 32`, written to `$GITHUB_ENV`). No repository secrets are used.
  3. Node 24 + pnpm, the same cache as `ci.yml`, then `pnpm install --frozen-lockfile`, `prisma generate`, `pnpm build`.
  4. `pnpm start` in the background (it applies migrations to the job's DB). Wait until `http://localhost:3000` answers, with a 60 s limit.
  5. `pnpm perf:seed`
  6. `PROFILE=ci pnpm perf:checkout`
  7. `PROFILE=ci pnpm perf:smoke`
  8. On failure, the app log is uploaded as an artifact.
- k6 runs through the same `run-k6.mjs` and Docker image as locally. `host.docker.internal` reaches the runner thanks to `--add-host=…:host-gateway`.
- `run-k6.mjs` uses `PROFILE` from the environment when it is set, so `perf:checkout` / `perf:smoke` accept `PROFILE=ci`.

### Commands (`package.json`)

| Script | Does |
|---|---|
| `perf:seed` | `tsx perf/scripts/seed.ts`: cleanup of earlier perf data, then fresh content, users, cookies, checkout walk |
| `perf:smoke` | browse, profile `smoke`; `BASE_URL` from env (default `http://host.docker.internal:3000`) |
| `perf:browse` | browse, profile `load` |
| `perf:checkout` | checkout-rush, then `verify-checkout` |
| `perf:cleanup` | removes all perf-tagged data |

`run-k6.mjs` builds the `docker run` call: `grafana/k6:<pinned>`, the `perf/` folder mounted read-only and `perf/.data` mounted for `users.json`, and `-e` for `BASE_URL`/profile/flags. It works from PowerShell and Git Bash on Windows, with paths resolved in Node.

### Local run (documented in `perf/README.md`)

1. `docker compose up -d`
2. `.env.local` must have YooKassa test-shop keys.
3. `NODE_ENV=production pnpm build` then `pnpm start`. The shell has `NODE_ENV=development`, which breaks the build, hence the override.
4. `pnpm perf:seed`
5. `pnpm perf:browse` / `pnpm perf:checkout`. Re-seed before every checkout run.
6. `pnpm perf:cleanup`

### Repo hygiene

- `perf/.data/` in `.gitignore`.
- `perf/k6/**` excluded from `tsconfig.json`, ESLint and Vitest. Vitest tests for `perf/scripts` live in `__tests__/perf/`.
- `prisma/seed.ts` is not touched or reused: it wipes tables.

---

## Edge cases

- `perf:checkout` without a seed, or after the walk was deleted → `setup()` aborts with "run pnpm perf:seed first", and no requests are sent.
- A second `perf:checkout` without re-seeding → the earlier holds are still active (15 min). `setup()` detects this through `users.json` metadata (`usedAt` set by the previous run) and aborts with "re-seed first".
- A listing page with no items (e.g. no expeditions on staging) → the detail step is skipped and counted. **[R3]** The run fails (`skipped_detail` must be 0).
- C ≥ N (e.g. `PERF_SEATS=60`) → expected `checkout_ok` = N and `checkout_full` = 0; the thresholds adapt.
- Seed run twice → the second run first removes the earlier perf data, so the result is the same as a single run.

## Error cases

- `BASE_URL=https://birdwatching.moscow` → abort before any request, exit code ≠ 0.
- `checkout-rush` with a non-local `BASE_URL` → abort, even with `PERF_ALLOW_REMOTE_LOAD=1`.
- DB scripts with a non-local `DATABASE_URL` → abort, nothing written.
- **[R2]** `seed` with `YOOKASSA_MODE=live` and a key that isn't `test_…` → abort, nothing written. An unknown `YOOKASSA_MODE` value → abort.
- Wrong `AUTH_SECRET` → `setup()` preflight gets 401 → abort with "cookies not accepted".
- YooKassa is unreachable during the rush → 502 responses are counted in `checkout_other`, and the run fails. That's correct, because the result can't be trusted.

---

## Success criteria

- [x] SC1 The guard rejects `birdwatching.moscow`, `www.birdwatching.moscow` and any `PERF_BLOCKED_HOSTS` entry. It allows localhost / `127.0.0.1` / `host.docker.internal` / other hosts for `smoke` (Vitest, guard module).
- [x] SC2 The guard rejects the `load` profile on a non-local host without `PERF_ALLOW_REMOTE_LOAD=1`, and rejects `checkout-rush` on any non-local host (Vitest).
- [x] SC3 The DB scripts reject a non-local `DATABASE_URL`. **[R2]** `seed` accepts `YOOKASSA_MODE` unset or `stub`; with `live` it accepts only a `test_…` key; any other mode is rejected. Nothing is written when rejected (Vitest, Prisma mocked).
- [x] SC4 `seed` creates N `USER`s `perf-user-NNN@perf.test` with `sessionVersion` 0, and one ACTIVE walk `perf-checkout-walk` with capacity C starting in the future (Vitest).
- [x] SC5 Every cookie in `users.json` decodes with `next-auth/jwt` `decode` (same secret and salt) to `{ id, role: 'USER', sessionVersion: 0 }` matching its user (Vitest).
- [x] SC6 `cleanup` deletes only perf-tagged users, walks, expeditions, guide, orders, items and tickets. Non-perf rows are untouched (Vitest, Prisma mocked: asserts every `where`).
- [x] SC7 Pure function: `verify-checkout` passes for C orders / C quantity / 0 tickets / ≤1 order per user, and fails with the reason for each violation (Vitest).
- [x] SC8 `run-k6.mjs` builds `docker run` args with the pinned image, the read-only `perf/` mount, the `.data` mount and the env flags; no `latest` tag (Vitest).
- [x] SC9 Slug discovery returns the `/walks/<slug>` and `/expeditions/<slug>` links from listing HTML, and an empty list for an empty listing (Vitest; `pages.js` is plain ESM with no k6 imports).
- [x] SC10 Local run: `pnpm perf:checkout` on a fresh seed with N=50 and C=10 ends with `checkout_ok`=10, `checkout_full`=40, `checkout_other`=0, and `verify-checkout` PASS, **3 runs in a row** (each after `perf:seed`). The k6 summaries are pasted in the PR.
- [x] SC11 Local run: `pnpm perf:browse` (load profile) completes. The p95 per page and the error rate are reported in the PR; threshold breaks are listed there as findings, not hidden by loosening thresholds.
- [ ] SC12 `pnpm perf:smoke` against staging passes, and its summary is pasted in the PR.
- [x] SC13 `pnpm test:run`, `pnpm typecheck` and `pnpm lint` pass; `perf/.data/` is gitignored.
- [x] SC14 **[R2]** `readConfig` accepts `PROFILE=ci`. The guard treats `ci` like `smoke` (allowed on any non-production host). The browse and checkout threshold builders leave out every latency threshold for `ci` and keep it for `smoke`/`load` (Vitest; the threshold builders are in `perf/k6/lib/config.js`).
- [x] SC15 **[R2]** The basic-auth header builder returns `Basic base64(user:pass)` when both values are set and no header otherwise (Vitest).
- [x] SC16 **[R2]** `perf.yml` (Vitest, YAML parsed):
  - triggers on `pull_request` into `staging` and `main`, and on `workflow_dispatch`;
  - has a `postgres` service;
  - sets `YOOKASSA_MODE: stub`, generates `AUTH_SECRET` with `openssl rand` and uses no `secrets.*`;
  - runs `perf:seed`, then `perf:checkout`, then `perf:smoke` with `PROFILE: ci`;
  - uploads the app log on failure.
- [x] SC17 **[R2]** `k6/check-email.js` is moved to `perf/k6/check-email.js` with identical content, and `k6.yml` uses the new path (Vitest).
- [x] SC19 **[R3]** `browseThresholds(profile, { remote })`: a remote run limits `http_req_waiting{page:*}` to p95 < 500 ms and has no `http_req_duration` limits; a local run is as before; `ci` has no latency limits (Vitest).
- [x] SC20 **[R3]** Every profile has `skipped_detail: ['count<=0']` (Vitest).
- [x] SC21 **[R3]** `homeAnswerProblem(status, hasCredentials)`: `null` for 200; for 401 a hint naming `STAGING_USER`/`STAGING_PASS` (none sent) or "rejected" (sent); otherwise the status, or "not reachable" for 0 (Vitest).
- [x] SC18 **[R2]** The `perf.yml` run on this feature's PR is green. Its link goes in the PR. Green on PR #184 (run 49145478700) and on `staging` after R3 (run 49146934968).

SC10–SC12 are measured runs rather than unit tests: they check the system, not the code in `perf/`.

---

## Out of scope

- Production, and staging load after launch
- Lighthouse / Core Web Vitals (roadmap item 43, separate)
- k6 browser module, Grafana Cloud
- **[R2]** Running k6 against staging on every push; changing what `check-email.js` tests
- Login, contact form, payment webhook and admin pages: low traffic, and they send emails or are protected

## Open questions (for Gate 1)

Resolved: N = 50, C = 10, and a peak of 5 visitors/s were approved. The staging URL is the `STAGING_URL` secret, and locally it is passed as `BASE_URL`. **[R2]** YooKassa stub mode is allowed, and CI is in scope (decided 2026-12-14).
