# Handoff: close alert coverage gaps in login/registration and payments

Written 2026-12-11 at the end of a long session, for a fresh Claude session. Read this first, then `CLAUDE.md`.

## Goal

Login/registration and payments are the two most important features. Make sure **every failure caused by our own code (or our mail provider) in those flows reaches someone** — an alert email and/or a BetterStack log alert — instead of only the server console.

**Scope of this branch: items 1 and 2 below.** Items 3 and 4 need their own specs later (do not start them here).

## What already exists (verified, do not rebuild)

- **Logger:** `lib/logger.ts` (`createLogger`, sinks), `lib/appLogger.ts` → `createAppLogger(scope)` = default console sink + `alertSink` + `logtailSink` (BetterStack, if `LOGTAIL_TOKEN` + `LOGTAIL_INGESTING_HOST` set). Records carry `level`, `scope`, `msg`/`message`, `environment` (`APP_ENV`).
- **Alert emails:** `lib/alertSink.ts` — every `level: 'error'` record → `sendMail({ kind: 'error-alert' })`, cooldown 5 min per `scope:msg[0..60]`. Recipients from `lib/alertRecipients.ts` (in-memory cache of the `AlertRecipient` table, editable by SUPERADMIN on `/admin/alerts`; fallback `ALERT_EMAIL` → `ADMIN_EMAIL`). **The sink is synchronous and must never await the DB.**
- **Mail:** `lib/mail.ts` — `deliverMail()` returns boolean, `sendMail()` returns void; both swallow provider errors with `console.error('[mail] send failed:', err)` (NOT through the logger).
- **BetterStack:** uptime monitors, heartbeats (walk reminders, disk, pm2, DB backup) and log alerts are set up for staging. How-to: `dev/infrastructure.md` → «Monitoring and alerts (BetterStack)» and «4. Log alerts» (the working method on the free plan is **Explore logs → Log filtering → quoted search → Create alert**; «Logs to metrics» did NOT work). Admin-facing descriptions: `lib/admin/alertsContent.ts` (+ `__tests__/admin/alerts-page.test.tsx` `EXPECTED_ALERTS` must list every alert name).

## Verified gaps (2026-12-11)

### Login / registration
| Gap | Where | Today |
|---|---|---|
| A. Sign-in code check has **no try/catch** — main USER login path | `app/api/auth/verify-login-code/route.ts` | uncaught → 500, console only |
| B. Same | `app/api/auth/check-email/route.ts` (first login step), `app/api/auth/set-initial-password/route.ts` (admin first password) | console only |
| C. **Mail send failures are invisible** — if Postbox fails, login codes never arrive and nobody can sign in | `lib/mail.ts` `deliverMail` catch | `console.error` only, no logger |

Covered already: `register`, `request-login-code`, `verify-registration-code` (+ welcome email), password reset request/confirm, session guard, Auth.js internal errors via `lib/auth/authLogger.ts`.

### Payments
| Gap | Where | Today |
|---|---|---|
| D. Unexpected (non-`CheckoutError`) error while creating the order is rethrown | `app/api/checkout/route.ts` ~line 205 | uncaught → console only |
| E. Order status / return-page check has no try/catch | `app/api/orders/[id]/route.ts` | console only |
| F. Ticket ("order-paid") email failure | `lib/mail.ts` (same as C) | console only |
| G. Payment widget fails in the buyer's browser (user sees «Номер обращения») | `components/purchase/CheckoutModal.tsx` | nothing reported to us |
| H. "Stuck" payment: ЮKassa charged, webhook never arrived, buyer left | — | no alert, tickets never issued |

Covered already: ЮKassa create-payment failure, webhook validation/processing failures, non-allowlisted webhook IPs, amount mismatch, payment with no order.

## Do in this branch

### 1. Global `onRequestError` (closes A, B, D, E and future cases)
- Add `export const onRequestError` to `instrumentation.ts` (Next.js 16 supports it; signature `(error: unknown, request: { path, method, headers }, context: { routerKind, routePath, routeType, renderSource, revalidateReason })` — re-check with Context7 `/vercel/next.js` before coding).
- Log through the app logger at **error** level → alert email + BetterStack. Guard `process.env.NEXT_RUNTIME === 'nodejs'` and **import `@/lib/appLogger` dynamically** inside the handler (keeps the edge bundle / import graph clean, like `register()` does with `closeFinishedEvents`).
- **Stable message for de-duplication:** e.g. `unhandled server error in <routePath>` (routePath is the file path like `/api/auth/verify-login-code`, no ids) — so the 5-min cooldown gives one email per route, not per request. Put details in the context: `method`, `routeType`, `digest`, error `message`/stack.
- **Privacy:** never log `request.headers` (cookies, auth) or bodies. `request.path` can contain query strings with tokens/emails (e.g. reset links) — strip everything after `?` or log only `routePath`.
- Check whether Next passes framework control-flow errors (`notFound()`, `redirect()` — digests `NEXT_NOT_FOUND` / `NEXT_REDIRECT…`) to `onRequestError`; if it does, ignore them. Verify with a test.
- Errors already caught and logged by routes never reach this hook (no double alerts) — keep it that way; do not wrap routes in extra try/catch just to log.

