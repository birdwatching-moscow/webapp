# Spec: checkout-pending-holds (O-5 of oversell-detection)

**Goal:** A seat is held from the moment checkout creates the order, not from the moment ЮKassa answers, so two buyers can no longer both take the last seat.

## Code facts that shape this spec (verified 2026-12-11)

- **The gap** (`app/api/checkout/route.ts`). `createPendingOrder` (l.40-93) and `createPendingOrderMultiType` (l.95-164) each run one transaction: `SELECT id FROM "Walk" ... FOR UPDATE`, then `ticket.count({ walkId })` plus `orderItem.findMany({ where: { walkId, order: { status: 'AWAITING_PAYMENT', expiresAt: { gt: now } } } })` (l.58 and l.119, duplicated literals), 409 `CAPACITY_EXCEEDED` if `sold + held + requested > walk.capacity`. The order is created `PENDING` with `expiresAt = now + PAYMENT_HOLD_MINUTES` (15). Only after the transaction commits does `POST` call `createPayment` (HTTP), and then `markAwaitingPayment` (l.166, separate transaction, unconditional `order.update` to `AWAITING_PAYMENT`). Between commit and that update the order holds no seats.
- **A failed `createPayment` leaves the order `PENDING` until it lapses.** The `catch` (l.243) only logs and returns 502 `PAYMENT_PROVIDER_UNAVAILABLE`. Nothing marks the order `FAILED`. Rows are never expired by a job; `expiresAt` is just a timestamp (lazy expiry in `lib/admin/userPurchases.ts` is display-only). Reconciliation ignores such orders (`yooKassaPaymentId: { not: null }`).
- **If `PENDING` becomes a hold, a failed `createPayment` would keep the seats for up to 15 min.** And a buyer who retries gets a *new* order: checkout never looks up, reuses or cancels the user's earlier orders (no `userId` filter anywhere in the hold query; `order.findFirst` is mocked in the tests but not used by the route). So after a 502 the retry would count the buyer's own dead order and may return a false `CAPACITY_EXCEEDED`. The same double-count already exists today for a buyer who abandons an `AWAITING_PAYMENT` order and starts again; it is accepted behaviour and stays.
- **Other availability readers do not count holds at all**, so they are already looser than checkout: `app/(site)/walks/[slug]/page.tsx` l.83 `spotsLeft = capacity - _count.tickets`; `app/admin/walks/page.tsx` l.99/126 `_count.tickets`; `app/admin/walks/_actions.ts` l.172 `ticket.count` (delete guard). Expeditions use a stored `spotsLeft` column and have no checkout. The purchase UI relies on checkout's 409 (`WalkCheckoutForm.tsx` l.99). Adding PENDING holds does not change that relationship.
- **`PENDING`/`AWAITING_PAYMENT` as a set already appears** in `lib/jobs/reconcilePayments.ts` l.72 (literal, different purpose: orders to reconcile) and `lib/admin/userPurchases.ts` l.32 `OPEN_STATUSES` (private, display). `lib/orderStatus.ts` holds only `ORDER_STATUS_LABELS`.
- **Existing checkout tests** (`__tests__/api/checkout.test.ts`) mock `tx.orderItem.findMany` with a fixed return value. **No assertion inspects the hold query's `where`**, so none encodes `status: 'AWAITING_PAYMENT'` there (this contradicts the brief). The only `AWAITING_PAYMENT` literals are l.60 (mock return of `order.update`) and l.245 (asserts `markAwaitingPayment` was *not* called after a provider failure). The test titled "order stays PENDING with null yooKassaPaymentId on provider failure" (l.241) only checks that no `order.update` with `status: 'AWAITING_PAYMENT'` happened; a `FAILED` update would still pass it, but its title would become untrue (see O-1).
- Tests also mock `$executeRaw` but never assert call order relative to the count. Real concurrency is not testable with the mocked `tx`.
- Side observation, out of scope: `markAwaitingPayment` is unconditional, so if the webhook marks the order `PAID` before it runs (fast payment), it would be overwritten with `AWAITING_PAYMENT`. Not made worse by this spec.

## What to build

1. In `lib/orderStatus.ts` add `export const HOLDING_ORDER_STATUSES = ['PENDING', 'AWAITING_PAYMENT'] as const satisfies readonly OrderStatus[]` (comment: an order in these states with `expiresAt > now` holds its seats).
2. In `route.ts` one local helper `countTakenSeats(tx, walkId, now)` returning `tickets + sum(quantity of orderItems whose order.status in HOLDING_ORDER_STATUSES and expiresAt > now)`, `select: { quantity: true }` only. Both `createPendingOrder` and `createPendingOrderMultiType` call it (the duplicated query disappears). The lock stays before the count.
3. Release on failure (recommended, O-1): in the `createPayment`/`markAwaitingPayment` `catch`, best-effort `order.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'FAILED' } })`. If this update throws, log it and still return 502. The `status: 'PENDING'` guard means it never overwrites `AWAITING_PAYMENT`/`PAID`.

## Success criteria

