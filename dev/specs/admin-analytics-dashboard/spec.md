# Spec: admin-analytics-dashboard

**Goal:** An admin can open `/admin/analytics` and see business metrics (revenue, walk fill, checkout abandonment, ticket mix, repeat buyers, lead time, requests, sign-ups) for a chosen Moscow-time date range, computed server-side from existing DB rows.

## Code facts that shape this spec (verified 2026-12-21)

- **Only walks are sold through `Order`.** `OrderItem.walkId` is required and there is no expedition or BirdID FK on `Order`/`OrderItem`. Expeditions have `Request(type=EXPEDITION)` and BirdID has an external `formUrl`; neither produces revenue rows. So "revenue by product" is **not computable** for expeditions or BirdID. See O-1.
- **Statuses.** `OrderStatus` = PENDING, AWAITING_PAYMENT, PAID, FAILED, EXPIRED. There is **no refund or cancelled status**. `Order.paymentIssue` (nullable text) flags amount mismatch or oversell; `paymentIssueResolvedAt` marks it resolved.
- **Lazy expiry.** An unpaid order past `expiresAt` can still be stored as PENDING or AWAITING_PAYMENT until the reconcile job runs. `effectiveOrderStatus(status, expiresAt, now)` in `lib/admin/userPurchases.ts` encodes this. Analytics must apply the same rule, otherwise abandonment is undercounted.
- **Capacity.** `Walk.capacity` (int) is the walk total. `TicketType.capacity` (default 0) is per type; the sum of type capacities may differ from `Walk.capacity`. Seats taken = sum of `OrderItem.quantity` over PAID orders (one `Ticket` row is created per unit by `applyPaymentResult`; both give the same number for a healthy order).
- **Binoculars.** `OrderItem.hasBinoculars` is `Boolean?` and applies to the whole item (all `quantity` units). NULL for older orders or walks without rental.
- **Money.** `Order.totalKopecks`, `OrderItem.unitPriceKopecks` are Int kopecks. `utils/formatMoney.ts` has `formatKopecksShort`. A PAID `Order.totalKopecks` is the revenue source; `OrderItem.quantity * unitPriceKopecks` per walk is the per-walk source. Sums can exceed Int range only above ~21 million RUB per query; use `BigInt`/`::bigint` in aggregates (see Technical notes).
- **Time zone.** `lib/moscowTime.ts` exports `MOSCOW_TZ`, `parseMoscowDatetimeLocal`, `moscowDayDiff` (UTC+3 fixed since 2014).
- **Admin pattern.** `app/admin/layout.tsx` calls `notFound()` unless `isAdmin(role)` (ADMIN or SUPERADMIN); pages add no own guard; `middleware.ts` also blocks non-admins. Nav is `components/admin/AdminNav.tsx` (client, `PRIMARY` / `SECONDARY` arrays, `ROUTES.admin.*` in `utils/routes.ts`). Existing tests fix the order «Пользователи» then «Инструкция» then «Алерты» (`manual-nav`, `alerts-page`), so the new item must not go between them. Raw SQL is not used anywhere in `lib/` or `app/` today.
- **Existing filter pieces.** `app/admin/walks/DateRangeFilter.tsx` (client) and `app/admin/_shared/listUtils.ts` exist; the analytics filter should be a plain `<form method="get">` (no client JS) unless reuse is trivial.

## Definitions (the contract the tests assert)

