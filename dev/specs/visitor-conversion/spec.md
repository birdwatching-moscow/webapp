# Spec: visitor-conversion

**Goal:** On `/admin/analytics`, the «Откуда покупатели» table also shows how many new visitors each channel and campaign brought and the conversion (paid orders ÷ visitors), so an admin can see "this post brought 300 visitors and 3 purchases".

## Story (DRAFT, the human owns and edits this)

As an admin, I want to see how many new visitors each channel/campaign brought next to its paid orders, so that I can tell which posts and partners bring buyers and which only bring clicks.

Acceptance (expanded from the approved feature description):
- [ ] Given a new visitor arrives with `?utm_source=telegram&utm_campaign=spring`, then the report for a range that contains that day shows Telegram and «spring · Telegram» with Посетителей +1.
- [ ] Given Telegram has 300 visitors and 3 paid orders in the range, then its row shows 300, 3 and «1,0%».
- [ ] A channel with visitors but no paid orders still appears (0 заказов, 0 ₽, conversion 0,0%).
- [ ] Visitors without any recorded source are not counted; the «Прямой заход / неизвестно» row shows «—» for visitors and conversion.

## Builds on (order-source-tracking, merged)

Reused unchanged: the `bw_src` first-touch cookie and the rules in `attributionCookieFor()` (GET only, not `/admin`, not assets, not prefetch/RSC, not bots, only when no valid cookie exists and there is a UTM mark or a foreign referrer); sanitisation and its charsets/caps; `resolveChannel()` and its alias/host tables; the single-table layout of `SourcesSection`; range handling in `lib/admin/analytics/range.ts` (Moscow calendar days, all-time honoured). Middleware keeps `runtime: 'nodejs'`, is not renamed, and its CSP/nonce code is not touched.

## Definitions (the contract the tests assert)

- **Visitor** = one new first-touch visitor = exactly one moment when middleware writes `bw_src`. Never counted any other way. A visitor with no UTM and no foreign referrer gets no cookie, so is **not counted**: visitors for «Прямой заход / неизвестно» are unknown, not zero.
- **Counting started** = the earliest `day` in `SourceVisit` (`countingStartedOn`, `YYYY-MM-DD` or `null` when the table is empty), read by the report — no constant to fill in at release, and correct on staging and production alike (D-6). Earlier days have no data; orders before it still have orders but no visitors, so conversion for ranges starting before it is overstated.
- **One visit per person per 90 days** on one browser (cookie lifetime, same constant as the cookie). Another device or private mode is a new visitor; cookies disabled recounts on every UTM landing (known limit, SC-17).
- **Day** = Moscow calendar date of the request (`moscowToday()`).
- **Visitors in range** = sum of `count` for rows whose `day` is within the range's Moscow dates (all-time = no bound).
- **Conversion** = paid orders in range ÷ visitors in range for the same channel (channel rows) or the same campaign + channel (campaign rows). Visitors 0 or unknown gives `null`, shown «—». It may exceed 100% (buyers who arrived before the range, or who were counted in an earlier period); the real number is shown, and «Как считается» says so.
- Display: conversion as a percent with one decimal and a comma («1,0%», «0,3%», «150,0%»); visitors as an integer; null as «—».

## Data model

New Prisma model `SourceVisit` (additive migration, no change to existing tables, no backfill):

| Column | Type | Note |
|---|---|---|
| `id` | Int autoincrement PK | |
| `day` | `DateTime @db.Date` | Moscow calendar date |
| `source` | `VarChar(40)` NOT NULL default `''` | `''` = absent |
| `medium` | `VarChar(40)` NOT NULL default `''` | |
| `campaign` | `VarChar(60)` NOT NULL default `''` | |
| `referrerHost` | `VarChar(100)` NOT NULL default `''` | |
| `count` | Int NOT NULL default 0 | |

