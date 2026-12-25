# Birdwatching Moscow — Developer Guide

> Russian version: [developer-guide.ru.md](developer-guide.ru.md). The two files must stay identical in content — when you change one, change the other in the same PR.

This is the entry point for developers. It explains how the project is built and where the detailed documents are. It does not repeat them: server setup, crontab lines, monitoring and backups are in [`dev/infrastructure.md`](../dev/infrastructure.md).

---

## 1. What the project is

The website of Birdwatching Moscow (birdwatching.moscow): birdwatching walks in Moscow, expeditions, the BirdID course, private events, gift certificates, and an admin panel for the team.

What a visitor can do:
- browse walks and **buy tickets online** (Robokassa payment form in an iframe);
- browse expeditions, private events and the BirdID course and **send a request** (no online payment — the team answers by email);
- sign in with a one-time email code and see their tickets in the profile.

What the team can do in the admin panel (`/admin`):
- create and publish walks, expeditions, BirdID, team members, FAQ;
- work with requests, orders and payment issues;
- manage users and roles (SUPERADMIN only) and the alert email recipients.

---

## 2. Tech stack

| Area | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Database | PostgreSQL, Prisma 7 (`prisma-client` generator → `generated/prisma`, driver adapter `@prisma/adapter-pg`) |
| Auth | Auth.js (NextAuth v5), Credentials providers, JWT sessions |
| Payments | Robokassa, payment form in an iframe (`Robokassa.StartPayment`), no SDK: signatures via `node:crypto`; `stub` mode for development |
| Email | Yandex Cloud Postbox (SES-compatible API, `@aws-sdk/client-sesv2`) |
| File storage | Yandex Object Storage (S3-compatible, `@aws-sdk/client-s3`) |
| Validation | Zod |
| Styles | Plain CSS / CSS Modules, mobile-first |
| Tests | Vitest + Testing Library (unit/integration), Playwright (E2E), k6 (load) |
| Logs and monitoring | BetterStack (logs, uptime, heartbeats), app's own alert emails |
| Hosting | Selectel VPS, nginx, pm2 |
| Package manager | pnpm |

---

## 3. Local setup

Requirements: Node.js LTS, pnpm, Docker.

```bash
docker compose up -d          # PostgreSQL on localhost:5432
pnpm install
cp .env.example .env.local     # fill DATABASE_URL, AUTH_SECRET; the rest can stay empty
set -a; source .env.local; set +a   # Prisma CLI: see the note below
pnpm exec prisma generate
pnpm exec prisma migrate dev
pnpm exec prisma db seed       # test data: walks, expeditions, an admin user
pnpm dev                       # http://localhost:3000
```

Local database: `localhost:5432`, database `birdwatching_moscow`, user `postgres`, password `devpassword` (see `docker-compose.yml`).

Note: `prisma.config.ts` loads only `.env.production` (the file used on the servers). Locally there is no such file, so the Prisma CLI takes `DATABASE_URL` from the shell environment — hence the `source .env.local` line (Git Bash / macOS / Linux) in the same terminal. Next.js reads `.env.local` by itself. Do not run `pnpm build` with `NODE_ENV=development` set in the shell — the build fails.

Without extra configuration:
- **payments** run in `ROBOKASSA_MODE=stub`: the checkout modal shows a test payment page `/dev/robokassa/<invId>` in its iframe, with "pay" and "cancel" buttons. Set `ROBOKASSA_VERIFY_IP=false` locally: the stub's "pay" runs the real ResultURL handler from inside the app, with no Robokassa IP;
- **email** is not sent (`POSTBOX_KEY_ID` is empty): sends are skipped and logged.

The seed creates an ADMIN user with a development password — see `prisma/seed.ts`.

### Commands