- **Period / range.** Query params `from` and `to` as `YYYY-MM-DD` Moscow calendar dates, inclusive. Internally the range is `[from 00:00 MSK, (to + 1 day) 00:00 MSK)` converted to UTC instants. Default: last 30 Moscow days ending today. Max range 366 days. **All time:** `period=all` with blank or missing `from`/`to` selects all time; a valid `from`/`to` pair wins over `period=all` (entering dates and pressing «Показать» leaves all time); the range is `[1970-01-01T00:00Z, tomorrow 00:00 MSK)`, the 366-day limit does not apply, and granularity defaults to `month` unless `granularity` is given. Empty `from` and `to` (the form submitted with blank dates) count as missing, not invalid.
- **Bucketing.** Revenue and sign-ups are bucketed by **Moscow** week (Monday start) or month; the user toggles `granularity=week|month` (default `week`). Bucket key is computed in SQL with `AT TIME ZONE 'Europe/Moscow'`, never in the server's zone.
- **Revenue order.** An order counts as revenue iff `status = PAID` and `paidAt` in range (revenue is dated by `paidAt`, falling back to nothing: a PAID order with `paidAt` NULL is excluded and counted in a visible "без даты оплаты" note). Revenue = `SUM(Order.totalKopecks)`.
- **paymentIssue orders.** A PAID order with an unresolved `paymentIssue` still counts as revenue (money was received) and is also counted in a separate "требуют проверки: N / X ₽" line. Resolved issues count normally. FAILED, EXPIRED and effectively expired orders never count. There are no refunds in the data model, so revenue is gross (see O-3).
- **Per-walk revenue** = `SUM(quantity * unitPriceKopecks)` of OrderItems of in-range PAID orders, grouped by `walkId`. Its total can differ from order totals (discounts do not exist today; if they ever do, the difference is shown nowhere, out of scope).
- **Abandonment.** Population = orders with `createdAt` in range. Paid = `PAID`. Not paid = everything else after applying lazy expiry (FAILED, EXPIRED, effective EXPIRED). Orders still genuinely holding (`expiresAt > now`, status PENDING/AWAITING_PAYMENT) are excluded from both numerator and denominator and shown as "в процессе: N". Rate = notPaid / (paid + notPaid), shown as a whole percent; denominator 0 shows "—".
- **Fill rate** per walk = seats sold / `Walk.capacity`, for walks with `startsAt` in range and `status` in ACTIVE, PAST (DRAFT, DELETED and CANCELLED excluded). `Walk.capacity = 0` shows "—", not a division error. Value may exceed 100% (oversell) and is shown as is.
- **Ticket types.** Group PAID, in-range OrderItems by `ticketTypeName`; NULL name is shown as "Без типа (старые заказы)". Metric = units (`SUM(quantity)`) and share of total units. Binocular share = units with `hasBinoculars = true` / units with `hasBinoculars IS NOT NULL` (NULL rows excluded from the denominator).
- **Repeat customers.** Among users with at least one PAID order with `paidAt` in range: `buyers`, `repeat` (users with 2 or more PAID orders **ever**, at least one of them in range), repeat share, and **median** gap in whole days between consecutive PAID orders (by `paidAt`) of repeat users, computed over all of their history. Median, not mean (a few long gaps skew means). No repeat users shows "—". For an all-time view the admin picks «За всё время» in the filter.
- **Lead time.** For PAID orders in range, per OrderItem: `walk.startsAt - order.paidAt` in whole Moscow days (`moscowDayDiff`). Show the median and buckets: same day or less (0), 1-3, 4-7, 8-14, 15+. Negative values (paid after start) go to the "0" bucket and are counted in a note. Weighted per OrderItem, not per unit.
- **Requests.** `Request.createdAt` in range, counted by `type` (all six `RequestType` values shown, zero included), total shown. Status is ignored.
- **Sign-ups.** `User.createdAt` in range, `deletedAt IS NULL`, `role = USER` (admins are staff, not customers), bucketed like revenue. Blocked users are included.

## What to build