- `@@unique([day, source, medium, campaign, referrerHost])`. NOT NULL with `''` is used because Postgres treats NULLs as distinct in unique keys (duplicate rows and a broken `ON CONFLICT`). Reading maps `''` back to `null` before `resolveChannel`.
- No IP, user id, cookie value, user agent or timestamp finer than a day is stored. Field values are the already-sanitised attribution fields.
- **Overflow bucket:** `source = '(other)'`, other fields `''`. `(` is outside the sanitiser charset, so a real UTM value can never equal it. `resolveChannel` shows it as «Прочие метки».

## Behaviour

1. **Count.** In middleware, when `attributionCookieFor()` returns a value, parse it with `parseAttribution` and call `recordVisit(attribution)` **without awaiting it** (`void recordVisit(...)`). Nothing is counted when no cookie is written.
2. **Write.** One parameterised `$executeRaw`: `INSERT INTO "SourceVisit" (day, source, medium, campaign, "referrerHost", count) VALUES (...) ON CONFLICT (day, source, medium, campaign, "referrerHost") DO UPDATE SET count = "SourceVisit".count + 1`. Atomic in the database, so N concurrent first visits give exactly +N. Prisma `upsert` is not used (not guaranteed atomic increment; can raise P2002 under concurrency). No string interpolation of values. (Same tool already used in `app/api/checkout/route.ts`.)
3. **Fire-and-forget.** `recordVisit` catches everything, logs via `createLogger` (context has no `message` key), and never throws or rejects. The response, `Set-Cookie` and CSP/`x-nonce` headers are identical whether the write succeeds, fails, or hangs.
4. **Abuse limits (all constants, applied before the write, in this order):**
   - **Per-IP rate limit:** at most `VISIT_RATE_LIMIT.maxRequests = 30` counted visits per `windowMs = 1 hour` per client IP, using the existing in-memory sliding-window pattern of `lib/rateLimit.ts` (own quiet store — no warning per blocked visit, so an attack does not flood the logs; key = `getClientIp()` from `lib/clientIp.ts`: `X-Real-IP`, else the **last** `X-Forwarded-For` entry set by nginx — the leftmost entries are client-controlled and would let anyone bypass the limit; never logged or stored). Over the limit: the visit is **not counted**; the cookie is still set and the response unchanged.
   - **Distinct-row cap:** at most `MAX_VISIT_ROWS_PER_DAY = 500` distinct `(source, medium, campaign, referrerHost)` keys per Moscow day, tracked in an in-memory set that resets on day change or process restart. A new key past the cap is counted into the overflow bucket instead. Keys already in the set keep counting normally.
   - Bound: rows per day ≤ 501 per process lifetime regardless of request volume; a restart can add at most another 500 for that day.
5. **Report.** Query `prisma.sourceVisit.groupBy({ by: ['source','medium','campaign','referrerHost'], _sum: { count: true }, where: { day: { gte, lte } } })` (no `$queryRaw`, narrow). Compute groups by `resolveChannel` on the stored fields (`''` to `null`), exactly like orders. Merge into `computeSources`:
   - Channel row: `visitors` (sum over all visit rows resolving to that channel, with or without campaign), `conversion`.
   - Campaign row (campaign + channel): visitors from visit rows with that campaign and channel.
   - Rows with visitors but no orders appear with 0 / 0 ₽. Sorting stays revenue desc, then visitors desc, then orders desc, then label. Campaign top-20 cut applies after sorting; a visitors-only campaign ranks below any campaign with revenue.
   - «Прямой заход / неизвестно» row: visitors and conversion `null`. A row always exists for it only when it has orders (as today).
   - The table has a **single header row**: «Канал / Посетителей / Заказов / Конверсия / Выручка / Доля». The «По кампаниям» separator row and `colSpan` follow the new column count (6).
   - Empty state «Нет данных за выбранный период» only when there are no orders **and** no visitors in range.
   - Under the table, when `countingStartedOn` is not null: «Посетителей считаем с <date>» (date as «21 дек 2026»); when it is null: «Посетителей пока не считали». Read with `prisma.sourceVisit.aggregate({ _min: { day: true } })` (no raw SQL).
