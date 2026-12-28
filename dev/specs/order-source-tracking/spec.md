# Spec: order-source-tracking

**Goal:** An admin can see on `/admin/analytics` which channel (Telegram, VK, podcast, partners, search...) brings PAYING customers, using a first-party cookie and fields on `Order`, with no third-party trackers and no client JS.

## Decided design (from the conversation, not open)

1. **Capture in middleware.** A request carrying `utm_source` / `utm_medium` / `utm_campaign`, or a `Referer` from another host, makes middleware store the source in a first-party cookie. **First touch wins**: an existing valid cookie is never overwritten. No client JS.
2. **Copy at checkout.** The cookie value is copied onto new nullable `Order` fields `source`, `medium`, `campaign`, `referrerHost`: length-capped, sanitised (lower-case, allowed charset, no URLs, no query strings, no personal data). Needs a Prisma migration.
3. **Report.** New block «Откуда покупатели» on `/admin/analytics`: paid orders and revenue by source for the selected range, following the existing filter, with a «Как считается» explanation. Referrer hosts are grouped into known channels; orders with nothing recorded are «Прямой заход / неизвестно». **UTM source takes precedence over referrer.**
4. **Admin guide.** New manual section «Как ставить UTM-метки» in `lib/admin/manualContent.ts` (shown on `/admin/help`). Content source: `dev/specs/order-source-tracking/admin-utm-guide.md` (Russian draft written in parallel; it did not exist when this spec was written). The section text must match the rules below; if the draft and this spec disagree, this spec wins and the draft is corrected.

## Code facts that shape this spec (verified 2026-12-21)

- `middleware.ts` is `auth((req) => ...)`, builds the CSP nonce, sets `x-nonce` and `content-security-policy` on the forwarded request headers and on the response, and returns early with redirects for login/admin guards. `config.matcher` already excludes `api`, `_next/static`, `_next/image`, `_next/webpack-hmr`, `favicon.ico`; `runtime: 'nodejs'` must stay; the file must not be renamed.
- Because `/api` is excluded from the matcher, **middleware never sees `/api/checkout`**; the checkout handler reads the cookie itself from the request.
- `app/api/checkout/route.ts` creates the `Order` in two places (`createPendingOrder`, `createPendingOrderMultiType`), both via `tx.order.create({ data: {...} satisfies Prisma.OrderUncheckedCreateInput })`. Payment uses the embedded ЮKassa widget (`confirmation: { type: 'embedded' }`); stub mode returns a `confirmationUrl` redirect.
- `Order` has no source fields today. Revenue in analytics = `status = PAID`, `paidAt` in range, `SUM(totalKopecks)` (see `admin-analytics-dashboard` Definitions); `lib/admin/analytics/{range,queries,compute,format,explanations,constants}.ts` and `app/admin/analytics/*Section.tsx` follow a pure-compute / mocked-Prisma-query / server-component pattern; no raw SQL; Prisma queries use `select`.
- The existing analytics spec lists «traffic sources» and schema changes as out of scope; this spec deliberately supersedes that for sources only.
- The manual (`manualContent.ts`) states rules from code constants, with drift-guard tests in `__tests__/admin/manual-content.test.ts`; the cookie lifetime in the manual must come from the same constant as the cookie.

## Definitions (the contract the tests assert)

### Cookie
- **Name:** `bw_src` (constant `ATTRIBUTION_COOKIE_NAME`).
- **Attributes:** `HttpOnly` (no client code reads it), `SameSite=Lax` (survives the top-level click from Telegram/VK), `Secure` when `NODE_ENV === 'production'`, `Path=/`, no `Domain` (host-only), `Max-Age` = `ATTRIBUTION_COOKIE_MAX_AGE_SECONDS` = 90 days (decided, see Decisions).
- **Value:** the four sanitised fields serialised as a URL-encoded query string, e.g. `s=telegram&m=post&c=spring-2027&r=t.me`; absent fields omitted. Total value is at most 300 characters.
- **Written only if at least one field is non-null after sanitising.** A visit with only garbage values writes nothing, so a later real touch can still win.
- **Existing cookie:** if it parses to at least one valid field it is left untouched (no rewrite, no `Set-Cookie`, no lifetime refresh). If it is unparseable or empty it counts as absent and is replaced.

