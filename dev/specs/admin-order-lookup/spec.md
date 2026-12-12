# Spec: admin-order-lookup (follow-up O-3 of oversell-detection)

**Goal:** An admin who holds an order id from an alert email, or a buyer's `BW-XXXX` support reference, can find the order and see its status, payment data, items and buyer on one read-only page.

## Code facts that shape this spec (verified 2026-12-11)

- **Where ids come from.** `applyPaymentResult.ts` logs `payment amount mismatch for order <id> — manual review needed` and `walk oversold: order <id> — …`. `reconcilePayments.ts` logs `payment reconciled after missed webhook: order <id>`. `alertSink` mails only scope, message, time and error, so the full order id is the only handle the admin gets.
- **Support reference.** `components/purchase/CheckoutModal.tsx` (not exported): `'BW-' + orderId.replace(/-/g, '').slice(-4).toUpperCase()`. `Order.id` is `String @default(uuid())` (`prisma/schema.prisma`), stored as lowercase v4 text. The last 4 hex chars always sit in the last UUID group (12 chars), so they never contain a dash. Matching is therefore a plain `id endsWith <4 lowercase hex>`, with no raw SQL. 16^4 = 65 536 values, so collisions are rare but possible. **Caveat:** when `CheckoutModal` has no order id it shows a random base36 `BW-` code (line 216). That code matches no order and never will.
- **No order page exists.** `app/admin/` has walks, expeditions, birdid, team, requests, users (`/admin/users`, `/admin/users/[id]`), help and alerts. `/admin/users/[id]` shows an order's `paymentIssue` only as a badge «Требует проверки» with the text in a `title` tooltip (hover only). That page `notFound()`s for deleted users (`deletedAt` set) and for any role other than `USER`. A soft delete (`deleteUser`) only sets `deletedAt`; name and email stay in the row.
- **Access.** `middleware.ts` redirects or blocks non-admins under `/admin`; `app/admin/layout.tsx` calls `notFound()` unless `isAdmin(role)` (ADMIN or SUPERADMIN). `lib/auth/permissions.ts` has only `isAdmin` and `isSuperAdmin`. Nothing under `/admin` gates reading by ADMIN versus SUPERADMIN. An ADMIN already reads every buyer's email and purchases on `/admin/users/[id]` (`admin-user-purchases` spec: «ADMIN and SUPERADMIN can open the page»). Only mutations (role, block, delete) are SUPERADMIN-gated.
- **Server components fetch with Prisma directly** (`users/page.tsx`, `users/[id]/page.tsx`: `await params` / `await searchParams`, `select` only needed fields). The users list search uses a client component with a debounce; this spec does not need one.
- **Reusable pieces:** `lib/admin/userPurchases.ts` (`effectiveOrderStatus`, `formatTicketLine`), `lib/orderStatus.ts` (`ORDER_STATUS_LABELS`), `utils/formatMoney.ts` (`formatKopecksShort`), `app/admin/users/LocalDateTime.tsx` (client, viewer time zone), `walks.module.css` (`page`, `title`, `filters`, `filterInput`, `filterLabel`, `badge`, `table`, `tableWrapper`, `empty`), `users.module.css` (`backLink`, `infoCard`, `infoField`, `infoValue`, `statusBlocked`, `order<STATUS>`). Zod 4 is installed (`zod ^4.6.7`).
- **Audit.** The `admin:audit` scope (`app/admin/users/_actions.ts`, `app/admin/alerts/_actions.ts`) logs only mutations, after the DB change succeeded. No admin page view is logged today, including `/admin/users/[id]`, which shows the same personal data.
- **Tests that constrain this work.** `__tests__/admin/manual-nav.test.tsx`: «Инструкция» must sit right after «Пользователи». `alerts-page.test.tsx`: «Алерты» right after «Инструкция»; the alert name list; `when.length + action.length < 320`; rendered `when` and `action` equal the content strings (so copy can change freely within the limit). `user-purchases-page.test.tsx` line 123: `getByText('Требует проверки')` has `title="amount mismatch"` (the badge and its `title` must stay).

## Decision: where it lives