6. **Texts.** The «Как считается» of the block and the manual sections `analytics` and `utm-guide` explain: what a visitor is; counting starts on the date shown under the table, no history before; one visit per person per N days on one browser (N from `ATTRIBUTION_COOKIE_MAX_AGE_SECONDS`); other device = unknown; cookies disabled = counted again; visitors without a mark are not counted and shown «—»; conversion may exceed 100% and why; labels are marks and referrers, not a count of all site traffic. The `utm-guide` sentence «Метки не покажут, сколько человек перешли и ничего не купили» is replaced (it is no longer true).

## Success criteria

Capture and counting
- [ ] SC-1: A request for which `attributionCookieFor` returns a value triggers exactly one `recordVisit` call with the parsed (sanitised) fields; a request for which it returns null (POST, `/admin`, asset, prefetch/RSC, bot, existing valid cookie, no UTM and no foreign referrer) triggers none.
- [ ] SC-2: `recordVisit` issues one `$executeRaw` whose SQL contains `ON CONFLICT` and `count = "SourceVisit".count + 1` (or equivalent) and receives values as parameters, never interpolated; absent fields are `''`, never null; `day` is the Moscow date (23:30 UTC on 2026-12-20 is `2026-12-21`).
- [ ] SC-3: Concurrency: 50 parallel `recordVisit` calls for one key on a real/pg-mem-free test database give `count = 50` and one row; if only a mocked client is available, the test asserts the single-statement atomic form (no read-then-write) and the criterion is verified in the staging smoke test (see Open decisions D-9).
- [ ] SC-4: Fire-and-forget: if the write rejects, throws synchronously, or never resolves, the middleware response is returned with the same `Set-Cookie`, `content-security-policy` and `x-nonce` as without it; the error is logged without a `message` key and no values from the request; nothing is thrown.
- [ ] SC-5: Existing `__tests__/middleware.test.ts` and `__tests__/attribution/*` pass without edits; `config.runtime === 'nodejs'`, the matcher is unchanged, `middleware.ts` exists.

Abuse limits
- [ ] SC-6: Rate limit: the 30th counted visit from one IP within an hour is written, the 31st is not; the cookie and response are still normal for the 31st; after the window the IP is counted again; two IPs have separate budgets; the key is `getClientIp()` (a forged leftmost `X-Forwarded-For` entry does not change it); no IP headers → the fixed fallback key `unknown`, without throwing.
- [ ] SC-7: Row cap: with 500 distinct keys already seen today, visit 501 with a new key is written to the `(other)` bucket (`source = '(other)'`, others `''`); a repeat of an already-seen key still increments its own row; after the Moscow day changes the cap resets.
- [ ] SC-8: The overflow value `'(other)'` cannot be produced by `sanitizeSource` (returns null for it) and `resolveChannel` renders it as «Прочие метки».

Schema
- [ ] SC-9: `schema.prisma` declares `SourceVisit` as above with the unique constraint on all five key columns and NOT NULL defaults `''`; the migration only creates that table and its unique index (no change to existing tables, no data change) and applies to a database with existing data.

