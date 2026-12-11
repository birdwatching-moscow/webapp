# Spec: oversell-detection (open question B-3 of browser-errors-and-payment-reconciliation)

**Goal:** When a paid order leaves a walk with more tickets than `capacity`, we find out at once (alert email, BetterStack, a flag on the order) instead of never.

## Code facts that shape this spec (verified 2026-12-11)

- **How seats are counted at checkout** (`app/api/checkout/route.ts`, both `createPendingOrder` and `createPendingOrderMultiType`): inside one transaction, `SELECT id FROM "Walk" WHERE id = $1 FOR UPDATE`, then `ticket.count({ walkId })` (every Ticket row; tickets exist only for PAID orders) plus the `quantity` of `orderItem`s whose order is `AWAITING_PAYMENT` and `expiresAt > now`. Refuses with 409 `CAPACITY_EXCEEDED` if the sum plus the request exceeds `walk.capacity`. Only the Walk row is locked, one walk per order. `lib/walks.ts` does not exist; the walk page and `/admin/walks` count `_count.tickets`.
- **Only walks are sold.** Order -> OrderItem -> Walk and Ticket -> Walk only. Expeditions and BirdID have their own capacity, no checkout path, no Ticket rows. `TicketType.capacity` exists, but checkout enforces only `Walk.capacity` (their sum, set in `app/admin/walks/_actions.ts`). Per-type capacity is not checked anywhere. Out of scope.
- **`PENDING` orders hold no seats** (checkout counts `AWAITING_PAYMENT` only). An order is `PENDING` while `createPayment` (an HTTP call to ЮKassa) runs, before `markAwaitingPayment`. In that window two buyers can both pass the check for the last seat, and both can pay **on time**. So lateness is not the only way to oversell (this contradicts the assumption in the brief).
- **`applyPaymentResult` `handleSucceeded`**: `SELECT ... FOR UPDATE` on the Order row, re-read, amount check, `order.update` to `PAID`, `orderItem.findMany`, `ticket.createMany`. It returns `{ outcome: 'paid', orderId, userId }` and `sendOrderPaidMail` runs after commit. Callers: the webhook (ignores the outcome) and `lib/jobs/reconcilePayments.ts` (counts and logs only on `'paid'`). The reconciliation job is already merged.
- **Lock order trap.** Inserting a Ticket takes a `FOR KEY SHARE` lock on its Walk row (FK check). If `applyPaymentResult` took `FOR UPDATE` on the Walk after `createMany`, two concurrent payments for the same walk would each hold KEY SHARE and wait for the other's `FOR UPDATE`: a deadlock. The walk locks must come **before** `createMany`. Checkout holds only a Walk lock and never locks an Order, and `markAwaitingPayment` is a separate transaction, so Order -> Walk (ascending id) cannot form a cycle with them.
- **Alert email has no context.** `lib/alertSink.ts` mails only `scope`, `msg`, `time` and `err`. The `context` object goes to BetterStack only. The message itself must therefore carry what an admin needs. Cooldown key is `scope:msg[0..60]`, so the order id must sit inside the first 60 chars.
- **Admin visibility today:** `Order.paymentIssue` is shown only on `/admin/users/[id]` as a badge «Требует проверки» with the text in a `title` tooltip (hover only). `/admin/walks` shows `ticketCount / capacity` (an oversold walk reads `12 / 10`). There is no order lookup by id, so an admin with only an order id from the email cannot find the buyer. The walk page already tolerates `spotsLeft < 0` (`isSoldOut = spotsLeft <= 0`).
- `PAYMENT_HOLD_MINUTES = 15` (the old yookassa spec says 20; the code is 15).
- Existing mocks: `__tests__/payments/applyPaymentResult.test.ts` has `tx.ticket.count` but no `tx.walk`; `applyPaymentResult-outcome.test.ts` has neither. Both run the real function.

## Decision: detect, do not refuse

| | Detect (issue tickets, flag) | Refuse (no tickets, flag for refund) |
|---|---|---|
| Buyer | Has the ticket and the receipt | Charged, no ticket, waits for a refund |
| Admin choice | Add a seat, move the buyer, or refund | Refund only |
| We can refund automatically | No (`YooKassaClient` has no refund call) | No, so it is manual either way |
| Risk | Walk is over capacity until a human acts | Re-selected by reconciliation for 48 h, so it re-alerts |
| Code | Small, touches nothing else | New state, `handleSucceeded` no longer idempotent for this case |

Recommend **detect**. A walk can often take one more person, the buyer is not punished for our race, and both paths need a human anyway.

## What to build

In `lib/payments/applyPaymentResult.ts`, `handleSucceeded`, after the amount check passes:

1. Collect the distinct `walkId`s of the order's items, sorted ascending. Lock each: `SELECT id FROM "Walk" WHERE id = ${id} FOR UPDATE`. **Before** `ticket.createMany`.
2. After `createMany`, for each walk read `capacity` and `ticket.count({ walkId })` (all tickets, as checkout does). A walk is oversold when `count > capacity`.
3. If any walk is oversold, `order.update` sets `paymentIssue` (`Oversold: walk <id> has N paid tickets for capacity M`, several walks joined with `; `). The order stays `PAID`, tickets stay, the mail is sent as usual.
4. `handleSucceeded` returns the oversold walks in its internal result. **After commit** (next to `sendOrderPaidMail`, so a rolled-back transaction never alerts) log at `error`: `walk oversold: order <orderId> — walk <walkId> has N tickets for capacity M`. Context: `orderId`, `walkId`, `capacity`, `paidTickets`, `minutesLate`. `minutesLate` = whole minutes past `order.expiresAt`, `0` if not late. The message is 57 chars before the dash, so the order id is inside the 60-char cooldown key (one email per order).
5. **Outcome type unchanged** (`'paid'`). No `paid-oversold`: the webhook ignores it, and the job would need a change and new tests for no benefit, since the alert comes from `applyPaymentResult` itself.
6. Docs: alert «Walk oversold» in `lib/admin/alertsContent.ts` and `EXPECTED_ALERTS` (appended after `'Browser errors spike'`); BetterStack row in `dev/infrastructure.md` §4.

**Check always, not only for late payments** (recommended). The `PENDING` window above makes on-time oversell possible, and the check is cheap: one lock and one count per paid order, held for a few ms. A late-only gate would also leave the on-time case silent.

**Count tickets only, not holds.** Unpaid holds are not sold seats. If a hold is paid later, it goes through this same check.

## Success criteria

All in `__tests__/payments/applyPaymentResult-oversell.test.ts` (new file, own mocks) unless noted.

- [ ] SC-1: Paid order, walk capacity 10, 11 tickets after `createMany` -> `order.update` is called with `paymentIssue` containing `Oversold`, the walk id, `11` and `10`; outcome is `'paid'`; status `PAID`; tickets created; `sendMail` `order-paid` sent.
- [ ] SC-2: Exactly at capacity (10 of 10) -> no `paymentIssue` write, no `error` log. Under capacity -> same.
- [ ] SC-3: On oversell, `log.error` is called once, **after** the transaction callback resolved, with msg `walk oversold: order order-1 — walk walk-1 has 11 tickets for capacity 10` and context `{ orderId, walkId, capacity, paidTickets, minutesLate }`. If `ticket.createMany` throws, nothing is logged and the error propagates.
- [ ] SC-4: `minutesLate` is `0` for an order whose `expiresAt` is in the future, and `N` (whole minutes) for one expired N minutes ago.
- [ ] SC-5: Lock order: the Walk `FOR UPDATE` calls happen before `ticket.createMany` (call-order assertion). For an order with items on `walk-b` and `walk-a`, the locks are taken `walk-a` then `walk-b`.
- [ ] SC-6: Two walks, only one oversold -> `paymentIssue` names only that walk. Both oversold -> both named, one `error` log per order listing the first (sorted) walk in the message and all walks in the context.
- [ ] SC-7: `already-paid`, `amount-mismatch`, `canceled`, `pending` and `no-order` take no Walk lock and run no capacity query.
- [ ] SC-8: The count is `ticket.count({ where: { walkId } })` with no status filter. Active holds (`orderItem` of other orders) are never read.
- [ ] SC-9: If the capacity read or count throws, the error propagates (transaction rolls back, webhook answers 500 and ЮKassa retries; the job counts it `failed`). It is not swallowed.
- [ ] SC-10: Privacy: the log message and context contain ids and numbers only, no email or name.
- [ ] SC-11: Existing `applyPaymentResult*.test.ts`, webhook and `reconcilePayments` tests pass with **no assertion changed**. Only additive mock members (`tx.walk.findMany`, `tx.ticket.count`) are allowed in the two existing `applyPaymentResult` test files (see O-1). `reconcilePayments` and its tests are not touched.
- [ ] SC-12: `EXPECTED_ALERTS` (`__tests__/admin/alerts-page.test.tsx`) ends with `'Walk oversold'`; `alertsContent.ts` matches; `when.length + action.length < 320`. Proposed copy, when: «Билетов на прогулку продано больше, чем мест: оплата пришла, когда места уже заняли другие.» Action: «Откройте прогулку в админке, найдите заказ из письма, свяжитесь с покупателем и решите вопрос: другая дата или возврат в ЮKassa.»
- [ ] SC-13: `dev/infrastructure.md` §4 gets the row «Walk oversold»: `message LIKE 'walk oversold: order%'` (quoted search `"walk oversold"`), at least 1, already emails the alert recipients, one email per order; context `orderId`, `walkId`, `capacity`, `paidTickets`, `minutesLate` (doc review).
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests are committed first as `test: ...`.

