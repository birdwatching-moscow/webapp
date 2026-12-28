# Spec: e2e-coverage (P0 money/ticket flows)

**Goal:** On every PR into `staging`/`main`, Playwright E2E runs the money/ticket flows against a local app built from the PR's code and a fresh seeded database; after each staging deploy, a small read-only smoke suite checks that staging is wired correctly.

## Two targets

| | PR / push suite ("local") | Post-deploy suite ("smoke") |
|---|---|---|
| Runs in | `ci.yml`, job `E2E (local app)` | `playwright.yml` (`workflow_run` after `Deploy`) |
| App under test | Built from the PR (`pnpm build` + `pnpm start`) on `localhost:3000` | Deployed staging (`STAGING_URL`) |
| Data | Fresh Postgres service container + `e2e/seed.ts` | Whatever staging has; nothing is created or changed |
| Projects | `smoke` + `api` + `purchase` | `smoke` only |
| Secrets | None (all dummy values) | `STAGING_URL/USER/PASS` only (the `E2E_USER_*` and `AUTH_SECRET` secrets are no longer used) |

## Findings from the code (these shape the design)

- **Stub payment.** In stub mode `POST /api/checkout` returns `{ orderId, confirmationUrl }` (no `confirmationToken`); `WalkCheckoutForm` redirects to `${APP_URL}/dev/yookassa/stub_<uuid>?orderId=<id>&amount=<rub>.<kk>`. The widget is not used.
- **Stub confirmation** is a browser `fetch` to `POST /api/payments/yookassa/webhook`. It answers 403 unless `YOOKASSA_VERIFY_IP=false`. The stub page has no link to `/checkout/return`; the test opens `/checkout/return?orderId=<id>` itself.
- **The stub page route** (`app/(site)/dev/yookassa/[paymentId]/page.tsx`) only checks `process.env.YOOKASSA_MODE` (404 if not `stub`) and touches no DB, so `GET /dev/yookassa/<any id>` is a data-free probe. The webhook answers 403 before anything else when the IP check is on. A body that fails validation is logged at **error** level (it would fire an alert email after every deploy), so the probe is a valid notification with an unknown event (`e2e.smoke`): logged at info, answered 200 `{ ok: true }`.
- **Mail.** `sendMail` never throws; with `POSTBOX_KEY_ID` unset it logs once and skips. So the paid-order email needs no handling in the local suite.
- **Seats.** The walk page's "tickets left" and sold-out state count paid tickets only. Checkout counts paid tickets plus unexpired `PENDING`/`AWAITING_PAYMENT` orders. A declined payment sets `FAILED`, which frees the seats at once.
- **Profile** is `distinct` by walk (one card per walk, linking to `/tickets/<one ticket id>`). A card alone does not prove a new purchase.
- **Rate limit.** `checkout`: 10 requests/min per **user id**, in memory, checked before validation (invalid requests count). The app is now fresh per CI run; the budget is per user.
- **Orders API.** `GET /api/orders/[id]`: 200 `{ status }`, 401 for a guest, identical 404 `{ error: 'Not found' }` for a missing order and for someone else's.
- **Ticket page.** `/tickets/*` is protected: a guest is redirected to `/login?returnUrl=...`; a non-owner and a missing id both get 404.
- **Error shapes.** Validation: `400 { error: 'Validation failed', issues }` (`issues` is `{}` for the root "quantity or lineItems" error). Capacity: `409 { code: 'CAPACITY_EXCEEDED' }`. Bad ticket type: `400 { code: 'INVALID_TICKET_TYPE' }`.
- **Precedent.** `perf.yml` already runs a local app on a Postgres service container with a seed script (`perf/scripts/seed.ts`, guards in `perf/scripts/lib/guards.ts`). The new job follows it.
- **Session on HTTP.** For `BASE_URL=http://...` `auth.setup.ts` uses the non-secure cookie name `authjs.session-token`, so the JWT approach works unchanged for localhost. `sessionGuard` needs the user row to exist with `role=USER` and a matching `sessionVersion` (0), so the seed must create the users.