### Sanitisation (one pure function, used on write, and again at checkout on read, because the cookie is client-controlled)
Applied per field: trim, lower-case, then check.
| Field | Source | Max length | Allowed charset |
|---|---|---|---|
| `source` | `utm_source` | 40 | `a-z 0-9 _ - .` |
| `medium` | `utm_medium` | 40 | `a-z 0-9 _ - .` |
| `campaign` | `utm_campaign` | 60 | `a-z 0-9 _ - .` |
| `referrerHost` | host of `Referer` | 100 | `a-z 0-9 - .` |
- A value longer than the max is **truncated** to the max (UTM fields) or **discarded** (`referrerHost`, a cut host is wrong).
- A value containing any character outside the charset (spaces, `@`, `/`, `:`, `?`, `%`, Cyrillic, emoji, control characters) is **discarded as a whole (null)**, not cleaned up, so an e-mail address, URL or name pasted into a UTM never survives.
- Empty after trim, or repeated query keys (`?utm_source=a&utm_source=b`): empty is null; for repeated keys the first value is used.
- `referrerHost` is only a host: no scheme, path, query, port, userinfo; leading `www.` removed.

### "Another host"
- Parse `Referer` with `new URL`; unparseable, empty, non-`http(s)` (e.g. `android-app://`) means no referrer.
- Compare the sanitised referrer host (without `www.`) with the request host (`req.nextUrl.hostname`, without `www.`). Equal means **own host, ignored**; subdomains of the own host are also ignored.
- **Payment provider hosts are ignored** (constant list, matched as host or subdomain): `yookassa.ru`, `yoomoney.ru`. A buyer returning from the ЮKassa widget or redirect must never record the payment provider as the source.
- UTM params win over referrer, but `referrerHost` is still stored when it is a valid foreign host, so a later report can see both.

### When middleware captures
Capture only if **all** hold; otherwise the response is exactly what it is today:
- Method is `GET`.
- Path is not under `/admin` and does not look like a static asset (last path segment has a file extension, e.g. `.jpg`, `.xml`, `.txt`, `.webmanifest`). `/api/*` and `_next/*` are already excluded by the matcher, which is **not changed**.
- Not a prefetch: none of `Next-Router-Prefetch`, `Purpose: prefetch`, `Sec-Purpose` containing `prefetch`, and not an RSC data fetch (`RSC` header or `_rsc` query param): these are not visits.
- User agent is not a known bot or link-preview fetcher (case-insensitive substring list in a constant: `bot`, `crawler`, `spider`, `slurp`, `facebookexternalhit`, `whatsapp`, `skypeuripreview`, `yandexmetrika`, `yandexwebmaster`). **No bare `yandex` entry**: Yandex Browser (`YaBrowser`) and the Yandex app are real buyers and must get the cookie. A missing UA is treated as a bot. Rationale: bots do not buy and would pollute first touch only if they hold cookies, but there is no reason to answer them with `Set-Cookie`.
- The response is the normal `NextResponse.next(...)`. Early-return redirects (login guard, admin guard, auth-page redirect) set no attribution cookie.
- The CSP nonce, `x-nonce`, `content-security-policy` request and response headers are built exactly as before, and the cookie is added to the same `response` object afterwards.

### Reading at checkout
Pure `readAttribution(cookieHeader)` returns `{ source, medium, campaign, referrerHost }` (each `string | null`); on any problem (missing header, missing cookie, malformed encoding, oversized, unknown keys, disallowed chars) it returns all-null or the valid subset and **never throws**. Its result is spread into the `data` of both `tx.order.create` calls. Checkout response, status codes and error codes are unchanged.

