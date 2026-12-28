# Spec: resolve-payment-issues (follow-up of admin-order-lookup and oversell-detection)

**Goal:** An admin sees every order that still needs review in one list, marks an order's payment issue as resolved with a short comment, and anyone can later see who resolved it, when, and what was done.

## Code facts that shape this spec (verified 2026-12-12)

- **Writers of `Order.paymentIssue`:** only `lib/payments/applyPaymentResult.ts` (grep over the repo). Two writers: amount mismatch (`handleSucceeded`, text `Amount mismatch: expected X kopecks, received Y kopecks`) and walk oversell (`findOversoldWalks`, text `Oversold: walk … ; …`). The schema comment also names «unexpected provider state», but no code sets it. Nothing ever clears the column.
- **Amount mismatch repeats.** The order stays `PENDING`/`AWAITING_PAYMENT`, so `reconcilePayments` (status in those two, `yooKassaPaymentId` set, `createdAt` within `RECONCILE_LOOKBACK_HOURS = 48`, older than hold + 5 min) picks it again on every run. Each run overwrites `paymentIssue` with the **same** text (same payment, same amounts) and calls `log.error('payment amount mismatch …')` again. A webhook redelivery does the same. After a refund the ЮKassa payment is still `succeeded`, so this continues until the 48 h window ends, resolved or not.
- **Oversell is written once.** It happens only on the transition to `PAID`; a second call returns `already-paid` before any write. A `PAID` order is not selected by the job.
- **One reachable overwrite with a different text.** `findOrder` falls back to `input.orderId` when the payment id matches nothing. A second, correct-amount payment for an order that was flagged as a mismatch could settle it and then write an `Oversold:` text over the old one. Rare, but it must not hide behind an old «resolved» (SC-17).
- **Admin pages exist.** `app/admin/orders/page.tsx` (search only; empty `q` renders form and hint, no DB call), `app/admin/orders/[id]/page.tsx` (read-only; issue block `styles.issue` with title «Требует проверки» and the text; `select` has `paymentIssue`), `lib/admin/orderLookup.ts` (`isOrderId`, `parseOrderQuery`). `/admin/users/[id]/page.tsx` shows badge «Требует проверки» (`title` = issue) plus the issue as visible text.
- **Mutation pattern.** `app/admin/alerts/_actions.ts` and `app/admin/users/_actions.ts`: `'use server'`, `auth()`, role check (`isAdmin` or `isSuperAdmin` from `lib/auth/permissions.ts`), Zod, DB change first, then `createAppLogger('admin:audit').warn('admin action: …', { actorId, ids })`, then `revalidatePath`. Audit lines carry ids and counts, never free text or emails. A unit with unexpected failure does `log.error` (alert email) and returns a generic Russian error. Client form with `useActionState`: `app/admin/team/[id]/TeamMemberEditForm.tsx`; errors in `role="alert"`.
- **Who may do similar things.** `PERMISSION_MATRIX` (`lib/admin/manualContent.ts`): walks, requests, team, `block-user` are ADMIN + SUPERADMIN; role change, delete, alert recipients, alert test are SUPERADMIN-only. The drift guard (`manual-content.test.ts`) requires that every row's `source` file exists, and that SUPERADMIN-only rows' source contains `isSuperAdmin`. Rows that allow ADMIN need no `isSuperAdmin` check.
- **Soft delete.** Users are never hard-deleted by the app (`deletedAt`), so `onDelete: SetNull` on the resolver FK is a safety net only.
- **Migrations.** `prisma/migrations/<yyyymmddhhmmss>_<name>/migration.sql`, latest `20261211000001_alert_recipients` (hand-written SQL, FK `ON DELETE SET NULL ON UPDATE CASCADE`). Schema tests check generated Prisma enums (`__tests__/schema/yookassa-payment-schema.test.ts`).
- **Existing tests that touch this work** (see «Existing assertions»): `orders-page.test.tsx`, `order-detail-page.test.tsx`, `user-purchases-page.test.tsx`, `applyPaymentResult*.test.ts`, `alerts-page.test.tsx` (`when.length + action.length < 320`), `manual-content.test.ts`.

## Decisions

