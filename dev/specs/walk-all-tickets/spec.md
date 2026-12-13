# Spec: All tickets of a walk in the admin (paid, held, failed)

**Goal:** On a walk's admin page, show every purchase attempt for the walk: paid tickets, seats currently held by an unpaid order («бронь»), and failed purchases. Admins should see why seats are taken and who tried to buy and didn't finish.

---

## Story

As an admin, I want to see every purchase of a walk, including held seats and failed purchases, so that I can tell why seats are unavailable and contact buyers whose payment didn't go through.

---

## Facts this design follows

- **A `Ticket` exists only for a paid order.** Unpaid orders have only an `Order` and its `OrderItem` (`quantity`, `unitPriceKopecks`, `ticketTypeName`, `hasBinoculars`). So the list is built from `OrderItem` rows of the walk (`walkId`), not from `Ticket`.
- **Order statuses:** `PENDING`, `AWAITING_PAYMENT`, `PAID`, `FAILED`, `EXPIRED` (`lib/orderStatus.ts`).
- **A hold is active while `expiresAt > now`.** Checkout counts `PENDING`/`AWAITING_PAYMENT` with `expiresAt > now` as taken seats (`HOLDING_ORDER_STATUSES`). A hold that has passed `expiresAt` keeps its status until the reconcile job runs, so the state must use `expiresAt`, not the status alone.
- **`Order.paymentIssue`** marks orders that need checking (for example paid but oversold). The order page `/admin/orders/[id]` resolves them.

---

## What to build

### 1. State of a purchase: pure helper `lib/admin/purchaseState.ts`

`purchaseState(status, expiresAt, now)` → `'paid' | 'held' | 'failed'`:

| Order status | `expiresAt` | State | Label (`purchaseStateLabel`) |
|---|---|---|---|
| `PAID` | any | `paid` | `Оплачен` |
| `PENDING` / `AWAITING_PAYMENT` | `> now` | `held` | `Бронь до HH:MM` (admin's time zone) |
| `PENDING` / `AWAITING_PAYMENT` | `≤ now` | `failed` | `Не оплачен` |
| `FAILED` | any | `failed` | `Ошибка оплаты` |
| `EXPIRED` | any | `failed` | `Бронь истекла` |

### 2. Server action `getWalkPurchases(walkId)` (`app/admin/walks/_actions.ts`)

- `requireAdmin()` first.
- Queries `prisma.orderItem.findMany({ where: { walkId } })` with `select` limited to the fields shown, newest order first:
  - from the item: `quantity`, `unitPriceKopecks`, `ticketTypeName`, `hasBinoculars`;
  - from its order: `id`, `status`, `createdAt`, `paidAt`, `expiresAt`, `paymentIssue`, `paymentIssueResolvedAt`;
  - from the buyer: `name`, `email`.
- Returns one row per order item: `{ orderId, buyerName, buyerEmail, ticketTypeName, quantity, amountKopecks (unit × quantity), state, orderStatus, createdAt, paidAt, expiresAt, hasBinoculars, needsCheck }`, with dates as ISO strings.
  - `state` is computed on the server with `purchaseState(…, new Date())`.
  - `needsCheck` = `paymentIssue` set **and** `paymentIssueResolvedAt` null.
- Also returns `capacity` (the walk's).

### 3. The tab (`WalkTicketsTab.tsx` → shows purchases)

- **Tab name:** «Проданные билеты» → **«Билеты»**.
- **Summary line:**
  - `Мест: {capacity} · Оплачено: {paid tickets} · В брони: {held tickets} · Свободно: {capacity − paid − held, not below 0} · Неудачных покупок: {failed rows}`.
  - Ticket counts sum `quantity`. Failed purchases count rows (orders).
- **Filter chips:** `Все (n)` · `Оплачены (n)` · `Бронь (n)` · `Неудачные (n)`. The counts are row counts. Default is `Все`. Built as buttons with `aria-pressed`.
- **Table:** one row per purchase, newest first. Columns:
  - Покупатель
  - Email (mailto)
  - Статус: a badge by state (paid / held / failed colours) with the label from §1
  - Тип билета: `ticketTypeName`, «—» when null
  - Билетов: `quantity`
  - Сумма: amount, «Бесплатно» for 0
  - Дата: `paidAt` for paid, otherwise `createdAt`, in the admin's time zone
  - Бинокль
  - «Заказ»: a link to `/admin/orders/{orderId}`
- **«Требует проверки» badge:** shown next to the status when `needsCheck` is true. It links to the same order page.
- **Empty states:** no purchases at all → «Покупок пока нет». An empty filter → «Нет покупок с таким статусом».
- **Loading and errors:** as now.

### 4. Excel export

Unchanged: «Скачать Excel» stays the **participants list**, paid tickets only. It is what admins send to the guide and to participants.

### 5. Admin manual (`lib/admin/manualContent.ts`)

- Replace «Проданные билеты» with «Билеты» (3 places).
- Add one line: «На вкладке «Билеты» видны все покупки: оплаченные, места в брони (ещё не оплачены, держатся до указанного времени) и неудачные покупки. Фильтр сверху показывает только нужные.»

---

## Edge cases

- A hold past `expiresAt` that the reconcile job hasn't processed yet (status still `PENDING`/`AWAITING_PAYMENT`) → `failed`, «Не оплачен». It no longer counts as held, which matches checkout's seat count.
- Free walk (`unitPriceKopecks` 0) → «Бесплатно».
- Order item from before `ticketTypeName` was recorded (null) → «—».
- `PAID` with an unresolved `paymentIssue` (e.g. oversold) → state `paid` plus the «Требует проверки» badge. A resolved issue shows no badge.
- More paid + held than capacity (oversold) → «Свободно: 0», never negative.
- A walk with only failed purchases → the summary shows Оплачено 0, В брони 0, and the failed count.

## Error cases

- Non-admin calls `getWalkPurchases` → throws «Недостаточно прав», no query.
- Query fails → the tab shows the error text, as it does now.

---

## Success criteria

- [x] SC1 `purchaseState` returns the states in the §1 table for every status, with `expiresAt` before, equal to and after `now` (Vitest).
- [x] SC2 `purchaseStateLabel`: «Оплачен», «Бронь до HH:MM» in the given time zone, «Не оплачен», «Ошибка оплаты», «Бронь истекла» (Vitest).
- [x] SC3 `getWalkPurchases` rejects a non-admin before any query (Vitest, Prisma mocked).
- [x] SC4 `getWalkPurchases` queries `orderItem.findMany` with `where: { walkId }`, uses `select` and no `include`, and sorts newest order first (Vitest).
- [x] SC5 `getWalkPurchases` maps rows: `amountKopecks` = unit × quantity, `state` from `purchaseState`, `needsCheck` only for an unresolved `paymentIssue`, and returns `capacity` (Vitest).
- [x] SC6 The tab shows one row per purchase, including held and failed ones, each with its status label and a link to `/admin/orders/{id}` (Vitest + Testing Library).
- [x] SC7 The summary shows Мест / Оплачено / В брони / Свободно / Неудачных with the right numbers. «Свободно» is never negative (Vitest).
- [x] SC8 The filter chips show counts. Choosing «Бронь» shows only held rows, and `aria-pressed` follows the choice. An empty filter shows «Нет покупок с таким статусом» (Vitest).
- [x] SC9 «Требует проверки» appears only for an unresolved payment issue (Vitest).
- [x] SC10 The tab is named «Билеты» in the walk form, and the manual uses the new name and has the added line (Vitest).
- [x] SC11 The Excel export is unchanged: the existing `walk-participants-export` tests pass without edits.
- [x] SC12 `pnpm test:run`, `pnpm typecheck` and `pnpm lint` pass.

---

## Out of scope

- Actions on purchases (cancel a hold, refund, resend a ticket); the order page already covers payment issues
- Showing other walks' orders, pagination (a walk has at most a few hundred orders)
- Changing the Excel export

## Decisions (Gate 1, 2026-12-14)

- One row per purchase, with a «Билетов» column (not one row per ticket).
- The Excel export stays as it is: the participants list, paid only.