1. **`lib/admin/analytics/range.ts`**: `parseAnalyticsParams(raw)` (Zod 4) returning `{ from, to, granularity, fromUtc, toUtcExclusive }`; invalid or missing values fall back to defaults; `from > to` or range over 366 days falls back to default and sets `adjusted: true`.
2. **`lib/admin/analytics/queries.ts`** + **`lib/admin/analytics/compute.ts`**: `queries.ts` fetches only the fields each metric needs (`findMany` with `select`, `groupBy`, `count`) and hands plain rows to pure functions in `compute.ts` (Moscow bucketing, medians, gaps, lead time, abandonment, fill rate, ticket mix). **No raw SQL** (none exists in the codebase; CI unit tests have no database, so logic in SQL could not be tested). At current volume (hundreds to low thousands of orders per year, range capped at 366 days) fetching narrow rows is cheap. Kopeck sums are JS numbers (exact up to 2^53).
3. **`lib/admin/analytics/format.ts`** (pure): percent, median, bucket labels in Russian (`«нед. 14 дек»`, `«дек 2026»`), kopecks via `formatKopecksShort`. No magic numbers (named constants for bucket edges, 366-day max, default 30 days, top-N).
4. **`lib/admin/analytics/explanations.ts`**: one plain-Russian «Как считается» text per section, written for admins (which orders count, which date is used, what is excluded).
5. **`app/admin/analytics/page.tsx`** (Server Component, `searchParams: Promise<...>`), `analytics.module.css`; loading uses the existing `app/admin/loading.tsx`. The admin manual (`lib/admin/manualContent.ts`) gets an «Аналитика» section (required by the existing manual-nav test). Sections, each an `<section aria-labelledby>` with an `h2`: Выручка (total, per bucket table, per walk table, "требуют проверки" line, product note per O-1), Заполняемость прогулок, Незавершённые заказы, Типы билетов и бинокли, Повторные покупатели, За сколько дней покупают, Заявки по типам, Новые пользователи. Every section has a collapsed `<details>` «Как считается» (native element, no JS) with its explanation text. Filter panel at the top (no JS, everything is a link or a GET form): a «Период» group of one-click links «7 дней», «30 дней», «90 дней», «12 месяцев» (all ending today, keeping the current step) and «Всё время» (`?period=all`); a «Шаг» group of links «По неделям» / «По месяцам» that keep the current dates or all time; the current option in each group has `aria-current="true"`; a collapsed `<details>` «Свои даты» (open automatically when the range matches no preset) holding a GET form with «С», «По» (always filled: the current range, or the last 30 days in all-time mode), a hidden `granularity` and «Показать»; and a status line «Показано: 1 дек – 31 дек 2026, по неделям» / «Показано: всё время, по месяцам». Tables are plain HTML in a scroll wrapper; per-walk and fill-rate tables are capped at the top 50 rows by revenue / by startsAt desc, with a "показаны 50 из N" line. No chart library; bars, if any, are CSS (`width` set via a CSS custom property from a `data-` attribute is **not** allowed as inline style; use `<meter>` or `<progress>` elements).
6. **Nav and route:** `ROUTES.admin.analytics = '/admin/analytics'`; «Аналитика» added to `SECONDARY` between «FAQ» and «Покупки» (does not touch the fixed Пользователи-Инструкция-Алерты order).
7. **Access:** ADMIN and SUPERADMIN, via the existing `AdminLayout` guard only.

## Success criteria