1. **Data model: three nullable columns on `Order` (option a).** `paymentIssueResolvedAt DateTime? @db.Timestamptz`, `paymentIssueResolvedById String?` (FK `User`, `onDelete: SetNull`, relation `paymentIssueResolvedBy`, back-relation on `User`), `paymentIssueResolution String? @db.VarChar(500)`. Why not a history table (b): an order has at most one live issue; a mismatch re-flag carries identical text; the only different-text overwrite is the rare case above, handled by clearing the columns (SC-17). History would be built for a case that does not occur. The `admin:audit` log (BetterStack) keeps the who/when trail even if a column is later cleared. A CHECK keeps `ResolvedAt` and `Resolution` all-or-nothing; the resolver id may become NULL later, so it is not in the CHECK.
2. **«Open» means `paymentIssue IS NOT NULL AND paymentIssueResolvedAt IS NULL`.** One helper `isPaymentIssueOpen` in `lib/admin/paymentIssue.ts`, used by list, detail and user page. Missing keys (old mocks) count as not resolved.
3. **Who:** ADMIN and SUPERADMIN. Resolving only records that someone dealt with it; money moves outside the site, in the ЮKassa dashboard, and ADMINs are the ones who read the alert and call the buyer. A SUPERADMIN-only rule would leave orders open when the only SUPERADMIN is away. New matrix row `resolve-payment-issue` (`admin: true, superadmin: true`, source `app/admin/orders/_actions.ts`). `SUPERADMIN_ONLY_IDS` unchanged.
4. **Atomic, one statement.** `order.updateMany({ where: { id, paymentIssue: { not: null }, paymentIssueResolvedAt: null }, data })`. `count === 1` is success; two admins pressing at once cannot both win and the first comment is kept. No explicit transaction is needed (one row, one statement); on `count === 0` a follow-up read only picks the message (SC-5).
5. **No undo / re-open in this iteration.** Re-opening would overwrite who/when/comment of the first resolution, and without a history table that record is lost. A mistaken click is corrected by writing the fix in a new resolution only through a developer (DB). Revisit with a history table if it happens (O-3).
6. **`applyPaymentResult` change is minimal:** the existing writes stay; they additionally clear the three resolution columns **only when the new text differs from the stored `paymentIssue`** (SC-17). An identical re-flag leaves a resolution untouched. `reconcilePayments` is unchanged: it does not skip or reopen resolved orders.
7. **List placement:** `/admin/orders` with empty `q` shows the section «Требуют проверки» (open orders only, newest first, no resolved toggle). Resolved orders stay reachable by id or `BW-` code and on the user page. **No count badge in `AdminNav`:** the nav renders on every admin page, so a count would add a DB query to every page view and change the nav tests, and the list is the first thing on «Заказы». No periodic reminder email (out of scope).
8. **Only the form is a client component** (`ResolveIssueForm.tsx`, `useActionState`, like `TeamMemberEditForm`), so errors show without a reload. List and detail stay server components.

## What to build