### Channel grouping (pure function `resolveChannel`)
Order of precedence for an order:
1. `source` non-null: normalise through the alias table (below); a known alias gives its channel label, an unknown value is shown as-is (e.g. `podcast`, `partner-ivanov`).
2. else `referrerHost` non-null: match the host (or its parent domain) against the host table; known gives the channel label, unknown gives the host itself.
3. else «Прямой заход / неизвестно» (all fields NULL, including every order created before the migration).

| Channel label | `utm_source` aliases | Referrer hosts (host or subdomain) |
|---|---|---|
| Telegram | `telegram`, `tg`, `t.me` | `t.me`, `telegram.org`, `telegram.me` |
| ВКонтакте | `vk`, `vkontakte`, `vk.com` | `vk.com`, `vk.ru`, `m.vk.com`, `vkontakte.ru` |
| Поиск | `yandex`, `google`, `search` | `yandex.<any tld>`, `ya.ru`, `google.<any tld>`, `bing.com`, `duckduckgo.com` |
Table lives in one constants file so it is easy to extend; the UTM guide's list of source names (SC-24b) uses the canonical `telegram` and `vk`; `yandex-ads` is deliberately not an alias of Поиск (paid ads are shown as their own row).

### Report block «Откуда покупатели»
- Population: orders with the **same revenue rule as the existing revenue** (`PAID`, `paidAt` in range, a PAID order with unresolved `paymentIssue` still counts). Range and all-time follow the page filter.
- Table «По каналам»: channel, paid orders, revenue (`formatKopecksShort`), share of revenue (whole percent; total 0 shows «—»). Sorted by revenue desc, ties by orders desc then label. All rows shown (channels are few); no row limit beyond the 50-row convention `TABLE_ROW_LIMIT` with a "показаны 50 из N" line.
- Sub-table «По кампаниям» (top 20 by revenue, see O-5): campaign, channel, orders, revenue; orders with `campaign` NULL are not listed there. «ещё N» line when more than 20.
- A visible line states how many paid orders have no source («Прямой заход / неизвестно») in the total.
- Section is a server component with `<section aria-labelledby>`, `h2`, a `<details>` «Как считается» (non-empty text), plain HTML tables in the existing scroll wrapper, empty state «Нет данных за выбранный период».
- Placed as the 9th section, after «Новые пользователи», so no existing section order changes.
- Explanation text states: only paid orders count; date is the payment date; the source is the first visit of the buyer recorded in a cookie; UTM source beats the referring site; orders before [migration date] and orders without a recorded visit are «Прямой заход / неизвестно»; the mark is remembered for N days (from the constant); buyers who block cookies or switch device appear as unknown.

## What to build

1. **Migration + schema:** on `Order` add `source String? @db.VarChar(40)`, `medium String? @db.VarChar(40)`, `campaign String? @db.VarChar(60)`, `referrerHost String? @db.VarChar(100)`. Additive, nullable, no default, no backfill. No new index in this iteration.
2. **`lib/attribution/`** (pure, no Next imports where possible): `constants.ts` (cookie name, max-age, caps, charsets, bot list, payment hosts, channel tables), `sanitize.ts`, `capture.ts` (`buildAttributionFromRequest({ searchParams, referer, requestHost })`, `serialize`, `parse`), `channels.ts` (`resolveChannel`).
3. **`middleware.ts`:** after the existing guards and after `response` is built, call the capture helper and set the cookie on `response` if needed. No change to `config`, the nonce code or the early returns.
4. **`app/api/checkout/route.ts`:** read the cookie header once in `POST`, pass the attribution into both order-creation functions, add the four fields to the `data` objects.
5. **Analytics:** `types/analytics.ts` (new section data type), `lib/admin/analytics/queries.ts` (new narrow `order.findMany`/`groupBy` with `select` of `source`, `medium`, `campaign`, `referrerHost`, `totalKopecks` only), `compute.ts` (grouping via `resolveChannel`), `explanations.ts`, `app/admin/analytics/SourcesSection.tsx`, wired into `AnalyticsSections.tsx`, `AnalyticsLoading` unchanged.
6. **Order detail (default yes, O-4):** a read-only «Источник» line on `/admin/orders/[id]` (channel plus raw `source / medium / campaign / referrerHost` when present, «Прямой заход / неизвестно» otherwise).
7. **Manual:** new section «Как ставить UTM-метки» (`id: 'utm-guide'`) in `manualContent.ts`, text from `admin-utm-guide.md`; lifetime and the fixed source list come from the same constants as the code.

