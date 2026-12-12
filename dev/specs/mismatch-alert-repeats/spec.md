# Spec: mismatch-alert-repeats (O-5 of resolve-payment-issues)

**Goal:** An amount mismatch emails the alert recipients once per order and text, not every 10 minutes for 48 hours, and the stuck-payment job stops asking ЮKassa about orders that are already flagged.

## Code facts that shape this spec (verified 2026-12-12)

- **Why it repeats.** `handleSucceeded` (`lib/payments/applyPaymentResult.ts`) on `amountKopecks !== order.totalKopecks` always does `order.update` with `paymentIssueData(...)` and always calls `log.error('payment amount mismatch for order <id> — manual review needed')`. The order stays `PENDING`/`AWAITING_PAYMENT` in the DB. «Истёк» is only derived (`lib/admin/userPurchases.ts`), nothing stores `EXPIRED`. So `reconcilePayments` selects it again on every cron run (every 10 min) until `createdAt` is older than `RECONCILE_LOOKBACK_HOURS = 48`.
- **Why the cooldown does not help.** `lib/alertSink.ts` keeps `lastSent` per `scope:msg[0..60]` for `COOLDOWN_MS = 5 min`, in memory. The cron interval (10 min) is longer, so every run mails. The order id is inside the first 60 characters on purpose (one email per order), so two flagged orders mail separately.
- **`paymentIssueData` already compares** the stored `order.paymentIssue` with the new text (equal: keeps the resolution; different: clears it). `OrderRecord.paymentIssue` is read from the full row in `findOrder`, outside the row lock. The `fresh` read under the lock selects only `status`.
- **Job.** `lib/jobs/reconcilePayments.ts` `where` is `status in (PENDING, AWAITING_PAYMENT)`, `yooKassaPaymentId not null`, `createdAt` 20 min to 48 h. For each candidate it calls `getPayment` (paced, 250 ms) and, on `succeeded`, `applyPaymentResult`. Counters: `checked` is incremented for every candidate; `paid` only on outcome `paid`; **`amount-mismatch` has no counter and no log** in the job (SC-B3 of the reconcile spec: «the mismatch is already logged by `applyPaymentResult`»). So today a mismatch order adds 1 to `checked` and 1 ЮKassa call per run, and nothing else in the job.
- **Webhook** (`app/api/payments/yookassa/webhook/route.ts`) calls the same `applyPaymentResult`, so a redelivery repeats the write and the alert the same way.
- **Oversell is once-only.** It is written only on the transition to `PAID`; a second call returns `already-paid` before any write, and a `PAID` order is not a job candidate. `logOversold` runs once after commit. No change needed.
- **A succeeded ЮKassa payment never becomes `canceled`.** A refund keeps the payment `succeeded`. So for a flagged mismatch order the job's `canceled` → `FAILED` branch cannot fire; excluding flagged orders loses nothing. Candidates with `paymentIssue` set are, in practice, only amount mismatches (oversell orders are `PAID`).
- **Docs/alerts.** `lib/admin/alertsContent.ts` entry «payment amount mismatch for order …» (group `site-emails`) currently ends with «После этого отметьте проблему решённой на странице заказа.». `alerts-page.test.tsx` requires `when.length + action.length < 320` and `/решённ/` in that action. `dev/infrastructure.md` §4: «Payment needs review» = `message LIKE 'payment amount mismatch%'`, ≥ 1.
- **BetterStack queries to keep clear of** (`dev/infrastructure.md` §4): `level = 'error'` (spike), `message LIKE 'payment amount mismatch%'`, `'payment % succeeded but matches no order%'`, `'walk oversold: order%'`, `'payment reconciled after missed webhook%'`, `'webhook processing failed%'`, `'webhook notification failed validation'`, `'rate limited'`, `'mail send failed'`, `'client error on%'`, the `admin action: …` messages. Production log level is `info`, so `info` records reach BetterStack.

## Decisions