| | New `/admin/orders` + `/admin/orders/[id]` | Search box on `/admin/users` |
|---|---|---|
| Fit | Order is its own entity; the admin has no user yet | The user page needs a user id, which the email does not give |
| Code | Two small server pages, one small lib | Mixes order ids into a user search and filters |
| Nav | One new item | None |

Recommend **new pages**. `/admin/orders` is a server-rendered `<form method="get">` (no client JS). `/admin/orders/[id]` is the detail page.

## What to build

1. **`lib/admin/orderLookup.ts`**: `parseOrderQuery(raw)` with Zod, returning `{ kind: 'empty' } | { kind: 'id', id } | { kind: 'ref', suffix } | { kind: 'invalid' }`. Trim the input. Accept `z.uuid()` in any case, lowercased. Accept `BW-XXXX` or `BWXXXX`, case-insensitive, 4 hex chars, giving `suffix` lowercase. Constants `MAX_REF_MATCHES = 20`.
2. **`/admin/orders`** (`app/admin/orders/page.tsx`, `searchParams: Promise<{ q?: string }>`): title «Заказы», label «Номер заказа или код BW-XXXX», button «Найти», hint under the field. Behaviour by `parseOrderQuery`:
   - `empty`: form and hint only, no DB call.
   - `invalid`: message «Не похоже на номер заказа. Вставьте номер из письма или код вида BW-1A2B.» No DB call.
   - `id`: `order.findUnique`; found means `redirect` to `/admin/orders/<id>`; missing means «Заказ не найден».
   - `ref`: `order.findMany({ where: { id: { endsWith: suffix } }, orderBy: { createdAt: 'desc' }, take: MAX_REF_MATCHES + 1 })`. Zero rows means «Заказ не найден». Otherwise a table (created, status, total, buyer email), each row linking to the detail page, even for one match. With more than 20, show 20 and the line «Показаны последние 20 заказов, уточните код».
3. **`/admin/orders/[id]`** (`app/admin/orders/[id]/page.tsx`, `params: Promise<{ id: string }>`): `← Заказы` back link; read-only; no actions. Fields (`dl`, same look as the user card): Номер заказа (full id), Код обращения (`BW-XXXX`), Статус (badge, label from `ORDER_STATUS_LABELS` on the effective status), Сумма, Создан, Оплачен («—» if null), Оплатить до (`expiresAt`), Платёж ЮKassa (`yooKassaPaymentId` or «—»), Билетов выдано (`_count.tickets`), Покупатель (name, email, link to `/admin/users/<userId>`). If `paymentIssue` is set, a block «Требует проверки» with its text visible in the page body, never in `title` only. Items table: walk title (link to `/admin/walks/<walkId>`), walk date, ticket line (`formatTicketLine`: type, quantity, binoculars).
4. **Shared reference formula.** Move `makeSupportReference` from `CheckoutModal.tsx` to `utils/supportReference.ts` (named export); `CheckoutModal` imports it; the detail page uses it. One formula, so the admin page can never drift from what the buyer sees.
5. **Nav.** `ROUTES.admin.orders = '/admin/orders'`; `AdminNav` SECONDARY gets «Заказы» between «Команда» and «Пользователи» (both existing nav tests stay green).
6. **`/admin/users/[id]`** (additive): under the «Требует проверки» badge show `paymentIssue` as a visible text line; the badge and its `title` stay. The order date cell links to `/admin/orders/<id>`.
7. **Alert copy** in `lib/admin/alertsContent.ts`: «Payment reconciled» and «Walk oversold» actions say to find the order in the «Заказы» section by the number from the email. Both stay under the 320-character limit. Plain text, no link (the alerts page renders the strings as text).

## Success criteria

