# Admin — User Purchases

## Story

As an admin, I want to click a USER on `/admin/users` and see their purchases — when, which event, which tickets — so that I can answer customer questions and resolve payment problems without digging in the database.

## Decisions (from the user)

| Question | Decision |
|---|---|
| Ticket type names are not stored on orders | Store a snapshot from now on (`OrderItem.ticketTypeName`); older orders show quantity × price |
| Which orders | All statuses, with a status column |
| Where | Separate page `/admin/users/[id]` |

## Scope

1. **Schema** — add `OrderItem.ticketTypeName String? @db.VarChar(100)`. Nullable: historical rows stay `NULL`.
2. **Checkout** — `app/api/checkout/route.ts` saves the ticket type name it already resolves (currently discarded at the `typeName: _n` destructure).
3. **List page** — on `/admin/users`, the email of a **USER** row links to `/admin/users/<id>`. ADMIN / SUPERADMIN rows are not links.
4. **Detail page** — `/admin/users/[id]`: back link, user header, purchases table.
5. **Shared order-status labels** — one `ORDER_STATUS_LABELS` map in `lib/`, reused by the existing walk participants export (`app/admin/walks/_actions.ts`) instead of its local copy.

## Permissions

- ADMIN and SUPERADMIN can open the page (same gate as `/admin/*`: middleware + `app/admin/layout.tsx`).
- Read-only: no actions on orders from this page.

## Detail page

### Header
- Back link `← Пользователи` → `/admin/users`.
- Name (title), email, registration date+time in the viewer's time zone (reuse `RegisteredAt`), «Заблокирован» badge if blocked.

### Purchases table — one row per order, newest first (`createdAt desc`)

| Column | Content |
|---|---|
| Дата | Order `createdAt`, date + time in the viewer's time zone (same component as registration date) |
| Событие | Walk title, linked to `/admin/walks/<walkId>`, with the walk's date underneath. If an order has items for several walks, each on its own line |
| Билеты | One line per order item: `«<ticketTypeName>» × <qty>`; if `ticketTypeName` is `NULL`: `<qty> × <unit price> ₽`. Append `, с биноклем` when `hasBinoculars` is true |
| Сумма | `totalKopecks` formatted as rubles (`1 500 ₽`) |
| Статус | Badge with the effective status label (see below). If `paymentIssue` is set, an extra «Требует проверки» badge with the issue text as `title` |

**Effective status**: `AWAITING_PAYMENT` or `PENDING` whose `expiresAt` is in the past is shown as «Истёк» (orders expire lazily on read; the DB row may still say AWAITING_PAYMENT).

Labels: `PAID` Оплачен · `PENDING` Ожидает · `AWAITING_PAYMENT` Ожидает оплаты · `FAILED` Ошибка · `EXPIRED` Истёк.

### Empty state
«Покупок нет».

## Data access

One Prisma query, `select` only what is shown:
`order.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id, createdAt, status, expiresAt, totalKopecks, paymentIssue, orderItems: { select: { quantity, unitPriceKopecks, hasBinoculars, ticketTypeName, walk: { select: { id, title, startsAt } } } } } })`.

The user lookup selects `id, email, name, role, blockedAt, createdAt` with `deletedAt: null`.

The row-shaping logic (effective status, ticket lines, ruble formatting) lives in a pure function in `lib/admin/userPurchases.ts` so it is unit-testable without rendering.

## Success criteria

1. `pnpm test:run` passes; `pnpm typecheck` passes.
2. `prisma/schema.prisma` has `ticketTypeName String? @db.VarChar(100)` on `OrderItem`, and a migration adds the nullable column (no default, no backfill).
3. Checkout creates every `OrderItem` with `ticketTypeName` equal to the chosen `TicketType.name`.
4. On `/admin/users`, a USER row's email is a link to `/admin/users/<id>`; ADMIN and SUPERADMIN rows have no such link.
5. `/admin/users/<id>` for an existing non-deleted USER renders the header (name, email) and one table row per order, newest first.
6. `/admin/users/<id>` returns 404 (`notFound()`) when the id does not exist, the user is soft-deleted, or the user is ADMIN/SUPERADMIN.
7. Ticket line with a stored type name renders `«Взрослый» × 2`; with `NULL` renders `2 × 1 500 ₽`; binoculars append `, с биноклем`.
8. An order with status `AWAITING_PAYMENT` and `expiresAt` in the past shows «Истёк»; one with `expiresAt` in the future shows «Ожидает оплаты»; `PAID` shows «Оплачен».
9. `totalKopecks: 150000` renders `1 500 ₽`.
10. An order with `paymentIssue` set shows «Требует проверки».
11. A user with no orders shows «Покупок нет».
12. The purchases query uses `select` and never loads `passwordHash`, `sessionVersion` or `yooKassaPaymentId`.
13. The walk participants export uses the shared `ORDER_STATUS_LABELS` (no local copy left in `app/admin/walks/_actions.ts`).

## Edge cases

- Order with several items for the same walk (multi-type checkout) → one row, several ticket lines, walk title once.
- Order with items for different walks → each walk on its own line in «Событие».
- Walk later set to DELETED / CANCELLED → still shown by title (history must not disappear).
- Historical items (`ticketTypeName` NULL) next to new ones in the same table.
- `totalKopecks` not a whole number of rubles (e.g. 150050) → `1 500,50 ₽`.
- Very long walk title → wraps, does not widen the table.

## Error cases

- Non-existent / deleted / non-USER id → 404.
- Signed-out visitor → redirected to `/login` (middleware, already covered).
- Signed-in USER → redirected to `/` (middleware, already covered).

## Out of scope

- Refunds, cancelling or editing orders.
- Purchases of ADMIN / SUPERADMIN accounts.
- Expedition / BirdID purchases (they go through requests, not orders).
- Backfilling `ticketTypeName` for historical orders.
- Excel export of a user's purchases.

## Technical notes

- **Migration**: write `prisma/migrations/<timestamp>_order_item_ticket_type_name/migration.sql` by hand (`ALTER TABLE "OrderItem" ADD COLUMN "ticketTypeName" VARCHAR(100);`) and run only `pnpm exec prisma generate` locally. Do **not** run `prisma migrate dev` — the Prisma CLI here is configured against `.env.production`. Applying the migration is a deploy step.
- Test files: `__tests__/lib/userPurchases.test.ts` (criteria 7–10), `__tests__/admin/user-purchases-page.test.tsx` (4–6, 11, 12), `__tests__/api/checkout*.test.ts` (3), schema test (2), walks export test (13).