- [x] SC-1: `parseAnalyticsParams`: no params gives a 30-day Moscow range ending today and `week`; `from=2026-12-01&to=2026-12-31` gives `fromUtc = 2026-11-30T21:00:00Z` and `toUtcExclusive = 2026-12-31T21:00:00Z`; `granularity=year`, `from=garbage`, `to` before `from`, and a range over 366 days fall back to defaults with `adjusted: true`; an array value (`?from=a&from=b`) uses the default.
- [x] SC-2: Revenue total equals the sum of `totalKopecks` of PAID orders with `paidAt` in range; a PAID order with `paidAt` outside the range, and PENDING, AWAITING_PAYMENT, FAILED, EXPIRED orders, add 0 (mocked-Prisma test asserting `where` plus pure compute).
- [x] SC-3: An order paid at 2026-12-31T21:30:00Z (= 2027-01-01 00:30 MSK) lands in the January 2027 month bucket and in the week starting Monday 2026-12-28 (Moscow), not in December.
- [x] SC-4: A PAID order with unresolved `paymentIssue` counts in revenue and in the "требуют проверки" line; with `paymentIssueResolvedAt` set it counts only in revenue.
- [x] SC-5: Per-walk revenue equals `SUM(quantity * unitPriceKopecks)` of PAID in-range items per walk; the value is exact for a total above 2^31 kopecks (JS number path, exact for safe integers).
- [x] SC-6: The page states that only walk sales are included and that expeditions and BirdID are not sold through orders (text present), and renders no per-product revenue rows for them.
- [x] SC-7: Fill rate: 8 paid units on a walk with capacity 10 shows 80%; capacity 0 shows "—"; 12 units on capacity 10 shows 120%; DRAFT, DELETED and CANCELLED walks are absent; PENDING/FAILED/EXPIRED items add 0 seats.
- [x] SC-8: Abandonment: 6 PAID, 2 FAILED, 1 EXPIRED, 1 PENDING with `expiresAt` in the past, 2 AWAITING_PAYMENT with `expiresAt` in the future gives rate 4/10 = 40%, "в процессе: 2"; zero denominator shows "—".
- [x] SC-9: Ticket types: units are summed per `ticketTypeName`; NULL name is labelled "Без типа (старые заказы)"; binocular share = true / non-null, NULL rows excluded from the denominator; no non-null rows shows "—".
- [x] SC-10: Repeat customers: the history query reads PAID orders (`paidAt` not null) of the in-range buyers only; a user with PAID orders on 2026-12-01 and 2026-12-11 (only the second in range) counts as repeat with gap 10 days; a user with one PAID order, and a user with one PAID plus one FAILED order, are not repeat; median of gaps {2, 10, 40} is 10; no repeat users shows "—".
- [x] SC-11: Lead time: paid 2026-12-01 14:00 MSK for a walk on 2026-12-05 10:00 MSK is 4 days (bucket 4-7); paid after the walk start goes to bucket 0 and the note count increments; median is computed per item.
- [x] SC-12: Requests: counts per `type` for `createdAt` in range, all six types listed with 0 where absent, any `status` counted; the page shows no response-time or status-duration figure.
- [x] SC-13: Sign-ups count only `role = USER`, `deletedAt IS NULL`, `createdAt` in range, bucketed in Moscow time.
- [x] SC-14: Empty state: with no rows in range every section renders its heading and the text «Нет данных за выбранный период» (no NaN, no "Infinity", no thrown error); the filter form still renders.
- [x] SC-15: Query hygiene: no `findMany` without `select` on `Order`, `OrderItem`, `User`, `Request`; no query selects `email`, `name` of users or `Request.message`; no `$queryRaw`/`$queryRawUnsafe` at all. Asserted by inspecting mocked Prisma call arguments.
- [x] SC-16: Walk and fill-rate tables render at most 50 rows with the "показаны 50 из N" line when more exist.
- [x] SC-17: `ROUTES.admin.analytics === '/admin/analytics'`; `AdminNav` shows «Аналитика» linking to it; existing nav tests (`manual-nav`, `alerts-page`, layout) pass unchanged.
- [x] SC-18: Access: the page file contains no own guard and is rendered inside `AdminLayout`; the layout test confirms a USER or signed-out session gets `notFound()` for `/admin/analytics` (extend the existing layout test, additive only).
- [x] SC-19: The page file has no `'use client'`; the custom-dates filter is a `<form method="get">` with labelled inputs; no inline `style` attributes; CSS is mobile-first (base styles without `max-width` queries; tables inside a horizontally scrollable wrapper).
- [x] SC-20: Each of the 8 sections contains a `<details>` whose `<summary>` is «Как считается» and whose text is non-empty. Key facts are stated: revenue text says only paid walk orders count and that the date is the payment date, and mentions orders «требуют проверки»; abandonment text says orders are taken by creation date and that orders still within the payment window are excluded; fill-rate text says seats are counted from paid orders against the walk capacity; repeat-customer text says «медиана»; lead-time text says days are counted from payment to walk start; sign-ups text says staff accounts and deleted users are excluded; requests text says all statuses count.
- [x] SC-21: All time: `parseAnalyticsParams({ period: 'all' })` gives `allTime: true`, `from: null`, `fromUtc` = 1970-01-01T00:00Z, `toUtcExclusive` = tomorrow 00:00 MSK, granularity `month`, `adjusted: false`; with `period=all`, blank dates keep all time and `granularity=week` is kept, while a valid `from`/`to` pair gives that range with `allTime: false`; an unknown `period` value falls back to the default range with `adjusted: true`; blank `from`/`to` give the default range with `adjusted: false`. A non-all-time range has `allTime: false`.
- [x] SC-22: With `period=all`, «Всё время» and «По месяцам» are current, the status line reads «Показано: всё время, по месяцам», the «Свои даты» inputs are filled (never empty), and `getAnalytics` receives the all-time range. The page has no step `<select>` and no «За период» / «За всё время» zone headings.
- [x] SC-23: `buildFilterLinks(range, today)` returns period links «7 дней», «30 дней», «90 дней», «12 месяцев» (e.g. today 2026-12-21 → `from` 2026-12-15, 2026-11-22, 2026-09-23, 2025-12-22, `to` 2026-12-21, current `granularity` kept) and «Всё время» → `/admin/analytics?period=all`; exactly the matching preset is current (default page → «30 дней»; all time → «Всё время»); a range matching no preset (including 30 days not ending today) has none current and `isCustom: true`; step links keep the dates (or `period=all`) and mark the current step. `formatRangeLabel('2026-12-01', '2026-12-31')` = «1 дек – 31 дек 2026», `formatRangeLabel('2025-12-01', '2026-01-31')` = «1 дек 2025 – 31 янв 2026».
- [ ] SC-24: Loading state: the page shell (heading, filter panel) renders without waiting for `getAnalytics`; the 8 sections are an async `AnalyticsSections` inside one `<Suspense>` whose fallback is `AnalyticsLoading` and whose `key` is `listKey(searchParams)` (changes with period or step, same for the same params in any order), so the fallback shows on every in-page switch, not only on first open. `AnalyticsLoading` shows the visible text «Считаем цифры за выбранный период…» in a `role="status"` element and placeholder blocks under `aria-busy="true"`.
- [x] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0; failing tests committed first as `test: ...`.