- [ ] SC-1: `parseOrderQuery`: a uuid in any case with surrounding spaces gives `{ kind: 'id', id: <lowercase> }`; `BW-1a2B`, `bw1A2b`, ` BW-1A2B ` give `{ kind: 'ref', suffix: '1a2b' }`; `''` or whitespace gives `empty`; `BW-12`, `BW-GGGG`, `BW-12345`, a uuid with a trailing character, and `'; DROP` give `invalid`.
- [ ] SC-2: `/admin/orders` with no `q`: the form (labelled input, button «Найти») and hint render; `prisma.order` is never called.
- [ ] SC-3: `q` is invalid: the message renders; `prisma.order` is never called.
- [ ] SC-4: `q` is an existing uuid: `redirect('/admin/orders/<id>')` is called. A uuid that matches nothing: «Заказ не найден» renders, no redirect.
- [ ] SC-5: `q = bw-1a2b`: `findMany` is called with `where.id.endsWith === '1a2b'`, `orderBy createdAt desc`, `take 21`; each returned order is a row linking to `/admin/orders/<id>` and showing status label, total and buyer email. One match is still a list.
- [ ] SC-6: 21 rows returned: 20 rows render and the «Показаны последние 20…» line shows. 0 rows: «Заказ не найден».
- [ ] SC-7: Detail with a non-uuid `id`: `notFound()` is called and `prisma.order` is not. Unknown uuid: `notFound()`.
- [ ] SC-8: Detail shows the full id, the `BW-XXXX` reference (equal to the `makeSupportReference` value), total, created, paid («—» when null), expires, `yooKassaPaymentId` («—» when null), and ticket count from `_count.tickets`.
- [ ] SC-9: Status uses the lazy-expiry rule: an `AWAITING_PAYMENT` order past `expiresAt` shows «Истёк»; a `PAID` order past `expiresAt` still shows «Оплачен».
- [ ] SC-10: With `paymentIssue = 'Oversold: …'` the text is in the document body (`getByText`), not only in an attribute; with `null` the «Требует проверки» block is absent.
- [ ] SC-11: Items: one row per `orderItem` with walk title linked to `/admin/walks/<walkId>`, walk date, and the ticket line from `formatTicketLine` (named type with quantity; unnamed type with quantity × price; «, с биноклем»).
- [ ] SC-12: Buyer name and email render. The user link to `/admin/users/<userId>` exists only when `role === 'USER'` and `deletedAt == null`; otherwise the name and email show without a link, with «(удалён)» when `deletedAt` is set.
- [ ] SC-13: The Prisma `select` on the detail query contains only the fields in SC-8 to SC-12 (assert the `select` keys; no `passwordHash`, no `sessionVersion`, no other user columns). The list query selects only what SC-5 shows.
- [ ] SC-14: `ROUTES.admin.orders === '/admin/orders'`; `AdminNav` shows «Заказы» linking to it, directly before «Пользователи». Existing nav assertions pass unchanged.
- [ ] SC-15: `/admin/users/[id]`: an order with `paymentIssue` also shows the issue text in the page body; the existing assertion (badge with `title`) still passes; the order date links to `/admin/orders/<id>`.
- [ ] SC-16: `alertsContent` «Payment reconciled» and «Walk oversold» actions contain «Заказы»; the names list and the `< 320` length check stay green.
- [ ] SC-17: `CheckoutModal` tests pass with no assertion changed after the `makeSupportReference` move; `utils/supportReference` returns `BW-` plus the last 4 hex chars of the id without dashes, uppercase.
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests are committed first as `test: ...`.

## Edge cases

- Order of a soft-deleted or ADMIN/SUPERADMIN user: shown, link suppressed (SC-12).
- Order with no `yooKassaPaymentId` (`PENDING`, never reached ЮKassa): «—».
- `PAID` order with 0 tickets or more tickets than items: shown as stored; no reconciliation in this spec.
- Several walks in one order: one row per item.
- `ticketTypeName` NULL (old orders): handled by `formatTicketLine`.
- Pasted id with quotes, trailing punctuation or the sentence from the email: `invalid`; the admin copies only the id. Not auto-extracted (see O-4).
- A `BW-` code the buyer got from the random fallback: «Заказ не найден».
- `q` repeated or very long (`?q=a&q=b`, 10 000 chars): Next gives an array or a long string; both resolve to `invalid` without a DB call (Zod rejects, first element only if array).

## Error cases

- Prisma throws: the error propagates to the Next error boundary; nothing is swallowed or logged here.
- Non-admin or signed-out request: unchanged, handled by middleware and `AdminLayout` (`notFound()`); the pages add no guard of their own, as the other admin pages.

## Privacy and security