## What to build

### 1. Seed: `e2e/seed.ts` + shared constants `e2e/fixtures/seedData.ts`
- **Location:** `e2e/seed.ts`. Reasons: `e2e/` is already excluded from Vitest and owns the tests that depend on the data; `prisma/seed.ts` is the dev content seed and must not be mixed with test fixtures; `perf/` is for k6. Run with `tsx` (as `perf:seed` does): new scripts `e2e:seed` = `tsx e2e/seed.ts`.
- **`seedData.ts`** has no Prisma import (tests import it). It exports fixed UUIDs, slugs, titles, prices and expected totals: two users, three walks, their ticket types, two orders, two tickets, one expedition. Test code never reads ids from env.
- **Reset-based and idempotent:** the seed first deletes everything it owns (by fixed ids; tickets, order items, orders, ticket types, walks, expedition, users, guide, in FK order, and any other orders or tickets of the two E2E users and the three walks), then re-creates it. Running it twice, or after a test run, gives the same state.
- **Safety:** refuses to run unless `DATABASE_URL` host is `localhost`/`127.0.0.1` (reuse `assertLocalDatabase` and `assertSafePayments` from `perf/scripts/lib/guards.ts`, or move them to a shared place). It loads `.env.local` like the perf seed (`dotenv`, quiet).
- **Content** (all `ACTIVE`, `startsAt` = 2099-12-31, cover `/images/parks/gbs.jpg`, one guide `TeamMember`):
  - Users: `E2E_USER` (`e2e-buyer@example.test`) and `E2E_USER2` (`e2e-other@example.test`), `role USER`, `sessionVersion 0`.
  - **Buy walk** `[E2E] Buy walk`: price 150000 kopecks; types "Взрослый" (price null, inherits 1500 RUB, capacity 50000) and "Детский" (50000 kopecks, capacity 50000). `E2E_USER` already owns 1 PAID order with 1 ticket here (so the ticket-page owner test and the profile card do not depend on test order).
  - **Sold-out walk** `[E2E] Sold-out walk`: one type, capacity 1. `E2E_USER2` owns 1 PAID order with 1 ticket here (the "foreign" order and ticket), which makes it sold out.
  - **Hold walk** `[E2E] Hold walk`: one type "Взрослый", capacity 1, no tickets, no orders.
  - One ACTIVE expedition `[E2E] Expedition` (modelled on the perf seed) so the expeditions smoke test checks a real card.

### 2. Playwright config (`playwright.config.ts`)
- Projects: `setup`; `smoke` (`e2e/tests/smoke/**`, no storageState, no `setup` dependency, so it needs no user or `AUTH_SECRET` on staging); `api` (`e2e/tests/api/**`, depends on `setup`; each spec sets `test.use({ storageState })` as it needs, with an empty state for guest `describe`s); `purchase` (`e2e/tests/purchase/**`, storageState user 1, `fullyParallel: false`, `timeout: 60_000`). The old `chromium` project is removed: `expeditions.spec.ts` moves to `smoke/` (public page, no login), `profile.spec.ts` moves to `purchase/` (local only), `api/check-email.spec.ts` stays in `api` and now runs only locally (it needs a known registered user; the seed provides `E2E_USER`).
- `auth.setup.ts` (JWT approach unchanged): runs only for the local target (`api` and `purchase` depend on it). Both users' ids and emails come from `seedData`; `AUTH_SECRET` from env. It writes `e2e/.auth/user.json` and `e2e/.auth/user2.json`.
- `webServer` (only when `BASE_URL` host is `localhost`/`127.0.0.1`; undefined for staging): `command: 'pnpm start'` (this runs `prisma migrate deploy && next start`), `url: BASE_URL`, `timeout: 120_000`, `reuseExistingServer: !process.env.CI`, `env` with `PORT` (from `BASE_URL`), `YOOKASSA_MODE=stub`, `YOOKASSA_VERIFY_IP=false`, `APP_URL` and `AUTH_URL` = `BASE_URL`. Locally, point `BASE_URL` at a free port (e.g. 3100): a server already on that port is reused, and a `pnpm dev` on :3000 runs on the dev DB. The `api` project has a 90 s test timeout (one rate-limit wait is 60 s).
- CI reporter: `html` + `list` (one job now; no blob/merge). `retries: 1` in CI (decided: one retry, so flakiness is not hidden). `.gitignore` also ignores `e2e/.auth/*.json` (already the case).
- Seed and build stay explicit CI steps (not `globalSetup`), so a seed or build failure is a clear red step.

