# Spec: yookassa-webhook-verification

**Goal:** The ЮKassa webhook acts only on genuine notifications (sender IP in ЮKassa's real ranges, payment state confirmed via the API in live mode) and accepts every genuine one.

## User story (approved 2026-12-15)

As the business owner, I want the site to act only on genuine ЮKassa payment notifications and to accept every real one, so that customers who paid always get tickets and nobody can fake a payment.

## What to build

1. **CIDR allowlist.** `lib/payments/yookassa/allowlist.ts` exports the 7 current ЮKassa entries as CIDR ranges (single addresses as /32) and a helper `isYooKassaIp(ip: string): boolean` built on Node's `net.BlockList` (IPv4 + IPv6; IPv4-mapped IPv6 matches IPv4 rules). Entries: `185.71.76.0/27`, `185.71.77.0/27`, `77.75.153.0/25`, `77.75.156.11/32`, `77.75.156.35/32`, `77.75.154.128/25`, `2a02:5180::/32`. Update the source/date comment (source URL, checked 2026-12-15). The helper uses `net.isIP` to pick the family; a non-IP string returns `false` and never throws.
2. **Safe client IP.** The webhook drops its local `getClientIp` and uses `lib/clientIp.ts` (X-Real-IP, else the LAST X-Forwarded-For entry, else `'unknown'`). `'unknown'` or any non-allowed IP gives 403 and the existing warn log `webhook from non-allowlisted IP`. `YOOKASSA_VERIFY_IP=false` still skips the check.
3. **API confirmation (live mode only).** When `YOOKASSA_MODE=live` and the event is `payment.succeeded` / `payment.canceled`, the handler calls `getPayment(object.id)` and acts on the API result, never on the body:
   - API `succeeded` -> `applyPaymentResult({ paymentId, status: 'succeeded', amountKopecks: <API amount>, orderId: <API metadata.orderId> })`. No fallback to the body's amount or orderId.
   - API `canceled` -> `applyPaymentResult` with `canceled`.
   - API `pending` / `waiting_for_capture` -> no `applyPaymentResult`, respond 200 (the reconciliation cron settles it later).
   - API status differs from the event's implied status -> warn log `webhook status differs from API` with `{ paymentId, event, apiStatus }` (no alert email), then the rules above apply.
   - `PaymentResult` gains an optional `metadata?: { orderId?: string }` (or `orderId?: string`); `live.ts` `toPaymentResult` maps it from the API response. The stub client is unchanged.
4. **`getPayment` failures (live).**
   - 404 (`PROVIDER_4XX`, unknown payment, likely forged): warn log `webhook for unknown payment` with `paymentId`, respond 400, no `applyPaymentResult`.
   - 5xx (`PROVIDER_5XX`), network error/timeout, 429, and other 4xx (our credentials/config problem, not a forgery): error log `webhook processing failed for payment <id>` (existing message, one alert per payment), respond 500 so ЮKassa retries.
   - API `succeeded` but no amount: error log `webhook payment has no amount: payment <id>` (does not start like any existing alert query; one alert email), respond 200 — no retry, a human checks the payment.
5. **Stub mode unchanged.** With `YOOKASSA_MODE=stub` (default; staging, local dev) the webhook trusts the body as today and does NOT call `getPayment` (the stub always returns `pending`, which would break the dev flow). A code comment says so.
6. Refund, `waiting_for_capture` and other events: unchanged.
7. **Docs.**
   - `dev/infrastructure.md` «YooKassa»: remove the two ⚠️ webhook warnings (allowlist, status check); keep the receipts warning. Existing alert-table messages stay unchanged; add the two new messages to the log-alert notes only if useful.
   - `docs/developer-guide.en.md` and `docs/developer-guide.ru.md` §7: remove the sentence "Before going live, two webhook issues must be fixed…" in both, keeping them equivalent. Update line 167 wording to mention the API status check if desired.

## Success criteria

- [ ] SC1: `isYooKassaIp` returns `true` for the first and last address of each IPv4 range (e.g. `185.71.76.0`, `185.71.76.31`, `77.75.153.127`, `77.75.154.255`) and for `77.75.156.11` and `77.75.156.35`.
- [ ] SC2: `isYooKassaIp` returns `false` for addresses just outside each range (e.g. `185.71.76.32`, `185.71.75.255`, `77.75.153.128`, `77.75.154.127`, `77.75.156.12`).
- [ ] SC3: `isYooKassaIp` returns `true` for IPv6 inside `2a02:5180::/32` (e.g. `2a02:5180::1`, `2a02:5180:ffff::1`) and `false` outside (e.g. `2a02:5181::1`).
- [ ] SC4: `isYooKassaIp('::ffff:185.71.76.1')` is `true`; `::ffff:1.2.3.4` is `false`.
- [ ] SC5: `isYooKassaIp` returns `false` without throwing for `''`, `'unknown'`, `'not-an-ip'`, `'185.71.76.0/27'`, `'999.1.1.1'`.
- [ ] SC6: Webhook with `X-Forwarded-For: <allowed IP>, <attacker IP>` and no `X-Real-IP` returns 403, `applyPaymentResult` not called (last entry is used).
- [ ] SC7: Webhook with X-Real-IP inside a range but not a previously listed single address (e.g. `185.71.76.20`) is processed (not 403).
- [ ] SC8: No client IP header -> 403 and warn log `webhook from non-allowlisted IP`; `YOOKASSA_VERIFY_IP=false` skips the check and processes the request.
- [ ] SC9 (live): event `payment.succeeded`, API `succeeded` -> `applyPaymentResult` called with the API amount and API orderId, response 200.
- [ ] SC10 (live): body says `succeeded` with amount/orderId X, API says `succeeded` with amount/orderId Y -> `applyPaymentResult` receives Y. API metadata without `orderId` -> `orderId` is `undefined` even if the body has one.
- [ ] SC11 (live): event `payment.succeeded`, API `canceled` -> `applyPaymentResult` called with `canceled`, warn log `webhook status differs from API`; event `payment.succeeded`, API `pending` -> `applyPaymentResult` not called, 200, warn log; same for event `payment.canceled` with API `succeeded` (applies `succeeded`).
- [ ] SC12 (live): `getPayment` throws `PROVIDER_5XX`, a network error, or a 429 -> 500, error log `webhook processing failed for payment <id>`, `applyPaymentResult` not called.
- [ ] SC13 (live): `getPayment` throws 404 -> 400, warn log `webhook for unknown payment`, `applyPaymentResult` not called, no error-level log. Non-404 4xx (e.g. 401) -> 500 with the error log from SC12.
- [ ] SC14 (live): API `succeeded` without amount -> 200, error log `webhook payment has no amount: payment <id>`, `applyPaymentResult` not called.
- [ ] SC15 (stub): with `YOOKASSA_MODE=stub`, `getPayment` is never called and `applyPaymentResult` receives the body's status/amount/orderId (current behaviour).
- [ ] SC16: Duplicate delivery (live and stub) returns 200 without error (relies on `applyPaymentResult` idempotency); `applyPaymentResult` throwing still gives 500 with `webhook processing failed for payment <id>`.
- [ ] SC17: `live.ts` `toPaymentResult` maps `metadata.orderId` from the API response (unit test with a mocked axios response, with and without metadata).
- [ ] SC18: Refund / `waiting_for_capture` / unknown events behave as before (200, `getPayment` not called).
- [ ] SC19: Docs updated as in "What to build" item 7; the two developer guides match; existing alert-table message strings in the code are unchanged (grep).
- [ ] SC20: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` pass; `package.json` has no new dependency.

## Existing tests

- `__tests__/api/yookassa-webhook.test.ts`: intentionally changed only in its allowlist mock (currently `YOOKASSA_IP_ALLOWLIST: [ALLOWED_IP]` string array; the new module exports CIDR entries plus `isYooKassaIp`). Mock `isYooKassaIp` (or use a real range IP) instead. All other assertions stay as they are; the file runs in stub mode (`YOOKASSA_MODE` unset/`stub`), so no behavioural assertion changes. New live-mode cases go in a new file or a new `describe`.
- `__tests__/api/yookassa-webhook-alerts.test.ts`: must keep passing unchanged except for the same allowlist mock fix, if it uses one.
- Add: `__tests__/lib/yookassa-allowlist.test.ts` (SC1-SC5) and a `live.ts` mapping test (SC17).

## Edge cases

- IPv4 at range start/end and one outside; IPv6 inside/outside `2a02:5180::/32`; IPv4-mapped IPv6 of an allowed address.
- Garbage/empty/`unknown` IP; X-Forwarded-For spoof with a ЮKassa IP on the left, attacker IP last.
- `YOOKASSA_VERIFY_IP=false` skips only the IP check, not the live API check.
- Duplicate notification; event/API status mismatch; API amount differs from body (API wins; `applyPaymentResult`'s order-total mismatch check still applies); API metadata without `orderId` (order found by `yooKassaPaymentId`).
- Stub mode end to end through `/dev/yookassa/[paymentId]` still works.

## Error cases

- `getPayment` 5xx/timeout/429/other 4xx -> 500 (retry). 404 -> 400 (forged/unknown). API succeeded with no amount -> 200 + one error alert.
- Invalid body, `applyPaymentResult` failure: unchanged (400 / 500).

## Out of scope

- Fetching the IP list from ЮKassa automatically; HMAC (ЮKassa does not sign); handling `waiting_for_capture` / refunds beyond today's logging; changing the stub client or the reconciliation cron; rate limiting the webhook; new alert-table rows.

## Technical notes

**Files likely affected:** `app/api/payments/yookassa/webhook/route.ts`, `lib/payments/yookassa/allowlist.ts`, `lib/payments/yookassa/types.ts`, `lib/payments/yookassa/live.ts`, `lib/clientIp.ts` (read only), `__tests__/api/yookassa-webhook*.test.ts`, new allowlist/live tests, `dev/infrastructure.md`, `docs/developer-guide.{en,ru}.md`.
**Constraints:** Node runtime only (`net`); keep existing log messages (alert queries match `webhook processing failed%`, `webhook notification failed validation`, `webhook from non-allowlisted IP`); new messages must not start like those. No `message` key in log context. Mode read from `env.YOOKASSA_MODE`, as `index.ts` does.
**Dependencies:** none new.

## Decisions (owner, 2026-12-15)

1. API `succeeded` with no amount: 200 + one error alert (no retry — retries would repeat the alert for 24 h).
2. Other 4xx (401/403 = bad shop credentials): 500 + error alert; only 404 gives 400.
3. Event/API status mismatch: warn log only; the API status is acted on.
4. Staging stays in stub mode.