- Same audience as `/admin/users/[id]`: any ADMIN or SUPERADMIN. No new data class is exposed (name, email, order data are already visible there), apart from a deleted buyer's name and email, see O-3.
- Read-only: no server action, no API route, no mutation.
- No `$queryRaw`; input is validated by Zod before it reaches Prisma. `endsWith` receives only 4 validated hex chars; the id lookup only a validated uuid.
- Nothing is logged: no order id in a new log line.

## Out of scope

- Any action on an order: refund, cancel, reissue tickets, re-run `applyPaymentResult`, edit `paymentIssue`.
- A full orders list, filters by status or date, export, searching by buyer email (the users page does that), searching by `yooKassaPaymentId`.
- Highlighting oversold walks or listing orders on `/admin/walks`.
- Alert for `payment amount mismatch` in `alertsContent.ts` (it exists in `dev/infrastructure.md` §4 but not on `/admin/alerts`; separate small change).
- Making the order id in the alert email a link (the mailer has no base URL or context).
- Audit log of page views (see O-1).

## Technical notes

**Files likely affected:** new `lib/admin/orderLookup.ts`, `utils/supportReference.ts`, `app/admin/orders/page.tsx`, `app/admin/orders/[id]/page.tsx`, `app/admin/orders/orders.module.css` (mobile-first, reuse `walks.module.css` and `users.module.css` tokens; cards stack, tables in `tableWrapper`); edit `utils/routes.ts`, `components/admin/AdminNav.tsx`, `components/purchase/CheckoutModal.tsx`, `app/admin/users/[id]/page.tsx` (+ its css), `lib/admin/alertsContent.ts`. No schema change, no migration. Optional: `dev/specs/oversell-detection` O-3 note and `app/admin/help` manual mention (check `manual-content.test.ts` before touching).
**Constraints:** Server components only, no `'use client'` beyond the existing `LocalDateTime`. Named constants (`MAX_REF_MATCHES`). No inline styles. Dates through `LocalDateTime`. Prisma `select` only.
**Dependencies:** none new.

## SC to test mapping

| SC | Test file |
|---|---|
| 1 | `__tests__/admin/orderLookup.test.ts` |
| 2-6 | `__tests__/admin/orders-page.test.tsx` |
| 7-13 | `__tests__/admin/order-detail-page.test.tsx` |
| 14 | `__tests__/admin/orders-nav.test.tsx` (existing `manual-nav`, `alerts-page`, `layout` unchanged) |
| 15 | `__tests__/admin/user-purchases-page.test.tsx` (additive tests only) |
| 16 | `__tests__/admin/alerts-page.test.tsx` (additive test only) |
| 17 | `__tests__/utils/supportReference.test.ts` + existing CheckoutModal tests |
| P1 | command exit codes |

## Open questions (recommended answer each)

- **O-1.** Audit-log order views under `admin:audit`? Recommend **no**: the repo logs only mutations, and `/admin/users/[id]` shows the same data unlogged. If wanted later, one `info` line with `actorId` and `orderId`, ids only.
- **O-2.** `BW` code with exactly one match: redirect or list? Recommend **always list** (SC-5): predictable, and the admin sees at a glance that the code is not unique.
- **O-3.** Show name and email of a soft-deleted buyer? Recommend **yes**, labelled «(удалён)»: support needs it, and the data stays in the DB anyway. Alternative: show «удалённый пользователь» only.
- **O-4.** Extract the id from a pasted sentence («order abc-… —»)? Recommend **no** (strict, simple, testable). Revisit if admins paste whole lines.
- **O-5.** Move `makeSupportReference` out of `CheckoutModal` (SC-17)? Recommend **yes** (one formula). Fallback: duplicate the one-liner in `utils/` and test both, at the cost of possible drift.
- **O-6.** Include the `/admin/users/[id]` changes (item 6) here? Recommend **yes, additive only**: a visible `paymentIssue` line and an order link are two lines of JSX and close the «hover only» gap on mobile. Fallback: defer them; SC-15 drops out.
- **O-7.** Nav placement «Заказы» before «Пользователи» (forced by `manual-nav.test.tsx`) rather than in the primary group. Recommend **secondary group**: it is a support tool, not daily content editing.

## Decisions (Gate 1, 2026-12-11)
All recommended answers to the open questions are accepted.