## Edge cases

- Two late payments for the same last seat at once: the Walk lock serialises them. The first sees `count <= capacity`; the second sees `capacity + 1` and is flagged.
- Walk already over capacity (an earlier oversell, or an admin lowered capacity): every further paid order on it is flagged too, one email each. Acceptable, it keeps the problem visible.
- Webhook and reconciliation race: the Order lock plus the `PAID` re-read stay first; the loser returns `already-paid` before any walk lock.
- Reconciled oversold payment: the job still logs `payment reconciled after missed webhook: order <id>` and `applyPaymentResult` logs `walk oversold: ...`: two emails, both useful.
- Seed and ops scripts (`scripts/sell-out-walk.ts`) create tickets directly and bypass the check. Out of scope.

## Error cases

- Transaction failure at any step: nothing is committed, nothing is logged by this feature, the caller retries (webhook 500, job `failed`).
- Mail failure after commit: unchanged; the oversell log is written before the mail attempt.

## Out of scope

- Refunds or cancelling tickets, in code or UI. Refusing late payments. A new outcome value.
- Per-`TicketType` capacity enforcement. Holding seats for `PENDING` orders in checkout (the real root cause of on-time oversell; separate spec if wanted).
- New admin pages: order lookup by id, highlighting oversold walks in `/admin/walks`, a mobile-friendly `paymentIssue` display (the current `title` tooltip is hover-only). See O-3.
- Expeditions and BirdID.

## Technical notes

**Files likely affected:** `lib/payments/applyPaymentResult.ts`, `lib/admin/alertsContent.ts`, `dev/infrastructure.md`; tests: new `__tests__/payments/applyPaymentResult-oversell.test.ts`, additive mock edits in `__tests__/payments/applyPaymentResult.test.ts` and `applyPaymentResult-outcome.test.ts`, `__tests__/admin/alerts-page.test.tsx`. No schema change, no migration (`paymentIssue` exists).
**Constraints:** Prisma `select` only needed fields (`id`, `capacity`). Named constants for any minutes conversion (`MS_PER_MINUTE`). Lock walks via `tx.$executeRaw` per id in sorted order (same style as checkout, already mocked). The `$transaction` default timeout is unchanged; the added work is two short queries per walk.
**Dependencies:** none new.

## SC to test mapping

| SC | Test file |
|---|---|
| 1-10 | `__tests__/payments/applyPaymentResult-oversell.test.ts` |
| 11 | existing `__tests__/payments/applyPaymentResult*.test.ts`, `__tests__/lib/reconcilePayments.test.ts`, webhook tests (unchanged) |
| 12 | `__tests__/admin/alerts-page.test.tsx` |
| 13 | doc review |
| P1 | command exit codes |

## Human tasks (not code)

- BetterStack: create log alert «Walk oversold (staging)» (Explore logs, quoted search `"walk oversold"`, Create alert, as in §4); later the production one.

## Decisions (Gate 1, 2026-12-11)
All recommended answers accepted: O-1 always check (additive mock members in the two existing `applyPaymentResult` test files approved, no assertion changes), O-2 no new outcome, O-3 admin lookup as a follow-up spec, O-4 one message, O-5 checkout `PENDING` holds as a separate spec.

## Open questions (recommended answer each)

- **O-1.** Always check vs only when `now > expiresAt`? Recommend always (on-time oversell is possible via the `PENDING` window). Cost: both existing `applyPaymentResult` test files need additive mock members, because the real function now calls `tx.walk.findMany` and `tx.ticket.count`. CLAUDE.md forbids weakening tests, so please confirm that mock-only additions with no assertion change are acceptable. If not, the fallback is the late-only gate, which leaves those files untouched but misses on-time oversell.
- **O-2.** New outcome `paid-oversold`? Recommend no (see above).
- **O-3.** Admin follow-up: the email gives an order id and walk id but no way to reach the buyer (no order lookup; the user page needs a user id). Recommend a follow-up spec: a read-only `/admin/orders/[id]` or an «attendees» list on `/admin/walks/[id]` flagging `paymentIssue`. Alternatively, add `userId` to the log message now (still an id, not personal data). Recommend the follow-up, not message bloat.
- **O-4.** Same message for on-time and late oversell: `walk oversold: order <id>` (no "late payment"), with `minutesLate` in the context to tell them apart. Recommend yes.
- **O-5.** Close the root cause in checkout (count `PENDING` orders with `expiresAt > now` as holds)? Recommend a separate small spec; this one only detects.