## Success criteria

Cookie and capture
- [ ] SC-1: A `GET /` with `?utm_source=Telegram&utm_medium=Post&utm_campaign=Spring-2027` and no cookie responds with `Set-Cookie: bw_src=...` that parses to `{ source: 'telegram', medium: 'post', campaign: 'spring-2027' }`, with `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` equal to `ATTRIBUTION_COOKIE_MAX_AGE_SECONDS`, and no `Domain`; `Secure` is present when `NODE_ENV=production` and absent otherwise.
- [ ] SC-2: A `GET /` with `Referer: https://t.me/somechannel/123?x=1` and no UTM stores `referrerHost = 't.me'` only (no path, query or scheme anywhere in the cookie).
- [ ] SC-3: First touch wins: with a valid `bw_src` already present, a request with different UTMs and a foreign `Referer` sends **no** `Set-Cookie`; with an unparseable `bw_src` (`bw_src=%E0%A4%A`, empty, or only unknown keys) the new values replace it.
- [ ] SC-4: Own host (`https://birdwatching.example/x`, `https://www.<own host>/`, a subdomain of own host) and request host with `www.` are ignored as referrers; `yookassa.ru`, `yoomoney.ru` and their subdomains are ignored; a missing, empty, unparseable or non-http `Referer` yields no referrer. None of these writes a cookie when no UTM is present.
- [ ] SC-5: UTM plus a foreign referrer stores both; `source` is `utm_source`; `utm_medium` alone (no source, no referrer) is stored as `medium` only.
- [ ] SC-6: No cookie and no `Set-Cookie` header for: `POST`, `HEAD`, paths under `/admin`, asset-like paths (`/images/a.jpg`, `/robots.txt`, `/sitemap.xml`), requests with `Next-Router-Prefetch`, `Purpose: prefetch`, `Sec-Purpose: prefetch`, `RSC` header or `_rsc` param, bot/preview user agents (`Googlebot`, `TelegramBot`, `facebookexternalhit`, `YandexBot`, `YandexMetrika`), missing user agent, and early-return redirects (login guard).
- [ ] SC-6a: Real browsers are captured: a Yandex Browser UA (`... YaBrowser/24.12.0.0 Safari/537.36`), the Yandex app UA (`... YaApp_Android/24.120 YaSearchBrowser/24.120 ...`), desktop Chrome, mobile Safari and Telegram's in-app browser (`... Telegram-Android/...` / plain iOS WebKit) with UTM marks all get `Set-Cookie`.
- [ ] SC-7: Middleware regression: for a captured and a non-captured request the response still carries `content-security-policy` with the same `script-src ... 'nonce-<n>' 'strict-dynamic'` value, forwards `x-nonce`, and the redirects for unauthenticated protected paths and non-admin `/admin` are unchanged; `config.runtime === 'nodejs'`, the matcher string is unchanged, and `middleware.ts` still exists (not `proxy.ts`). Existing `__tests__/middleware.test.ts` passes without edits.

Sanitisation
- [ ] SC-8: `sanitizeSource`: `' Telegram '` becomes `'telegram'`; 41-character source is truncated to 40; 61-character campaign to 60; `'ivan@mail.ru'`, `'a b'`, `'https://x.ru'`, `'а-б'`, `'a%20b'`, `'a/b'`, a control character, an emoji all give `null`; empty and whitespace give `null`.
- [ ] SC-9: `sanitizeReferrerHost`: `'www.T.Me'` gives `'t.me'`; `'user:pw@evil.ru'` / port-bearing / IP-literal / 101-character hosts give `null` or the host without port per the rules above; result never contains `/`, `?`, `:`, `@`.
- [ ] SC-10: Repeated key `?utm_source=a&utm_source=b` uses `'a'`; a UTM value of 10 000 characters does not blow the cookie past 300 characters and does not throw.