1. **Dedupe in both places, each for a different reason.**
   - **`handleSucceeded` (the rule):** alert only when `order.paymentIssue !== newText`, the same condition `paymentIssueData` uses. It is the one place every caller passes (job, webhook, redelivery), it needs no timer, and it survives a restart (the DB is the memory, unlike `lastSent`). A changed text (different amount, or a different overwritten issue) differs from the stored one, so it alerts again, and `paymentIssueData` re-opens it in the same write.
   - **Job (the saving):** add `paymentIssue: null` to the `where`. Without it, each flagged order still costs a ЮKassa call every 10 minutes for 48 h (up to ~288 calls per order) and one `checked`. Job-only is not enough: redeliveries and a changed text bypass it. Handler-only is not enough: the paced ЮKassa calls continue. Both are one line each.
2. **The write stays.** On an identical text `order.update` is still called (the existing `applyPaymentResult-resolution` test «keeps the resolution when the same text is written again» reads that write). It is idempotent and cheap; skipping it would force a change to an existing test for no gain.
3. **Use `order.paymentIssue` (read outside the lock), not a re-read under the lock.** Two concurrent first deliveries could both see `null` and both alert; the 5-min `alertSink` cooldown absorbs that (same message, same process), and it happens once per order at most. Reading under the lock would need `select: { status, paymentIssue }` and change every `fresh` mock in four test files.
4. **Job excludes every order with `paymentIssue` set (open or resolved).** `where` gains `paymentIssue: null`. No special-casing of `canceled` (see facts: cannot happen after `succeeded`). If an admin resolves the issue, the order is still not re-checked; a resolved mismatch order has nothing more for the job to do. If the issue were ever cleared by a future feature, the order simply becomes a candidate again.
5. **Suppressed repeat logs at `info`, in `applyPaymentResult`, scope `payments:apply-result`:** message `amount mismatch already flagged for order <id>`, context `{ orderId, paymentId, expectedKopecks, receivedKopecks }`. It does not start with `payment amount mismatch`, so `LIKE 'payment amount mismatch%'` and the error-level queries do not match; `alertSink` ignores non-error. With the job exclusion it appears only on webhook redeliveries, so volume is low. Not `warn` (nothing for a human to do), not `debug` (hidden in production).
6. **No change to the job's counters or `ReconcileCounts`.** Flagged orders just stop being `checked`. The `amount-mismatch` outcome keeps its meaning and stays logged only by `applyPaymentResult`.
7. **No backfill.** Orders already flagged (staging/prod) have a stored text identical to the next run's text, so they go silent right away and leave the job's selection on deploy.

## What to build

1. `lib/payments/applyPaymentResult.ts`, mismatch branch: compute `const issue = \`Amount mismatch: …\`` once; `const alreadyFlagged = order.paymentIssue === issue`; keep `tx.order.update({ data: paymentIssueData(order, issue) })`; then `if (alreadyFlagged) log.info('amount mismatch already flagged for order <id>', ctx) else log.error('payment amount mismatch for order <id> — manual review needed', ctx)`. Return `'amount-mismatch'` in both cases.
2. `lib/jobs/reconcilePayments.ts`: add `paymentIssue: null` to the candidate `where`. Nothing else.
3. Copy: `lib/admin/alertsContent.ts` mismatch entry: add «Письмо приходит один раз на заказ.» (put it in `when`; keep «отметьте проблему решённой», keep `when + action` under 320, currently about 285, so trim a word if needed). `alertsContent` site-emails `intro` stays (the 5-minute rule still holds for other errors).
4. `dev/infrastructure.md` §4: «Payment needs review» row: add «one email per order and text; repeats of the same flag are logged at `info` as `amount mismatch already flagged for order …` (not matched by this query)».

## Success criteria

