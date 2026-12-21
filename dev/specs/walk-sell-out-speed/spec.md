# Spec: walk-sell-out-speed

**Goal:** On `/admin/analytics`, a new block «Как быстро раскупают» shows, for each walk, how many days before the start it sold out and what share of seats was sold 7 days and 1 day before the start, plus how many walks sold out completely, so an admin can decide when to add a second date or raise capacity, and when announcing earlier is enough.

## Story (DRAFT, the human owns and edits this)

As an admin, I want to see how early each walk sells out and how full it was a week and a day before the start, so that I can tell which walks need a second date or more seats and which only need an earlier announcement.

Acceptance (expanded from the product-owner intent):
- [ ] Given a walk with capacity 10 whose last seat was paid 5 Moscow days before the start, then its row shows «за 5 дн.».
- [ ] Given that walk had 6 seats paid 8 days before and 9 seats paid 2 days before the start, then «Продано за 7 дней до» shows «60%» and «Продано за 1 день до» shows «90%».
- [ ] Given 3 of 8 walks in the range sold out, then the summary reads «Раскуплено полностью: 3 из 8» with the median days among those 3.
- [ ] An upcoming walk whose 7-day mark has not passed yet shows «—» in that column, not a percentage.
- [ ] A walk with capacity 0 shows «—» for both shares and is not counted as sold out.

## Builds on (merged, reused unchanged)

`getAnalytics` (one `Promise.all` stage, then the seat/history stage), the fill block's walk set and `seatGroups`, `moscowDayDiff`, `median`, `formatPercent`, `formatDays`, `NO_VALUE`, `AnalyticsSection` («Как считается», `isEmpty`), `RowLimitNote`, `TABLE_ROW_LIMIT`, `EXPLANATIONS`. No schema change, no tracking, no migration, no raw SQL in the read path.

## Definitions (the contract the tests assert)