Report
- [ ] SC-10: Query: `getAnalytics` reads visits with `sourceVisit.groupBy`, selecting only the four key fields and `_sum.count`, and the start date with `sourceVisit.aggregate({ _min: { day: true } })` (`countingStartedOn` = that Moscow date or `null`); `day` bounds equal the range's Moscow `from`/`to` dates; all-time adds no day bound; no `$queryRaw` anywhere in `getAnalytics` (existing test unchanged); no order, user or email field is read from the new table.
- [ ] SC-11: Compute: Telegram with visit rows 200 (`telegram`, `post`, `spring`) + 100 (`t.me` referrer only) and 3 paid orders shows visitors 300, orders 3, conversion 0.01; the «spring · Telegram» row shows visitors 200 and its own orders/conversion; aliases (`tg`, `telegram`) merge into one channel row exactly as orders do.
- [ ] SC-12: A channel with visitors and no orders appears with 0 orders, 0 ₽, conversion 0; a channel with orders and no visit rows has visitors 0 and conversion `null` (not Infinity/NaN); the unknown row always has visitors `null` and conversion `null` even if orders exist.
- [ ] SC-13: Conversion above 100% (5 orders, 2 visitors) is returned as 2.5 and rendered «250,0%», not capped; 1 order / 300 visitors renders «0,3%».
- [ ] SC-14: Sorting: revenue desc, then visitors desc, then orders desc, then label; campaign top-20 applies after the sort and `campaignsTotal` counts all campaign rows including visitors-only ones.
- [ ] SC-15: Render: one `<thead>` row with six `th` headers «Канал», «Посетителей», «Заказов», «Конверсия», «Выручка», «Доля»; the «По кампаниям» row spans six columns; `null` visitors/conversion render «—»; with zero orders and zero visitors the block shows «Нет данных за выбранный период»; with visitors but zero orders it renders the table; the page file still has no `'use client'` and no inline `style`; the other sections are unchanged.
- [ ] SC-16: The block shows «Посетителей считаем с 21 дек 2026» for `countingStartedOn = '2026-12-21'` and «Посетителей пока не считали» for `null`; «Как считается» (non-empty `<details>`) contains: visitor definition, that counting starts on the date under the table, the N days from the constant, «—» for visitors without a mark, the over-100% explanation, other device / cookies disabled.
- [ ] SC-17: Known limit documented, not coded: with cookies disabled every UTM landing writes a cookie attempt and counts again; the test asserts that a request without a valid cookie is counted each time (no server-side dedupe by IP/UA is added).

Manual
- [ ] SC-18: `manualContent.ts` sections `analytics` and `utm-guide` contain the new rules from Behaviour 6 (checked by key phrases; N is generated from the constant); the sentence «Метки не покажут, сколько человек перешли и ничего не купили» no longer appears; existing manual tests pass with additive changes only.

Hygiene
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0; failing tests committed first as `test: ...`.

## Edge cases

- Same person opens two UTM links in one session: first sets the cookie and counts; the second is ignored (valid cookie exists).
- UTM source present but invalid (garbage): no cookie, not counted.
- Referrer only (`t.me`) counts as a visitor for Telegram; UTM source `telegram` + referrer `t.me` counts once, under one row.
- Visit and purchase on different days or in different ranges: conversion mixes cohorts (stated in the text); a short range right after a campaign can show >100%.
- Bots, link-preview fetchers and prefetch are excluded by the existing rules; a bot that executes cookies-less browser-like requests is bounded by the rate limit and row cap, not eliminated.
- Visits written while a range's last day is in progress are included (day = today).
- Range starts before `countingStartedOn`: orders before it have no visits; stated in the text.
- Same campaign name under two channels: two rows, visitors kept separate.
- Two processes (restart/deploy overlap): rate limit and row cap are per process; accepted.

## Error cases

- DB error or missing table on write: logged (no `message` key), swallowed; page, cookie and CSP unaffected.
- DB error on the report query: propagates to `app/admin/error.tsx` like the other sections.
- Rate limit exceeded or cap reached: not an error; page responds normally; the visit is dropped or counted in the overflow bucket.
- Migration not yet applied when new middleware runs: every counted write fails and is logged; site keeps working. Deploy order: migration first (staging first).

## Out of scope