- [ ] SC-1: first mismatch (stored `paymentIssue` null): one `log.error` whose message is `payment amount mismatch for order <id> — manual review needed`, and `order.update` with the text and the three resolution keys `null`. Outcome `'amount-mismatch'`.
- [ ] SC-2: the same mismatch again (stored text equals the new text, open or resolved): **no** `log.error`; exactly one `log.info('amount mismatch already flagged for order <id>', { orderId, paymentId, expectedKopecks, receivedKopecks })`; outcome still `'amount-mismatch'`; `order.update` data keeps `paymentIssue` and has no `paymentIssueResolved*` key (existing behaviour); no ticket, no `PAID`.
- [ ] SC-3: stored text differs (different received amount, or a stored `Oversold: …`): `log.error` fires again and the resolution columns are cleared (a different mismatch after an admin resolved the first one alerts and re-opens).
- [ ] SC-4: the `info` message does not start with `payment amount mismatch`, `walk oversold`, `payment reconciled`, `webhook` or `payment ` + `succeeded but matches no order` (asserted as `not.toMatch(/^payment /)`), and no `log.error` is made on the repeat path.
- [ ] SC-5 (job): the candidate `where` equals today's plus `paymentIssue: null` (status, `yooKassaPaymentId`, `createdAt` unchanged); `orderBy`, `take`, `select` unchanged; the job still has no `expiresAt` filter.
- [ ] SC-6 (job): with `applyPaymentResult` returning `amount-mismatch`, the run result is `{ checked: 1, paid: 0 }`, no «reconciled» log (existing behaviour, kept green).
- [ ] SC-7 (unchanged paths): oversell still alerts exactly once on the `PAID` transition and not on `already-paid`; a matching amount never logs a mismatch; `canceled` still sets `FAILED`.
- [ ] SC-8 (copy): the mismatch alert still contains «Заказы» and `/решённ/`, mentions «один раз», and `when.length + action.length < 320`; `alerts-page.test.tsx` passes.
- [ ] SC-9 (docs, review): `dev/infrastructure.md` §4 says one email per order and text, and names the `info` message.
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests are committed first as `test: ...`.

## Edge cases

- Webhook redelivery of the same payment: silent (SC-2). Same for a job run racing it.
- Admin resolved, then the job/webhook replays the same text: stays resolved, no email (this is the bug the human saw).
- Admin resolved, then a new, different mismatch for the same order (text differs): re-opened and emailed (SC-3).
- Two concurrent first deliveries: at most two emails within the 5-min `alertSink` cooldown, so effectively one (Decision 3).
- Process restart: the DB holds the stored text, so no re-alert (unlike an in-memory guard).
- Order flagged before this deploy: silent immediately and dropped from the job (Decision 7).
- Mismatch order whose first `log.error` happened but the transaction later rolled back: the flag is not stored, so the next run alerts again. Acceptable (an alert without a stored flag must be repeated).
- Rate-limited ЮKassa run (429): fewer candidates means fewer calls; behaviour otherwise unchanged.

## Error cases

- `getPayment` or `applyPaymentResult` throws: unchanged (`payment reconciliation failed for order …`, error alert, `failed++`).
- If `log.info` throws (it does not in practice): inside the transaction, it would roll back the write; the logger swallows sink errors, so no new failure mode.

## Out of scope

- Time-based or count-based dedupe in `alertSink`; changing `COOLDOWN_MS`.
- A periodic reminder for unresolved issues; auto-refund; any ЮKassa call change.
- Adding a `mismatch` counter to `ReconcileCounts`.
- Reading `paymentIssue` under the row lock (Decision 3).
- Changing the other alerts («matches no order» has no stored flag and keeps repeating while the job finds no order, which cannot be selected anyway: no order, no candidate).

## Technical notes

**Files likely affected:** `lib/payments/applyPaymentResult.ts`, `lib/jobs/reconcilePayments.ts`, `lib/admin/alertsContent.ts`, `dev/infrastructure.md`.
**Constraints:** no new dependency, no schema change, no migration. Named constants not needed (no new numbers). `alertSink` untouched.
**Dependencies:** resolve-payment-issues is merged (`paymentIssueData`, resolution columns).

## SC to test mapping

