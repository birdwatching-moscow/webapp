# Spec: robokassa-payment

**Goal:** Replace YooKassa with Robokassa (iframe payment, signed ResultURL callback, OpStateExt reconciliation) in one feature, leaving no YooKassa code, env var, test or stub page behind.

> Sources: docs.robokassa.ru (facts given by the owner; the npm SDK was not readable, so signing is implemented with `node:crypto`, no new dependency). Everything that needs a real cabinet is under "Manual verification (after account exists)" and is NOT a success criterion. Until the account exists, all automated tests and E2E run in `stub` mode.

## Decisions (owner, not reopened)

Iframe (`Robokassa.StartPayment`), not a redirect. Refunds via API out of scope; Password3 is not stored. Receipt: `tax` on every item, no `sno`, `payment_method: "full_payment"`, `payment_object: "service"`. YooKassa removed at once: no compatibility layer, no read-only reconciliation. Production has not launched; staging holds test data only.

## Decisions (BA, to confirm at Gate 1)

1. **Tax is an env var, default `none`** (`ROBOKASSA_RECEIPT_TAX`), not a constant: the merchant's tax setup is still undecided (`dev/infrastructure.md` calls the receipt setup unsettled), and an env change needs no deploy of code. Validated against a fixed list at startup, so a typo cannot reach a receipt.
2. **`ExpirationDate` is sent in Moscow time** (`toMoscowDatetimeLocal(order.expiresAt)` from `lib/moscowTime.ts`, which already returns `YYYY-MM-DDThh:mm`). The docs name no zone. If Robokassa reads it as UTC, a Moscow value is 3 h too late (harmless, the order hold and `applyPaymentResult` still guard); a UTC value read as Moscow would be 3 h too early and reject real payments. Whether the iframe honours the field at all is a manual check.
3. **ResultURL accepts POST (form-urlencoded) and GET** with identical processing (GET reads the query string). The cabinet is set to POST (keeps params out of nginx access logs); GET support removes any dependence on that setting. Signature checking makes both equally safe.
4. **Provider order id is `Order.paymentInvId`** (auto-increment `BigInt`, unique), assigned when the order row is created. Because it exists before any payment, the old "webhook before `paymentId` is stored" race and the `metadata.orderId` fallback in `applyPaymentResult` disappear; `Shp_orderId` becomes a consistency check only.
5. **No `checking` state in the modal.** The iframe emits no documented events, so polling starts as soon as the iframe opens, not after a "success" callback. The old `modal_close` "cancelled" state is removed (a closed iframe cannot be detected); the awaiting view always offers a "reopen payment window" button instead.
6. **SuccessURL / FailURL: reuse `/checkout/return`.** Cabinet value for both: `{APP_URL}/checkout/return`. Robokassa echoes `Shp_orderId` in the query, so the page reads `orderId` or, if absent, `Shp_orderId`. The page never settles anything and never verifies the redirect signature; it only polls. Known limitation: after FailURL the order stays `AWAITING_PAYMENT` (Robokassa sends no cancel notification), so the page shows "processing" until the hold expires or reconciliation fails the order.
7. **OpKey is written by reconciliation** whenever OpStateExt returns one (`Order.robokassaOpKey`). Orders paid by the ResultURL callback have it NULL until then; the future refund feature must fall back to an on-demand OpStateExt call when it is NULL (the callback path stays free of outbound HTTP). See Open questions.
8. **Hash algorithms supported:** `md5` (default, the cabinet default), `sha1`, `sha256`, `sha384`, `sha512`. `ripemd160` is excluded (not guaranteed under OpenSSL 3). Production should use `sha256` in the cabinet and env.

## What to build

### 1. Modes and env (`lib/env.ts`)

`ROBOKASSA_MODE = stub | test | live` (default `stub`).

| Variable | Default | Notes |
|---|---|---|
| `ROBOKASSA_MODE` | `stub` | `stub`: no network, fixed stub credentials in code. `test`: `IsTest=1`, test passwords. `live`: real. |
| `ROBOKASSA_MERCHANT_LOGIN` | - | required in test/live |
| `ROBOKASSA_PASSWORD1` | - | required in test/live (in `test` mode it holds the TEST password 1) |
| `ROBOKASSA_PASSWORD2` | - | required in test/live (in `test` mode the TEST password 2) |
| `ROBOKASSA_HASH_ALGORITHM` | `md5` | must equal the cabinet setting |
| `ROBOKASSA_VERIFY_IP` | `true` | `false` skips the ResultURL IP check (local dev, CI, staging stub) |
| `ROBOKASSA_RECEIPT_ENABLED` | `true` | |
| `ROBOKASSA_RECEIPT_TAX` | `none` | one of `none, vat0, vat10, vat110, vat20, vat120` [verify list against cabinet docs] |

Removed: every `YOOKASSA_*` variable. `APP_URL` stays (stub URLs, cabinet URLs). Validation at module load (as today): in test/live, empty/missing login, password1 or password2 throws and names the variable; with receipts enabled, a tax value outside the list throws (so `ROBOKASSA_RECEIPT_TAX=""` throws). Password3 is not read anywhere. The OpStateExt URL, iframe script URL, IP ranges and the description/receipt-name limits are constants in `lib/constants.ts` / `lib/payments/robokassa/*`, not env.