1. **Schema + migration** `prisma/migrations/20261212000001_order_payment_issue_resolution/migration.sql`: three `ALTER TABLE "Order" ADD COLUMN`, FK `Order_paymentIssueResolvedById_fkey … ON DELETE SET NULL ON UPDATE CASCADE`, `CHECK (("paymentIssueResolvedAt" IS NULL) = ("paymentIssueResolution" IS NULL))`. No backfill: every existing flagged order is open. No index (small table; revisit if the list is slow). Update the `Order.paymentIssue` comment in `schema.prisma`.
2. **`lib/admin/paymentIssue.ts`:** `PAYMENT_ISSUE_COMMENT_MAX = 500`, `resolvePaymentIssueSchema` (Zod: `orderId` uuid; `comment` string, trimmed, 1 to 500 chars), `isPaymentIssueOpen(order)`, and the Russian error texts as named constants.
3. **`app/admin/orders/_actions.ts`:** `resolvePaymentIssue(_prev, formData): Promise<ResolvePaymentIssueState>`, `type = { ok: true } | { ok: false; error: string } | null`. Order: `auth()` and `isAdmin` (else `Нет доступа`), Zod, `updateMany` (Decision 4), then `log.warn('admin action: payment issue resolved', { actorId, orderId })` (no comment, no email, no issue text), then `revalidatePath` for `ROUTES.admin.orders`, `${ROUTES.admin.orders}/${orderId}` and `/admin/users/[id]` (`'page'`).
4. **`app/admin/orders/[id]/ResolveIssueForm.tsx`** (client): hidden `orderId`, `<textarea name="comment" required maxLength={500}>` with label «Что сделано (комментарий)», hint «Возврат денег делается в личном кабинете ЮKassa, сайт его не выполняет. Кратко запишите, что вы сделали.», button «Отметить решённым» (full width on mobile; «Сохраняем…» and disabled while pending), `<p role="alert">` for an error.
5. **`/admin/orders/[id]`:** `select` adds `paymentIssueResolvedAt`, `paymentIssueResolution`, `paymentIssueResolvedBy: { select: { name: true } }`. Open: the existing «Требует проверки» block plus the form. Resolved: a neutral (not red) block, title «Проблема решена», the issue text, and the line «Решено <LocalDateTime> — <имя>: <комментарий>» (name «администратор» when the resolver is null). No form when resolved.
6. **`/admin/orders` (no `q`):** section `<h2>` «Требуют проверки»: `order.findMany({ where: { paymentIssue: { not: null }, paymentIssueResolvedAt: null }, orderBy: { createdAt: 'desc' }, take: 51, select: { id, createdAt, status, expiresAt, totalKopecks, paymentIssue, user: { select: { email: true } } } })`. Table (same look as `MatchesTable`): Заказ (link), Дата, Покупатель, Сумма, Статус, Проблема (visible text). Empty: «Заказов, требующих проверки, нет». More than 50: show 50 and «Показаны первые 50 заказов. Остальные найдите по номеру.». When `q` is non-empty (valid or not), the list is not rendered and not queried. Extract the table row into a shared component only if it stays one component per file.
7. **`/admin/users/[id]`:** order `select` adds the two resolution fields. Open: unchanged. Resolved: neutral badge «Проблема решена» (`title` = comment) and the comment as visible text; the red badge and the issue line are not shown.
8. **`lib/payments/applyPaymentResult.ts`:** both `paymentIssue` writes spread a `RESOLUTION_RESET` (`paymentIssueResolvedAt/ById/Resolution: null`) when `order.paymentIssue !== newText`. `OrderRecord` gains `paymentIssue?: string | null` (`findOrder` already returns the full row).
9. **Docs/copy (Russian):**
   - `lib/admin/manualContent.ts`: matrix row (Decision 3); section «Заказы»: `can` gets «Увидеть список заказов, требующих проверки, и отметить проблему решённой с комментарием», `steps` gets a step «Закройте вопрос: напишите, что сделали, и нажмите «Отметить решённым»», and the restriction «Страница только для просмотра: изменить или отменить заказ здесь нельзя» becomes «Заказ изменить или отменить здесь нельзя: можно только отметить проблему решённой. Возврат денег делается в личном кабинете ЮKassa.» (no test reads that string).
   - `lib/admin/alertsContent.ts`: append «После этого отметьте проблему решённой на странице заказа.» to the actions of **«Walk oversold»** and **«payment amount mismatch for order …»** only. The alerts «Payment reconciled» and «matches no order» do not set `paymentIssue` (no flag, nothing to resolve), so they stay as they are. Each `when + action` stays under 320 characters.
   - `dev/infrastructure.md` §4 audit-log list: add `admin action: payment issue resolved` (`admin:audit`, ids only, in `app/admin/orders/_actions.ts`).

## Success criteria

All new tests are listed in the mapping; mock style as in `alert-recipients-action.test.ts`.