## Edge cases

- Walk deleted or cancelled after sales: its PAID revenue still counts in revenue totals and per-walk revenue (money was received); it is excluded from fill rate. Revenue per walk shows its title and a "(отменена)" / "(удалена)" suffix.
- Order with several items on different walks: order total counts once in period revenue; per-walk revenue splits by item.
- Order created in range, paid after range end: counts in abandonment as PAID (population is by `createdAt`) but in revenue only in the period of `paidAt`. The two metrics use different dates on purpose; the page says which date each uses.
- `unitPriceKopecks = 0` (free walk): revenue 0, units still counted in fill and types.
- Soft-deleted users: their orders and requests still count (history is business data); sign-ups exclude them.
- Same user in several PAID orders on one day: gap 0 days, still a repeat.
- Range of one day, or a range containing no walks: handled by the empty state.
- Two ticket types with the same name on different walks: grouped together by name.
- DST: none in Moscow; do not add DST logic.

## Error cases

- Invalid or hostile query params: fall back to defaults (SC-1), never reach SQL as raw text.
- A Prisma or SQL error: propagates to `app/admin/error.tsx`; no partial page, no swallowed error.
- One slow metric does not need isolation in this iteration; all queries run in parallel via `Promise.all` and the page uses `loading.tsx`.

## Out of scope

