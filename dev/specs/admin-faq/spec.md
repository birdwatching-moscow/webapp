# Spec: Admin FAQ management

Branch: `admin-faq`

**Goal:** Let an admin create, edit, delete, reorder and publish/unpublish the FAQ items on the public `/faq` page from the admin panel, without a code deploy.

## Story

As an admin, I want to manage the questions and answers shown on `/faq` from the admin panel, so that I can keep the FAQ current without asking a developer to change code and redeploy.

## Current state (verified)

- `components/faq/FAQ.tsx`: 12 hardcoded `{ q, a }` items rendered as a `<dl>`; title «FAQ» and a subtitle are hardcoded in the same component. `app/(site)/faq/page.tsx` renders it. BirdID and expedition FAQ blocks are separate and stay hardcoded.
- Team reorder: `app/admin/team/TeamList.tsx` holds native HTML5 drag-and-drop inline (drag/drop state, `snapshotRef`, optimistic reorder, rollback on error, «Сохранение порядка…» / «Не удалось сохранить порядок»). `reorderTeamMembers` in `app/admin/team/_actions.ts` runs a Prisma `$transaction` rewriting `sortOrder` 1..n. `__tests__/admin/team-actions.test.ts` covers the action; `TeamList` itself has no tests today.
- Admin API pattern: `app/api/admin/*/route.ts`, `auth()` + `isAdmin(session.user.role)`. `lib/api/validate.ts` `validateRequest(req, schema)` returns 400 `{ error, issues }` on bad/malformed JSON. Client HTTP only via Axios in `lib/api/*.ts`. `API_ROUTES.admin` / `ROUTES.admin` in `utils/routes.ts`.
- `lib/admin/manualContent.ts` already exports a type named `FaqItem` (manual's own FAQ); do not reuse that name for the new feature's types (use `FaqEntry`).
- No markdown library and no `@dnd-kit` installed. Latest migration: `20261213000002_split_private_request_types`.

## Decisions (human, binding)

Scope = `/faq` only. No `@dnd-kit`. Required fields enforced on server and in the form. Limits question ≤ 200, answer ≤ 2000 (after trim). `published` defaults to `true`. Every mutation calls `revalidatePath('/faq')`.

## What to build

### A. Schema and seed migration
```
model Faq {
  id        Int     @id @default(autoincrement())
  question  String  @db.VarChar(200)
  answer    String  @db.Text            // max 2000 chars, enforced by validation
  order     Int
  published Boolean @default(true)
}
```
Hand-written migration `prisma/migrations/20261214000001_faq/migration.sql`: `CREATE TABLE "Faq"`, then `INSERT` of the 12 items from `FAQ.tsx` verbatim (SQL-escaped), `order` 1..12 in current order, `published = true`. Staging/prod receive the data via `migrate deploy`. Index on `("order")`. After the seed, the sequence must be ahead of the inserted ids (insert without explicit ids, so the sequence advances naturally).

### B. Validation (`lib/validation/admin.ts` or new `lib/validation/faq.ts`, Zod)
- `faqCreateSchema`: `question`, `answer` (trimmed strings, non-empty, ≤ 200 / ≤ 2000), `published?: boolean` (default `true`).
- `faqUpdateSchema`: any of `question`, `answer`, `published`; at least one key required; if `question`/`answer` is present it follows the same trim/non-empty/length rules.
- `faqReorderSchema`: `{ items: { id: int, order: int ≥ 1 }[] }`, non-empty, no duplicate `id`, no duplicate `order`.
- Russian messages (exact): «Введите вопрос», «Введите ответ», «Вопрос не длиннее 200 символов», «Ответ не длиннее 2000 символов», «Укажите хотя бы одно поле», «Некорректный порядок». Shared by API and form.

### C. API (`app/api/admin/faq/`), admin-only
Every handler: no session -> 401; role not admin (`isAdmin`) -> 403; body via `validateRequest` (malformed JSON -> 400). Every successful mutation calls `revalidatePath('/faq')`.
- `GET /api/admin/faq` -> `FaqEntry[]` (`id, question, answer, order, published`) ordered by `order` asc, then `id` asc.
- `POST /api/admin/faq` -> 201 with the created item; `order = max(order) + 1` (1 on an empty table), computed inside a `$transaction`.
- `PATCH /api/admin/faq/[id]` -> 200 with the updated item. Non-integer id -> 400; missing row -> 404 (Prisma `P2025`).
- `DELETE /api/admin/faq/[id]` -> 200 `{ ok: true }`. Same id rules. Remaining `order` values are left as is (gaps are harmless; sorting is by `order`).
- `PATCH /api/admin/faq/reorder` (`app/api/admin/faq/reorder/route.ts`; the static segment wins over `[id]` in Next routing — must be covered by a test that imports the `reorder` handler and asserts `[id]` handler is never involved, plus a file-layout check). Validates `faqReorderSchema`, then: reads all existing ids; the payload's id set must equal the existing id set exactly (unknown id, missing item, empty array -> 400, no write). Applies all updates in one `$transaction`; any failure -> 500 and nothing changed.
- `params` typed `Promise<{ id: string }>` (Next 16).
- Add `API_ROUTES.admin.faq`, `faqItem(id)`, `faqReorder`.

### D. Shared reorder code (refactor, behaviour unchanged)
- `lib/reorderRows.ts`: transactional helper, e.g. `reorderRows({ ids, update })` that runs `prisma.$transaction(ids.map((id, i) => update(id, i + 1)))`. `reorderTeamMembers` is refactored onto it (still `sortOrder` 1..n, still `requireAdmin`). The FAQ reorder route uses the same helper with the client-supplied `order` values (via an `update(id, order)` callback taking explicit orders, so the helper accepts either `ids` or `{id, order}[]`).
- `hooks/useSortableList.ts`: generic `useSortableList<T extends { id: number }>({ items, onReorder: (ids: number[]) => Promise<void>, saveErrorMessage })` returning `{ items, draggingId, dropTargetId, saveError, isSaving, getItemProps(id) }` where `getItemProps` yields `draggable`, `onDragStart/Over/Leave/Drop/End`. Contains exactly the logic now in `TeamList` (snapshot at drag start, optimistic reorder, rollback + error on rejection, ignore drop on self / when nothing is dragged). `TeamList.tsx` is refactored onto it; its markup, CSS classes, messages («Сохранение порядка…», «Не удалось сохранить порядок»), row-click navigation and `team-actions` tests stay unchanged.

### E. Markdown answers
Supported: paragraphs and line breaks, `**bold**`, `*italic*`, links, bulleted and numbered lists. Nothing else is rendered as markup (headings, images, code, tables, blockquote, raw HTML render as plain text or are dropped). Raw HTML is never emitted as HTML. Link `href` allowed only for `http:`, `https:`, `mailto:`, `tg:`, `tel:` (and `https://t.me/...` is covered by https); anything else (e.g. `javascript:`, `data:`) is rendered as plain text, not a link. External `http(s)` links get `target="_blank"` and `rel="noopener noreferrer"`; `mailto:`/`tg:`/`tel:` links get no `target`.

**Decision (approved): use `react-markdown`** with `allowedElements={['p','br','strong','em','a','ul','ol','li']}`, `unwrapDisallowed`, `skipHtml`, and a custom `urlTransform` enforcing the scheme allow-list.
Rationale: it builds a React tree (no `dangerouslySetInnerHTML`), HTML is off by default, and the sanitising rules are declarative; writing and security-testing a markdown parser (nested emphasis, list continuation, link escaping) ourselves is more code and more risk than 8 allowed elements justify. It runs only in Server Components, so it adds nothing to the client bundle. Cost: one dependency (plus the remark/unified transitive tree), pinned and covered by dependabot. Alternative: a ~60-line in-house renderer (escape everything, then regex bold/italic/links/lists) — no dependency, but hand-rolled parsing is the typical source of XSS and edge-case bugs. Before implementation, fetch current react-markdown docs (Context7) to confirm option names in the installed version.
Component: `components/faq/FaqAnswer.tsx` (Server Component, one per file), used only by the public page. Admin form shows a hint of supported syntax (e.g. «Можно использовать: **жирный**, *курсив*, [ссылка](https://…), списки с «-» и «1.»»); no live preview in this iteration.

### F. Public page
`app/(site)/faq/page.tsx` stays a Server Component: queries `prisma.faq.findMany({ where: { published: true }, orderBy: [{ order: 'asc' }, { id: 'asc' }], select: { id: true, question: true, answer: true } })` and passes items to `FAQ` (props instead of hardcoded `ITEMS`). Title «FAQ» and subtitle stay hardcoded. No published items -> empty-state paragraph «Скоро здесь появятся ответы на частые вопросы.» (no empty `<dl>`). Existing `FAQ.module.css` classes reused; answer text keeps current typography.

### G. Admin UI (`app/admin/faq/`)
- `page.tsx` (server): reads all items ordered by `order`, renders `FaqList` (client) inside the existing admin layout, plus a «Добавить вопрос» link to `/admin/faq/new`.
- `FaqList.tsx` (client, uses `useSortableList`): rows with drag handle, question text, status badge «Опубликовано» / «Скрыт», «Изменить» (link) and «Удалить» buttons. Saving reorder calls the API client `reorderFaq(items)` (sends `{ id, order: index+1 }`). Empty list: «Пока нет вопросов». Delete uses `components/admin/ConfirmActionButton.tsx` with a confirmation text, then `deleteFaq(id)` and `router.refresh()`; failure -> error message, row stays.
- `new/page.tsx`, `[id]/page.tsx` (server, `params: Promise<{id}>`; non-integer or missing id -> `notFound()`), shared client `FaqForm.tsx`: fields «Вопрос» (input, `maxLength` not used to block paste; counter «n / 200»), «Ответ» (textarea, counter «n / 2000», syntax hint), checkbox «Опубликован» (default checked on create). Submit is blocked client-side when question or answer is empty/whitespace, or over the limit, with the same Russian messages as the server (`role="alert"`, `aria-invalid`); a server 400 message is also shown. On success -> redirect to `/admin/faq`. Buttons disabled while saving.
- Quick publish toggle on the list is **not** included; publish state is changed in the edit form.
- `lib/api/faq.ts`: Axios instance with `listFaq`, `createFaq`, `updateFaq`, `deleteFaq`, `reorderFaq`.
- `AdminNav.tsx`: link «FAQ» -> `ROUTES.admin.faq` (and `ROUTES.admin.faqNew` added to routes). Active state like other tabs.
- Mobile-first CSS Modules; full-width buttons on mobile.

### H. Admin manual
Update `lib/admin/manualContent.ts`: add a «FAQ» section (title equals the nav tab, as `manual-nav.test.tsx` requires; anchor `faq-page`, because `/admin/help` already uses `faq` for its own FAQ block; what ADMIN/SUPERADMIN can do — both roles; steps: add, edit, hide/show, reorder by dragging, delete; markdown syntax; limits 200 / 2000; «изменения видны на сайте сразу»), add a row to the permissions table if the table lists per-feature rows (source `app/api/admin/faq/route.ts`), and extend `__tests__/admin/manual-content.test.ts` drift guard accordingly (limits imported from the same constants).

## Success criteria

Validation (`__tests__/lib/faq-validation.test.ts`)
- [ ] SC1: `question`/`answer` of `''` or whitespace-only are rejected with «Введите вопрос» / «Введите ответ» (create and update); values are trimmed before storage.
- [ ] SC2: question of 200 chars passes, 201 fails; answer of 2000 passes, 2001 fails (measured after trim) with the exact messages.
- [ ] SC3: update schema rejects `{}`; accepts `{ published: false }` alone.
- [ ] SC4: reorder schema rejects empty `items`, duplicate `id`, duplicate `order`, non-integer or `< 1` values.

API (`__tests__/api/admin-faq.test.ts`, mocked `auth`, `prisma`, `revalidatePath`)
- [ ] SC5: every route (GET, POST, PATCH `[id]`, DELETE `[id]`, PATCH reorder) returns 401 without session and 403 for a non-admin role, with no Prisma call.
- [ ] SC6: GET returns all items (published and unpublished) ordered by `order` then `id`.
- [ ] SC7: POST creates with `order = max+1` (1 when empty), `published` true when omitted, trims input; returns 201; `revalidatePath('/faq')` called.
- [ ] SC8: POST with empty/whitespace question or answer, or over-limit values -> 400, nothing created, no revalidate.
- [ ] SC9: PATCH updates only the provided fields (question, answer, published), returns the item, revalidates `/faq`; setting `question` or `answer` to empty/whitespace -> 400, nothing changed.
- [ ] SC10: PATCH/DELETE of a non-existent id -> 404; non-integer id (`abc`, `1.5`, `-`) -> 400; neither revalidates.
- [ ] SC11: DELETE removes the row, returns 200, revalidates `/faq`.
- [ ] SC12: Malformed JSON body on POST, PATCH `[id]`, PATCH reorder -> 400.
- [ ] SC13: Reorder with valid full permutation -> 200; all updates executed in a single `$transaction`; revalidates `/faq`.
- [ ] SC14: Reorder with unknown id, duplicate ids, duplicate order values, a payload missing an existing item, or empty array -> 400 and `$transaction` never called.
- [ ] SC15: Reorder DB failure -> 500, no revalidate. Static-segment precedence: `app/api/admin/faq/reorder/route.ts` exists next to `[id]/route.ts`, and the reorder handler (not `[id]` with id `reorder`) handles the request (a test calling the `[id]` handler with `id = 'reorder'` gets 400).

Shared reorder and Team regression
- [ ] SC16: `__tests__/lib/reorderRows.test.ts`: helper runs all updates in one `$transaction`, assigns 1..n by index (or the given orders), and propagates a failure without partial calls outside the transaction.
- [ ] SC17: `__tests__/admin/team-actions.test.ts` passes unchanged (existing assertions, no edits to them).
- [ ] SC18: `__tests__/hooks/useSortableList.test.tsx` (`renderHook`): drop of A onto B reorders optimistically and calls `onReorder` with the new id order; rejection -> list returns to the pre-drag order and `saveError` is set; drop on self or without drag start does not call `onReorder`; `isSaving` true while pending.
- [ ] SC19: `__tests__/admin/team-list.test.tsx` (new, written before the refactor and green on both sides): TeamList renders members in order, drag-drop calls `reorderTeamMembers` with new ids, failed save shows «Не удалось сохранить порядок» and restores the order.

Markdown (`__tests__/components/faq-answer.test.tsx`)
- [ ] SC20: `**b**`, `*i*`, a `-` list, a `1.` list and paragraphs/line breaks render as `strong`, `em`, `ul`, `ol`, `p`, `br`.
- [ ] SC21: `<script>alert(1)</script>` and `<img src=x onerror=...>` in the answer produce no `script`/`img` element and no `onerror` attribute in the DOM.
- [ ] SC22: `[x](javascript:alert(1))` and `[x](data:text/html,...)` render no `<a>` with that href.
- [ ] SC23: `[x](https://example.com)` renders `<a href target="_blank" rel="noopener noreferrer">`; `mailto:`, `tg:` and `tel:` links render as links without `target`.
- [ ] SC24: Headings (`# h`) and images (`![](u)`) are not rendered as `h1`/`img` elements.

Public page (`__tests__/app/faq-page.test.tsx`, mocked Prisma)
- [ ] SC25: Query uses `where: { published: true }`, ordered by `order` then `id`, `select` of only `id, question, answer`; items render in that order as `dt`/`dd` pairs.
- [ ] SC26: Unpublished items never appear; with zero published items the empty-state text is shown and no `dl` is rendered.
- [ ] SC27: Title «FAQ» and the subtitle still render; page is a Server Component (no `'use client'` in `page.tsx`/`FAQ.tsx`).

Admin UI (`__tests__/admin/faq-list.test.tsx`, `faq-form.test.tsx`, `admin-nav.test.tsx` extended)
- [ ] SC28: List shows all items (including unpublished) in order, each with «Изменить» and «Удалить» and the status badge «Опубликовано» / «Скрыт»; empty state «Пока нет вопросов».
- [ ] SC29: Dragging reorders and calls `reorderFaq` with `{ id, order: index+1 }[]`; a failed call restores the previous order and shows «Не удалось сохранить порядок»; «Сохранение порядка…» is shown while pending.
- [ ] SC30: Delete asks for confirmation; cancel does nothing; confirm calls `deleteFaq(id)` and refreshes; a failure shows an error and keeps the row.
- [ ] SC31: Form: empty or whitespace-only question or answer blocks submit (API not called) and shows «Введите вопрос» / «Введите ответ»; over-limit shows the length messages; counters show current length.
- [ ] SC32: Form create: «Опубликован» checked by default; valid submit calls `createFaq` with trimmed values and navigates to `/admin/faq`. Edit: prefilled values; submit calls `updateFaq(id, …)`; a server 400/500 shows an error and stays on the page.
- [ ] SC33: Edit page for a non-integer or non-existent id renders not-found.
- [ ] SC34: AdminNav contains «FAQ» linking to `ROUTES.admin.faq`; `ROUTES.admin.faq` is `/admin/faq`.
- [ ] SC35: Form shows the markdown syntax hint.

Migration / manual / gates
- [ ] SC36: `__tests__/prisma/faq-migration.test.ts` (file-content check): migration creates `"Faq"` and inserts exactly 12 rows with `order` 1..12 and `published` true; the question strings equal the 12 original `q` values verbatim and in order (compare against a fixture copied from the pre-change `FAQ.tsx`).
- [ ] SC37: Manual: `manualContent` has the FAQ section, limits in text match the constants (200/2000), drift-guard test passes.
- [ ] SC38: `pnpm prisma validate`, `pnpm lint`, `pnpm typecheck`, `pnpm test:run` pass.

## Edge cases
- Concurrent creates may produce equal `order` values; ties are broken by `id`, so the list is still stable. A later reorder normalises them.
- Reorder payload stale because another admin added/deleted an item meanwhile -> 400 (id set mismatch); UI shows the error, rolls back, and a page refresh gets the fresh list.
- Deleting the item being edited in another tab: PATCH -> 404, form shows «Вопрос не найден».
- All items unpublished or deleted -> public empty state, admin empty state.
- Answer with only markdown syntax (e.g. `**`) is non-empty and accepted; renders as text.
- Very long unbroken strings / URLs must not break the layout (`overflow-wrap`).
- Question is plain text (not markdown); rendered escaped by React.
- `order` values with gaps after deletes are valid.
- Cyrillic/emoji length counted in JS string length; the DB `VarChar(200)` is characters, consistent with Zod.

## Error cases
- 401 unauthenticated, 403 non-admin, 400 validation/malformed JSON/non-integer id, 404 missing id, 500 DB error (generic body, no stack).
- Form: server error text shown in `role="alert"`; no redirect.
- Public page DB read failure: falls through to the app's standard error boundary (no hardcoded fallback list).
- Migration failure aborts `migrate deploy`; seed is part of the same migration so a partial table is not left behind (single transaction).

## Out of scope
- BirdID and expedition FAQ blocks; any other page.
- `@dnd-kit`, touch/keyboard drag-and-drop (the native HTML5 behaviour of Team is reused as is; keyboard reorder is a follow-up).
- Live markdown preview, rich-text editor, images, headings, tables, code in answers.
- Editing the `/faq` title and subtitle; categories/grouping; multi-language.
- Quick publish toggle on the list; bulk actions; change history/audit log; undo for delete.
- Anchors/deep links per question; FAQ structured data (JSON-LD).
- Rate limiting of the admin FAQ routes.

## Technical notes
**Files to create:** `prisma/migrations/20261214000001_faq/migration.sql`; `lib/reorderRows.ts`; `hooks/useSortableList.ts`; `lib/validation/faq.ts`; `lib/api/faq.ts`; `app/api/admin/faq/route.ts`, `app/api/admin/faq/[id]/route.ts`, `app/api/admin/faq/reorder/route.ts`; `components/faq/FaqAnswer.tsx`; `app/admin/faq/page.tsx`, `FaqList.tsx`, `FaqForm.tsx`, `new/page.tsx`, `[id]/page.tsx`, `faq.module.css`; `types/faq.ts` (`FaqEntry`); tests listed in the table below.
**Files to modify:** `prisma/schema.prisma`; `app/admin/team/TeamList.tsx`, `app/admin/team/_actions.ts` (use shared code); `components/faq/FAQ.tsx`, `app/(site)/faq/page.tsx`; `components/admin/AdminNav.tsx`; `utils/routes.ts`; `lib/admin/manualContent.ts`; `__tests__/admin/manual-content.test.ts`; `package.json` (react-markdown, if approved).
**Constraints:** Prisma `select` only needed fields; no `any`; no magic numbers (`FAQ_QUESTION_MAX = 200`, `FAQ_ANSWER_MAX = 2000` constants, shared by schema, form, manual); `'use client'` only for `FaqList`, `FaqForm`, the hook consumers; mobile-first CSS; Next 16 `params` as Promise; `revalidatePath('/faq')` after every successful mutation; `pnpm` scripts only.
**Dependencies:** Zod, Axios, Prisma, NextAuth session (`auth()`), `isAdmin`. New: `react-markdown` (approved).
**Test approach:** mock `auth`, `prisma` (incl. `$transaction`), `next/cache`; routes tested by calling exported handlers with `Request`; hook via `renderHook` with synthetic drag events; follow the TDD cycle, commit failing tests first. TeamList regression test (SC19) is written and committed green before the refactor.

## Success criterion -> test file

| SC | Test file |
|----|-----------|
| 1-4 | `__tests__/lib/faq-validation.test.ts` |
| 5-15 | `__tests__/api/admin-faq.test.ts` |
| 16 | `__tests__/lib/reorderRows.test.ts` |
| 17 | `__tests__/admin/team-actions.test.ts` (existing, unchanged) |
| 18 | `__tests__/hooks/useSortableList.test.tsx` |
| 19 | `__tests__/admin/team-list.test.tsx` |
| 20-24 | `__tests__/components/faq-answer.test.tsx` |
| 25-27 | `__tests__/app/faq-page.test.tsx` |
| 28-30 | `__tests__/admin/faq-list.test.tsx` |
| 31-33, 35 | `__tests__/admin/faq-form.test.tsx` |
| 34 | `__tests__/admin/faq-nav.test.tsx` (next to the existing `orders-nav.test.tsx`) |
| 36 | `__tests__/schema/faq-schema.test.ts` (repo convention for migration checks), fixture `__tests__/fixtures/faqSeed.ts` |
| 37 | `__tests__/admin/manual-content.test.ts` |
| 38 | CI commands (`prisma validate`, `lint`, `typecheck`, `test:run`) |

## Resolved questions (Gate 1, approved by the human)
1. Markdown: `react-markdown` (not an in-house renderer).
2. Link schemes: `http`, `https`, `mailto`, `tg`, `tel`.
3. Reorder is strict: payload must contain every existing item; a stale list returns 400.
4. Public empty state: «Скоро здесь появятся ответы на частые вопросы.»
5. Any ADMIN or SUPERADMIN may manage FAQ (`isAdmin`), as for Team.
6. No hardcoded fallback on `/faq` if the DB read fails; the standard error boundary handles it.