- [ ] SC-1 (schema): `resolvePaymentIssueSchema` accepts a uuid and `'  Вернули деньги  '` (output trimmed); rejects a non-uuid, `''`, whitespace only, and 501 characters; accepts exactly 500.
- [ ] SC-2 (permissions): no session and a USER session return `{ ok: false, error: 'Нет доступа' }` with no `prisma` call and no log; ADMIN and SUPERADMIN pass this check.
- [ ] SC-3 (happy path): for ADMIN and for SUPERADMIN, `updateMany` is called once with `where { id, paymentIssue: { not: null }, paymentIssueResolvedAt: null }` and `data { paymentIssueResolvedAt: <Date>, paymentIssueResolvedById: actorId, paymentIssueResolution: <trimmed comment> }`; result `{ ok: true }`.
- [ ] SC-4 (validation): empty, whitespace-only, over-500 comment, or bad `orderId` return `{ ok: false, error }` with the exact Russian copy and no `prisma` call.
- [ ] SC-5 (nothing updated, `count === 0`): the action reads the order and returns «Заказ не найден» (missing), «У этого заказа нет проблемы с оплатой» (`paymentIssue` null) or «Уже отмечено решённым» (resolved); it never writes a second time and never logs the audit line.
- [ ] SC-6 (audit): exactly one `log.warn('admin action: payment issue resolved', { actorId, orderId })` after success, none on any failure; no logged message or context contains the comment text, the issue text or `@`.
- [ ] SC-7 (unexpected error): `updateMany` rejects: `{ ok: false, error: 'Не удалось сохранить, попробуйте ещё раз' }`, nothing thrown, one `log.error` with `actorId`, `orderId` and the error name or code only (no comment).
- [ ] SC-8 (revalidate): after success `revalidatePath` is called for `/admin/orders`, `/admin/orders/<id>` and `/admin/users/[id]`; not on failure.
- [ ] SC-9 (list): `/admin/orders` without `q`: `findMany` is called with the open-issue `where`, `orderBy createdAt desc`, `take 51`, and a `select` with exactly the keys listed in item 6; each row links to `/admin/orders/<id>` and shows status label, total, buyer email and the issue text in the body; `findUnique` is not called.
- [ ] SC-10 (list states): empty result shows «Заказов, требующих проверки, нет» and no table; 51 rows render 50 plus the «Показаны первые 50…» line.
- [ ] SC-11 (list vs search): with `q` = a uuid, a `BW-` code or an invalid string, the open-issue `findMany` is not called (the existing SC-3 to SC-6 tests pass as they are).
- [ ] SC-12 (detail, open): with `paymentIssue` set and no resolution, the page shows «Требует проверки», the issue text, a textarea labelled «Что сделано (комментарий)» with `maxLength` 500 and `required`, and the button «Отметить решённым». With no issue: no block and no form.
- [ ] SC-13 (detail, resolved): the page shows «Проблема решена», the issue text, and «Решено», the date, the resolver name and the comment in the body; no form and no text «Требует проверки». With a null resolver the name shown is «администратор».
- [ ] SC-14 (detail data access): `select` keys are the existing ones plus `paymentIssueResolvedAt`, `paymentIssueResolution`, `paymentIssueResolvedBy`; the resolver select is `{ name: true }`; no `passwordHash`/`sessionVersion`/email of the resolver.
- [ ] SC-15 (form): submitting calls the action once with the `orderId` and `comment`; while pending the button is disabled and reads «Сохраняем…»; a `{ ok: false, error }` result shows the text in `role="alert"`; the typed comment stays in the textarea after an error.
- [ ] SC-16 (user page): an open issue renders as today (red badge with `title`, issue text); a resolved one renders «Проблема решена» with the comment visible and no «Требует проверки» for that order; `select` still contains no `passwordHash`, `sessionVersion`, `yooKassaPaymentId`.
- [ ] SC-17 (`applyPaymentResult`): an amount-mismatch write for an order whose stored `paymentIssue` equals the new text has `data` **without** any `paymentIssueResolved*` key; a write where the stored text is null or different includes all three set to `null` (mismatch and oversell paths). Existing tests in `applyPaymentResult*.test.ts` pass unchanged.
- [ ] SC-18 (schema/migration): `Prisma.OrderScalarFieldEnum` has the three fields; the migration file contains the three columns, `ON DELETE SET NULL` on the FK and the CHECK.
- [ ] SC-19 (manual/copy): `PERMISSION_MATRIX` has `resolve-payment-issue` (`admin: true, superadmin: true`, source file exists); `manual-content.test.ts` and `manual-page.test.tsx` pass; the «Заказы» section mentions the list and the resolve step; the oversold and mismatch alerts contain «решённ»; `alerts-page.test.tsx` passes (incl. `< 320`).
- [ ] SC-20 (docs, review): `dev/infrastructure.md` §4 names `admin action: payment issue resolved`.
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests are committed first as `test: ...`.

## Existing assertions that could be affected