Always use the pnpm scripts: `pnpm dev` and `pnpm build` pass `--webpack`. Running `next dev` / `next build` directly uses Turbopack, which breaks CSP nonces ([vercel/next.js#96063](https://github.com/vercel/next.js/issues/96063)).

```bash
pnpm dev             # dev server
pnpm build           # production build
pnpm lint            # ESLint (incl. eslint-plugin-security)
pnpm typecheck       # tsc --noEmit
pnpm test            # Vitest, watch mode
pnpm test:run        # Vitest, once (as in CI)
pnpm test:coverage   # coverage report
pnpm e2e:seed        # E2E test data into a local DB (see §12)
```

---

## 4. Repository structure

```
app/
  (site)/            public site: home, walks, expeditions, birdid, private-*, certificates, faq, profile, checkout
  (site)/(auth)/     login, register, admin password reset (hidden path)
  admin/             admin panel: walks, expeditions, birdid, team, faq, requests, orders, users, alerts, help
  api/               route handlers: auth, checkout, payment callback (ResultURL), orders, requests, admin, cron, client-errors
  tickets/[id]/      ticket page (owner only)
components/          React components (one per file)
lib/                 business logic: auth, payments, mail, jobs, admin, validation, rate limit, logging
lib/api/             HTTP layer helpers (validation, rate-limit wrapper, cron auth, axios clients)
hooks/               custom hooks
types/               TypeScript types
utils/               small shared helpers
prisma/              schema.prisma, migrations, seed.ts
generated/prisma/    generated Prisma client (do not edit)
scripts/ops/         server scripts: disk/pm2/resources checks, DB backup, BetterStack setup
__tests__/           Vitest tests
e2e/                 Playwright tests (Page Object Model)
perf/                k6 load tests
dev/                 specs, feature tracking, infrastructure docs, runbooks
docs/                this guide (English and Russian)
```

Conventions (full list in [`CLAUDE.md`](../CLAUDE.md)): no `any`; named exports; no magic numbers; Server Components by default, `'use client'` only when needed; Prisma queries `select` only the fields used; no inline styles; mobile-first CSS with `min-width` breakpoints; animate only `transform` and `opacity`.

---

## 5. Data model

Schema: [`prisma/schema.prisma`](../prisma/schema.prisma). Main models:

| Model | Purpose |
|---|---|
| `User` | Account. `role`: `USER` / `ADMIN` / `SUPERADMIN`. `passwordHash` is null for regular users (they sign in with email codes). Email uniqueness is a partial index `WHERE "deletedAt" IS NULL` (soft delete). `sessionVersion` invalidates JWTs after a password reset or block |
| `Walk`, `TicketType` | Walk and its ticket types (price, capacity). Status `DRAFT` / `ACTIVE` / `PAST` / `CANCELLED` / `DELETED` |
| `Expedition`, `ExpeditionDay`, `ExpeditionTicketType` | Expedition with a day-by-day programme. Not sold online |
| `BirdId`, `BirdIdTicketType` | BirdID course (single record); registration via the on-site form (request type `BIRDID`) |
| `TeamMember` | Guides; linked to walks, expeditions, BirdID |
| `Order`, `OrderItem`, `Ticket` | Purchase of walk tickets (see §7) |
| `Request` | Requests from site forms: expedition, BirdID application, certificate, question, private walk/consultation/lecture |
| `LoginCode`, `AdminLoginChallenge`, `PasswordResetToken` | One-time sign-in data; cleaned up daily by cron |
| `RoleChangeLog` | History of role changes |
| `AlertRecipient` | Who receives the site's error emails (edited on `/admin/alerts`) |

Prices are stored in **kopecks** (`Int`). Dates are `timestamptz`; display and reminder timing use Europe/Moscow (`lib/moscowTime.ts`).

Migrations: `pnpm exec prisma migrate dev --name <name>` locally; on the servers the deploy runs `prisma migrate deploy`. Some constraints are written in raw SQL inside migrations (e.g. the partial unique index on `User.email`) — check the migration folder before changing such fields.

---

## 6. Authentication and roles

Auth.js v5 with three Credentials providers (`lib/auth.ts`), JWT sessions for 14 days (`SESSION_MAX_AGE_SECONDS`).

- **Regular users** have no password. Sign-in: email → 4-digit code by email (valid 5 minutes, 5 attempts) → session. Registration works the same way with a name.
- **ADMIN / SUPERADMIN**: email code, then a password (at least 16 characters). On the first sign-in, when `passwordHash` is null, the user sets a password (`/api/auth/set-initial-password`). The password reset pages live under a non-obvious path (`/api/auth/8qfzgof9uev06a/...`).
- **Rights:** both admin roles manage content, requests and orders. Only SUPERADMIN manages users (roles, block, delete) and alert recipients. The last active SUPERADMIN cannot be demoted or blocked.
- **Revoking sessions:** JWTs cannot be deleted, so each request compares the token's `sessionVersion` with the DB; a password reset or block increments it.
- **Making someone an admin:** a SUPERADMIN changes the role on `/admin/users/<id>`. A user without a password then sets one on the next sign-in.

`middleware.ts` (must keep `runtime: 'nodejs'`, must not be renamed to `proxy.ts`):
- sets a per-request CSP with a nonce;
- redirects anonymous users away from `/profile`, `/tickets`, `/admin`;
- redirects non-admins away from `/admin`.

Pages that need fresh CSP nonces (`/login`, the `(auth)` group) use `export const dynamic = 'force-dynamic'`.

Rate limits are in-memory per process (`lib/rateLimit.ts`, no Redis): sign-in steps, sending codes, checkout, browser error reports, test alert email.

---

## 7. Purchase flow (walk tickets)

```
/walks/<slug> → POST /api/checkout → Robokassa iframe → ResultURL → tickets + email
```

1. **Checkout** (`app/api/checkout/route.ts`, signed-in users only). In one transaction: lock the `Walk` row (`SELECT … FOR UPDATE`), count sold tickets plus seats held by unexpired unpaid orders, refuse with `409` if there is no room, create an `Order` in `PENDING` with `expiresAt = now + 15 min` (`PAYMENT_HOLD_MINUTES`).
2. **Payment.** No request to Robokassa: the route signs the `Robokassa.StartPayment` params with password #1 (`lib/payments/robokassa/startPayment.ts`; `InvId` = `Order.paymentInvId`, a DB sequence; `Shp_orderId` = the order id; with the 54-FZ `Receipt` when enabled) and the order becomes `AWAITING_PAYMENT`. The browser gets `{ orderId, payment }`; `components/purchase/RobokassaWidget.tsx` loads Robokassa's iframe script and opens the form. The form reports nothing back to the page, so the modal polls `GET /api/orders/<id>` until `PAID` / `FAILED` / `EXPIRED` (2 min past the hold at most). If building the params fails, the hold is released (`FAILED`).
3. **Result.** Robokassa calls the ResultURL `/api/payments/robokassa/result` (POST or GET): the sender IP must be one of Robokassa's (`lib/payments/robokassa/allowlist.ts`, skipped with `ROBOKASSA_VERIFY_IP=false`), the signature is checked with password #2, and `Shp_orderId` must match the invoice. The answer `OK<InvId>` stops Robokassa's retries. Robokassa sends no cancel notice: an abandoned invoice ends as `FAILED` through reconciliation, or `EXPIRED` on read. The ResultURL and the reconciliation cron both call one state machine: `lib/payments/applyPaymentResult.ts` (order looked up by `paymentInvId`). It is idempotent: it locks the order, does nothing if it is already `PAID`, checks the amount, sets `PAID`, creates one `Ticket` per seat, and sends the `order-paid` email after the commit.
4. **Problems are flagged, not refused.** An amount mismatch or an oversold walk (payment arrived after the hold expired) sets `Order.paymentIssue`, logs an error (alert email) and shows the order under "Требуют проверки" on `/admin/orders`. An admin resolves it there with a comment.

Order statuses: `PENDING` → `AWAITING_PAYMENT` → `PAID` / `FAILED` / `EXPIRED`. Expiry is computed on read (`expiresAt`), there is no expiry job.

Robokassa modes (`lib/env.ts`, `ROBOKASSA_MODE`): `stub` (default; no outgoing requests, fixed stub passwords in code; refused at startup when `APP_ENV=production`), `test` (`IsTest=1`, the cabinet's test passwords) and `live`. `test` and `live` require `ROBOKASSA_MERCHANT_LOGIN`, `ROBOKASSA_PASSWORD1` and `ROBOKASSA_PASSWORD2` (startup fails without them); `ROBOKASSA_HASH_ALGORITHM` must equal the cabinet setting. Receipts (54-FZ) are sent when `ROBOKASSA_RECEIPT_ENABLED=true`, with the tax `ROBOKASSA_RECEIPT_TAX` (`none` by default). Robokassa returns buyers to `/checkout/return`, which only polls the order. Cabinet settings: [`DEPLOY.md`](../DEPLOY.md) «Robokassa cabinet». **Before going live, confirm the receipt setup with Robokassa** — the right setup depends on the merchant's legal status (company / ИП / self-employed).

Tickets have no PDF: each ticket is a page `/tickets/<id>`, visible to its owner, built from the walk's "Информация в билете" fields.

---

## 8. Emails

All emails go through `lib/mail.ts` (`sendMail({ kind, to, data })`). Kinds: `welcome`, `login-code`, `password-reset`, `order-paid`, `walk-reminder`, `contact-request` (to the team), `contact-confirmation` (to the sender), `error-alert`, `alert-recipients-changed`, `alert-test`, `open-issues-digest`.

Without `POSTBOX_KEY_ID` nothing is sent (logged once as `mail not configured`). A failed send is logged as `mail send failed`; that log does not trigger an alert email (it would go through the same broken mail).

---

## 9. Background jobs

| Job | How it runs | What it does |
|---|---|---|
| Close finished events | inside the app, every 15 min (`instrumentation.ts`) | Moves ended walks/expeditions from `ACTIVE` to `PAST` |
| Walk reminders | server crontab, hourly → `/api/cron/walk-reminders` | Sends the reminder N days before a walk |
| Payment reconciliation | crontab, every 10 min → `/api/cron/reconcile-payments` | Asks Robokassa (OpStateExt, `live` only) about unpaid orders: completed → `PAID`, canceled or unknown → `FAILED` |
| Open issues digest | crontab, daily 09:00 MSK → `/api/cron/open-issues-digest` | Emails unresolved payment issues |
| Expired token cleanup | crontab, daily → `/api/cron/cleanup-expired-tokens` | Deletes old sign-in codes and tokens |
| Server checks, DB backup | crontab → `scripts/ops/*` | Disk, pm2, memory/CPU, encrypted DB dump every 3 h |

Cron routes require `Authorization: Bearer $CRON_SECRET` and are called on `127.0.0.1` (not through nginx). Each crontab line pings a BetterStack heartbeat only on success. Exact lines and setup: [`dev/infrastructure.md`](../dev/infrastructure.md).

---

## 10. Logging, alerts, monitoring

- Use `createAppLogger('<scope>')` (`lib/appLogger.ts`). Every **error**-level record is emailed to the alert recipients (`lib/alertSink.ts`, at most one email per message per 5 min) and, with `LOGTAIL_TOKEN` set, shipped to BetterStack.
- BetterStack alerts match on the log `message` text — **do not change log messages casually**; the list of alert queries is in `dev/infrastructure.md` §4, and the admin-facing descriptions are in `lib/admin/alertsContent.ts` (covered by tests).
- Never log emails, passwords, tokens or the field name `message` inside the context object.
- Browser errors on login/checkout are reported to `/api/client-errors`.

---

## 11. Environments, branches, deployment

| Environment | Branch | Server folder | pm2 app | Port |
|---|---|---|---|---|
| Local | any | — | — | 3000 |
| Staging (behind basic auth) | `staging` | `/home/deploy/staging/birdwatching_moscow` | `birdwatching` | 3000 |
| Production (birdwatching.moscow) | `main` | `/home/deploy/prod/birdwatching_moscow` | `birdwatching-prod` | 3001 |

Both environments run on one Selectel VPS, each with its own database and its own `.env.production` (not in git; copies are kept by at least two people in the password manager).

**Workflow:**
1. Create a branch from `staging` (`kebab-case`, same name as the spec folder).
2. Open a PR **into `staging`**. CI runs lint, typecheck, tests, build and `pnpm audit`, and the E2E job runs the purchase flows against an app built from the PR (§12).
3. After the merge, GitHub Actions deploys staging (`.github/workflows/deploy.yml`): `git reset --hard`, `pnpm install`, `prisma migrate deploy`, build into a side folder, swap, `pm2 restart`. A short read-only Playwright smoke then checks staging.
4. Production is updated **manually** by merging `staging` into `main`; the same workflow deploys prod.

Files read by GitHub from the default branch (`dependabot.yml`, `workflow_run` workflows) only take effect once they are on `main`.

Manual deploy, first server setup, nginx: [`DEPLOY.md`](../DEPLOY.md). Restoring the database: [`dev/runbooks/restore-db.md`](../dev/runbooks/restore-db.md).

---

## 12. Tests

**Unit and integration — Vitest + Testing Library.** Files in `__tests__/`, folders mirror the source (`__tests__/lib/…`, `__tests__/api/…`). Run `pnpm test:run`. Some tests read config and docs on purpose (workflows, `ecosystem.config.cjs`, `dependabot.yml`, the backup docs) — when you change those files, a failing test is expected; update it deliberately, in the same PR.

**E2E — Playwright**, in `e2e/`: page objects in `e2e/pages/`, fixtures in `e2e/fixtures/`, helpers in `e2e/support/`, Zod schemas for API responses in `e2e/schemas/`, tests in `e2e/tests/`. Specs: [`dev/specs/e2e-coverage/spec.md`](../dev/specs/e2e-coverage/spec.md), [`dev/specs/e2e-p1/spec.md`](../dev/specs/e2e-p1/spec.md), [`dev/specs/e2e-p2/spec.md`](../dev/specs/e2e-p2/spec.md), [`dev/specs/e2e-p3/spec.md`](../dev/specs/e2e-p3/spec.md), [`dev/specs/e2e-p3c/spec.md`](../dev/specs/e2e-p3c/spec.md). Projects:

| Project | Folder | What | Runs against |
|---|---|---|---|
| `smoke` | `e2e/tests/smoke/` | read-only: every static public page (200, its heading, no browser errors), header and footer links, the cookie banner, the login page, the guest redirect from `/profile`, the stub payment page and the ResultURL (answers 400, not 403); no login, no database | the local app, and staging after each deploy |
| `api` | `e2e/tests/api/` | checkout, orders, check-email, login-code and request APIs, with their rate limits (no browser) | the local app only |
| `purchase` | `e2e/tests/purchase/` | buying a ticket, declined payment, sold-out walk, ticket page, profile | the local app only |
| `auth` | `e2e/tests/auth/` | login and registration screens, a full code login, the admin code + password login, redirects for guests, users and hostile `returnUrl`s | the local app only |
| `auth-edge` | `e2e/tests/auth-edge/` | login edge cases: a finished registration, resending a code, expired and exhausted codes, blocked accounts, the admin password reset, the first admin password, the sign-in limit at the password step | the local app only |
| `safari-desktop` | `e2e/tests/smoke/` (`public-pages`, `site-links`, `cookie-banner`) | the read-only smoke in Desktop Safari (WebKit) | the local app only |
| `iphone` | `e2e/tests/smoke/` (`public-pages`, `cookie-banner`), `e2e/tests/mobile/` | the public pages, the cookie banner and the phone checks on an iPhone 13 (WebKit, 390 px) | the local app only |
| `iphone-purchase` | `e2e/tests/purchase/purchase.spec.ts` | buying a ticket on an iPhone 13; runs after `purchase`, never beside it | the local app only |
| `iphone-auth` | `e2e/tests/auth/` (`code-login`, `otp-input`) | the code login and the code boxes (numeric keypad, one-time-code autofill) on an iPhone 13 | the local app only |
| `admin` | `e2e/tests/admin/` | read-only pass over the main admin pages as an ADMIN | the local app only |
| `admin-edit` | `e2e/tests/admin-edit/` | the admin's work (walks and expeditions with their statuses, programme, spots and waiting list, FAQ, team, orders and payment issues, requests, blocking users, roles) and what the server refuses, checked in the admin, on the public site (a guest window) and in the database | the local app only |
| `pages` | `e2e/tests/pages/` | pages that need seeded data (walk, sold-out walk, expedition, BirdID), with no browser errors | the local app only |
| `mobile` | `e2e/tests/mobile/` | a 360 px phone (Galaxy S8): the header menu, no horizontal scroll, the checkout form and the contact modal fit the screen; nothing is submitted | the local app only |
| `forms` | `e2e/tests/forms/` | the private-request and certificate forms and the expedition waiting list: validation, a stored request that the admin then sees, server error, contact limit | the local app only |
| `a11y` | `e2e/tests/a11y/` | WCAG 2.1 AA axe scans for every public page and state, keyboard/focus checks, focus-trap tests for dialogs and the phone menu | the local app only |

Every project except `smoke` needs the data from `e2e/seed.ts` (`pnpm e2e:seed`): three users (`e2e-buyer@`, `e2e-other@`, `e2e-login@example.test`), two admins (`e2e-admin@`, and `e2e-admin-reset@example.test`, whose password must be reset; the test password is in `seedData.ts`, the seed stores only its bcrypt hash), a walk to buy (2 ticket types), a sold-out walk, a walk with one seat for the decline tests, two paid orders and an expedition; fixed ids in `e2e/fixtures/seedData.ts`. The seed refuses any database that is not on `localhost`, and deletes its own data before writing it again, including every user under `@example.test` that a test created (a finished registration, a throwaway account). `e2e/tests/auth.setup.ts` signs in two users and the admin by writing a session cookie signed with `AUTH_SECRET`, so the app and Playwright need the same value.

**No browser errors.** The page-health fixture (`health`, `e2e/support/pageHealth.ts`) answers requests to other origins locally and never sends them, but only for an exact allowlist: the Google Fonts stylesheet and the two podcast iframes. Anything else is blocked and reported. With third parties out of the way, every console error or uncaught exception counts; no message is filtered. A page that loads something new from another origin fails until it is added to the allowlist (and the CSP) on purpose. `e2e/support/publicPages.ts` lists which pages are covered, and a Vitest guard fails when a new page under `app/(site)` is in none of its lists.

**Admin editing (`admin-edit`).** It writes data, so it never touches seeded rows other projects read (a Vitest guard checks the imports). Everything it creates is named `[E2E-P3] <label> <tag>`; the `p3` fixture gives each test attempt its own tag and deletes that attempt's rows after the test, also after a failure, and the seed reset deletes every `[E2E-P3]` row. It has its own seeded rows (a sold walk, its guide, a buyer, an order with a payment issue, a SUPERADMIN, and users to block or change roles on); each spec file restores only the seeded rows it owns, in `beforeEach`, so files can run in parallel. Expeditions are inserted per test (`insertExpedition`) and removed with their days, ticket types and requests by the same tag. `guestView` carries the project's cookie choice and, with `isolateIp`, the test's own IP, so a visitor can submit a form without hitting the contact limit. Admin form page objects wait for the page to hydrate before editing. Test sessions (the saved states in `auth.setup.ts` and the ones a test needs of its own) are built by `mintSessionCookie` (`e2e/support/sessionCookie.ts`). Server actions have no API, so an "existing" walk is inserted through `pg` (`e2e/support/adminDb.ts`) and the change is made in the UI. The cover upload is tested with `/api/admin/upload` stubbed in the browser: S3 is not configured in CI.

**Accessibility scans (`a11y`).** Runs `@axe-core/playwright` with `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` tags on Desktop Chrome against every public page and state (auth steps, dialogs, the cookie banner). The admin panel is not scanned: accessibility is out of scope there (owner decision, 2026-12-24), and `__tests__/e2e/a11yScans.test.ts` fails if any a11y spec (scan, keyboard or focus) opens `/admin` or runs as admin. Before each scan the page settles: loading skeletons (`aria-busy="true"`) are gone and CSS transitions have finished. It is local-only: it depends on seeded data and runs after `setup`. Keyboard tests cover tab order in the header, focus indicators on interactive controls, focus trapping in dialogs, the phone-menu focus trap, and OTP code-box key handling. Known violations that have not yet been fixed live in `e2e/support/a11yBaseline.ts` as `A11Y_BASELINE` entries (`BaselineEntry { scan, rule, target, reason, tracking }`); `critical`-impact violations cannot be baselined. Their maximum count, `A11Y_BASELINE_CEILING`, is written in `__tests__/e2e/a11yBaseline.test.ts` (20 after the first triage, `dev/specs/e2e-p4-a11y/triage.md`), so raising it is a visible test-file change in a PR; a baseline entry that no longer matches anything fails the scan until it is removed. Targets inside an iframe are written `iframe >>> <selector>`. Keyboard tests are not marked `test.fixme`: a known keyboard bug stays a failing test until it is fixed.

**Login edge cases (`auth-edge`).** The login paths `auth` leaves out: finishing a registration, resending a code, expired and exhausted codes, blocked accounts, the admin password reset, the first admin password and the sign-in limit, all through the real UI and with no limit weakened. It changes accounts, so it runs one test at a time per file (`fullyParallel: false`), each test with its own IP. It has six seeded rows (`P4_*` in `seedData.ts`: a USER and an admin to block before the code step, an admin to block at the password step, two admins for the password reset, and an admin with no password yet); each row is used by exactly one spec file, which restores it in `beforeEach` (`restoreAccount`, `e2e/support/authDb.ts`), and a Vitest guard checks that no spec imports a row another project reads. A seeded row gets at most one code request per test, so a retry stays under the per-email limit (3 per minute). Tests that need more requests for one email (resend, five wrong codes, an expired code, the sign-in limit) use the `ownedAccounts` fixture: `email(tag)` names a fresh address for a registration the app creates, `createUser({ role, password? })` inserts an account first, and after the test, also after a failure, every account named there is deleted with its codes, challenges and reset tokens. A reset link is opened as the mail would carry it: the test plants a token (`plantResetToken` stores the app's `sha256` of a fresh raw token) and opens `${ROUTES.resetPassword}/<raw token>`; the hidden path is never typed, and the request form is reached through «Забыли пароль?».

**Safari and iPhone (`safari-desktop`, `iphone`, `iphone-purchase`, `iphone-auth`).** The same specs, selected by `testMatch` (no copies), in Playwright WebKit: Desktop Safari for the read-only smoke, and an iPhone 13 (390 px; the 360 px worst case stays Galaxy S8 in `mobile`) for the public pages, the phone checks, a purchase and the code step. `site-links` is not run on the iPhone (it asserts the desktop nav, hidden there by design). The page-health rule is the same: a console error or an off-allowlist request that only WebKit reports is a finding, never a filter. The layout check compares with the device width (`page.viewportSize()`), not `window.innerWidth`, which iOS Safari can widen to fit an overflow. `LoginPage.goto` waits for the page to hydrate: WebKit may hydrate after a fast test has typed, and hydration then clears the email. Playwright WebKit is not iOS Safari: there is no address bar, safe area, software keyboard or autofill UI, and no wheel or touch scroll in mobile WebKit, so the phone menu's scroll lock is checked by scrolling only on Galaxy S8 and by the computed style on the iPhone. A real-iPhone check of the scroll lock stays manual. Setup runs in Chromium, so both browsers are needed locally: `pnpm exec playwright install chromium webkit`.

**Cookie banner.** The choice lives in `localStorage['cookie-consent']`. The `cookieConsent` option (`'accepted'` or `'unset'`, the default) pre-accepts it; only `pages` and `mobile` do, because on a phone the banner covers the lower screen.

These techniques keep the login tests honest without a backdoor in the app:
- **Planted code.** Mail is not delivered in tests, so after the UI has asked for a code, `plantLoginCode` (`e2e/support/db.ts`) replaces the stored hash with the hash of a known code (`E2E_LOGIN_CODE`, the app's own `hashLoginCode`), and the test types it. Everything after that (CSRF token, sign-in, cookie, redirect) is production code. The helper talks to the local database only, through `pg` (Playwright cannot load the generated Prisma client).
- **Own IP per test.** The rate limits are per IP (`X-Real-IP`, which nginx always overwrites in production) and per email, in the app's memory for the whole run. In the `api`, `auth` and `forms` projects every test sends its own `X-Real-IP` (`isolateIp`, from `198.18.0.0/15`) and uses fresh emails (`uniqueEmail`), or a seeded email no other test asks a code for. Rule: one code request per email per test.
- **Three clocks.** A code's lifetime is the server's: `plantExpiredLoginCode` stores a row whose `expiresAt` has passed, so the app takes its real expiry path. The «Отправить код снова» timer on `/login` is the browser's: `page.clock.install()` before `goto`, then `page.clock.fastForward(...)`. Rate-limit windows (60 s) and the reset-token lifetime are never waited for: a test reaches a limit by counting requests on its own IP and email, and plants token times explicitly.
- **A wrong code is wrong for sure.** Plant a known code before typing one that must be wrong (the app's random code is `0000` once in 10,000 runs). A test that types several wrong codes or passwords waits for each attempt's response (`page.waitForResponse`), never for the error text, which is the same every time. Payments run in `ROBOKASSA_MODE=stub` with `ROBOKASSA_VERIFY_IP=false`; Playwright sets both, plus `APP_URL`, for the app it starts.

Local run (use a separate database, so test data never mixes with your dev data; in Git Bash the Prisma CLI needs `DATABASE_URL` in the environment):

```bash
pnpm exec playwright install --with-deps chromium        # once
docker compose up -d
docker compose exec db psql -U postgres -c "CREATE DATABASE e2e"   # once
export DATABASE_URL=postgresql://postgres:devpassword@localhost:5432/e2e
export AUTH_SECRET=any-local-secret BASE_URL=http://localhost:3100
pnpm exec prisma migrate deploy
pnpm e2e:seed                 # again before every run: the tests use up the one-seat walk and the seat count
NODE_ENV=production pnpm build
pnpm exec playwright test     # starts pnpm start on BASE_URL's port; all projects
pnpm exec playwright test --project=purchase             # one project
pnpm exec playwright show-report                         # HTML report of the last run
```

`BASE_URL` points at a free port on purpose: outside CI Playwright reuses a server already answering on that port, and a `pnpm dev` on :3000 runs on your dev database. Against staging only the smoke project runs: `BASE_URL=https://<staging> STAGING_USER=… STAGING_PASS=… pnpm exec playwright test --project=smoke`.

In CI:
- **`E2E (local app)`** in `.github/workflows/ci.yml` runs on every PR into `staging` and `main` (also Dependabot's) and by hand: a Postgres service container, migrations, the seed (twice), `pnpm build`, then the `smoke`, `api`, `purchase`, `auth`, `admin`, `forms`, `pages`, `mobile`, `admin-edit`, `a11y` and `auth-edge` projects; about 6 minutes. It uses no repository secrets (every value is a CI-only dummy). It is a **required status check** on `staging` and `main` (Settings → Rules / Branches → Require status checks). On failure the HTML report is uploaded as the run artifact `e2e-report`.
- **`E2E (WebKit)`** (`e2e-webkit` in `ci.yml`) runs beside `E2E (local app)` on the same triggers, with its own Postgres, the same CI-only env, migrations, the seed (twice), `pnpm build`, then `safari-desktop`, `iphone`, `iphone-purchase` and `iphone-auth` (which also run their `setup` and `purchase` dependencies). It installs `chromium webkit` (Chromium for `setup`) under its own cache key `playwright-chromium-webkit-<lockfile hash>`, has its own concurrency group `e2e-webkit-<ref>` so it never cancels the main job, and uploads `e2e-webkit-report` on failure. It is **not required yet**: a red WebKit job is a review signal, not a merge block. Promote it to a required check (branch protection, by the owner) after about 10 consecutive green PR runs with no retry-only passes; keep its name and add no path filters.
- **`.github/workflows/playwright.yml`** runs the `smoke` project against staging after every successful staging deploy, and by hand. Secrets: `STAGING_URL`, `STAGING_USER`, `STAGING_PASS`. It is a `workflow_run` workflow, so changes to it take effect only once they are on `main`.
- Retries: 1 in CI. A red E2E is triaged by the author of the PR.

**Load — k6**, in `perf/`: read [`perf/README.md`](../perf/README.md) before running anything (safety rules: never production, heavy runs locally only). `.github/workflows/perf.yml` runs a small version on PRs. The older `/api/auth/check-email` test is started by hand: Actions → *k6 Load Test*.

---

## 13. How we work

The process is in [`CLAUDE.md`](../CLAUDE.md). In short:
- **Spec first:** non-trivial features get `dev/specs/<feature-name>/spec.md` with checkable success criteria, approved before coding.
- **TDD:** write failing tests, commit them (`test: …`), then implement until green. Do not edit tests to make them pass.
- Every spec success criterion maps to a test (§12); run `pnpm test:run` before finishing.
- Commit messages: imperative, under 72 characters. Never commit `.env*` files.
- Feature tracking: `dev/features/current-feature.md` and `features-history.md`.

---

## 14. Other documents

| Document | Contents |
|---|---|
| [`README.md`](../README.md) | Short overview, quick start, commands, map of all documents |
| [`CLAUDE.md`](../CLAUDE.md) | Working process, code style, architecture rules, Next.js quirks (also read by AI assistants) |
| [`DEPLOY.md`](../DEPLOY.md) | Server layout, automatic and manual deploys, setting up a new server, nginx |
| [`dev/infrastructure.md`](../dev/infrastructure.md) | Services, env variables, cron jobs, monitoring, backups, prod launch checklist |
| [`dev/runbooks/restore-db.md`](../dev/runbooks/restore-db.md) | Restoring the database from a backup |
| [`dev/features/`](../dev/features/) | Current feature and history of finished features |
| [`dev/specs/`](../dev/specs/) | Feature specs |
| [`perf/README.md`](../perf/README.md) | Load tests: safety rules, how to run, reading results |
| [`design.md`](../design.md), [`figma.md`](../figma.md) | Design system rules; Figma file structure and component registry |
| `/admin/help` | Admin manual for the team, in Russian (in the app, `lib/admin/manualContent.ts`): how the site works, each admin section, working with developers, FAQ with customer questions |
| `AGENTS.md` | Generated by `next dev` for AI assistants — do not edit |