| SC | Test file |
|---|---|
| 1-4, 7 | `__tests__/payments/applyPaymentResult-repeat.test.ts` (new; logger mock exposes `error` and `info`; mock style as `applyPaymentResult-resolution.test.ts`) |
| 5-6 | `__tests__/lib/reconcilePayments.test.ts` (SC-B1 assertion changed, see table; SC-6 already covered by the `it.each` at line 92) |
| 8 | `__tests__/admin/alerts-page.test.tsx` (additive: «один раз» in the mismatch `when`/`action`) |
| 9 | doc review |
| P1 | command exit codes |

## Existing assertions that could be affected

| Test | Assertion | Effect | Needs human OK? |
|---|---|---|---|
| `__tests__/lib/reconcilePayments.test.ts` «selection (SC-B1)», line 55 | `expect(args.where).toEqual({ status, yooKassaPaymentId, createdAt })` | **Breaks by design**: `where` gains `paymentIssue: null`. Add the key to the expected object. | **Yes** |
| same file, line 65 | `where` has no `expiresAt` | Stays green. | No |
| same file, lines 92-98 `it.each(['already-paid','amount-mismatch'])` | no «reconciled» log, `{ checked: 1, paid: 0 }` | Stays green (the job is mocked at `applyPaymentResult`). | No |
| `applyPaymentResult.test.ts` lines 167-197 | mismatch with `baseOrder.paymentIssue: null` → `paymentIssue` written, one `log.error` naming `order-1` | Stay green: stored `null` ≠ new text, so the first alert still fires. | No |
| `applyPaymentResult-resolution.test.ts` «keeps the resolution when the same text…» | an `order.update` with the same text, no `paymentIssueResolved*` keys | Stays green only because the write is kept (Decision 2). It mocks `error` and `info` as `vi.fn()`, so the new `log.info` is harmless. | No (but do not skip the write) |
| `applyPaymentResult-oversell.test.ts` line 106, 137, 193-194, 236 | `log.error` not called on mismatch/already-paid paths; outcome `'amount-mismatch'`; logged JSON has no PII | Stay green (`order()` has no stored issue; line 236 inspects `log.error` calls only). | No |
| `applyPaymentResult-outcome.test.ts` line 73 | outcome `'amount-mismatch'` | Stays green (logger mocked, outcome unchanged). | No |
| `alerts-page.test.tsx` | `SITE_EMAILS` names, `< 320`, `/решённ/`, `getByText(alert.when/action)` | Stay green if the new copy keeps the length under 320; the page test reads the strings from `alertsContent`, so copy can change freely. | No |
| webhook route tests | `applyPaymentResult` is mocked | Unaffected. | No |

Only one existing assertion changes. If the human prefers none: add the job exclusion as a separate step later and ship only the `handleSucceeded` change (stops the emails, keeps the ЮKassa calls).

## Open questions (recommended answer each)

- **O-1.** Dedupe in the handler only, the job only, or both? Recommend **both** (Decision 1).
- **O-2.** Exclude every order with `paymentIssue` from the job, including resolved ones and with no `canceled` carve-out? Recommend **yes**: a `succeeded` payment cannot turn `canceled`, and a resolved order needs no re-check.
- **O-3.** Log level of the suppressed repeat: `info` with `amount mismatch already flagged for order …`? Recommend **info**, as it stays in BetterStack but matches none of the existing queries. Alternative: no log at all (smaller diff, but an admin cannot see in logs that a redelivery arrived).
- **O-4.** Keep the redundant `order.update` on a repeat? Recommend **keep** (an existing test depends on it, one idempotent write).
- **O-5.** Approve the single changed assertion (`reconcilePayments.test.ts` SC-B1 `where`)? Recommend **yes**.
- **O-6.** Add «Письмо приходит один раз на заказ.» to the `/admin/alerts` copy? Recommend **yes**, so an admin does not wait for a reminder that will not come; the email is the only prompt, so resolution and follow-up must not rely on a second email.

## Decisions (Gate 1, 2026-12-12)
All recommended answers accepted (O-1 to O-6), including O-5: the `__tests__/lib/reconcilePayments.test.ts` SC-B1 `where` assertion gains `paymentIssue: null`.