### 2. Make mail failures visible (closes C, F)
- In `lib/mail.ts` replace `console.error('[mail] send failed:', err)` with a log record **that goes to BetterStack but NOT to `alertSink`** — an alert email about failing email would loop (`alertSink → sendMail → fail → alertSink…`) and would not arrive anyway if Postbox is down. Build a dedicated logger with `createLogger(scope, { sink })` composed of the default console sink + `createLogtailSink()` only (see `lib/appLogger.ts` for how sinks are composed). Do not import `appLogger` into `mail.ts`.
- Message: stable text, e.g. `mail send failed`, context: `kind`, provider error name/status/message. **Never log the recipient address, the login code, links or any `data` fields.**
- The `error-alert` kind itself failing must not trigger anything recursive (with the sink choice above it can't).
- Also log the "mail not configured" skip (`POSTBOX_KEY_ID` unset) once at warn, so a missing env in production is visible.
- Add a BetterStack log alert «Email sending failed (staging)»: Explore logs → `"mail send failed"` → value > 0, last 10 minutes (same steps as the other alerts in `dev/infrastructure.md` «4. Log alerts»). Add it to the table there, to `lib/admin/alertsContent.ts` (group «События на сайте»; plain Russian, e.g. «Письма с сайта не отправляются — коды входа и билеты не доходят.» / «Сообщите разработчикам срочно.») and to `EXPECTED_ALERTS` in `__tests__/admin/alerts-page.test.tsx`.

## Later (separate specs — do not start here)
- **3 (G):** report browser errors on the login and checkout pages to a small rate-limited endpoint → logger.
- **4 (H):** hourly reconciliation of stuck payments: for recent unpaid orders that have a `yooKassaPaymentId`, ask ЮKassa for the status; if succeeded → `applyPaymentResult` + error log/alert. Needs care (rate limits, idempotency, money).

## Process (CLAUDE.md — follow strictly)
- This touches >2 files → **full SDD**: BA agent writes `dev/specs/alert-coverage-gaps/spec.md` (numbered checkable SCs, edge/error cases) → **Gate 1: stop for human approval**.
- TDD: write failing tests, run them, **commit the failing tests** (`test: …`), then implement. Never edit/weaken tests to get green — raise it with the human.
- **Commit only after `pnpm test:run`, `pnpm typecheck` and `pnpm lint` (0 errors) pass** — gate the commit on the exit codes; a previous session pushed a red commit by chaining commands. Branches from `staging`, PRs into `staging` (main is updated manually). No `Co-Authored-By` lines.
- Respond to the human in English (even if they write in Russian); UI copy is Russian.

## Gotchas learned in this session
- **Line endings:** many files are CRLF on Windows. Python heredocs that write `'\n'` inside JS/TS strings turned them into real newlines twice (broke `page.tsx` and a `dev/infrastructure.md` curl line). Prefer the **Edit tool** for TS/MD edits; avoid `\n` inside heredoc-generated code.
- `scripts/ops/*` must stay LF (`.gitattributes`); Vitest fails to load a `#!` script with CRLF.
- Tests that depend on React effects + fake timers can be flaky under full-suite load — start timers synchronously in event handlers rather than in `useEffect`.
- The local DB may lag behind migrations (they only run automatically on deploy). Check with `DATABASE_URL=<from .env.local> pnpm exec prisma migrate status` (the Prisma config reads `.env.production`, which doesn't exist locally).
- Build in CI has no DB: run `DATABASE_URL=postgresql://postgres:postgres@localhost:59999/ci NODE_ENV=production pnpm build` to reproduce.

## Open manual tasks (not code; remind the human if relevant)
- Merge PR #152 (BetterStack log-alert docs) if still open.
- After PR #153 is deployed to staging: as SUPERADMIN, add the alert recipients on `/admin/alerts`.
- BetterStack: delete the stale `value > -2` alert and its chart on the `bm-staging alerts` dashboard.
- When production launches: create a `bm-production` source (token + ingesting host + `APP_ENV=production` in prod `.env.production`), recreate the log alerts on it, unpause `prod-site`, `prod-walks`, `walk-reminders-prod`, `db-backup-prod`, uncomment the prod crontab lines.