- Per-page views, bounce/session/funnel analytics, time on site, device or geo breakdown.
- Counting visitors without a source (no cookie, no count), de-duplicating cookie-less visitors by IP/UA/fingerprint.
- Third-party analytics (Metrika, GA), pixels, short links, client JS, server-side request logs.
- Backfilling visits before the release; deleting or editing counts in admin; CSV export; previous-period comparison.
- Conversion by cohort (matching orders to the visitor's own arrival day).
- Shared/distributed rate limiting (no Redis in this project).

## Technical notes

**Files likely affected:** `prisma/schema.prisma` + new migration; new `lib/attribution/visits.ts` (`recordVisit`, constants for limits in `lib/attribution/constants.ts`); `lib/rateLimit.ts` (new scope or sibling limiter; check `log.warn('rate limited')` does not flood logs on attacks, prefer a quiet variant); `middleware.ts` (`setAttributionCookie` only: call `recordVisit` after setting the cookie); `lib/admin/analytics/{queries,sources,format,explanations}.ts`; `types/analytics.ts` (`SourcesResult` rows get `visitors: number | null`, `conversion: number | null`); `app/admin/analytics/SourcesSection.tsx` (+ css if needed); `lib/admin/manualContent.ts`; `lib/attribution/channels.ts` («Прочие метки»).
**Constraints:** analytics read path has no raw SQL (`groupBy`/`findMany`, narrow `select`); the only raw SQL is the write in `recordVisit`, parameterised. No magic numbers (all limits named constants). Mobile-first CSS; six columns must stay inside the existing scroll wrapper. Server component stays free of client JS. `recordVisit` must not import anything Edge-only.
**Dependencies:** none new. Assumes un-awaited promises in the Node-runtime middleware complete (long-running VPS process, no serverless freeze); verify on staging.

## Test mapping

| SC | Test file |
|---|---|
| 1, 4, 5 | `__tests__/attribution/middleware-visit.test.ts` (new; `__tests__/middleware.test.ts` and existing attribution tests unedited) |
| 2, 3, 4, 17 | `__tests__/attribution/visits.test.ts` |
| 6, 7, 8 | `__tests__/attribution/visit-limits.test.ts` |
| 9 | `__tests__/schema/source-visit-schema.test.ts` |
| 10 | `__tests__/admin/analytics-visitors-queries.test.ts`; `analytics-queries` and `analytics-sources-queries` get a mock-only `sourceVisit` addition |
| 11, 12, 13, 14 | `__tests__/admin/analytics-visitors-compute.test.ts` (incl. `formatConversion`) |
| 15, 16 | `__tests__/admin/analytics-visitors-page.test.tsx`; `analytics-page` and `analytics-sources-page` get fixture-only field additions |
| 18 | `__tests__/admin/manual-visitors.test.ts` |
| P1 | command exit codes |

## Decisions (Gate 1 approved 2026-12-21: defaults accepted, D-5 and D-6 as below)

- D-1 **Rate limit:** 30 counted visits / hour / IP. Higher is kinder to mobile carrier NAT and offices; lower blocks abuse sooner.
- D-2 **Row cap:** 500 distinct keys per Moscow day, in memory, overflow into «Прочие метки». Alternative: DB-checked cap (exact across restarts, costs a read per new key).
- D-3 **Retention:** keep counts forever (at most ~500 small rows/day). Alternative: delete rows older than 2 years via a cron.
- D-4 **Unknown row:** visitors and conversion «—». Alternative: hide the two cells entirely.
- D-5 **Conversion format:** **decided** — one decimal with a comma («1,0%») for «Конверсия» only; «Доля» stays a whole percent.
- D-6 **Counting-start date:** **decided** — the earliest `day` in `SourceVisit`, shown under the table; no release-date constant.
- D-7 **Overflow label:** «Прочие метки».
- D-8 **Cohort mismatch:** conversion is range-based (orders ÷ visitors in the same range), not cohort-based; accepted and explained in the text.
- D-9 **Concurrency test:** **decided** — the CI unit-test job has no Postgres (only the E2E job does), so SC-3 is the atomic single-statement assertion plus a manual staging check.
- D-10 **Privacy/legal:** the stored data is aggregate and anonymous, but the policy review already tracked for the cookie (order-source-tracking O-3) should also mention visit counting before production launch.