Checkout
- [ ] SC-11: With a valid `bw_src` header, both order-creation paths (single type and multi-type) call `tx.order.create` with `source`, `medium`, `campaign`, `referrerHost` set from the cookie.
- [ ] SC-12: With no cookie header, or a malformed/oversized/hostile cookie (`bw_src=%`, 5 KB value, `bw_src=s=<script>`, values with disallowed chars), checkout returns the same status and body as today and the fields are `null` (or only the valid subset is saved). `readAttribution` never throws on arbitrary strings.
- [ ] SC-13: Values are re-sanitised at checkout: a hand-forged cookie `s=UPPER&m=a b` stores `source = 'upper'`, `medium = null`.
- [ ] SC-14: Existing checkout tests (`__tests__/api/checkout.test.ts`) pass without edits; response shape and error codes are unchanged.

Schema
- [ ] SC-15: `schema.prisma` declares the four nullable columns with the VarChar caps above; the generated migration only adds four nullable columns (no default, no `NOT NULL`, no data change, no index) and applies on a database with existing orders; orders created before it read back `NULL` for all four and are reported as «Прямой заход / неизвестно».

Channels and report
- [ ] SC-16: `resolveChannel`: `source='tg'` gives Telegram; `source='telegram'` with `referrerHost='vk.com'` gives Telegram (UTM precedence); `source=null, referrerHost='m.vk.com'` gives ВКонтакте; `t.me`, `telegram.org` give Telegram; `vk.ru` gives ВКонтакте; `yandex.ru`, `yandex.com.tr`, `google.de`, `www.google.com` give Поиск; `source='podcast'` is shown as `podcast`; unknown host `example.org` is shown as `example.org`; all-null gives «Прямой заход / неизвестно».
- [ ] SC-17: Grouping: 3 PAID orders from Telegram (1000, 2000, 3000 ₽), 1 from VK (4000 ₽) and 2 unknown (500 ₽ each) give rows Telegram 3 / 6000, ВКонтакте 1 / 4000, Прямой заход / неизвестно 2 / 1000 with shares 55% / 36% / 9%; sorted by revenue desc; zero total shows «—» for shares.
- [ ] SC-18: Query: the sources query filters `status = 'PAID'` and `paidAt` in `[fromUtc, toUtcExclusive)` (all-time range honoured), selects only `source`, `medium`, `campaign`, `referrerHost`, `totalKopecks` (no `userId`, no user relation, no `email`), and uses no `$queryRaw`. PENDING, AWAITING_PAYMENT, FAILED, EXPIRED and out-of-range PAID orders add 0. A PAID order with unresolved `paymentIssue` counts.
- [ ] SC-19: Campaign sub-table lists at most 20 rows by revenue desc with a «ещё N» line when more exist; orders without campaign are excluded from it; same campaign name from two channels appears as two rows.
- [ ] SC-20: The block renders heading «Откуда покупатели», a `<details>` whose `<summary>` is «Как считается» with non-empty text containing the facts listed under Report block, and no separate «Заказов без источника» line (orders without a source are the «Прямой заход / неизвестно» row; line removed at the human's request); with no rows in range it shows «Нет данных за выбранный период» (no NaN/Infinity) and the filter still renders.
- [ ] SC-21: The block is the 9th section; the existing eight sections, their order and their tests are unchanged (additive edits to the sections-count/`SC-20` test only); page file still has no `'use client'`, no inline `style`.
- [ ] SC-22: `/admin/orders/[id]` shows the «Источник» line for an order with fields and «Прямой заход / неизвестно» for NULLs; no user-controlled string is rendered unescaped.

Manual
- [ ] SC-23: `manualContent.ts` has a section titled «Как ставить UTM-метки» (`id: 'utm-guide'`) with non-empty `intro` and at least one step, rendered on `/admin/help`; the existing manual tests (`manual-content`, `manual-nav`) pass, with additive changes only.
- [ ] SC-24: The section text states: (a) names are written in lower-case latin letters, digits and `-`, and a mark with spaces, Cyrillic or `@`/`/` is not counted at all; (b) a fixed list of `utm_source` names for admins (`telegram`, `vk`, `podcast`, `email`, `yandex-ads`, `partner-<имя>`, `offline`; the list is a constant `UTM_SOURCE_NAMES` also used by the drift-guard test), and that plain `yandex` means search; (c) the first visit counts and later marks do not overwrite it; (d) how long the mark is remembered: «N дней» generated from `ATTRIBUTION_COOKIE_MAX_AGE_SECONDS` (drift test fails if the text and constant diverge); (e) an example link with all three marks; (f) that no personal data (names, e-mails, phone numbers) may be put in marks.
- [ ] SC-25: The guide text in `manualContent.ts` contains each rule of `admin-utm-guide.md` that SC-24 lists (checked by the drift-guard test on key phrases, not by diffing the file).

Hygiene
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0; failing tests committed first as `test: ...`.

## Edge cases

- Buyer first arrives from Telegram, returns 3 times from search: Telegram counts (first touch); the cookie is not refreshed, so after the lifetime ends the next foreign visit starts a new first touch.
- Buyer arrives, cookie expires before checkout: order is «Прямой заход / неизвестно».
- Buyer blocks cookies, uses a different device or private mode, or buys through an in-app browser that does not share cookies: unknown. Stated in the explanation text.
- Landing URL redirects (e.g. `/login` guard redirect for a protected page): no cookie on the redirect response; known limit.
- `Referer` stripped by the source site (`Referrer-Policy: no-referrer`, many messengers): unknown unless the link has UTM marks; the guide recommends always using UTM for owned channels.
- Staff browsing the public site from a foreign link get a cookie like anyone; staff orders (if any) are attributed normally. Not special-cased.
- An order with `source` that is an unknown alias (`podcast`) is its own row; two spellings (`Podcast`, `podcast`) merge because of lower-casing; `podcast-1` and `podcast` do not merge.
- Same cookie used for several orders by one buyer: each order gets the same values (no "first order only" logic).
- Google/Yandex Ads auto-tagging params (`gclid`, `yclid`) are ignored; they do not make a source.

## Error cases

- Malformed, oversized, forged, or non-UTF-8 cookie: treated as absent, never an exception, never a 4xx/5xx from checkout or middleware.
- Capture logic throws unexpectedly (bug): the request must still be served with the CSP headers; the helper is wrapped so an error means no cookie, and is logged via `createAppLogger` without values from the request.
- Prisma error in the sources query: propagates to `app/admin/error.tsx` like the other sections.
- Migration fails or has not run: checkout would fail on the unknown column; migration ships and runs before/with the deploy (see Technical notes).

## Out of scope

- Visits, page views, sessions, funnels, conversion rate per channel, abandoned (unpaid) orders by source.
- Last-touch or multi-touch attribution, attribution windows, user-level history of touches.
- Retroactive attribution of existing orders; backfill from logs.
- Third-party analytics (Metrika, GA), pixels, short links, redirect trackers, a UTM link builder UI, server-side visit logging.
- Editing or overriding an order's source in admin; CSV export; comparison with the previous period.
- A cookie consent banner or legal text changes (flagged in O-3 only).
- Tracking expeditions, BirdID, requests or sign-ups by source.

## Technical notes

**Files likely affected:** `prisma/schema.prisma` + new migration; `middleware.ts`; `app/api/checkout/route.ts`; new `lib/attribution/{constants,sanitize,capture,channels}.ts`; `lib/admin/analytics/{queries,compute,explanations,constants}.ts`; `types/analytics.ts`; `app/admin/analytics/{SourcesSection.tsx,AnalyticsSections.tsx,analytics.module.css}`; `app/admin/orders/[id]/*`; `lib/admin/manualContent.ts`; tests under `__tests__/attribution/`, `__tests__/admin/analytics-*`, `__tests__/api/checkout.test.ts` (additive), `__tests__/middleware.test.ts` (additive new file preferred), `__tests__/admin/manual-content.test.ts` (additive).
**Constraints:** `middleware.ts` keeps `runtime: 'nodejs'`, is not renamed, and the CSP nonce code is untouched; capture logic is pure and unit-tested outside middleware (the middleware only wires it). No raw SQL; Prisma `select` only. No magic numbers (caps, lifetime, list sizes as named constants). Mobile-first CSS, no inline styles, one component per file. Cookie parsing must tolerate Node (`Buffer`) and not use Edge-only APIs.
**Dependencies:** none new.
**Deploy order:** the migration must be applied before the new checkout code serves traffic (staging first, per the branch workflow). Migration is additive, so the old code keeps working against the new schema.

## SC to test mapping

| SC | Test file |
|---|---|
| 8, 9, 10 | `__tests__/attribution/sanitize.test.ts` |
| 1-6, 6a | `__tests__/attribution/capture.test.ts` (pure) and `__tests__/attribution/middleware-capture.test.ts` (request-level) |
| 7 | `__tests__/middleware.test.ts` (existing, unedited) + `__tests__/attribution/middleware-capture.test.ts` |
| 11-14 | `__tests__/api/checkout-attribution.test.ts` (new); `__tests__/api/checkout.test.ts` unedited |
| 15 | `__tests__/attribution/schema.test.ts` (reads schema/migration SQL) |
| 16 | `__tests__/attribution/channels.test.ts` |
| 17, 19 | `__tests__/admin/analytics-sources-compute.test.ts` (`computeSources` in `lib/admin/analytics/sources.ts`) |
| 18 | `__tests__/admin/analytics-sources-queries.test.ts` (mocked Prisma) |
| 20, 21 | `__tests__/admin/analytics-sources-page.test.tsx`; `analytics-page.test.tsx` gets only an additive `sources` fixture field |
| 22 | `__tests__/admin/order-detail-source.test.tsx` |
| 23-25 | `__tests__/admin/manual-utm-guide.test.ts` (new) |
| P1 | command exit codes |

## Decisions (Gate 1, approved by the human 2026-12-21)

- O-1: first touch.
- O-2: cookie lifetime **90 days** (`ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60`).
- O-3: privacy policy / cookie notice to be checked by whoever owns legal before the production launch (tracked as a follow-up, not code).
- O-4: «Источник» line on `/admin/orders/[id]`: yes.
- O-5: source table plus campaign sub-table, top 20.
- Bot filter: no bare `yandex` substring; Yandex Browser and the Yandex app must be captured (SC-6a).
- Admin source-name list follows `admin-utm-guide.md` (SC-24b).

## Open questions (each with a proposed default)

- **O-1 Attribution model.** Default: **first touch** (as decided in the design). Alternative (last touch) is out of scope.
- **O-2 Cookie lifetime.** Default: **30 days**. Walks are often booked weeks ahead, so a buyer first seen in a podcast 5 weeks before booking would be «unknown»; consider **90 days**. One constant, text and manual follow it automatically.
- **O-3 Privacy policy.** Flag only, no legal advice: the site would now set a first-party cookie that is not strictly needed for the service, and stores a referrer host and UTM text on orders. Someone responsible should check whether the privacy policy and any cookie notice need a line. Default: raise it before production launch.
- **O-4 Source on `/admin/orders/[id]`.** Default: **yes**, a single read-only line (SC-22).
- **O-5 Campaign breakdown.** Default: source table **plus** a campaign sub-table, top 20 (SC-19). Alternative: source table only.