### 3. CI: new job `e2e` in `.github/workflows/ci.yml` (name `E2E (local app)`)
- **Why `ci.yml`:** its triggers already are `pull_request` into `main`/`staging`; PR workflows run from the PR's own merge ref, so the job validates itself in the PR and needs no copy on `main`. Dependabot PRs run it too, because it needs no secrets. No `paths` filter, otherwise a required check would hang on PRs it skipped.
- **Triggers:** keep the `ci.yml` ones unchanged (no `push` on `staging`: PRs into staging already run it) and add `workflow_dispatch`.
- **Steps** (modelled on `perf.yml`): checkout; setup-node 24; `pnpm/action-setup`; pnpm store cache; `pnpm install --frozen-lockfile`; cache `~/.cache/ms-playwright` + `pnpm exec playwright install --with-deps chromium`; `pnpm exec prisma generate`; `pnpm exec prisma migrate deploy`; `pnpm e2e:seed` run twice (the second run proves idempotence); `pnpm build` with `NODE_ENV=production` (never `next build` directly); `pnpm exec playwright test --project=smoke --project=api --project=purchase` (Playwright starts `pnpm start` via `webServer`); on failure upload `playwright-report/` and the app log (the `webServer` stdout is piped to the report; also `app.log` via `stdout: 'pipe'`); on success nothing is uploaded.
- **Service:** `postgres:16-alpine`, `POSTGRES_USER=postgres`, `POSTGRES_PASSWORD=postgres`, `POSTGRES_DB=e2e`, port 5432, health check as in `perf.yml`. `timeout-minutes: 25`. `concurrency: e2e-${{ github.ref }}`, cancel in progress.
- **Env** (job level; every value is a dummy or CI-only, none is a secret; derived from `lib/env.ts`, `lib/prisma.ts`, `lib/mail.ts`, `lib/auth/csrf.ts`, `lib/s3.ts` and `perf.yml`):

| Variable | Value | Why |
|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/e2e` | Prisma client, migrate, seed (host passes the seed guard) |
| `AUTH_SECRET` | fixed CI-only string, 32+ chars, e.g. `ci-only-e2e-auth-secret-0123456789abcdef` | app signs/decodes the session JWT; `auth.setup.ts` and the CSRF token use it; never reuse a staging/prod value |
| `AUTH_URL` | `http://localhost:3000` | Auth.js base URL (as `perf.yml`) |
| `APP_URL` | `http://localhost:3000` | stub `confirmationUrl` is built from it |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | inlined at build time (as `ci.yml`) |
| `BASE_URL` | `http://localhost:3000` | Playwright `baseURL`; selects the local target |
| `YOOKASSA_MODE` | `stub` | no outbound payment calls |
| `YOOKASSA_VERIFY_IP` | `false` | the stub page's webhook call comes from the browser |
| `NODE_ENV` | `production` on the build step only | as `perf.yml` |
| left unset on purpose | `POSTBOX_*` (mail skipped), `CRON_SECRET` (no cron routes called), `LOGTAIL_*`, `YC_S3_*` (read lazily, only for uploads), `ALERT_EMAIL`, `ADMIN_EMAIL`, `YOOKASSA_SHOP_ID/SECRET_KEY/VAT_CODE` (needed only for `live`) | — |

