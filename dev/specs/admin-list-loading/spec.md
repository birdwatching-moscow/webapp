# Spec: admin-list-loading

**Goal:** Admin lists (walks, expeditions, requests, users, orders, user purchase history) show instant visual feedback on navigation and never load unbounded data in one request.

## What to build

1. **Loading skeletons** (CSS-only, CSS Modules, mobile-first, animate only `opacity`/`transform`, disabled under `prefers-reduced-motion: reduce`):
   - `app/admin/loading.tsx` (generic), plus `loading.tsx` in `walks/`, `expeditions/`, `requests/`, `users/`, `orders/`.
   - Shared presentational pieces in `components/admin/skeleton/`: `AdminPageSkeleton` (neutral: title bar + one content block), used by every `loading.tsx`; `AdminTableSkeleton` (header bar + N placeholder rows), used by every list Suspense fallback.
   - Accessible: skeleton root has `aria-busy="true"` and a visually hidden "Загрузка…" text (`role="status"`).
2. **Streaming on list pages** (walks, expeditions, requests, users, orders, users/[id]):
   - `<h1>`, tabs, filters and toolbar render immediately (no awaited data except what they strictly need from `searchParams`).
   - The table + count line + pagination live in an async Server Component wrapped in `<Suspense key={serialized searchParams} fallback={<AdminTableSkeleton/>}>`. Changing any filter, tab or page re-shows the skeleton.
   - Walks/expeditions tab badge counts (draft/active) render in their own `<Suspense>` with a neutral fallback (tab renders without a number) and never block the table.
   - Orders: the search result and the "Требуют проверки" table are each in their own Suspense boundary; the search form renders immediately. (Orders has no list pagination: both result sets are already capped by `MAX_REF_MATCHES` / `MAX_OPEN_ISSUES`.)
3. **`parsePage(raw, totalPages?)`** pure helper in `app/admin/_shared/listUtils.ts` (`raw: string | string[] | undefined`):
   - Non-numeric, empty, `NaN`, `Infinity`, decimals-with-garbage (`"2abc"`), zero, negative -> `1`. Array -> first element. Strict match `^\d+$`, otherwise `1`.
   - If `totalPages` is given and `totalPages >= 1`, values above it are **clamped to `totalPages`** (decision: clamp, not redirect, because redirect from inside a streamed Suspense child is unreliable once the shell has flushed). If `totalPages` is `0`, result is `1`.
   - Also clamp to a named `MAX_PAGE` constant before any `skip` math so `skip` is a safe integer (no `Int` overflow in Prisma).
4. **`AdminPagination`** Server Component in `components/admin/AdminPagination.tsx`: props `page`, `totalPages`, `total`, `from`, `to`, `buildHref(page) => string`. Renders the existing markup (prev/next, `getPageSlots`, info text, `aria-label`, `aria-current="page"`, disabled prev on page 1 / next on last page). Replaces the duplicated markup in walks, expeditions, requests; shared styles move from per-page CSS modules into `AdminPagination.module.css`. Prev/next at the edges are rendered as non-link `<span aria-disabled="true">` (not a `Link` to page 0 / N+1).
5. **Pagination added to**:
   - Users: `PAGE_SIZE = 25`, replaces `MAX_ROWS = 200`; `usersHref` in `_tabs.ts` gains an optional `page`; tab and `q` preserved in page links; changing tab or `q` resets to page 1 (links omit `page`).
   - User purchase history (`users/[id]`): `PAGE_SIZE = 20` orders per page via `?page=`; user info card renders immediately, orders list is Suspended; `skip/take` on `order.findMany` with a parallel `order.count({ where: { userId } })`.