| Test | Assertion | Effect | Needs human OK? |
|---|---|---|---|
| `orders-page.test.tsx` «form (SC-2)» | `prismaUntouched()` with no `q` (no `findUnique`, no `findMany`) | **Breaks by design**: the empty page now calls `findMany` for the open list. Change to: `findUnique` not called, `findMany` called once with the open-issue `where`. | **Yes** |
| `order-detail-page.test.tsx` «data access (SC-13)» | exact sorted key list of `select` | **Breaks by design**: three keys added (`paymentIssueResolution`, `paymentIssueResolvedAt`, `paymentIssueResolvedBy`). Extend the list. | **Yes** |
| `order-detail-page.test.tsx` «payment issue (SC-10)» | `getByText('Требует проверки')` and the issue text with the mock lacking resolution fields | Stays green (missing fields = open). No mock change needed. | No |
| `user-purchases-page.test.tsx` lines 119-146 | open order: badge with `title="amount mismatch"`, visible text, order links | Stays green (mock has no resolution fields = open). | No |
| `user-purchases-page.test.tsx` «data access» | `json` must not contain `passwordHash`, `sessionVersion`, `yooKassaPaymentId` | Stays green (added fields have different names). | No |
| `orders-page.test.tsx` SC-3 to SC-6 | `q` present: `findUnique`/`findMany` expectations | Stay green: the list is not queried when `q` is non-empty (SC-11). | No |
| `applyPaymentResult.test.ts` line 174-178, `-oversell` `paymentIssueWrites` | `objectContaining` / filters on `data.paymentIssue` | Stay green (extra `data` keys allowed). | No |
| `alerts-page.test.tsx`, `manual-content.test.ts`, `manual-page.test.tsx`, `manual-nav.test.tsx` | text, length < 320, row counts from `PERMISSION_MATRIX.length` | Stay green. | No |

If the human prefers to change **no** existing assertion, the fallback for the first row is a link «Требуют проверки» on `/admin/orders` to `?view=issues` (list only on that view); the second row has no fallback (any extra `select` key changes that exact list).

## Edge cases

- Order resolved, then re-flagged with the **same** text by the reconcile job or a webhook redelivery: stays resolved (SC-17). Alert emails for it may still arrive until the 48 h window ends (out of scope, O-5).
- Two admins resolve at once: one wins, the other gets «Уже отмечено решённым»; the first comment is kept (Decision 4).
- Comment with `<script>` or newlines: stored as text, rendered as escaped text (React); newlines are shown with `white-space: pre-line` in the block.
- Comment of exactly 500 characters accepted; the textarea `maxLength` is a convenience, Zod is the control.
- Resolver later demoted, blocked or soft-deleted: name still shown (row kept). FK set to NULL: «администратор».
- Order whose `paymentIssue` is set but `status` is `EXPIRED`/`FAILED`: listed and resolvable (effective status label shown).
- Resolving does not change `status`, tickets or money.
- Issue text changes after resolution (different text): resolution cleared, order is open again and returns to the list (SC-17).

## Error cases

- Not logged in / wrong role (server actions are public POST endpoints): «Нет доступа», no DB access.
- Validation errors: field-level Russian text, nothing written (SC-4).
- Order missing, no issue, already resolved: SC-5 messages.
- DB failure or a FK violation (actor row gone): generic error, `log.error` (SC-7).
- List or detail query throws: propagates to the Next error boundary, as today.

## Privacy and security

- Authorization is server-side in the action; hiding the form is not the control. `orderId` is validated as a uuid before it reaches Prisma; the actor id comes from the session, never from the form (cannot resolve «as» someone else).
- The comment is free text typed by an admin: it may contain personal data. It is stored in the DB and shown only to ADMIN/SUPERADMIN on the order page and user page; it is **never** logged, mailed or returned in the audit line.
- No new data is exposed to a wider audience: the order page and the buyer's email are already visible to every admin.
- No rate limit: ADMIN/SUPERADMIN only, idempotent, one write per order.

## Out of scope

- Re-open/undo, a history of resolutions, editing a comment (Decision 5).
- A «resolved» list or toggle, filters, paging beyond 50, export.
- Count badge in the nav, periodic reminder email or alert for unresolved issues, escalation after N days.
- Performing refunds or ticket reissue; any ЮKassa call.
- Silencing or de-duplicating repeated `payment amount mismatch` alert emails for a resolved order, and excluding resolved orders from `reconcilePayments` (O-5).
- Alerts that do not set `paymentIssue` («Payment reconciled», «matches no order»).
- A partial index for the open list.