- **Expected duration:** about 8 to 11 minutes (install 1 min with cache, browser install about 1 min, build 3 to 4 min, start 10 s, `purchase` about 2 min, `api` about 2 min including the rate-limit pacing, `smoke` under 1 min). It runs in parallel with the existing `Lint, Test & Build` job.
- **Make it a required check.** In GitHub: Settings, Rules (or Branches, branch protection) for **`staging`** and **`main`**, "Require status checks to pass before merging", add **`E2E (local app)`** (it appears in the list after the first run) next to the existing `Lint, Test & Build`. Do not add path filters. Optionally "Require branches to be up to date".

### 4. Post-deploy staging: `.github/workflows/playwright.yml` becomes the smoke run
- Keep `workflow_run` (`Deploy`, `completed`, branch `staging`, only if conclusion `success`) and add `workflow_dispatch`. Remove `pull_request`. The checkouts still use `workflow_run.head_sha`.
- One job (no 3 shards, no `merge-reports`: about 10 tests do not need them): `pnpm exec playwright test --project=smoke`, with env `BASE_URL=STAGING_URL`, `STAGING_USER/PASS` only (`E2E_USER_EMAIL/ID` and `AUTH_SECRET` are removed from the workflow; the owner may delete those secrets afterwards). Upload `playwright-report/` always (7 days). Add `concurrency: group: e2e-staging, cancel-in-progress: false`. No new secrets or variables.
- `workflow_run` workflows are read from the default branch: the same file goes into **`main`** through a companion PR containing only `playwright.yml` (pattern of #187 and #199).

### 5. Smoke specs (`e2e/tests/smoke/`, read-only, no seeded data)
- `payments-stub.spec.ts`: `GET /dev/yookassa/stub_smoke?orderId=x&amount=1.00` must be 200; 404 fails with "YOOKASSA_MODE is not stub on this server". `POST /api/payments/yookassa/webhook` with a valid notification of event `e2e.smoke` must be 200 `{ ok: true }`; 403 fails with "YOOKASSA_VERIFY_IP is not false on this server". Nothing is created.
- `pages.spec.ts`: `/`, `/walks`, `/expeditions` return 200 (request context, HTML content type).
- `expeditions.spec.ts`: moved unchanged (public, read-only, tolerates any staging data). `profile.spec.ts` is not in the smoke: it moves to `purchase/` and runs only locally.
- Locally in CI these run against the seeded app, so they cannot rot.

### 6. Page objects, fixtures, support (`e2e/pages/*`, `e2e/fixtures/index.ts`, `e2e/support/*`)
- `WalkPage`: `goto(slug)`, `spotsLeft()`, `soldOutBanner`, `setQuantity(typeName, n)` (custom `Dropdown`: button `aria-haspopup=listbox`, options `role=option`), `formTotal`, `buyButton` (form submit `Купить`), `capacityError`.
- `CheckoutModal`: dialog, `ticketSummary`, `total`, `payButton` (`Оплатить`; wait for it, it shows only after the session loads).
- `StubPaymentPage`: `payButton` (`Оплатить`), `cancelButton` (`Отменить`), `orderId()`, `paymentId()`, `amount()` (from the URL), `status`.
- `CheckoutReturnPage`: `goto(orderId)`, `message`. `TicketPage`: `goto(id)`, `heading`, `walkLink`. `ProfilePage`: add `walkCard(title)`.
- Fixtures register the page objects. Guest tests use `test.use({ storageState: { cookies: [], origins: [] } })` in their own `describe`, not `browser.newContext()` (it loses `httpCredentials`/`baseURL`). User 2 tests use `test.use({ storageState: 'e2e/.auth/user2.json' })`.
- `e2e/support/stubPayment.ts`: `cancelStubPayment(request, { paymentId, orderId, amount })` posts the same `payment.canceled` body as the stub page (cleans up orders a test opened); `postCheckout(request, data, post = default)` retries on 429 after `Retry-After` (max 2 retries, wait capped at 65 s; the `post` argument lets a unit test inject a fake).
- Locators: roles and visible text first (labels imported from `lib/checkout-labels.ts`); `data-testid` is allowed where a locator is unstable (quantity dropdown, modal, stub buttons) and must be listed in the PR.

### 7. Schemas (`e2e/schemas/api.schemas.ts`, zod)
`UnauthorizedResponseSchema` (`{ error: 'Unauthorized' }`), `NotFoundResponseSchema` (`{ error: 'Not found' }`), `ValidationErrorResponseSchema` (`{ error: 'Validation failed', issues: record(string, string[]) }`), `CheckoutSuccessResponseSchema` (`{ orderId: uuid }` plus `confirmationUrl` url or `confirmationToken` string), `CheckoutErrorCodeResponseSchema` (`{ code: enum('CAPACITY_EXCEEDED','INVALID_TICKET_TYPE','PAYMENT_PROVIDER_UNAVAILABLE') }`), `OrderStatusResponseSchema` (`{ status: enum('PENDING','AWAITING_PAYMENT','PAID','FAILED','EXPIRED') }`). Reuse `RateLimitErrorSchema` for 429.

### 8. Spec files

| File | Project |
|---|---|
| `e2e/tests/smoke/{payments-stub,pages,expeditions}.spec.ts` | smoke |
| `e2e/tests/api/{checkout,orders}.spec.ts` (+ existing `check-email.spec.ts`) | api |
| `e2e/tests/purchase/{purchase,decline,sold-out,ticket-page,profile}.spec.ts` | purchase |
| `__tests__/e2e/postCheckout.test.ts`, `__tests__/e2e/seed.test.ts`, `__tests__/ci-workflows.test.ts` | Vitest (`pnpm test:run`) |

## Success criteria
Each criterion is covered by the named test. `P` = a spec in `e2e/tests/...`; `V` = a Vitest file.

**Smoke (also run on staging after each deploy)**
- [ ] **SC1 Stub wiring** (`smoke/payments-stub.spec.ts`): `GET /dev/yookassa/stub_smoke?orderId=x&amount=1.00` returns 200; `POST` webhook with an `e2e.smoke` notification returns 200 `{ ok: true }` (`WebhookAckSchema`), not 403. A 404 or 403 fails with a message naming `YOOKASSA_MODE` or `YOOKASSA_VERIFY_IP`. No order is created.
- [ ] **SC17 Pages and moved specs** (`smoke/pages.spec.ts`, `smoke/expeditions.spec.ts`, `purchase/profile.spec.ts`): `/`, `/walks`, `/expeditions` return 200; the moved expeditions and profile tests pass unchanged (profile locally only).

**Money flows (local app, seeded DB)**
- [ ] **SC2 Happy path** (`purchase/purchase.spec.ts`): as `E2E_USER`, on the buy walk read `S = spotsLeft`; select 2 x "Взрослый" and 1 x "Детский"; the form total shows 3500 RUB; click `Купить`; the modal shows the walk title, `Взрослый — 2, Детский — 1` and 3500 RUB; click `Оплатить`; the `/api/checkout` response is 200 and parses with `CheckoutSuccessResponseSchema`; the browser lands on `/dev/yookassa/stub_*` with `amount=3500.00` and the same `orderId` as the response; click `Оплатить` on the stub; `/checkout/return?orderId=<id>` shows `Оплата прошла успешно!` within 15 s; `GET /api/orders/<id>` returns `{ status: 'PAID' }`; the walk page shows `S - 3`; `/profile` has a card for the walk linking to `/tickets/<uuid>`.
- [ ] **SC3 Declined** (`purchase/decline.spec.ts`, hold walk): buy 1 and stop on the stub; while held, `POST /api/checkout {walkId: HOLD, quantity: 1}` returns 409 `CAPACITY_EXCEEDED`; click `Отменить`; the return page shows `Оплата не прошла`; the order is `FAILED`; `/profile` has no card with the hold walk title; a new `POST /api/checkout` for 1 seat returns 200 (seats released). Orders the test opened are cancelled in `afterEach` (also on failure).
- [ ] **SC4 Capacity error in the UI** (`purchase/decline.spec.ts`): open the hold walk page (still shows 1 spot), create a hold via the API, click `Купить` then `Оплатить`: the modal closes, `К сожалению, места закончились.` is visible, the URL stays on `/walks/<slug>`.
- [ ] **SC5 Sold-out walk, UI** (`purchase/sold-out.spec.ts`): the page returns 200 with the banner `Билеты закончились`, the text `нет билетов`, spots left `0`, no `Купить` form button and no `Купить` hero link.
- [ ] **SC6 Sold-out, API** (`api/checkout.spec.ts`, as `E2E_USER2`): `{walkId: SOLDOUT, quantity: 1}` returns 409 `CAPACITY_EXCEEDED`; `{walkId: HOLD, quantity: 2}` returns the same 409; on the buy walk, `lineItems: [{ ticketTypeId: 2147483647, quantity: 1 }]` returns 400 `INVALID_TICKET_TYPE`; each parses with `CheckoutErrorCodeResponseSchema`; no order is created. (All requests use real seeded walk ids.)
- [ ] **SC7 Ticket page** (`purchase/ticket-page.spec.ts`): owner `E2E_USER` opens its seeded ticket: 200, heading `Спасибо за покупку билета на прогулку!`, a `Страница прогулки` link to the buy walk; guest is redirected to `/login?returnUrl=%2Ftickets%2F<id>`; `E2E_USER` opening `E2E_USER2`'s ticket gets 404; `E2E_USER2` opening that same ticket gets 200; a non-existent uuid gets 404.
- [ ] **SC8 Checkout auth** (`api/checkout.spec.ts`): as a guest, `POST /api/checkout` with a valid body returns 401, parsed with `UnauthorizedResponseSchema`.
- [ ] **SC9 Checkout validation** (`api/checkout.spec.ts`, one test per row, as `E2E_USER2`): each returns 400, parsed with `ValidationErrorResponseSchema`, `issues` has the key in brackets (except row 12): 1 `{}` (walkId); 2 walkId `"abc"` (walkId); 3 quantity without walkId (walkId); 4 quantity 0; 5 quantity 11; 6 quantity 1.5; 7 quantity `"2"` (quantity); 8 `lineItems: []`; 9 six lineItems; 10 lineItem quantity 11; 11 lineItem ticketTypeId 0 (lineItems); 12 valid walkId (the buy walk's) with neither quantity nor lineItems: `issues` equals `{}`; 13 `hasBinoculars: "yes"` (hasBinoculars); 14 non-JSON body: 400, `error: 'Validation failed'`.
- [ ] **SC10 Checkout success shape** (`api/checkout.spec.ts`): `POST {walkId: BUY, quantity: 1}` returns 200, parsed with `CheckoutSuccessResponseSchema`; `confirmationUrl` matches `/dev/yookassa/stub_<uuid>?orderId=<orderId>&amount=1500.00`; the order is then cancelled with `cancelStubPayment`.
- [ ] **SC11 Rate-limit pacing** (`__tests__/e2e/postCheckout.test.ts`, V): with a fake `post` returning 429 with `Retry-After: 1` then 200, `postCheckout` returns the 200 after one wait; after 2 retries still 429 it throws a message containing the `Retry-After` value. (The API suite makes about 17 checkout calls for `E2E_USER2`, over the 10/min budget, so the helper may add up to one minute.)
- [ ] **SC12 Orders API** (`api/orders.spec.ts`): a guest gets 401 (`UnauthorizedResponseSchema`); `E2E_USER` with a random uuid gets 404 (`NotFoundResponseSchema`); `E2E_USER` with the seeded order of `E2E_USER2` gets 404 with a body identical to the random-uuid case; `E2E_USER2` with that order gets 200 `{ status: 'PAID' }`; `abc` as id gets 404, not 500.
- [ ] **SC13 Schemas**: every API assertion parses with a schema from `api.schemas.ts`; the six new schemas are exported with inferred types.
- [ ] **SC18 check-email moved**: `api/check-email.spec.ts` uses the seeded `E2E_USER` email, and passes locally; it is not part of the `smoke` project.

**Infrastructure**
- [ ] **SC19 Seed** (`e2e/seed.ts`): against an empty migrated DB `pnpm e2e:seed` exits 0 and creates the content above; a second consecutive run (the CI step) also exits 0; with a `DATABASE_URL` whose host is not `localhost`/`127.0.0.1` it exits non-zero before connecting (`__tests__/e2e/seed.test.ts`, V: guard, reset order, fixed data, identical second run).
- [ ] **SC14 Local CI job**: `ci.yml` has job `E2E (local app)` with the steps and env above; on a PR into `staging` it runs without repository secrets, and `pnpm exec playwright test --project=smoke --project=api --project=purchase` passes (retries 1) in under 25 minutes.
- [ ] **SC15 Required check and staging smoke**: `E2E (local app)` is configured as a required status check on `staging` and `main` (checked in repo settings by the owner); `playwright.yml` has no `pull_request`, has `workflow_run` + `workflow_dispatch` + `concurrency`, runs `--project=smoke` in one job with only `STAGING_URL/USER/PASS`; a run after a `Deploy` of staging is green; the same file is on `main`.
- [ ] **SC16 Docs**: `docs/developer-guide.en.md` and `.ru.md` (kept identical) get an "E2E" section: the two targets, the CI env table, the seed data, the required-check setting, and the local run (below).
- [ ] **SC20 Gate**: `pnpm test:run`, `pnpm lint` and `pnpm typecheck` pass.

**Local run to document** (Windows/Git Bash notes from the memory: `.env.local` needed for the Prisma CLI, `NODE_ENV=development` breaks `pnpm build`, `pnpm dev` holds :3000):
1. `docker compose up -d`; `.env.local` has `DATABASE_URL`, `AUTH_SECRET` (any string), `YOOKASSA_MODE=stub`, `YOOKASSA_VERIFY_IP=false`.
2. `pnpm exec prisma migrate deploy`, then `pnpm e2e:seed` (re-run it before each test run: the seed resets the data).
3. Either start `pnpm dev` (Playwright reuses it) or run `pnpm build` and let Playwright start `pnpm start`.
4. `pnpm exec playwright test --project=smoke --project=api --project=purchase` (or one project). Against staging, set `BASE_URL`, `STAGING_*`, `E2E_USER_*`, `AUTH_SECRET` and run `--project=smoke` only.

## Design decisions
- **Parallelism:** one job and one worker. `purchase` is serial (`fullyParallel: false`) and `api/checkout.spec.ts` is a single `serial` block; the shared state is the capacity-1 hold walk, the `spotsLeft` delta on the buy walk and the in-memory rate limit. A fresh DB per run removes the old cross-run problems (leaked holds, cleanup, accumulating orders), so there is no cleanup or data-reset step beyond the seed.
- **Two users:** the API barrage (validation, 409s) uses `E2E_USER2`, the UI purchases use `E2E_USER`, so their checkout rate budgets do not collide. User 2 also owns the foreign order/ticket, so the non-owner tests have a positive control.
- **Hold walk separate from the buy walk:** the profile shows one card per walk, so "no ticket after a decline" is only provable on a walk nobody pays for. The sold-out walk gets its sold-out state from the foreign ticket.
- **Proof of a purchase in SC2:** order `PAID`, `spotsLeft` down by exactly 3, amount on the stub URL (the seeded profile card is necessary, not sufficient).
- **No `test.skip` to dodge failures.** The only conditional is the second `auth.setup` (user 2) running on the local target, because staging has no second user.

## Edge cases
- Double click on `Оплатить` (modal or stub): buttons disable while pending; the test clicks once and asserts one order.
- Return page opened before the webhook is processed: `Обрабатываем платёж...` first, then the final state; wait with assertions, never sleep.
- The modal opens before `useSession` loads: wait for `Оплатить`.
- Retried tests (`retries: 1`): a retried decline test must find a clean hold walk, which the `afterEach` cancel guarantees; a retried happy path just buys again (capacity 100000).
- Re-running locally without re-seeding: `spotsLeft` assertions are deltas, but the hold walk must be free, so the docs say to re-seed.
- Reusing a long-running local dev server: its in-memory rate budget carries over, which `postCheckout` absorbs.
- Port 3000 busy on CI or locally: `webServer` fails fast with Playwright's message.

## Error cases
- Seed fails (DB unreachable, guard refuses): the step is red and no test runs.
- App does not answer within 120 s: `webServer` fails; the app log is uploaded.
- Stub not configured (`YOOKASSA_MODE`, `YOOKASSA_VERIFY_IP`): SC1 fails first with a named setting (locally and on staging).
- Persistent 429 after retries: the test fails with the `Retry-After` value.
- Payment provider unavailable (502) cannot be produced in stub mode: schema only, no test.

## Out of scope
- Login/OTP UI flows, admin pages, contact/request forms, public-page smoke beyond the three pages in SC17, mobile projects (P1/P2).
- The live YooKassa widget and the `confirmationToken` flow.
- Two known app bugs, tracked separately by the owner: checkout 500 for an unknown `walkId`, and no walk status/date check in checkout. The suite does not assert either behaviour and always uses real, active, seeded walk ids.
- Sharding, Firefox/WebKit, visual regression, reusing the `ci` job's build artifact, testing the real mail transport.

## Technical notes
**Files likely affected:** `playwright.config.ts`, `package.json` (script `e2e:seed`), `.github/workflows/ci.yml`, `.github/workflows/playwright.yml` (staging and `main`), `e2e/seed.ts`, `e2e/fixtures/{index,seedData}.ts`, `e2e/pages/*`, `e2e/support/stubPayment.ts`, `e2e/schemas/api.schemas.ts`, `e2e/tests/{smoke,api,purchase}/*`, `e2e/tests/auth.setup.ts`, moved `expeditions.spec.ts`/`profile.spec.ts`, `__tests__/e2e/*`, `docs/developer-guide.{en,ru}.md`, possibly `perf/scripts/lib/guards.ts` (shared guard), possible `data-testid` attributes in `components/purchase/*` and `components/checkout/*`.
**Constraints:** use `pnpm build`/`pnpm start`, never `next` directly (CSP nonce); the seed is local-DB only; no secrets in the PR job; `.env.production` must not exist in CI (`prisma.config.ts` loads it if present).
**Dependencies:** existing `@playwright/test`, `zod`, `tsx`, `dotenv`; the `postgres:16-alpine` service image; no new GitHub secrets or variables.
**Note:** `components/purchase/PurchaseSummary.tsx` is used only by its own unit test; `CheckoutModal` renders the summary inline, so page objects target `CheckoutModal` markup.

## Decisions (owner, 2026-12-15)
1. `E2E (local app)` becomes a required check on both `staging` and `main` (set in repo settings once the job has run).
2. No `push` on `staging` in `ci.yml`.
3. The duplicate build in the E2E job is accepted for now.
4. `retries: 1` in CI; the author of the PR triages a red E2E.
5. `profile` is dropped from the staging smoke; the smoke needs only `STAGING_URL/USER/PASS`.
6. A failed post-deploy smoke reports only in Actions for now.
7. The two known checkout bugs are tracked separately by the owner.