`.env.example`: replace the YooKassa block with the table above (stub defaults, comments saying test mode needs the cabinet's TEST passwords and live needs the real ones; `ROBOKASSA_VERIFY_IP="false"` hint for local use). CI (`.github/workflows/ci.yml`, both jobs), `.github/workflows/perf.yml`, `playwright.config.ts`: `ROBOKASSA_MODE: stub`, `ROBOKASSA_VERIFY_IP: 'false'`. Staging server `.env.production` (manual, at deploy): remove `YOOKASSA_*`, set `ROBOKASSA_MODE=stub` and `ROBOKASSA_VERIFY_IP=false` (without the second, the stub callback is rejected with 403 and the smoke test fails).

### 2. Data model and migration

`Order`:
- remove `yooKassaPaymentId`
- add `paymentInvId BigInt @unique @default(autoincrement())` (non-null; PostgreSQL `BIGSERIAL`)
- add `robokassaOpKey String? @db.VarChar(100)`

Two migrations, one per PR (see PR breakdown): PR1 additive (add both columns), PR2 `DROP COLUMN "yooKassaPaymentId"` (drops its unique index). **Existing rows:** `ADD COLUMN ... BIGSERIAL` fills every existing staging order with a distinct sequence value, so no backfill SQL is needed. Old `stub_*` payment ids are discarded (data loss accepted: test data). Order statuses, tickets and paid orders are untouched; old `AWAITING_PAYMENT` staging orders can no longer be paid (the stub page is gone) and expire like any other hold; none needs updating because holds only count while `expiresAt > now`. Production: no data, the migration applies as on an empty table. Verify Prisma accepts `autoincrement()` on a non-id `@unique` BigInt column (supported on PostgreSQL); if `prisma migrate dev` refuses, create the sequence in hand-written SQL and keep the Prisma default `dbgenerated`. `InvId` must be 1..9223372036854775807, so the sequence starts at 1 (`BIGSERIAL` default). `bigint` never reaches `JSON.stringify` (log contexts and API bodies carry `invId` as a string).

### 3. Provider module `lib/payments/robokassa/`

- `signature.ts`: `hash(value)` using `env.ROBOKASSA_HASH_ALGORITHM`; `signStartPayment({login, outSum, invId, receipt?, password1, shp})` = `login:outSum:invId[:receipt]:password1[:Shp_k=v ...]` with Shp pairs sorted by key; `verifyResultSignature(params, password2)` = `OutSum:InvId:password2[:Shp_k=v ...sorted]` over ALL received `Shp_*` params, `OutSum` hashed exactly as received, case-insensitive hex compare via `timingSafeEqual` on equal-length buffers (different length returns false, never throws); `signOpState(login, invId, password2)` = `login:invId:password2`; `signResultParams(...)` used only by the stub and tests to build a valid callback.
- `startPayment.ts`: `buildStartPayment({ order, lineItems, buyerEmail })` returns the exact object passed to `Robokassa.StartPayment`:
  `MerchantLogin, OutSum (kopecksToString, 2 decimals), InvId (string), Description, Culture:'ru', Encoding:'utf-8', IsTest:'1' (test mode only), Receipt (when enabled), Email (buyer account email), ExpirationDate, Shp_orderId (= order.id), SignatureValue`. No `sno`. `Receipt` here and in the signature base is the same string.
- Description: `Заказ <first 8 of order id> <unique walk titles joined by ", ">`, every character outside letters, digits, space, `.`, `,`, `-` replaced by a space, whitespace collapsed, truncated to `ROBOKASSA_DESCRIPTION_MAX_LENGTH = 100` (replaces `YOOKASSA_DESCRIPTION_MAX_LENGTH`).
- Receipt (`lib/payments/receipt.ts` rewritten): `encodeURIComponent(JSON.stringify({ items }))`, compact JSON, items `{ name, quantity, sum, payment_method: 'full_payment', payment_object: 'service', tax }`; `name` truncated to `ROBOKASSA_RECEIPT_NAME_MAX_LENGTH = 128`; `sum` is the LINE total in rubles as a JSON number built from integer kopecks (no float division: `Number(kopecksToString(q * unit))`); the builder still throws when Σ line kopecks ≠ `order.totalKopecks`. `tax` comes from `env.ROBOKASSA_RECEIPT_TAX`.
- `money.ts`: new `parseOutSum(value: string): number | undefined`: accepts `^\d+(\.\d{1,6})?$`, returns integer kopecks; `undefined` if the string is not that shape or any digit beyond the 2nd decimal is non-zero. `rublesStringToKopecks` (YooKassa, max 2 decimals) is deleted with its tests. A `formatOutSum6(kopecks)` helper (`"100.000000"`) is used by the stub to imitate live callbacks.
- `allowlist.ts`: `ROBOKASSA_IP_ALLOWLIST = ['185.59.216.65/32', '185.59.217.65/32']`, `isRobokassaIp(ip)` on `lib/ipRanges` (source URL and "checked <date>" comment). Client IP from `lib/clientIp.ts` (X-Real-IP, else the LAST X-Forwarded-For entry), as today.
- `opState.ts`: Axios instance, `GET https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt?MerchantLogin&InvoiceID&Signature`, timeout 10 s, `validateStatus: () => true`, HTTP 429/5xx throw with `status`. XML read with a small section-aware extractor (no XML dependency; `<Code>` occurs in Result, State and PaymentMethod): returns `{ resultCode, stateCode?, outSum?, opKey? }`. State mapping (assumption, see Manual verification): `100` = succeeded; `10` = canceled; `5`, `50`, `80` and any unknown code = pending (unknown also logs warn `robokassa unknown operation state`); `Result.Code` 3 (invoice not found) = not-found; any other non-zero result code throws.
- `stub.ts`: fixed constants for stub login/passwords (not secret, not env) and `buildStubCallback({ invId, orderId, amountKopecks })` returning a correctly signed callback body (OutSum in the 6-decimal live format).

### 4. `POST /api/checkout`

Unchanged: auth, rate limit, walk lock, capacity, hold (`PAYMENT_HOLD_MINUTES = 15`), attribution. Changed: after the `PENDING` order row exists (its `paymentInvId` is assigned by the DB), build the params locally (NO outbound HTTP in any mode), `markAwaitingPayment(orderId)` (no payment id), and respond:

```ts
{ orderId: string, payment: { mode: 'stub' | 'test' | 'live', params: StartPaymentParams, stubUrl?: string } }
```
`stubUrl` (stub mode only) = `/dev/robokassa/<InvId>?orderId=<uuid>&amount=<kopecksToString>`. `confirmationToken` / `confirmationUrl` are gone from the route, `types/checkout.ts`, `WalkCheckoutForm`, `e2e/schemas/api.schemas.ts`. If building throws (receipt sum mismatch, bad config): `releaseHold`, error log `Robokassa create payment failed`, `502 { code: 'PAYMENT_PROVIDER_UNAVAILABLE' }` (code kept so the client is unchanged). Two-step `PENDING` -> `AWAITING_PAYMENT` is kept to leave `HOLDING_ORDER_STATUSES`, reconciliation filters and their tests untouched (merging the steps is a later cleanup).

### 5. ResultURL: `GET|POST /api/payments/robokassa/result`

`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, public, no auth. Params: from the form body (POST) or query string (GET): `OutSum, InvId, SignatureValue, Shp_*` (others ignored). Success reply is `text/plain` `OK<InvId>` (InvId as received); everything else is a non-`OK` body. Check order: IP -> params -> signature -> `applyPaymentResult`.

| Situation | HTTP / body | Log | Order effect |
|---|---|---|---|
| IP not allowlisted (`VERIFY_IP` true), or no client IP | 403 `forbidden` | warn `robokassa result from non-allowlisted IP` `{ ip }` | none |
| None of `OutSum`, `InvId`, `SignatureValue` present (probe, scanner, smoke test) | 400 `bad request` | warn `robokassa result without payment params` | none |
| Some present but unparseable body, or a required one missing, or `InvId` not an integer in 1..2^63-1 | 400 `bad request` | error `robokassa result failed validation` `{ issues }` | none |
| Signature mismatch (also: signed with Password1, wrong algorithm) | 400 `bad sign` | error `robokassa result signature mismatch` `{ invId }` | none |
| `InvId` matches no order | 200 `OK<InvId>` | error `payment <InvId> succeeded but matches no order - manual review needed` (existing text) | none |
| `Shp_orderId` missing or differs from the order of `InvId` | 400 `bad order` | error `robokassa result order mismatch: invoice <InvId>` | none |
| `OutSum` not parseable (`parseOutSum` undefined) | 200 `OK<InvId>` | error `robokassa result has invalid amount: invoice <InvId>` | none (human decides; no retry storm) |
| `OutSum` (kopecks) != `order.totalKopecks` | 200 `OK<InvId>` | existing error `payment amount mismatch for order <id> - manual review needed` | not paid, `paymentIssue` set |
| Valid, order not yet paid (any of PENDING / AWAITING_PAYMENT / FAILED / EXPIRED) | 200 `OK<InvId>` | none | `PAID`, tickets, mail (existing `applyPaymentResult`) |
| Valid, order already `PAID` (redelivery) | 200 `OK<InvId>` | none (no error) | none |
| Any thrown error (DB down, mail layer excluded as today) | 500 `error` | error `robokassa result processing failed for invoice <InvId>` | none; Robokassa retries |

Log scope `robokassa:result`. Log contexts never contain a password, `SignatureValue`, or a raw `bigint`.

### 6. `applyPaymentResult`

Input becomes `{ invId: bigint, status, amountKopecks, orderId?, opKey? }`; `paymentId` is removed; `ProviderPaymentStatus` moves to `lib/payments/types.ts`. Order lookup: `findUnique({ where: { paymentInvId } })` only (the by-`orderId` fallback is deleted). If `input.orderId` is given and differs from the found order's id: outcome `'order-mismatch'` (new member of `ApplyPaymentOutcome`), nothing written. `opKey` is saved in the same update that sets `PAID`. Log context key `paymentId` -> `invId` (string). The rest of the state machine (lock, amount check, tickets, oversell, mail, late payments honoured) is unchanged.

### 7. Reconciliation (`lib/jobs/reconcilePayments.ts`)

- `ROBOKASSA_MODE !== 'live'` -> returns `{ skipped: true }` before any query (OpStateExt does not work for test payments; stub has no provider). The cron route already answers 200 for `skipped`.
- Candidates: same window and limits as today, minus the `yooKassaPaymentId` filter; still excludes orders with `paymentIssue`. Calls are sequential, paced by `RECONCILE_CALL_DELAY_MS`; HTTP 429 ends the run; any other failure counts `failed`, logs `payment reconciliation failed for order <id>`, and the route answers non-2xx as today.
- Per order, OpStateExt result: **succeeded** (needs `OutSum`, else throws) -> `applyPaymentResult({ status:'succeeded', amountKopecks: parseOutSum(OutSum), opKey })`; on `'paid'`: `paid++` and error log `payment reconciled after missed webhook: order <id>` (context `orderId, invId, amountKopecks`); **canceled** or **not-found** -> `applyPaymentResult({ status:'canceled' })` (`FAILED`), `canceled++`, warn `payment canceled reconciled after missed webhook`; **pending** -> `pending++`. Other existing message strings stay.

### 8. Client

- `types/checkout.ts`: `CheckoutPayment = { mode; params: StartPaymentParams; stubUrl?: string }`. `WalkCheckoutForm.handleProceed` returns `{ orderId, payment } | null`; the `window.location.href = confirmationUrl` branch is deleted.
- `components/purchase/RobokassaWidget.tsx` (replaces `YookassaWidget.tsx`): props `{ payment, onFail }`. Test/live: load `https://auth.robokassa.ru/Merchant/bundle/robokassa_iframe.js` once per page (reuse an existing `<script>` or loaded `window.Robokassa`; a script element that errored is removed so a retry can add it again), then call `Robokassa.StartPayment(payment.params)` exactly once per mount. `script.onerror` or a missing `window.Robokassa` after load -> `onFail('script_load_error')`. Stub: no script; renders `<iframe src={payment.stubUrl} title=...>` (same origin, covered by `frame-src 'self'`). Exposes a "reopen payment window" action that calls `StartPayment` again with the same params (same unpaid InvId). Styles in a CSS Module, mobile-first.
- `hooks/useOrderStatus.ts`: new options `{ maxPollMs?: number }`; result gains `timedOut: boolean` and `retry(): void`. No option = today's behaviour (the return page keeps working). Interval stays `ORDER_STATUS_POLL_INTERVAL_MS`.
- `CheckoutModal` (state replaces `confirmationToken`/`paymentCheck`/`isCanceled`; the inline polling loop with `MAX_POLL_ATTEMPTS` is deleted; `onProceed` returns `{ orderId, payment }`):

| State | When | View |
|---|---|---|
| ready | logged in, no payment yet | "Оплатить" button (unchanged) |
| awaiting | payment present, status not terminal, countdown running | countdown (from `PAYMENT_HOLD_MINUTES`, not a duplicated `15 * 60`), widget, "Открыть окно оплаты" button, polling runs from this moment |
| widget error | `onFail` fired | first time: "Не удалось загрузить оплату" with retry (remounts widget, same order); second time: support card with «Номер обращения», `reportClientError({ source: 'checkout-widget' })` (existing) |
| paid | poll says `PAID` | existing success view; wins over every other state, including after the countdown hit 0 |
| failed | poll says `FAILED` | existing "Оплата не прошла" view with retry (creates a NEW order) |
| expired | poll says `EXPIRED`, or countdown hit 0 | existing "Время оплаты истекло"; polling continues during the grace period below, and `PAID` still overrides |
| stopped | `timedOut` | existing "Не удалось проверить оплату": "Проверить ещё раз" calls `retry()`, mailto support with the reference |

`maxPollMs = (PAYMENT_HOLD_MINUTES * 60 + PAYMENT_POLL_GRACE_SECONDS) * 1000` with new constant `PAYMENT_POLL_GRACE_SECONDS = 120`. Closing the modal stops polling and resets state (as today). The `Close` button and Escape are always enabled (no `checking` state). A buyer who retries after closing the iframe gets a new order while the old one keeps its seats until `expiresAt` (as today); both being paid is possible and is not handled here.
- `/checkout/return` page: `orderId` falls back to `Shp_orderId`; no other change.

### 9. CSP (`middleware.ts`)

`frame-src` gains `https://auth.robokassa.ru` (existing hosts kept). `script-src` is unchanged: the script is added from our own nonce'd client script via `document.createElement`, which `'strict-dynamic'` trusts, and no host is added. If the manual check shows violations, add only the reported directive/host (candidates: `connect-src`, `img-src`, `style-src`, `form-action`) and record it in `dev/infrastructure.md`. The CSP is not loosened pre-emptively.

### 10. Stub mode and dev pages

- `app/(site)/dev/robokassa/[invId]/page.tsx` + `components/checkout/DevRobokassaStub.tsx` replace the YooKassa pair; `notFound()` unless `env.ROBOKASSA_MODE === 'stub'`. Reads `orderId` and `amount` from the query (as today), shows «Оплатить» / «Отменить».
- «Оплатить» -> `POST /api/dev/robokassa/pay` -> builds a signed callback with `buildStubCallback` (OutSum in 6-decimal live format) and invokes the real result route handler in-process with a `Request` (no outbound fetch: staging nginx has basic auth). «Отменить» -> `POST /api/dev/robokassa/cancel` -> `applyPaymentResult({ status: 'canceled' })`, i.e. it simulates the reconciliation outcome, because Robokassa sends no cancel notification. Both routes return 404 unless mode is `stub`, and need `ROBOKASSA_VERIFY_IP=false` for the pay path (same as today).
- The stub widget iframe in the modal shows this page; the modal's polling then sees `PAID` / `FAILED` through the real order API.

### 11. Logs, alerts, admin, copy

- Scope `yookassa:webhook` -> `robokassa:result`; messages as in the table above; `ЮKassa create payment failed` -> `Robokassa create payment failed`; context `paymentId` -> `invId` (reconciliation, apply). **BetterStack queries are configured by hand and must be updated by a human at deploy**: the rows in `dev/infrastructure.md` "ЮKassa webhook broken" (new: `message IN ('robokassa result failed validation', 'robokassa result signature mismatch') OR message LIKE 'robokassa result processing failed%' OR message LIKE 'robokassa result order mismatch%' OR message LIKE 'robokassa result has invalid amount%'`), "ЮKassa IP allowlist stale / probing" (new: `message = 'robokassa result from non-allowlisted IP'`), and any saved query on the old messages (`webhook ...`, `ЮKassa create payment failed`). Queries on unchanged messages (`payment amount mismatch%`, `payment % succeeded but matches no order%`, `payment reconciled after missed webhook%`, `walk oversold%`) stay.
- `lib/admin/alertsContent.ts`: rename "ЮKassa IP not allowlisted" / "ЮKassa create payment failed", rewrite every `ЮKassa` mention (Robokassa), add the new signature/order/amount alerts under the broken-callback entry; `lib/admin/manualContent.ts` (lines on reconciliation, card payment, refunds "в личном кабинете Robokassa", staging stub description, glossary); `lib/admin/analytics/explanations.ts`; `app/admin/orders/[id]/ResolveIssueForm.tsx`, `_actions.ts` comment.
- Admin order page (`app/admin/orders/[id]/page.tsx`): the field «Платёж ЮKassa» becomes «Счёт Robokassa» showing `paymentInvId` (always set) and a second field «Операция Robokassa (OpKey)» showing `robokassaOpKey` or `NO_VALUE`; the `select` swaps `yooKassaPaymentId` for those two fields. No a11y work in /admin (project rule).
- `lib/attribution/constants.ts` `PAYMENT_PROVIDER_HOSTS` -> `['robokassa.ru']` (subdomains already match via `isHostOrSubdomain`).
- Labels: `lib/checkout-labels.ts` `devStub` texts name Robokassa and `ROBOKASSA_MODE=stub`.

### 12. Docs (en and ru identical)

`docs/developer-guide.en.md` and `.ru.md` (intro line 14, stack table line 32, local-dev line 64, §7 purchase flow, modes paragraph line 172, cron table line 192, E2E note line 274; both files must keep the same structure), `dev/infrastructure.md` (service section "YooKassa" -> "Robokassa": modes, env, cabinet settings, IP ranges, how the callback is verified, receipt/tax note replacing the YooKassa receipt warning; reconciliation section lines ~250-256; alert table lines ~481-491 incl. context `invId`; `APP_URL` bullet line ~523; secrets-copies sentence ~525), `DEPLOY.md` (line 176 nginx `X-Real-IP` sentence + a short cabinet-settings checklist), `README.md` (line 5 stack), `CLAUDE.md` "Payments" section (Robokassa iframe, ResultURL verified with Password2, no redirect), `figma.md` line 119, `dev/runbooks/restore-db.md` line 52 (reference list is the Robokassa cabinet's operations), `perf/README.md`.

**Cabinet settings to document** (set by a human after the account exists): ResultURL `{APP_URL}/api/payments/robokassa/result` (POST), SuccessURL and FailURL `{APP_URL}/checkout/return`, hash algorithm = `ROBOKASSA_HASH_ALGORITHM`, test passwords for `test`, real passwords for `live`.

### 13. Other code and test infra

`perf/scripts/lib/guards.ts` + `perf/scripts/seed.ts`: `assertSafePayments` allows `stub` and `test`, rejects `live` and unknown modes; `assertTestYooKassaKey` and the key plumbing are deleted (checkout makes no provider call any more). E2E: `StubPaymentPage` drives the iframe (`frameLocator`), `stubPayment.ts` (`StubPayment = { invId, orderId, amount }`; `parseStubPaymentUrl` reads `/dev/robokassa/<invId>`; `cancelStubPayment` calls the dev cancel route), `api.schemas.ts` (`CheckoutSuccessResponseSchema`), `seed.ts` (drop `yooKassaPaymentId`), `publicPages.ts`, `payments-stub.spec.ts`, `purchase`/`decline`/`api checkout` specs, a11y dialog specs that open the checkout modal (re-check selectors only; `/admin` a11y stays out).

## Files to touch (non-history)

**Delete:** `lib/payments/yookassa/{index,live,stub,types,allowlist}.ts`; `app/api/payments/yookassa/webhook/route.ts`; `app/(site)/dev/yookassa/[paymentId]/page.tsx`; `components/checkout/DevYooKassaStub.tsx` (+ `.module.css`); `components/purchase/YookassaWidget.tsx`; `__tests__/api/yookassa-webhook{,-alerts,-verification}.test.ts`; `__tests__/lib/yookassa-allowlist.test.ts`; `__tests__/payments/yookassa-getPayment{,-orderId}.test.ts`.

**New:** `lib/payments/robokassa/{signature,startPayment,allowlist,opState,stub}.ts`; `lib/payments/types.ts`; `app/api/payments/robokassa/result/route.ts`; `app/api/dev/robokassa/{pay,cancel}/route.ts`; `app/(site)/dev/robokassa/[invId]/page.tsx`; `components/checkout/DevRobokassaStub.tsx` (+ css); `components/purchase/RobokassaWidget.tsx` (+ css); two migrations; new tests (Test plan).

**Edit (code):** `prisma/schema.prisma`; `lib/env.ts`; `lib/constants.ts`; `lib/payments/{applyPaymentResult,money,receipt}.ts`; `lib/validation/payment.ts` (`yookassaNotificationSchema` -> `robokassaResultSchema`); `lib/jobs/reconcilePayments.ts`; `app/api/checkout/route.ts`; `types/checkout.ts`; `hooks/useOrderStatus.ts`; `components/purchase/CheckoutModal.tsx`; `app/(site)/walks/[slug]/WalkCheckoutForm.tsx`; `app/(site)/checkout/return/page.tsx`; `middleware.ts`; `utils/routes.ts` (`payments.yookassaWebhook` -> `payments.robokassaResult`); `lib/checkout-labels.ts`; `lib/attribution/constants.ts`; `app/admin/orders/[id]/{page.tsx,ResolveIssueForm.tsx}`, `app/admin/orders/_actions.ts`; `lib/admin/{alertsContent,manualContent}.ts`, `lib/admin/analytics/explanations.ts`; comment-only: `lib/logger.ts`, `lib/mail.ts`, `lib/orderStatus.ts`; `perf/scripts/{seed.ts,lib/guards.ts}`; `playwright.config.ts`; `.env.example`; `.github/workflows/{ci,perf}.yml`.

**Edit (e2e):** `e2e/{seed.ts,fixtures/index.ts,pages/StubPaymentPage.ts,pages/CheckoutModal.ts,schemas/api.schemas.ts,support/stubPayment.ts,support/publicPages.ts}`, `e2e/tests/{smoke/payments-stub,purchase/purchase,purchase/decline,api/checkout}.spec.ts`, `e2e/tests/a11y/{scan-dialogs-forms,keyboard-dialogs}.spec.ts` (only if they depend on the redirect).

**Edit (tests):** `__tests__/lib/{env,reconcilePayments}.test.ts`; `__tests__/payments/{applyPaymentResult*,receipt,money}.test.ts` (5 apply files); `__tests__/api/{checkout,checkout-attribution,checkout-pending-holds,rate-limit-scopes}.test.ts`; `__tests__/admin/{alerts-page,order-detail-page,order-detail-source,resolve-issue-form,resolve-payment-issue-action,user-purchases-page}.test.ts(x)`; `__tests__/app/{robots,walk-checkout-form-errors}.test.ts(x)`; `__tests__/attribution/capture.test.ts`; `__tests__/ci-workflows.test.ts`; `__tests__/components/purchase/CheckoutModal-error-report.test.tsx`; `__tests__/e2e/{postCheckout,smoke-isolation}.test.ts`; `__tests__/perf/{db-guards,perf-workflow,seed}.test.ts`; `__tests__/middleware.test.ts`; `__tests__/admin/manual-site-guide.test.ts` (copy check only).

**Edit (docs):** see section 12. **Untouched as history:** `dev/specs/**` (old specs), `dev/features/features-history.md`, `prisma/migrations/20260526151214_init/**`.

## Success criteria

Each maps to at least one test (Test plan). "Stub" = `ROBOKASSA_MODE=stub`.

**Config and crypto**
- [ ] SC1: `env` defaults: mode `stub`, hash `md5`, verify-IP true, receipts true, tax `none`; stub mode needs no credentials.
- [ ] SC2: mode `test` or `live` with missing/empty login, password1 or password2 throws naming that variable; with all three it loads. Mode `sandbox`/`yookassa`, hash `ripemd160`, tax `vat99` or `""` throw. `lib/env.ts` contains no `YOOKASSA`.
- [ ] SC3: `signStartPayment` returns the documented digest for fixed fixtures (precomputed hex constants, not recomputed in the test) for `md5` and `sha256`: without Receipt, with Receipt, and with `Shp_orderId`; the Receipt segment sits between InvId and the password.
- [ ] SC4: `verifyResultSignature` accepts a correct signature in lower and upper case; rejects a wrong one, one made with Password1, one with a different `OutSum` string (`100.00` signed, `100.000000` received), a missing `Shp_*` in the base, and a different-length string, without throwing.
- [ ] SC5: `parseOutSum`: `"100.000000"`->10000, `"100.00"`->10000, `"99.9"`->9990, `"0.01"`->1, `"1500"`->150000; `undefined` for `""`, `"abc"`, `"-1"`, `"1,5"`, `"10.005000"`, `"1e3"`, 7 decimals.
- [ ] SC6: receipt builder: items carry `name` (<=128), `quantity`, `sum` = line total (e.g. 2 x 750,00 -> `1500`, 1 kopeck -> `0.01`), `payment_method:'full_payment'`, `payment_object:'service'`, `tax` from env; no `sno`; throws when Σ != total; output is URL-encoded compact JSON.
- [ ] SC7: description: special characters (`« » " & < > #`) become spaces, result <=100 chars, never empty for a normal order.
- [ ] SC8: `ExpirationDate` equals `order.expiresAt` in Moscow time, format `YYYY-MM-DDThh:mm` (fixed instant at a UTC day boundary gives the +3 h value).
- [ ] SC9: `buildStartPayment`: `IsTest` present only in test mode; `Receipt` absent when receipts disabled (and then not in the signature); `Shp_orderId === order.id`; `InvId` is the string of `paymentInvId`; `SignatureValue` verifies with the configured password1.
- [ ] SC10: `isRobokassaIp` true for `185.59.216.65` and `185.59.217.65`; false for neighbours (`185.59.216.64`, `185.59.216.66`), YooKassa ranges, `''`, `unknown`, garbage; IPv4-mapped IPv6 of an allowed address true.

**Checkout API**
- [ ] SC11: `POST /api/checkout` returns `200 { orderId, payment: { mode, params, stubUrl? } }`; no `confirmationToken`/`confirmationUrl`; `stubUrl` only in stub; the order is `AWAITING_PAYMENT` with non-null `paymentInvId`; `params.OutSum` equals the order total; the signature verifies.
- [ ] SC12: checkout performs zero outbound HTTP (Axios and `fetch` spies not called) in stub, test and live.
- [ ] SC13: builder failure (e.g. receipt sum mismatch) -> `502 PAYMENT_PROVIDER_UNAVAILABLE`, order `FAILED`, error log `Robokassa create payment failed`.
- [ ] SC14: existing checkout behaviour unchanged: 401, validation, 409 codes, rate limit, attribution, pending-hold counting (existing tests pass with only the response-shape edits).
- [ ] SC15: two orders get different `paymentInvId`; concurrent checkouts never collide.

**ResultURL route**
- [ ] SC16: non-allowlisted IP, missing IP, and `X-Forwarded-For: <allowed>, <attacker>` -> 403, warn log, `applyPaymentResult` not called; allowed IP passes; `ROBOKASSA_VERIFY_IP=false` skips only the IP check.
- [ ] SC17: valid signed POST -> 200, `text/plain`, body exactly `OK<InvId>`; order `PAID`, `paidAt` set, tickets = Σ quantity, `order-paid` mail sent once.
- [ ] SC18: the same params as GET query string behave identically (200 `OK<InvId>`, `PAID`).
- [ ] SC19: `OutSum` in live format (`100.000000`) and test format (`100.00`) both settle an order of 10000 kopecks; signature is over the received string.
- [ ] SC20: bad signature -> 400 `bad sign`, error log `robokassa result signature mismatch`, order unchanged.
- [ ] SC21: no payment params at all -> 400 + warn only (no error-level log); partial/invalid params or `InvId` of `0`, `-1`, `1.5`, `abc`, `9223372036854775808` -> 400 + error `robokassa result failed validation`.
- [ ] SC22: unknown `InvId` -> 200 `OK<InvId>` + existing `matches no order` error; no row written.
- [ ] SC23: `Shp_orderId` missing or belonging to another order -> 400 `bad order` + error `robokassa result order mismatch: invoice <InvId>`; neither order changes.
- [ ] SC24: amount differs -> 200 `OK<InvId>`, order not paid, `paymentIssue` set, existing mismatch error once; a redelivery logs only the existing info line. Unparseable or sub-kopeck `OutSum` -> 200 `OK<InvId>` + error `robokassa result has invalid amount: invoice <InvId>`, order unchanged.
- [ ] SC25: duplicate delivery of a paid callback -> 200 `OK<InvId>`, ticket count unchanged, no error log; two concurrent identical callbacks issue one ticket set.
- [ ] SC26: `applyPaymentResult` throwing -> 500, body does not start with `OK`, error `robokassa result processing failed for invoice <InvId>`.
- [ ] SC27: a callback for an `EXPIRED` or `FAILED` order is honoured (`PAID`, tickets).
- [ ] SC28: no log context of any route/job contains a password, `SignatureValue`, or a `bigint` (every context passes `JSON.stringify`).

**State machine and reconciliation**
- [ ] SC29: `applyPaymentResult` finds orders by `paymentInvId` only, ignores an unknown `orderId` fallback, returns `'order-mismatch'` for a differing `orderId`, saves `opKey` on `PAID`.
- [ ] SC30: `reconcilePayments` in stub and test mode returns `{ skipped: true }` with no DB query and no HTTP call.
- [ ] SC31: live, mocked OpStateExt: succeeded -> `PAID`, `opKey` stored, `paid++`, error log `payment reconciled after missed webhook: order <id>`; canceled -> `FAILED`; not found -> `FAILED`; pending / unknown state -> unchanged (unknown logs warn); succeeded without `OutSum` -> `failed++`.
- [ ] SC32: live: non-zero unknown `Result.Code`, network error or 5xx -> `failed++` + error log, order unchanged; 429 stops the run; orders with `paymentIssue` are not queried; a webhook that won the race gives no `paid++`.
- [ ] SC33: OpStateExt request carries `MerchantLogin`, `InvoiceID`, and `Signature = hash(login:invId:password2)`; the XML extractor returns the right codes from a fixture where `<Code>` appears in several sections.

**Client**
- [ ] SC34: `RobokassaWidget` (test/live): loads the iframe script once across remounts and calls `Robokassa.StartPayment` once per mount with exactly `payment.params`; the reopen action calls it again with the same object. Stub: no `<script>` added, an `<iframe>` with `src = stubUrl`.
- [ ] SC35: script `onerror`, or `window.Robokassa` missing after load -> `onFail('script_load_error')`; the modal shows "Не удалось загрузить оплату"; retry re-adds the script; a second failure shows the support card with «Номер обращения» and calls `reportClientError` with `source: 'checkout-widget'`.
- [ ] SC36: modal polls `GET /api/orders/<id>` from the moment the payment is shown (before any user action); `PAID` -> paid view, `FAILED` -> failed view with retry that requests a new order, `EXPIRED` -> expired view; `PAID` arriving after the countdown reached 0 still shows paid.
- [ ] SC37: polling that never reaches a terminal status stops at `maxPollMs` -> stopped view; "Проверить ещё раз" resumes polling; the mailto subject carries the support reference.
- [ ] SC38: closing the modal stops polling (no fetch after close) and resets all state; Escape and the close button work during awaiting.
- [ ] SC39: `useOrderStatus` without options behaves as before (return page tests unchanged); with `maxPollMs` sets `timedOut` and `retry()` restarts; `/checkout/return?Shp_orderId=<id>` polls that id and never POSTs anything.
- [ ] SC40: `WalkCheckoutForm` passes `{ orderId, payment }` to the modal and no longer reads `confirmationToken`/`confirmationUrl`; a 409 code still closes the modal with the form error.

**CSP**
- [ ] SC41: `middleware` CSP `frame-src` contains `https://auth.robokassa.ru` and the two existing hosts; `script-src` still has the nonce and `'strict-dynamic'` and no new host; no `yookassa` anywhere in the header.

**Stub, E2E, removal**
- [ ] SC42: `/dev/robokassa/<id>` page and `/api/dev/robokassa/{pay,cancel}` return 404 when mode is not `stub`.
- [ ] SC43: stub pay produces a callback that passes `verifyResultSignature` (6-decimal OutSum) and settles the order through the real route code; stub cancel sets the order `FAILED` and frees its seat.
- [ ] SC44: E2E (stub): purchase happy path (open modal -> iframe -> pay -> modal shows paid, ticket in profile); decline path (stub «Отменить» -> order `FAILED`, modal shows the failed view, the seat is free for a new checkout; spec cleanup also uses the cancel route); checkout API spec validates the new response schema; smoke: `/dev/robokassa/1?orderId=x&amount=1.00` -> 200, `POST /api/payments/robokassa/result` with an empty body -> 400 (not 403) and no error-level log.
- [ ] SC45: guard test `__tests__/no-yookassa.test.ts`: a case-insensitive scan for `yookassa|yoomoney|юkassa` over the repo (excluding `node_modules`, `.next`, `.git`, `dev/specs/**`, `dev/features/features-history.md`, `prisma/migrations/**`, `pnpm-lock.yaml`, the guard itself) finds nothing. Added as a failing test first (TDD checkpoint).
- [ ] SC46: admin order page shows «Счёт Robokassa» with `paymentInvId` and the OpKey field (value or `NO_VALUE`); `alerts-page` test finds every renamed message and no `ЮKassa`.
- [ ] SC47: `ci-workflows`, `perf-workflow`, `db-guards`, `seed` tests updated: workflows set `ROBOKASSA_MODE: stub` and `ROBOKASSA_VERIFY_IP: 'false'`; `assertSafePayments` accepts stub/test, rejects live and unknown.
- [ ] SC48: `docs/developer-guide.en.md` and `.ru.md` contain no old names, name the same env vars, and have the same headings (script or test comparing heading lists). `package.json` and the lockfile have no new dependency.
- [ ] SC49: migrations apply on an empty DB in CI (`prisma migrate deploy`); run once on a copy of staging with orders: every existing order has a distinct non-null `paymentInvId`, order/ticket counts unchanged (checked and noted in the PR).
- [ ] SC50: `pnpm test:run`, `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.

## Test plan (criterion -> test file)

| SC | Test file |
|---|---|
| 1-2 | `__tests__/lib/env.test.ts` |
| 3-4, 8 | `__tests__/payments/robokassa-signature.test.ts` |
| 5 | `__tests__/payments/money.test.ts` |
| 6-7, 9 | `__tests__/payments/receipt.test.ts`, `__tests__/payments/robokassa-startPayment.test.ts` |
| 10 | `__tests__/lib/robokassa-allowlist.test.ts` |
| 11-15 | `__tests__/api/checkout*.test.ts` (existing files, edited) |
| 16-28 | `__tests__/api/robokassa-result.test.ts` (+ `-alerts`, `-verification` split as needed); SC28 spies the logger |
| 29 | `__tests__/payments/applyPaymentResult*.test.ts` |
| 30-32 | `__tests__/lib/reconcilePayments.test.ts` |
| 33 | `__tests__/payments/robokassa-opState.test.ts` |
| 34-35 | `__tests__/components/purchase/RobokassaWidget.test.tsx`, `CheckoutModal-error-report.test.tsx` |
| 36-38 | `__tests__/components/purchase/CheckoutModal.test.tsx` (new) |
| 39 | `__tests__/hooks/useOrderStatus.test.ts`, `__tests__/components/checkout/CheckoutReturnStatus.test.tsx` |
| 40 | `__tests__/app/walk-checkout-form-errors.test.tsx` |
| 41 | `__tests__/middleware.test.ts` |
| 42-43 | `__tests__/api/robokassa-dev-routes.test.ts` |
| 44 | `e2e/tests/{purchase,api,smoke}/*.spec.ts` |
| 45 | `__tests__/no-yookassa.test.ts` |
| 46-47 | admin and `ci-workflows`/`perf` tests listed above |
| 48-50 | docs parity test (extend `manual-site-guide` pattern or new), CI |

TDD per CLAUDE.md: failing tests are committed as a checkpoint before each implementation step; no test is edited to reach green. Test fixtures for XML, signatures and callbacks live in the test files as hardcoded constants.

## Edge cases

- `OutSum` 6 decimals (live) vs 2 (test): hashed as received, compared numerically in kopecks.
- `Shp_*` params: all received ones enter the signature base, sorted by key; an extra forged param breaks the signature.
- Callback for an order past its hold, or already `FAILED`/`EXPIRED`: settled (money was taken).
- Callback arrives twice, or concurrently: one ticket set.
- Seats: reopening the iframe uses the same `InvId`; "retry after failure" creates a new order. An unpaid old order keeps its seats until `expiresAt`; `ExpirationDate` stops Robokassa accepting it afterwards (if honoured, see manual check).
- Sub-kopeck `OutSum` or odd formatting is rejected by `parseOutSum`, never rounded.
- Script blocked by an ad blocker or offline: `script_load_error` path.
- Browser tab closed after paying: ResultURL still settles; reconciliation backs it up (live only).
- `InvId` is a BigInt: parsed from strings, never through `Number`; JSON/log output uses strings.

## Error cases

See the route table (section 5), checkout builder failure (SC13), reconciliation failures (SC32), widget/poll failures (SC35, SC37). Robokassa gets a non-`OK` body only for: bad IP, malformed request, bad signature, order mismatch, and internal errors.

## Out of scope

Refunds and Password3; two-stage payments; saved cards; SBP/payment-method selection UI (Robokassa renders its own); `sno`; a Robokassa SDK; detecting iframe close or cancel; merging `PENDING` and `AWAITING_PAYMENT`; blocking a second paid order after a retry; backfilling OpKey for callback-settled orders; `/admin` a11y; rate limiting the callback; editing old specs or `features-history.md`.

## Technical notes

**Constraints:** no YooKassa compatibility; Node runtime only (`node:crypto`, `net`); existing alert messages not listed as renamed keep their exact text; no `message` key in log context; Prisma queries use `select`; money is integer kopecks, no float math (`Number(kopecksToString(...))` only for the receipt JSON number); mobile-first CSS; one component per file; no inline styles.
**Dependencies:** none new (`axios` already present).
**Risks:** (1) the iframe script under our CSP is untested until a real account exists; (2) Receipt encoding in the signature is the most likely first-day failure; (3) OpStateExt state codes are assumptions; (4) hash algorithm in env and cabinet must match, otherwise every callback is a "bad sign" (visible as an immediate error alert; reconciliation then rescues paid orders within 20-30 min in live); (5) stub mode in production would let anyone mark orders paid (same exposure as the old stub webhook, see Open questions).

## Manual verification (after account exists)

Not success criteria. Record results in the PR / `dev/infrastructure.md`.
1. **Receipt in the signature:** once-encoded vs double-encoded `Receipt` in `SignatureValue`, uppercase/lowercase percent hex, compact JSON; use the cabinet's signature checker or a test invoice. Also `sum` vs `cost` per item, `name` limit, `tax: none` accepted without `sno`.
2. **Test-mode passwords:** the TEST password pair in `ROBOKASSA_PASSWORD1/2` with `IsTest=1`; ResultURL in test mode returns `OutSum` with 2 decimals; live returns 6.
3. **ResultURL method** actually used (GET or POST) and its content type; `Shp_orderId` echoed with the same case; source IPs equal the allowlist; `OK<InvId>` accepted as success (no retries).
4. **OpStateExt:** state codes on real data (assumed: 5 initiated, 10 canceled, 50 money received, 80 suspended, 100 completed), "invoice not found" `Result.Code` (assumed 3), `Info.OutSum`/`IncSum`/`OpKey` presence, XML shape, rate limits. It does not work for test payments, so this can only be checked with a real small live payment.
5. **`ExpirationDate`:** timezone (Moscow assumed), and that the iframe honours it; **`Email`** prefill; description characters Robokassa rejects.
6. **CSP in the browser console:** script loads under `strict-dynamic` with only `frame-src` added; note any violation in `connect-src`, `img-src`, `style-src`, `form-action` and add exactly what is reported. Check the overlay vs the modal focus trap, mobile Safari and Yandex Browser.
7. **SuccessURL/FailURL** render acceptably (possibly nested inside the iframe) and show the expected state.
8. **BetterStack:** update the saved queries listed in section 11; fire drill with a deliberately wrong hash algorithm in staging `test` mode.
9. **Cabinet:** hash algorithm, URLs, Password3 left unused.

## PR breakdown (each into `staging`)

1. **`robokassa-core`** (additive, no behaviour change): additive migration (add `paymentInvId`, `robokassaOpKey`), `env` additions beside the YooKassa vars, `lib/payments/robokassa/*` pure modules, `parseOutSum`, new receipt builder under a new name, constants, with their tests (SC1-SC10, SC33, part of SC2). Failing-test checkpoint first.
2. **`robokassa-switch`** (the cutover, cannot be split without a compatibility layer): checkout route, result route, `applyPaymentResult`, reconciliation, client (widget, modal, hook, form, return page), CSP, stub page and dev routes, drop-column migration, all YooKassa code/tests/env/CI/E2E removal, admin page and alert/manual copy, perf guards, `no-yookassa` guard (SC11-SC47, SC49-SC50). Internally ordered as TDD checkpoints: guard test and failing tests, server, client, removal. Deploy note: staging `.env.production` change (section 1) and BetterStack query updates happen with this PR.
3. **`robokassa-docs`**: developer guides (en/ru), `dev/infrastructure.md`, `DEPLOY.md`, `README.md`, `CLAUDE.md`, `figma.md`, runbook, `perf/README.md`, cabinet checklist (SC48).
4. **After the account exists (no code unless findings):** Manual verification list; fixes as small PRs; flip staging to `test`; production launch checklist entry.

## Resolved at Gate 1 (owner, 2026-12-24)

1. **OpKey coverage:** Decision 7 stands. No backfill; the refund feature fetches OpKey on demand when it is NULL.
2. **Stub in production:** startup refuses `ROBOKASSA_MODE=stub` when `APP_ENV=production` (SC2b, PR 1).
3. **FailURL UX:** "processing" on `/checkout/return` is accepted for the MVP.
4. **Receipt email:** the buyer's account email is sent as `Email`.

- [ ] SC2b: `ROBOKASSA_MODE=stub` (explicit or default) with `APP_ENV=production` throws naming `ROBOKASSA_MODE`; stub with `APP_ENV=staging` or unset loads.