## Technical notes

**Files likely affected:** `prisma/schema.prisma`, new migration folder, new `lib/admin/paymentIssue.ts`, new `app/admin/orders/_actions.ts`, new `app/admin/orders/[id]/ResolveIssueForm.tsx`, `app/admin/orders/page.tsx`, `app/admin/orders/[id]/page.tsx`, `app/admin/orders/orders.module.css` (mobile-first; neutral `.resolved` block, `.resolveForm`, full-width button on mobile and capped on desktop; reuse tokens), `app/admin/users/[id]/page.tsx` (+ css only if a neutral badge class is missing), `lib/payments/applyPaymentResult.ts`, `lib/admin/manualContent.ts`, `lib/admin/alertsContent.ts`, `dev/infrastructure.md`.
**Constraints:** server components except the one form; no inline styles; named constants for 500, 51/50 and all error texts; Prisma `select` only; one component per file; dates through `LocalDateTime`; the reconcile job and `alertSink` are untouched.
**Dependencies:** none new (Zod 4 already installed).

## SC to test mapping

| SC | Test file |
|---|---|
| 1 | `__tests__/admin/paymentIssue.test.ts` |
| 2-8 | `__tests__/admin/resolve-payment-issue-action.test.ts` |
| 9-11 | `__tests__/admin/orders-page.test.tsx` (new `describe`; one assertion changed, see table) |
| 12-14 | `__tests__/admin/order-detail-page.test.tsx` (new tests; one assertion changed) |
| 15 | `__tests__/admin/resolve-issue-form.test.tsx` |
| 16 | `__tests__/admin/user-purchases-page.test.tsx` (additive) |
| 17 | `__tests__/payments/applyPaymentResult-resolution.test.ts` (new; existing files unchanged) |
| 18 | `__tests__/schema/order-payment-issue-resolution-schema.test.ts` |
| 19 | `__tests__/admin/manual-content.test.ts`, `manual-page.test.tsx`, `alerts-page.test.tsx` (additive: row present, «решённ» in two alerts) |
| 20 | doc review |
| P1 | command exit codes |

## Human tasks

- Approve the two assertion changes in the table (or choose the fallback).
- Create/apply the migration: generate it with the project's Prisma workflow (note: `prisma.config.ts` reads `.env.production`, so check which database the CLI hits before `migrate dev`), run `prisma generate`, then `migrate deploy` on staging, then production, **before** deploying the code (the pages select the new columns).
- Check in staging: flag an order (mismatch), resolve it as ADMIN, see it leave the list, see the line on the order and user pages; look for `admin action: payment issue resolved` in BetterStack.

## Open questions (recommended answer each)

- **O-1.** Show the open list on `/admin/orders` by default (one existing assertion changes) or behind `?view=issues` (nothing changes, one extra click)? Recommend **default list**: nobody has to remember a link, and the page is the one the alert email points to.
- **O-2.** ADMIN and SUPERADMIN, or SUPERADMIN only? Recommend **both** (Decision 3).
- **O-3.** No re-open in this iteration? Recommend **no re-open**; add a history table first if a mistaken «решено» turns out to be a real problem.
- **O-4.** Include the small `applyPaymentResult` guard (SC-17), which touches payment code? Recommend **yes**: the change is two spreads, covered by tests, and it removes the only way a new, different issue could stay hidden. Fallback: skip it and document that a resolved flag is not reset (then SC-17 shrinks to «identical re-flag leaves the resolution untouched», which needs no code change).
- **O-5.** Stop the repeated mismatch alert emails and skip resolved orders in the reconcile job? Recommend **separate small spec**: it changes alert semantics (the first email must still fire) and is independent of this feature.
- **O-6.** Resolved orders: no list or toggle? Recommend **none now**; they are found by number or on the buyer's page. Add a «Решённые» view when volume justifies it.
- **O-7.** Minimum comment length beyond non-empty? Recommend **no minimum**: «возврат сделан» is a valid comment; a limit invites filler text.

## Decisions (Gate 1, 2026-12-12)
All recommended answers accepted (O-1 to O-7). Both listed existing-assertion changes are approved: `orders-page.test.tsx` SC-2 (empty page now queries the open-issue list) and `order-detail-page.test.tsx` SC-13 (select key list gains the three resolution fields).
