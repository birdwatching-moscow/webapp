# Spec: browser-errors-and-payment-reconciliation (handoff items 3 (G) and 4 (H))

**Goal:** Learn about failures we cannot see today: a payment widget or login page breaking in the buyer's browser, and a ЮKassa payment that succeeded while its webhook never arrived (buyer charged, no tickets).

Two independent parts. They share no code, so they can ship as two PRs from this one spec (Part A, then Part B).

## Code facts that shape this spec (verified 2026-12-11)

- `instrumentation.ts` already exports `onRequestError`, and `lib/mail.ts` already logs `mail send failed` (items 1-2 done).
- **`getPayment` already exists** in `YooKassaClient`, `live.ts`, `stub.ts` and `yookassa/index.ts`. It is unused. **But `PaymentResult` carries no amount**, and `applyPaymentResult` needs `amountKopecks` for its mismatch check. Part B must extend the type (`amountKopecks`, parsed from `amount.value`). Do not pass `order.totalKopecks` instead; that disables the mismatch protection.
- The stub's `getPayment` always returns `pending`, so in stub mode the job is a no-op. Tests mock `@/lib/payments/yookassa`.
- **`applyPaymentResult` returns `void`.** Callers cannot tell "I settled it" from "a webhook beat me" or "amount mismatch, not paid". Part B needs a return value (see SC-B6). The webhook ignores it, so it is backward compatible.
- `applyPaymentResult` succeeded path: `SELECT ... FOR UPDATE` plus re-read, no-op if already `PAID`. It is idempotent and safe against a concurrent webhook. It honours a payment after `expiresAt`.
- **Contradiction, `handleCanceled`:** it takes no row lock and does not check for `PAID`. It would overwrite `PAID` with `FAILED` if ever called for a paid order. A payment cannot be both `succeeded` and `canceled`, so this is low risk and out of scope. Part B only applies `canceled` for orders it just read as unpaid.
- **Contradiction, oversell:** the schema comment says `paymentIssue` flags "oversell", but `applyPaymentResult` never checks capacity. The hold lasts 15 min (`PAYMENT_HOLD_MINUTES`), then the seats are released. A payment reconciled hours later is honoured even if the walk is now full. Reconciliation makes this more likely. Out of scope, see Open question B-3.
- **`EXPIRED` is never written to the DB.** Expiry is derived on read (`userPurchases.ts`). Expired-unpaid orders are still `AWAITING_PAYMENT` with `expiresAt` in the past. So the candidate query needs no `EXPIRED` status.
- An order is `PENDING` without a payment id until `markAwaitingPayment` runs. If that DB write fails after ЮKassa created the payment, the order has no `yooKassaPaymentId` and cannot be reconciled. Out of scope.
- Alert cooldown is per `scope:msg[0..60]`. A message with no id gives one email per 5 min across all orders.
- `middleware.ts` excludes `/api`. CSP is `connect-src 'self'`, so a same-origin POST needs no CSP change.
- `useAuthForm.run` swallows every exception (`catch { setError(network) }`) and reports nothing.

---

# Part A: browser error reporting (login and checkout)

## What to build (A)

1. **Reporter** `lib/api/reportClientError.ts` (client code, plain `fetch`). `reportClientError({ page, source, message?, stack?, errorRef?, detail? })` POSTs JSON to `/api/client-errors`. It uses `fetch` with `keepalive: true`, because it survives page unload, sets the same-origin JSON header and works under the current CSP. `sendBeacon` is rejected: it cannot set headers and gives no control over the response. It never throws and never awaits in the caller's path.
2. **Hook** `hooks/useClientErrorReporter.ts(page, enabled)`. While mounted and enabled it listens to `window` `error` and `unhandledrejection`. It is mounted only on the login page and in `CheckoutModal` (while `open`). Not site-wide, not in the root layout.
3. **Explicit call sites:** `CheckoutModal.triggerWidgetError` (source `checkout-widget`, with the support reference) and `useAuthForm.run`'s catch (source `login-flow`, enabled by an optional `{ page }` argument so other forms stay unchanged).
4. **Endpoint** `app/api/client-errors/route.ts` (POST, `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`). Public. Zod schema in `lib/validation/clientError.ts`. Logs through `createAppLogger('client-error')`.
5. New rate-limit scope `clientError` in `RATE_LIMITS` (5 per minute per IP).