6. **One Prisma migration** `add_admin_list_indexes` adding:
   - `Ticket @@index([walkId])` - walks list does `_count.tickets` per walk.
   - `Request @@index([createdAt])` - list is `ORDER BY createdAt DESC`. Chosen over `[status, createdAt]` because the filter is a multi-value `status IN (...)` (composite order can't be used for the sort anyway) and the unfiltered view is the default; existing `@@index([status])` is kept.
   - `User @@index([createdAt])` - users list order.
   - `Order @@index([userId, createdAt])` - purchase history filters by `userId` and sorts by `createdAt DESC`; also serves plain `userId` lookups (FK is not auto-indexed in Postgres).
7. **Requests list uses `select`** (no `include`), with `message` replaced by a preview: first `MESSAGE_PREVIEW_LENGTH` (200) characters, computed in the server component (`lib/admin/messagePreview.ts`, pure, appends `…` only when truncated). Full text is loaded when the detail modal opens, via a new server action `getRequestMessage(id)` in `app/admin/requests/_actions.ts` (the table is already a client component that calls `deleteRequest` from that file, so this is the least invasive option; same admin auth guard as the neighbouring actions). The modal shows the preview immediately, then swaps in the full text; on failure it keeps the preview and shows an error line.
8. **Walks/expeditions query trimming:** the `allGuides` query is only run when the guides filter is rendered (Decision 2).
9. **`app/admin/error.tsx`** minimal error boundary (Decision 4).

## Success criteria

Unit (pure):
- [ ] **C1** `parsePage('abc')`, `parsePage('')`, `parsePage(undefined)`, `parsePage('-3')`, `parsePage('0')`, `parsePage('2abc')`, `parsePage('1.5')`, `parsePage('Infinity')` all return `1`; none return `NaN`.
- [ ] **C2** `parsePage('3', 10)` returns `3`; `parsePage('99', 5)` returns `5`; `parsePage('2', 0)` returns `1`; `parsePage(['4','7'], 10)` returns `4`; `parsePage('99999999999999999999')` returns a finite integer <= `MAX_PAGE`.
- [ ] **C3** `buildMessagePreview(text)` returns text unchanged when length <= 200, else first 200 chars + `…`; never splits a surrogate pair (emoji at the boundary).
- [ ] **C4** `usersHref(tab, q, page)` omits `page` when page is 1/undefined, includes `tab` and encoded `q` otherwise.

Components:
- [ ] **C5** `AdminPagination` renders nothing when `totalPages <= 1`; with 10 pages on page 5 renders prev, slots from `getPageSlots`, next, info `from–to из total`; active slot has `aria-current="page"`; hrefs come from `buildHref`.
- [ ] **C6** On page 1 the prev control is not a link and has `aria-disabled="true"`; on the last page the same for next.
- [ ] **C7** `AdminTableSkeleton` and `AdminPageSkeleton` each have `aria-busy="true"`, contains visually hidden text "Загрузка…", and its CSS module contains no `width|height|top|left|margin|padding` inside `@keyframes` and has a `prefers-reduced-motion: reduce` block disabling animation (asserted by reading the CSS file).
- [ ] **C8** Every one of the six `loading.tsx` files exists and renders `AdminPageSkeleton` (render each default export, assert `aria-busy` and the absence of a `<table>`/row-placeholder structure).
- [ ] **C23** Walks and expeditions: on the `active` and `draft` tabs `teamMember.findMany` is not called; on the `all` tab it is called once and the guides filter receives its result.
- [ ] **C24** `app/admin/error.tsx` renders a heading and the «Попробовать снова» button; clicking it calls `retry` once; the rendered output does not contain `error.message` or `error.digest`.

Pages / sections (async section components rendered after `await`, Prisma mocked):
- [ ] **C9** Walks, expeditions, requests sections: `?page=abc` and `?page=-1` query Prisma with `skip: 0` (never `NaN`) and do not throw.
- [ ] **C10** Walks, expeditions, requests sections: `?page=999` with 3 pages renders page 3 content with page 3 active (clamped), `skip` = `2 * PAGE_SIZE`.
- [ ] **C11** Requests `findMany` call uses `select` and no `include`; selected fields do not include the full `message` beyond what the preview needs; rows passed to `RequestsTable` have `message` <= 201 chars.
- [ ] **C12** Users section: `findMany` called with `skip = (page-1)*25`, `take = 25`; a parallel `count` with the same `where` drives pagination; page links keep `tab` and `q`; 26 matching users produce 2 pages.
- [ ] **C13** Users: `MAX_ROWS` is gone (grep test) and `take` is never > `PAGE_SIZE`.
- [ ] **C14** Purchase history: `order.findMany` called with `where: { userId }`, `skip`, `take: 20`, `orderBy createdAt desc`; page 2 of 45 orders shows orders 21-40; invalid `?page` -> page 1.
- [ ] **C15** Page shells (`walks`, `expeditions`, `requests`, `users`, `users/[id]`, `orders`) render heading + filters/tabs without awaiting the list query: with the list Prisma call mocked as a never-resolving promise, the shell function resolves and its output contains the `<h1>`, the filters and a Suspense boundary (`Suspense` element with a `key` derived from `searchParams` and a skeleton fallback).
- [ ] **C16** The Suspense `key` differs for `?page=1` vs `?page=2` and for different `q`/`status`/`tab`, and is equal for identical params regardless of param order (serializer sorts keys).
- [ ] **C17** Tab badge counts are in a separate Suspense boundary: with `count` mocked pending, the table section still resolves.
- [ ] **C18** Requests modal: clicking a row shows the preview immediately, calls `getRequestMessage(id)` once, then shows the full message; if the action rejects, the preview stays and an error text is shown; rapid switching to another row never displays the previous row's message (stale response ignored).
- [ ] **C19** `getRequestMessage` returns the full `message` for an existing id, rejects for unknown id and for unauthenticated / non-admin callers (same guard as `deleteRequest`).

Data:
- [ ] **C20** `prisma/schema.prisma` contains `@@index([walkId])` in `Ticket`, `@@index([createdAt])` in `Request` and `User`, `@@index([userId, createdAt])` in `Order` (parsed by a schema test); a new migration directory contains `CREATE INDEX` for each of the four and nothing else (no `DROP`/`ALTER COLUMN`).

Gates:
- [ ] **C21** `pnpm test:run`, `pnpm typecheck`, `pnpm lint`, `pnpm build` all pass.
- [ ] **C22** Manual (not automatable, record in PR): with network throttled, clicking a nav link / tab / page number shows the skeleton within one frame while the previous page header stays; `prefers-reduced-motion` shows a static skeleton.

## Edge cases
- `?page=` repeated (`?page=2&page=3`) -> first value.
- Empty result set: `totalPages = 0`, "Нет ..." message, no pagination, page treated as 1.
- Exactly `PAGE_SIZE` rows -> one page, no pagination bar.
- Row deleted on the last page while viewing it (requests delete): list is kept client-side; next navigation clamps.
- Filter change while on a high page: filter UI drops `page` from the URL (verify existing filter components do; fix if not).
- Users: `q` ignored on non-searchable tabs (existing behaviour) and must not appear in page links there.
- Users tab/filter change resets to page 1.
- Request message of exactly 200 chars -> no ellipsis; empty message -> empty preview.
- Skeleton shown on `walks/[id]` and `walks/new` because section `loading.tsx` applies to child segments — acceptable because it is the neutral `AdminPageSkeleton` (Decision 1).

## Error cases
- Prisma query throws inside a Suspended section -> caught by the new `app/admin/error.tsx` (admin sidebar stays, retry button shown, no error details leaked).
- `getRequestMessage` fails (network/DB/auth) -> modal keeps preview, shows "Не удалось загрузить полное сообщение", row stays usable, delete still works.
- Unknown `userId` on purchase history -> `notFound()` still fires before any streaming (user lookup stays awaited in the shell).
- Out-of-range / malformed `page` never produces a 500 or an empty page with a non-empty total.

## Out of scope
- Infinite scroll, virtualization, client-side TanStack Query lists, cursor pagination.
- Search/filter UX changes, new filters, sorting controls.
- Orders list pagination (orders page is lookup + capped open-issues, not a list).
- Making `endsWith` order-reference search index-friendly.
- Pagination of the team list, birdid, alerts.
- Redesigning the page-level admin layout.
- Public-site loading states.

## Technical notes
**Task breakdown (TDD order; each task = failing tests committed first, then implementation):**
1. `parsePage` + `buildMessagePreview` + `usersHref(page)` (C1-C4) - pure, no dependencies.
2. Migration + schema test (C20). Apply locally, no behaviour change.
3. `AdminPagination` + `AdminTableSkeleton` + `loading.tsx` files (C5-C8).
4. Refactor walks, expeditions, requests onto `parsePage` + `AdminPagination` + Suspense shell/section split (C9, C10, C15-C17). Includes extracting async `*Section` components so they are testable.
5. Requests `select` + preview + `getRequestMessage` + modal (C11, C18, C19).
6. Users pagination (C12, C13, C15, C16).
7. Purchase history pagination (C14, C15).
8. Orders Suspense split (C15) and full gate run (C21, C22).

**Files likely affected:** `app/admin/{walks,expeditions,requests,users,users/[id],orders}/page.tsx` (+ new `*Section.tsx`, `loading.tsx`), `app/admin/loading.tsx`, `app/admin/_shared/listUtils.ts`, `app/admin/users/_tabs.ts`, `app/admin/requests/{RequestsTable.tsx,_actions.ts,requests.module.css}`, `app/admin/walks/walks.module.css` (pagination styles moved), `components/admin/AdminPagination.tsx(+css)`, `components/admin/skeleton/*`, `lib/admin/messagePreview.ts`, `prisma/schema.prisma`, new migration, `__tests__/admin/*`.

**Constraints:** Server Components by default (`'use client'` only for `RequestsTable` which already is one); no inline styles; named constants for `PAGE_SIZE`s, `MAX_PAGE`, `MESSAGE_PREVIEW_LENGTH`, skeleton row count; named exports (Next `page`/`loading` default exports excepted); one component per file; mobile-first CSS; Prisma `select` only. Use `pnpm` scripts only. Local build env caveats: see memory (NODE_ENV, `.env.production` for prisma CLI) when running the migration. Schema changes go through the staging PR flow.

**Dependencies:** none new. Verified in code: no `loading.tsx` under `app/admin/`; `parseInt` page parsing at `walks/page.tsx:60`, `expeditions/page.tsx:59`, `requests/page.tsx:75`; `MAX_ROWS = 200` at `users/page.tsx:19`; unbounded `order.findMany` at `users/[id]/page.tsx:19`; requests `include` at `requests/page.tsx:84`; `RequestsTable` receives full `message` as a prop (`RequestsTable.tsx:18, 144`); indexes: `Ticket` has only `[userId]`, `Request` only `[status]`, `User` none, `Order` only `[status, expiresAt]`.

## Decisions (Gate 1, approved 2026-12-12)
1. **Neutral route skeleton.** Every `loading.tsx` renders `AdminPageSkeleton` (title bar + one content block), not a table shape, because section `loading.tsx` also covers `[id]` and `new` child routes. `AdminTableSkeleton` is used only as the Suspense fallback for list sections.
2. **`allGuides` query is in scope (part A).** It runs only when the guides filter is rendered (walks and expeditions `all` tab).
3. **Out-of-range `page` is clamped**, not redirected.
4. **Add `app/admin/error.tsx` (part A).** Minimal client error boundary: heading, short Russian message, a «Попробовать снова» button calling `retry()` (Next 16.4 prop that re-fetches the segment; `reset()` does not recover Server Component errors), no error details (`error.message`/`digest`) shown to the user.
5. **Page sizes confirmed:** users 25, purchase history 20.
6. **Request message preview — open, decided before part C starts.** Note: the table itself never shows the message, only the detail modal does (`RequestsTable.tsx:144`), so the preview only fills the modal while the full text loads. C3/C11/C18 change if the preview is dropped.
7. **Split into three PRs into `staging`** — see Delivery below.

## Delivery

| Part | Scope | Criteria |
|---|---|---|
| **A** | `parsePage`, `AdminPagination`, skeletons, all `loading.tsx`, `app/admin/error.tsx`, Suspense shell/section split + badge-count boundary for walks, expeditions, requests; `allGuides` only on `all` tab | C1, C2, C5–C10, C15–C17 (walks/expeditions/requests), C23, C24, C21 |
| **B** | Users pagination, purchase-history pagination, Suspense split for users, `users/[id]`, orders | C4, C12–C14, C15–C16 (users/`users/[id]`/orders), C21, C22 |
| **C** | Index migration, requests `select` + message lazy-load | C3, C11, C18–C20, C21 |

Each part follows the TDD cycle (failing tests committed first) and is its own PR into `staging`.

## Decisions (part B, 2026-12-12)
8. **Existing page tests** (`users-page`, `user-purchases-page`, `orders-page`) keep every assertion. Approved change: only the render line becomes `render(await resolveServerTree(Page(...)))` (test helper `__tests__/admin/helpers/resolveServerTree.ts` awaits async sections before RTL renders), plus a `count` mock in the users and purchase-history tests because pagination now counts rows.
9. **Orders: full order id lookup stays in the shell.** It ends in `redirect()`, which is unreliable once streaming has started; it is a single primary-key query. Only the BW-code matches (`OrderRefSection`, keyed by the query) and the open-issues list (`OpenIssuesSection`) stream.
10. **Users section calls `auth()` itself** (in parallel with its queries), so the users shell awaits nothing but `searchParams`.