- Team response time or request handling speed, request status funnels.
- Revenue for expeditions and BirdID, refunds, discounts, payment-provider fees, taxes.
- Third-party tracking, page views, traffic sources, conversion from site visits, any new tracked data or schema change/migration.
- Export (CSV), charts via a library, caching or materialised views, scheduled reports or emails.
- Comparison with a previous period, forecasts, per-guide or per-location breakdowns.
- Audit logging of page views.

## Technical notes

**Files likely affected:** new `lib/admin/analytics/{range,queries,compute,format,explanations}.ts`, `app/admin/analytics/{page.tsx,loading.tsx,analytics.module.css}`; edit `utils/routes.ts`, `components/admin/AdminNav.tsx`; tests in `__tests__/admin/analytics-*.test.ts(x)`; optional mention in `app/admin/help` manual (check `manual-content.test.ts` first).
**Constraints:** no schema change, no raw SQL. Money stays Int kopecks. Mobile-first CSS, no inline styles, one component per file (section components in `app/admin/analytics/` as server components). Existing indexes cover most filters (`Order [status, expiresAt]`, `User createdAt`, `Request createdAt`); `Order.paidAt` and `Order.createdAt` alone are not indexed. At current volume a sequential scan is fine; adding an index is out of scope (see O-7).
**Dependencies:** none new (Zod 4 already installed).

## SC to test mapping

| SC | Test file |
|---|---|
| 1, 21 | `__tests__/admin/analytics-range.test.ts` |
| 23 | `__tests__/admin/analytics-filter-links.test.ts`, `analytics-format.test.ts` |
| 3, 5, 7-11 (logic) | `__tests__/admin/analytics-compute.test.ts` (pure) |
| 2, 4, 7, 12, 13, 15 (queries) | `__tests__/admin/analytics-queries.test.ts` (mocked Prisma) |
| formatting | `__tests__/admin/analytics-format.test.ts` |
| 6, 14, 16, 19, 20, 22, 23 | `__tests__/admin/analytics-page.test.tsx` |
| 17 | `__tests__/admin/analytics-nav.test.tsx` |
| 18 | existing layout test, additive case |
| 24 | `__tests__/admin/analytics-streaming.test.tsx` |
| P1 | command exit codes |

## Decisions (Gate 1, approved by the human 2026-12-21)

All proposed defaults accepted:
- Walks only for revenue; expeditions and BirdID appear only as request counts, with a note on the page.
- Access: ADMIN and SUPERADMIN (existing layout guard).
- Revenue is gross PAID; no refunds in the data.
- PAID orders with an unresolved `paymentIssue` count in revenue and in a separate «требуют проверки» line.
- Revenue dated by `paidAt`; abandonment by `createdAt`.
- Sign-ups: `role = USER`, not deleted, blocked included, no purchase required.
- Fill rate: `Walk.capacity`; ACTIVE and PAST walks starting in range, upcoming included as current fill.
- Range: default 30 days (today and the 29 days before), max 366, default granularity week; plus an «За всё время» option (see SC-21, SC-22).
- Filter panel redesigned for usability (human, 2026-12-21): preset period links, step links, «Свои даты» collapsed, status line.
- All-time view (human, 2026-12-21, replaces the earlier separate all-time zone and supersedes the "no all-time preset" default): one «За всё время» option in the filter applies to every section; repeat customers follow the selected range like the rest. Repeat gap: median days over the buyer's whole history. Median of an even count = mean of the two middle values, rounded to whole days.
- Tests: CI unit tests have no database → no raw SQL; logic lives in pure, unit-tested functions.
- Nav: «Аналитика» between «FAQ» and «Покупки».
- Added at Gate 1: every section explains how it is calculated (SC-20).