- [ ] SC-1: Walk capacity 10, 9 tickets, one unexpired `PENDING` order for 1 seat -> a checkout for 1 seat returns 409 `CAPACITY_EXCEEDED` and creates no order.
- [ ] SC-2: Same for the multi-type path (`lineItems`).
- [ ] SC-3: Hold query uses `status: { in: ['PENDING', 'AWAITING_PAYMENT'] }` (taken from `HOLDING_ORDER_STATUSES`) and `expiresAt: { gt: now }`, in both paths, and selects only `quantity`.
- [ ] SC-4: Orders with `PAID`, `FAILED`, `EXPIRED`, or `PENDING`/`AWAITING_PAYMENT` with `expiresAt <= now` are not counted (stateful fake, see mapping).
- [ ] SC-5: Concurrency: two checkouts for the last seat run in sequence under the Walk lock (stateful fake where `order.create` adds a `PENDING` order and the lock call precedes the count): the first returns 200, the second 409 `CAPACITY_EXCEEDED`, `order.create` called once.
- [ ] SC-6: `$executeRaw` (Walk `FOR UPDATE`) is called before `ticket.count` and the hold query in both paths (call-order assertion).
- [ ] SC-7: `HOLDING_ORDER_STATUSES` is the only place listing the hold statuses in `route.ts`; no `'AWAITING_PAYMENT'` literal remains in a query `where` there (the `markAwaitingPayment` write keeps its literal).
- [ ] SC-8: `createPayment` rejects -> 502 `PAYMENT_PROVIDER_UNAVAILABLE`, and the order is set `FAILED` via `updateMany` guarded by `status: 'PENDING'`; a following checkout for the same seats succeeds (stateful fake).
- [ ] SC-9: If the release update itself throws, the response is still 502 and the error is logged, not rethrown.
- [ ] SC-10: Happy path unchanged: 200, `expiresAt` ~ now + 15 min, `createPayment` idempotence key = order id, `markAwaitingPayment` still sets `AWAITING_PAYMENT` and `yooKassaPaymentId`; no `FAILED` write on success.
- [ ] SC-11: Existing `__tests__/api/checkout.test.ts` assertions pass **unchanged** (see O-1 for the one title).
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests committed first as `test: ...`.

## Edge cases

- Buyer's own earlier unexpired order (`PENDING` or `AWAITING_PAYMENT`) counts against them (no reuse or cancel). Unchanged, documented, O-2.
- `PENDING` order left by a crash between commit and `createPayment` holds seats until `expiresAt` (max 15 min), then frees itself.
- Double-click: two near-simultaneous requests from one user for the last seat: the second gets 409 (its twin holds the seat).
- `createPayment` succeeded at ЮKassa but the response was lost: the order becomes `FAILED`, the seat is released, the buyer may still pay later. `applyPaymentResult` honours success on any status and oversell detection flags it. Reconciliation does not see it (no `yooKassaPaymentId`), as today.
- Walk page and admin counts still show tickets only; the page can say "available" while checkout answers 409.

## Error cases

- Lock or count fails: transaction rolls back, error propagates as today.
- Provider failure: 502, order `FAILED` (release best-effort).

## Out of scope

- Reusing or cancelling a buyer's earlier orders; idempotent checkout.
- Showing holds on the walk page, `/admin/walks`, or any `spotsLeft` (O-3).
- Making `markAwaitingPayment` conditional; background expiry job; per-`TicketType` capacity; Expeditions.
- Refactoring `OPEN_STATUSES` in `userPurchases.ts` or the reconcile literal onto the new constant.

## Technical notes

**Files likely affected:** `app/api/checkout/route.ts`, `lib/orderStatus.ts`; tests: `__tests__/api/checkout.test.ts` (additive new `describe` blocks only) or a new `__tests__/api/checkout-holds.test.ts`. No schema change, no migration.
**Constraints:** `select` only `quantity`; no `any`; no magic numbers; mocked `tx` needs `order.updateMany` added in test mocks.
**Dependencies:** none.

## SC to test mapping

| SC | Test |
|---|---|
| 1-8, 9, 10 | new `__tests__/api/checkout-holds.test.ts` (own mocks, stateful fake of `order`/`orderItem`/`ticket`; reuses the module mocks pattern of `checkout.test.ts`) |
| 3, 7 | where-shape assertion plus a source-level check or code review |
| 11 | existing `__tests__/api/checkout.test.ts`, unchanged |
| P1 | command exit codes |

Note: real parallel locking (Postgres) is not covered by unit tests; SC-5 proves the logic given serialisation, the `FOR UPDATE` itself is covered by SC-6 and existing design.

## Open questions (recommended answer each)

- **O-1.** Release the hold on provider failure by marking the order `FAILED` (SC-8/9)? Recommend yes: otherwise a 502 blocks the buyer's own retry for 15 min. Cost: the existing test title at `checkout.test.ts` l.241 ("order stays PENDING ...") becomes inaccurate, although its assertion (no `AWAITING_PAYMENT` update) still passes. CLAUDE.md forbids editing tests, so I need your OK either to leave the title as is (stale wording) or to rename it. No other existing assertion touches the hold query. Alternative: skip the release and accept 15-min holds after a provider outage (simpler, but retrying buyers get false 409s).
- **O-2.** Own earlier orders: leave as is (counted, no reuse/cancel). Recommend yes; reuse is a separate idempotency spec.
- **O-3.** Show holds on the walk page / admin? Recommend no: checkout stays the source of truth, the 409 message already exists, and this keeps the change to two files.
- **O-4.** Place of the constant: `lib/orderStatus.ts` (recommended, next to status labels) vs `lib/constants.ts`.
- **O-5.** Concurrency SC is unit-level only (stateful fake). Is a real-DB parallel test wanted? Recommend no, none exists in the repo's test setup.

## Decisions (Gate 1, 2026-12-11)
All recommended answers to the open questions are accepted. O-1: the provider-failure test title in `__tests__/api/checkout.test.ts` may be renamed (title only, no assertion change).