**Level decision.**
- `error` (alert email) only for `source = checkout-widget` **and** an authenticated session. The buyer has just seen «Номер обращения» and payment is blocked.
- Everything else is `warn` (BetterStack only).
- The level is decided server-side. The client never sends it.
- Reason: the endpoint is public. If an anonymous caller could log at `error`, anyone could spam alert emails and trip the «Error spike» alert (>10 errors per 5 min). Checkout needs a login, so requiring a session costs nothing real. A cheap JWT cookie check via `auth()`.

**Messages (stable, no ids):** `checkout widget failed` (error), `client error on <page>` (warn; `<page>` is the enum value, e.g. `client error on login`).

## Success criteria (A)

**Endpoint (`__tests__/api/client-errors.test.ts`)**
- [ ] SC-A1: A valid body `{ page: 'checkout', source: 'checkout-widget', message: 'x' }` with a session logs once at `error`, scope `client-error`, msg `checkout widget failed`. Response is 204 with an empty body.
- [ ] SC-A2: The same body with no session logs at `warn` with msg `client error on checkout`, not `error`. `window-error`, `unhandled-rejection` and `login-flow` are always `warn`, even with a session.
- [ ] SC-A3: `page` is limited to `login | checkout | checkout-return` and `source` to `window-error | unhandled-rejection | checkout-widget | login-flow`. The schema is `.strict()`. Any other value or unknown key gives 204 and no log record. A `level` field in the body is ignored, not honoured.
- [ ] SC-A4: Size limits. The body is read as text and rejected with 413 (nothing logged) if it is over 4 KB, whether or not `Content-Length` is present. `message` is truncated to 300 chars, `stack` to 2000, `detail` (the widget's error code string) to 100. Truncated, not rejected.
- [ ] SC-A5: Privacy. Email-like strings become `[email]`, runs of 4 or more digits become `[n]`, UUIDs become `[id]`, and `?query` and `#hash` parts of URLs inside `message` and `stack` are stripped. Test input: `"fail for a@b.ru code 482915 at https://x.ru/p?token=SECRET#h order 3f2b8c1e-aaaa-bbbb-cccc-1234567890ab"`. None of the original fragments appear in any record.
- [ ] SC-A6: Only `errorRef` matching `^BW-[A-Z0-9]{4}$` is logged (the support reference, the last 4 hex chars of the order id). Anything else is dropped. The record never contains cookies, `Authorization`, `Referer`, the request URL or query, the IP, or the user's email or id. The only header-derived field is `userAgent` (max 200 chars).
- [ ] SC-A7: Abuse control. The 6th request within a minute from one IP gets 429 with `Retry-After`. The handler is not run and nothing is logged by this route. (The limiter itself logs its usual `rate limited` warn.)
- [ ] SC-A8: Origin check. If an `Origin` header is present and its origin differs from `env.APP_URL`, respond 204 and log nothing. A missing `Origin` is allowed.
- [ ] SC-A9: Never echoes input. Every response (204, 413, 429) has no body containing request data. A thrown logger or auth error is swallowed and still returns 204.
- [ ] SC-A10: Anonymous request (login page, no session) works: no auth required, no redirect.

**Client (`__tests__/lib/reportClientError.test.ts`, `__tests__/hooks/useClientErrorReporter.test.tsx`, `__tests__/components/CheckoutModal*.test.tsx`)**
- [ ] SC-A11: Dedupe: the same `source` plus the first 100 chars of the message is sent once per page load. At most 3 reports per page load in total, so a render loop cannot flood the endpoint.
- [ ] SC-A12: Reporting never breaks the page. `fetch` rejecting or throwing synchronously, or a 500 response, does not throw, does not log another client error, and does not retry.
- [ ] SC-A13: The widget `error_callback` path in `CheckoutModal` calls the reporter once with `source: 'checkout-widget'`, the support reference shown to the buyer, and the widget's error string as `detail`. The visible UI and «Номер обращения» are unchanged.
- [ ] SC-A14: A `window` `error` event on the login page produces one report (`page: 'login'`, `source: 'window-error'`). Listeners are removed on unmount, and nothing is sent when `enabled` is false (modal closed). The payload contains no `location.search`, `location.href`, form values or email.
- [ ] SC-A15: Static check: the reporter source contains no `location`, `document.cookie` or `localStorage` access, so `page` can only come from the caller's constant.

**Docs (`__tests__/admin/alerts-page.test.tsx`)**
- [ ] SC-A16: `EXPECTED_ALERTS` gains `'Browser errors spike'` at the end of the «События на сайте» group, and `alertsContent.ts` matches it (plain Russian, `when.length + action.length < 320`). BetterStack condition: `message LIKE 'client error on%'`, at least 10 in 10 min. The row goes into `dev/infrastructure.md` §4 (doc review).

## Edge cases (A)
- Browser blocks or fails the request (ad blocker, offline): silently lost. Acceptable.
- Cross-origin script errors arrive as `Script error.` with no stack. Logged as warn as they are. The ЮKassa widget script is cross-origin, so its raw JS errors will be vague; the `error_callback` string is the useful signal.
- User with a stale session cookie: `auth()` returns null, so the report is `warn`.
- Same buyer retrying the widget: dedupe is per page load only; the server cooldown (5 min per message) limits emails.
- `checkout-return` page is in the `page` enum for future use only; no call site is added now.

## Error cases (A)
- Invalid JSON or schema failure: 204, nothing logged (do not tell a probe what is valid).
- Over-size body: 413. Rate limit: 429. Both are ignored by the client.
- Logger, `auth()` or Origin parsing throws: swallowed, 204.

## Privacy rules (A)
Never accept or log: emails, login codes, tokens, cookies, URLs with query strings, order ids from URLs, IPs, user ids. Server-side redaction (SC-A5) is the guarantee. Client-side redaction is only an extra layer.

---

# Part B: reconciliation of stuck payments

## What to build (B)

1. **Job** `lib/jobs/reconcilePayments.ts`: `reconcilePayments(now = new Date())`, returning `{ checked, paid, canceled, pending, failed }`.
2. **Endpoint** `app/api/cron/reconcile-payments/route.ts` (GET/POST), secured exactly like `walk-reminders`: `Authorization: Bearer $CRON_SECRET`, timing-safe compare, 500 when the secret is unset, 401 with warn when wrong. Extract the shared `isAuthorized` into `lib/api/cronAuth.ts`. Existing walk-reminders tests must pass unchanged.
3. **`getPayment` result** gains `amountKopecks` in `types.ts` and `live.ts`. The stub is unchanged (it stays `pending`).
4. **`applyPaymentResult` returns an outcome:** `'paid' | 'already-paid' | 'canceled' | 'amount-mismatch' | 'no-order' | 'pending'`. No behaviour change otherwise.
5. Docs: `dev/infrastructure.md` (heartbeat row, crontab line, alert rows), `lib/admin/alertsContent.ts`, `EXPECTED_ALERTS`, and a heartbeat entry in `scripts/ops/betterstack-setup.mjs`.

**Scheduling decision: cron endpoint plus BetterStack heartbeat, not in-process `setInterval`.**

| | In-process (`register()`) | Cron endpoint + heartbeat |
|---|---|---|
| Setup | None | One crontab line and one heartbeat per env (human task) |
| "Job stopped running" is visible | No (dies silently) | Yes (heartbeat) |
| Manual trigger / test | Hard | `curl` |
| Duplicate runs | One per process (cluster would multiply) | One per cron tick, plus overlap guard |
| Fits repo precedent | `closeFinishedEvents` (low stakes) | `walk-reminders` (documented, monitored) |

Money is involved, so a silent stop is the worst failure. Choose cron plus heartbeat. Cadence is every 10 min (`*/10 * * * *`, heartbeat period 10 min, grace 10 min). The handoff said hourly, but that leaves a paying buyer without tickets for up to an hour.

**Selection (constants, no magic numbers):**
- `status IN (PENDING, AWAITING_PAYMENT)` and `yooKassaPaymentId IS NOT NULL`.
- `createdAt` between `now - 48 h` (`RECONCILE_LOOKBACK_HOURS`) and `now - 20 min` (`PAYMENT_HOLD_MINUTES + 5`), so normal in-flight webhooks are never raced.
- Newest first, `take: 50` (`RECONCILE_BATCH_SIZE`), `select` only `id`, `yooKassaPaymentId`.
- 250 ms pause between ЮKassa calls (`RECONCILE_CALL_DELAY_MS`), strictly sequential.
- A run that hits the batch limit logs warn `payment reconciliation batch full`.

**Per order:** `getPayment(paymentId)`, then:

| ЮKassa status | Action |
|---|---|
| `succeeded` | `applyPaymentResult({ paymentId, status: 'succeeded', amountKopecks: <provider amount>, orderId })`. If the outcome is `paid`, log `error`: `payment reconciled after missed webhook: order <orderId>` with `{ orderId, paymentId, amountKopecks }`. |
| `canceled` | `applyPaymentResult(... 'canceled')`, so the order becomes `FAILED` exactly as the webhook would do it. Log `warn` `payment canceled reconciled after missed webhook`. |
| `pending`, `waiting_for_capture` | Skip. No write, no log. |

The message contains the order id on purpose, like the existing `payment amount mismatch for order <id>`. A stable message would let the 5-min cooldown swallow the second stuck payment's email. The id is inside the first 60 characters, so each order gets its own email. BetterStack searches `"payment reconciled after missed webhook"`.

## Success criteria (B)

**Job (`__tests__/lib/reconcilePayments.test.ts`, Prisma and `@/lib/payments/yookassa` mocked)**
- [ ] SC-B1: The query selects only `PENDING`/`AWAITING_PAYMENT` orders with a payment id and `createdAt` inside the window. A `PAID`, `FAILED` or no-payment-id order, an order older than 48 h and an order younger than 20 min are not checked. An `AWAITING_PAYMENT` order with a past `expiresAt` is checked.
- [ ] SC-B2: ЮKassa `succeeded` for an unpaid order calls `applyPaymentResult` with the provider's `amountKopecks`, never `order.totalKopecks`. On outcome `paid` it logs `payment reconciled after missed webhook: order <id>` at `error` with `orderId`, `paymentId` and `amountKopecks`.
- [ ] SC-B3: ЮKassa `succeeded` where `applyPaymentResult` returns `already-paid` (a webhook won the race) or `amount-mismatch` logs no `reconciled` record. The mismatch is already logged by `applyPaymentResult`.
- [ ] SC-B4: ЮKassa `canceled` calls `applyPaymentResult(..., 'canceled')` and logs the `warn`. `pending` and `waiting_for_capture` call neither `applyPaymentResult` nor the logger.
- [ ] SC-B5: Error isolation. If `getPayment` or `applyPaymentResult` throws for one order, the remaining orders are still processed. The failure is logged at `error` as `payment reconciliation failed for order <id>` with `err`, and counted in `failed`. If `getPayment` fails with status 429 the run stops early and returns what it has, with `failed > 0`.
- [ ] SC-B6: `applyPaymentResult` returns the outcomes above. Existing `applyPaymentResult` and webhook tests pass unchanged. New tests cover each outcome. A second call for the same paid order returns `already-paid` and creates no tickets and no mail.
- [ ] SC-B7: Overlap guard: a second `reconcilePayments` call while one is running returns immediately (`{ skipped: true }`), with no DB or ЮKassa calls. The flag resets after success and after a thrown error (try/finally).
- [ ] SC-B8: The delay and the batch limit are honoured (fake timers: N calls give N-1 pauses, never more than 50 orders per run). The ЮKassa calls are strictly sequential.
- [ ] SC-B9: A `getPayment` result without a parseable amount for a `succeeded` payment is treated as a failure for that order (error log, `failed`). `applyPaymentResult` is not called.
- [ ] SC-B10: `live.getPayment` parses `amount.value` (`"1500.00"`) to `amountKopecks` (150000). `stub.getPayment` still returns `pending` and makes no network call. The existing "stub never touches axios" test passes unchanged.
- [ ] SC-B11: Read-only toward ЮKassa: the job only calls `getPayment`. A test asserts `createPayment` is never called.
- [ ] SC-B12: Privacy: log records contain ids, amounts and statuses only. No email, name or description appears in any record, including the one for the order-paid mail.

**Endpoint (`__tests__/api/cron-reconcile-payments.test.ts`)**
- [ ] SC-B13: No `CRON_SECRET` gives 500 and an error log. A missing or wrong bearer gives 401 and a warn log with no job run. A correct bearer runs the job and returns 200 with the counts.
- [ ] SC-B14: 500 (so the cron skips its heartbeat ping) when `failed > 0` or the job throws (error log `payment reconciliation run failed`). 200 when `checked` is 0 or the run was skipped by the overlap guard. A summary `info` log `payment reconciliation run` is written only when `checked > 0`.
- [ ] SC-B15: `lib/api/cronAuth.ts` is used by both cron routes. `__tests__/api/*walk-reminders*` pass unchanged.

**Docs (`__tests__/admin/alerts-page.test.tsx`)**
- [ ] SC-B16: `EXPECTED_ALERTS` gains `'payment-reconcile-staging / payment-reconcile-prod'` (group «Сайт и сервер», after the walk-reminders entry) and `'Payment reconciled'` (group «События на сайте», last). Each has non-empty `when` and `action` and `when.length + action.length < 320`. Proposed copy for 'Payment reconciled': when «Оплата дошла с задержкой: ЮKassa не прислала уведомление, билеты выданы вручную системой.», action «Проверьте письмо с номером заказа и сообщите разработчикам: уведомления ЮKassa не работают.» The doc rows go into `dev/infrastructure.md`: §3 heartbeat table, §4 `message LIKE 'payment reconciled after missed webhook%'` with threshold at least 1, and a new «Payment reconciliation cron» subsection under «Walk reminder cron» (doc review).

**Process**
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck` and `pnpm lint` exit 0 before each implementation commit. Failing tests are committed first as `test: ...`.

## Edge cases (B)
- Webhook and job race: `applyPaymentResult` row lock plus the `PAID` re-read makes the second one a no-op (`already-paid`). Tickets are created once.
- Buyer's hold expired, but they paid: honoured (existing behaviour). See Open question B-3 for the oversell risk.
- Pending payments that are abandoned are re-checked every run until 48 h. Cost is one ЮKassa GET per order per run, bounded by the batch limit. If it grows, back off by age (deferred).
- Stub mode and local dev: the job runs, every call returns `pending`, nothing changes.
- The server was down for a day: the first run after restart catches up within the 48 h lookback, 50 orders per run.
- Order-paid mail is sent by `applyPaymentResult` after commit, so reconciled buyers get their ticket email. A mail failure is logged by the mail logger and does not roll back the order.

## Error cases (B)
- ЮKassa 5xx, 429 or network error: that order is counted `failed`, logged at `error`, retried on the next run. The heartbeat misses a ping until the run is clean again.
- DB error in selection: the run throws, returns 500, error log.
- `CRON_SECRET` unset or wrong: see SC-B13.
- Provider says `succeeded` but the amount differs: `applyPaymentResult` records `paymentIssue` and its own error log. The order stays unpaid, so it is re-selected each run for up to 48 h. This is acceptable because it re-alerts a human-needed case; no new rule.

## Out of scope (A and B)
- Site-wide error reporting, source maps, Sentry-style tooling, reporting from admin or other pages.
- Capacity re-check when a late payment is honoured (oversell). Orders left `PENDING` with no payment id. Persisting `EXPIRED`. Refunds. `handleCanceled` locking.
- Any money movement (capture, cancel, refund) by us. The job only reads from ЮKassa.
- Prod BetterStack source, prod heartbeat creation and prod crontab line (documented only).
- User-facing UI changes (copy, buttons, «Номер обращения» text).

## Technical notes
**Files likely affected:**
- A: `lib/api/reportClientError.ts`, `hooks/useClientErrorReporter.ts`, `lib/validation/clientError.ts`, `app/api/client-errors/route.ts`, `lib/rateLimit.ts` (scope), `components/purchase/CheckoutModal.tsx`, `hooks/useAuthForm.ts`, `app/(site)/(auth)/login/page.tsx`.
- B: `lib/jobs/reconcilePayments.ts`, `app/api/cron/reconcile-payments/route.ts`, `app/api/cron/walk-reminders/route.ts` (import shared auth only), `lib/api/cronAuth.ts`, `lib/payments/applyPaymentResult.ts`, `lib/payments/yookassa/{types,live}.ts`, `lib/constants.ts`.
- Both: `lib/admin/alertsContent.ts`, `__tests__/admin/alerts-page.test.tsx`, `dev/infrastructure.md`, `scripts/ops/betterstack-setup.mjs`.

**Constraints:** the in-memory rate limiter has no Redis and resets on restart (acceptable). `lib/rateLimit.ts` logs `rate limited` for every block, which counts toward the «Rate-limit burst» alert (>50 per 10 min). The reporter file must stay free of server imports. Overlap guard uses a `globalThis` flag. Prefer the Edit tool (CRLF files). The tests in `__tests__/` mirror the CLAUDE.md "each SC maps to a test" rule.
**Dependencies:** ЮKassa `GET /payments/{id}` (read-only); existing `CRON_SECRET`.

## SC to test mapping

| SC | Test file |
|---|---|
| A1-A10 | `__tests__/api/client-errors.test.ts` |
| A11, A12, A15 | `__tests__/lib/reportClientError.test.ts` |
| A13 | `__tests__/components/CheckoutModal*.test.tsx` (extend) |
| A14 | `__tests__/hooks/useClientErrorReporter.test.tsx` |
| A16, B16 | `__tests__/admin/alerts-page.test.tsx` |
| B1-B5, B7-B9, B11-B12 | `__tests__/lib/reconcilePayments.test.ts` |
| B6 | `__tests__/lib/applyPaymentResult*.test.ts` (extend) |
| B10 | `__tests__/lib/yookassa*.test.ts` (extend) |
| B13-B15 | `__tests__/api/cron-reconcile-payments.test.ts` + existing walk-reminders tests |
| P1 | command exit codes |

## Human tasks (not code)
- BetterStack: create heartbeats `payment-reconcile-staging` (period 10 min, grace 10 min) and later `payment-reconcile-prod`. Create log alerts «Browser errors spike (staging)» and «Payment reconciled (staging)» (Explore logs, quoted search, Create alert, as in `dev/infrastructure.md` §4).
- Staging server: add the crontab line `*/10 * * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/reconcile-payments >> /home/deploy/cron-reconcile-payments.log 2>&1 && curl -fsS -m 10 <heartbeat-url> > /dev/null`. The existing `CRON_SECRET` and header file are reused. Test once with curl first (expect `200` and counts).
- Production: same, port 3001 and `.cron-walk-reminders-prod`, when production launches (keep it commented and the heartbeat paused until then).

## Decisions (Gate 1, 2026-12-11)
All recommended answers below are accepted (A-1 to A-4, B-1 to B-4). B-5: one branch `browser-errors-and-payment-reconciliation`, Part B and Part A in separate commits.

## Open questions (recommended answers)
- **A-1.** `fetch keepalive` vs `sendBeacon`? Recommend `fetch` with `keepalive: true` (see above). Note CLAUDE.md says HTTP only via Axios in `lib/api/`; Axios cannot set `keepalive`, and the login page already calls `fetch` directly. Recommend a documented exception in the reporter's header comment.
- **A-2.** Over the rate limit return 429 or 204? Recommend 429 (honest; the client ignores it). Cost: blocked reports feed the «Rate-limit burst» alert. If that bothers you, give this scope a separate limiter log. Not recommended now.
- **A-3.** Add the `useAuthForm` catch report (`login-flow`)? Recommend yes: it is the only place the login page's swallowed errors surface. Without it, window listeners catch almost nothing, because those errors are caught.
- **A-4.** Alert level `error` only for authenticated `checkout-widget`: confirm. Recommend yes (spam-proof, see above).
- **B-1.** Cadence 10 min and min age 20 min, lookback 48 h: confirm. Recommend yes. ЮKassa's documented API rate limits were not checked here; the 250 ms sequential pacing and 50-order cap are our own conservative choice, and the job stops on a 429.
- **B-2.** Error-level `reconciled` message with the order id (one email per order) vs a stable message (one email per 5 min): recommend the id version.
- **B-3.** Oversell: a payment honoured after the hold has expired can exceed `capacity`, and no code detects it. Recommend a separate small spec: after `paid`, compare tickets to capacity, set `paymentIssue` and log an error. Keep out of this spec.
- **B-4.** Should `canceled` reconciliation mark `FAILED`, or only log? Recommend mark `FAILED` (same as the webhook), so buyers' return-page polling resolves and the order leaves the candidate set.
- **B-5.** One spec, two PRs (A then B)? Recommend yes. They touch disjoint files. Part B is the higher-value one if you want to do only one first.