- **Walk set** = the fill block's: `startsAt` within the range, status `ACTIVE` or `PAST` (D-1).
- **Paid seats** = `OrderItem.quantity` of orders with status `PAID`. Capacity = the walk's **current** `capacity` (the only value stored).
- **Sold out** = capacity > 0 and total paid seats (the fill block's `seatGroups`, including orders with `paidAt = null`) ≥ capacity. Always agrees with «Заполнено ≥ 100%» in the fill block.
- **Sold-out moment** = among PAID items with non-null `paidAt`, sorted by `paidAt` ascending, the `paidAt` of the item at which cumulative quantity first reaches ≥ capacity. Items with equal `paidAt` give the same moment, so tie order cannot change the result. Later orders (oversell) are ignored for the moment.
- **Days before start** = `max(0, moscowDayDiff(soldOutMoment, startsAt))`: whole Moscow calendar days, same rule as «За сколько дней покупают»; paid after the start gives 0. `null` when the walk is not sold out, or sold out but dated seats alone never reach capacity (some seats have `paidAt = null`).
- **Share at N days (N = 7, 1)** = dated paid seats whose `moscowDayDiff(paidAt, startsAt) ≥ N` ÷ capacity (D-3: Moscow calendar days, so «7 days before» means paid on or before the 7th Moscow day before the start day, consistent with the days column). Not capped: more than 100% is shown as is (oversell), like the fill block. Whole percent via `formatPercent`.
- **Mark reached** (for walk start `S`, at `now`): `moscowDayDiff(now, S) < N`, i.e. the Moscow day that closes the mark has fully passed. Not reached → share `null` («—»). Past walks have always reached both marks.
- **Capacity ≤ 0:** shares `null`, not sold out, days `null`.
- **Summary** = `soldOutCount` of `total` (all walks in the set, computed before the row limit) and `medianDays` = `median` of non-null days over sold-out walks (`null` → «—»).
- **Undated seats** (`paidAt = null`): counted for «sold out» (so the fill block and this block agree), excluded from timing and from the shares; shares for such a walk are therefore a lower bound (stated in «Как считается»).

## Behaviour

1. **Query.** In the second stage of `getAnalytics` (next to `seatGroups`, same `walks.length === 0` short-circuit) one `prisma.orderItem.findMany({ where: { walkId: { in: walkIds }, order: { status: 'PAID', paidAt: { not: null } } }, select: { walkId: true, quantity: true, order: { select: { paidAt: true } } } })`. One call for all walks, no per-walk queries, no raw SQL, no user/email/price field.
2. **Compute.** New pure `computeSellOut(walks, soldTotals, datedItems, now)` in `compute.ts` (named constants for the marks: `SELL_OUT_MARK_DAYS = { week: 7, day: 1 }`). `getAnalytics` passes `now`, already a parameter.
3. **Result** `AnalyticsData.sellOut = { rows: SellOutRow[], total, soldOutCount, medianDays }` with `SellOutRow = { walkId, title, startsAt (ISO), capacity, soldOut: boolean, daysBeforeStart: number | null, shareAt7: number | null, shareAt1: number | null }`. Rows sorted newest start first, sliced to `TABLE_ROW_LIMIT` after the summary is computed.
4. **UI** (`SellOutSection.tsx`, server component, no `'use client'`, no inline styles, existing table classes): placed in `AnalyticsSections` right after `FillSection` (D-7).
   - Title «Как быстро раскупают»; `id="sellOut"`.
   - Summary `StatList`: «Раскуплено полностью» → «3 из 8»; «Медиана» → «5 дн.» (or «—»).
   - Table, single header row: «Прогулка», «Начало», «Раскуплена», «Продано за 7 дней до», «Продано за 1 день до». Start cell formatted as in the fill block.
   - «Раскуплена» cell: not sold out → «Не раскуплена»; days 0 → «В день прогулки»; days N ≥ 1 → «за N дн.»; sold out with unknown moment → «—».
   - Share cells: `formatPercent`, `null` → «—».
   - When any row has a `null` share because the mark is not reached: note under the table ««—» в столбцах «Продано за…» — срок ещё не наступил». Not rendered otherwise. (Capacity 0 also gives «—»; the «Как считается» text covers it.)
   - `<RowLimitNote shown total />` below. Empty state (no walks in the set): «Нет данных за выбранный период» (shared `EMPTY_TEXT`).
5. **«Как считается»** (`EXPLANATIONS.sellOut`, exact text):
   «Прогулки, которые начинаются в выбранный период: активные и прошедшие, как в «Заполняемости». Прогулка раскуплена, если оплачено мест не меньше текущей вместимости; если вместимость потом меняли, считается по текущей. «Раскуплена» — за сколько календарных дней до начала (московское время) оплачено последнее место: «В день прогулки» — в день начала. «Продано за 7 дней до» и «за 1 день до» — какая доля мест была оплачена к концу дня, отстоящего от дня прогулки на 7 или 1 день; больше 100% значит, что продали больше мест, чем вместимость. «—» — срок ещё не наступил, вместимость 0 или у части оплат нет даты (тогда доля может быть занижена). Медиана — по раскупленным прогулкам: половина раскуплена раньше, половина позже. Учитываются только оплаченные заказы; возвратов в данных нет, поэтому отменённые билеты не освобождают места.»
6. **Manual** (`manualContent.ts`, section `analytics`): add to `can`: «В блоке «Как быстро раскупают» посмотреть, за сколько дней до начала прогулка раскупается и какая доля мест продана за 7 и за 1 день до неё: если прогулки раскупают заранее, пора добавлять дату или места; если билеты берут в последние дни, достаточно раньше объявить.» Extend the `intro` list with «как быстро раскупают прогулки». Additive only.

## Success criteria

Data and query
- [ ] SC-1: The walk set is the fill block's: the `walk.findMany` call is unchanged and `sellOut` is built from the same rows (a DRAFT/CANCELLED walk never appears; `total` equals `fill.total`).
- [ ] SC-2: `getAnalytics` issues exactly one new `orderItem.findMany` for sell-out data, with `where` `walkId in <all selected ids>` and `order: { status: 'PAID', paidAt: { not: null } }`, selecting only `walkId`, `quantity`, `order.paidAt`; it is skipped (no call) when there are no walks; the call count does not grow with the number of walks; no `$queryRaw`/`$executeRaw` in `getAnalytics`.

Compute (pure)
- [ ] SC-3: Sold-out moment: capacity 10, items 4 (day A), 3 (day B), 5 (day C) give `soldOut = true` and the days of day C (the item that reaches ≥ 10); items totalling 9 give `soldOut = false`, days `null`; two items with the same `paidAt` give the same result in either input order.
- [ ] SC-4: Days before start: paid 13 Dec 23:00 Moscow, start 20 Dec 09:00 gives 7; paid 14 Dec 00:30, same start, gives 6 (Moscow calendar days, not 24-hour blocks); paid after the start gives 0.
- [ ] SC-5: Shares: capacity 10 with 6 seats paid 8 days before and 3 more 2 days before give `shareAt7 = 0.6`, `shareAt1 = 0.9`; a seat paid on the 7th Moscow day before the start counts at 7, one paid on the 6th does not (boundary both marks).
- [ ] SC-6: Mark not reached: walk starting in 3 days gives `shareAt7 = 0.x` (reached, `moscowDayDiff(now, S) = 3 < 7`) and `shareAt1 = null` (3 ≥ 1); walk starting in 10 days gives both `null`; walk starting exactly 7 Moscow days ahead gives `shareAt7 = null`, 6 days ahead gives a number; a past walk gives numbers for both.
- [ ] SC-7: Oversell: capacity 10, 12 seats paid early gives `soldOut = true`, `shareAt7 = 1.2` (not capped); moment is the item crossing 10. A walk with capacity > 0 and no paid seats gives `soldOut = false`, shares `0` once reached, `null` before.
- [ ] SC-8: Capacity 0 gives `soldOut = false`, days and both shares `null`, no NaN/Infinity.
- [ ] SC-9: Undated seats: capacity 10, 4 dated seats plus 6 undated (total 10) gives `soldOut = true`, `daysBeforeStart = null`, shares computed from dated seats only; the walk counts in `soldOutCount` but not in the median.
- [ ] SC-10: Summary: 8 walks, 3 sold out with days 2, 5, 9 gives `soldOutCount = 3`, `total = 8`, `medianDays = 5`; no sold-out walks gives `medianDays = null`; with more walks than `TABLE_ROW_LIMIT` the summary still counts all walks while `rows.length` is the limit.
- [ ] SC-11: Rows are sorted newest `startsAt` first.

Render
- [ ] SC-12: `SellOutSection` renders one `<thead>` row with the five `th` headers above; cells show «за 5 дн.», «В день прогулки», «Не раскуплена», and «—» for null shares/unknown moment; shares render as whole percents (`60%`, `120%`).
- [ ] SC-13: The summary shows «Раскуплено полностью» «3 из 8» and «Медиана» «5 дн.» (or «—»); the not-reached note appears only when some share is null because of a mark not yet reached; with no walks the block shows «Нет данных за выбранный период»; `RowLimitNote` shows when `total > rows.length`; the file has no `'use client'` and no inline `style`.
- [ ] SC-14: `AnalyticsSections` renders the new block directly after the fill block; the other blocks are unchanged; «Как считается» of the block is a non-empty `<details>` containing: current capacity, Moscow calendar days, «В день прогулки», the over-100% explanation, the meaning of «—», that undated payments can understate the share, the median, and that there are no refunds in the data.

Manual
- [ ] SC-15: The `analytics` manual section contains the new `can` item (key phrases «Как быстро раскупают», «за 7 и за 1 день»); existing manual tests pass with additive changes only.

Hygiene
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0; failing tests committed first as `test: ...`.

## Edge cases

- Capacity lowered after sales: the walk may show «sold out» earlier than it really was; raised: a previously full walk shows «Не раскуплена». Only the current capacity is stored; stated in the text.
- Several items for one walk in one order: handled as separate items with the same `paidAt`.
- A paid order for one walk and another walk: only items of the selected walks are fetched.
- Sold out and paid after the start (late admin sale): days 0, shown «В день прогулки».
- Walk starting today with a mark of 1 day: reached (start day has begun), share shows.
- Capacity 1, one seat: sold out; both shares 0 or 1 depending on timing.
- All-time range: the item query may be large; narrow `select` keeps it bounded to paid items of ACTIVE/PAST walks (accepted, no pagination).

## Error cases

- DB error on the new query propagates to `app/admin/error.tsx`, like the other sections.
- Items whose `walkId` is not in the walk set cannot occur (filtered by `in`); orphan items are ignored by the compute.
- Orders with `paidAt = null`: never an error; see Undated seats.

## Out of scope

- Any schema change, capacity-change history, tracking of when seats were released or refunded, per-ticket-type timing.
- Marks other than 7 and 1 day, a configurable mark, charts, trend lines, recommendations or alerts («add a date»), CSV export, comparison with the previous period.
- Changes to the fill block, lead-time block or any other block.
- Hold/pending reservations (not paid, so not counted).

## Technical notes

**Files likely affected:** `lib/admin/analytics/queries.ts`, `lib/admin/analytics/compute.ts` (+ named constants in `constants.ts`), `types/analytics.ts` (`SellOutRow`, `sellOut`), `lib/admin/analytics/explanations.ts` (`sellOut`), new `app/admin/analytics/SellOutSection.tsx`, `app/admin/analytics/AnalyticsSections.tsx`, `lib/admin/manualContent.ts`.
**Constraints:** read path without raw SQL; narrow `select`; server component; CSS only through existing `analytics.module.css` classes; no magic numbers (marks and the 7/1 are named constants); no `any`.
**Dependencies:** none new.
**Existing-test impact (mock-only, to be noted in the PR):** `analytics-queries`, `analytics-sources-queries` and `analytics-visitors-queries` mock `prisma.orderItem.findMany` for the paid-items query; the new call uses the same method, so those mocks must return per-call data (discriminate on `where.walkId`) instead of one value; `analytics-page` and `analytics-sources-page` fixtures gain the `sellOut` field. No assertion is weakened.

## Test mapping

| SC | Test file |
|---|---|
| 1, 2 | `__tests__/admin/analytics-sellout-queries.test.ts` (new); existing query tests get the mock-only change above |
| 3, 4, 5, 6, 7, 8, 9, 10, 11 | `__tests__/admin/analytics-sellout-compute.test.ts` (new) |
| 12, 13, 14 | `__tests__/admin/analytics-sellout-page.test.tsx` (new); `analytics-page` / `analytics-sources-page` fixture-only additions |
| 15 | `__tests__/admin/manual-sellout.test.ts` (new) |
| P1 | command exit codes |

## Decisions (Gate 1 approved 2026-12-21)

- D-1 **Walk set:** reuse the fill block's (start in range, ACTIVE/PAST). Alternative: also include CANCELLED walks (they never really sold out; rejected).
- D-2 **Sold-out rule:** total paid seats (including undated) ≥ current capacity; moment from dated items only. Keeps this block consistent with «Заполнено 100%».
- D-3 **Marks:** Moscow calendar days (`moscowDayDiff ≥ N`), not 24-hour offsets. Same unit as the days column and «За сколько дней покупают», so a walk sold out «за 7 дн.» always has a 7-day share ≥ 100%. Alternative: `paidAt ≤ startsAt − N×24h` (exact hours, but disagrees with the days column near midnight).
- D-4 **Oversell:** shares not capped (120% shown), like the fill block; text explains.
- D-5 **Not reached yet:** «—» plus a short note under the table; never a partial number.
- D-6 **Sort and limit:** newest start first, `TABLE_ROW_LIMIT` with `RowLimitNote`; summary over all walks.
- D-7 **Placement:** separate block right after «Заполняемость прогулок», not merged (different question, own «Как считается», own empty state).
- D-8 **Median:** over sold-out walks with a known moment, even-count median rounded as the existing `median`.
- D-9 **Capacity edits:** current value only; limitation documented in the text, not coded.
- D-10 **Performance:** one extra `orderItem.findMany` for all selected walks, in the existing second stage; no N+1; no index change.

## Open questions

- None blocking. Confirm D-3 (calendar days vs 24 hours) and D-7 (separate block) at Gate 1.
