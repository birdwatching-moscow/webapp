# Spec: e2e-p3 (admin editing, seen through the public site)

**Goal:** The E2E suite drives the content and user work an admin does every day (walks and their statuses, FAQ, team, orders, requests, users and roles) through the admin UI, checks the result on the public site or in the database, and checks that what an ADMIN may not do is refused, all without changing the app and without touching rows other projects rely on.

Builds on `dev/specs/e2e-coverage/spec.md` (P0), `e2e-p1` and `e2e-p2`. It reuses the seed, the `setup` project, the fixtures (`db`, `adminView`, `cookieConsent`), the page-object style and the CI job. The existing `admin` project stays a read-only pass.

## Findings from the code (these shape the design)

**How admin mutations are built**
- **Walks and expeditions, users, team, requests, orders** are Next.js **server actions** (`app/admin/*/_actions.ts`), called from client forms or from `<form action>` (`ConfirmActionButton`, `RoleSelect`). There is no URL to call: the only way to drive them is the UI. **FAQ** is a REST API (`/api/admin/faq`, `/api/admin/faq/[id]`, `/api/admin/faq/reorder`; 401 guest, 403 non-admin). **Upload** is `POST /api/admin/upload` (401 non-admin, 400 no file or wrong type, S3 `PutObject` after that).
- Walk flow: «Создать черновик» (`/admin/walks/new`, enabled only with title, start and guide) creates a `DRAFT` and goes to `/admin/walks/<id>`. All other fields are filled there; «Сохранить» returns to the list. «Опубликовать» (DRAFT only) is enabled only when nothing is unsaved and all of these are filled: title, subtitle, description, start, end, location, guide, cover URL, cover credit, one ticket type with name, price and quantity, and the five «Информация в билете» fields. An ACTIVE walk enforces the same list on save. «Отменить прогулку» (ACTIVE) and «Удалить черновик» (DRAFT, a soft delete to `DELETED`) both confirm in a modal; «Вернуть в активные» shows for a CANCELLED walk whose start is in the future. Total quantity below sold tickets is refused (`capacityBelowSoldError`, live in the form and again in the action under a row lock). No action sends mail.
- **Public visibility** (`lib/walks.ts`, `app/(site)/walks/[slug]/page.tsx`): the list `/walks` shows only `ACTIVE` with `startsAt >= now`; the page `/walks/<slug>` is `notFound()` unless `status = ACTIVE`. `PAST` is not set by any admin action (only a status in the enum), so it can only be arranged in the database.
- **Cover image without S3:** the form has an «или вставьте ссылку» URL input (`type="url"`, no `<form>`, so no browser validation). `/images/parks/gbs.jpg` (what the seed uses) works: the walk and team forms need no upload. The upload itself is a client resize to a canvas, then `fetch('/api/admin/upload?folder=…')`; S3 is not configured in CI.
- Sessions are JWTs, but `validateAdminToken` re-reads the account on every request: `blockedAt`, `deletedAt` or a changed `sessionVersion` ends the session (also for a plain USER). `blockUser` bumps `sessionVersion`, so an old session stays dead after unblocking. A SUPERADMIN demoted to ADMIN keeps the session with the role refreshed to ADMIN on the next request.
- Permissions: `isAdmin` = ADMIN or SUPERADMIN; role change and delete user need SUPERADMIN (`requireSuperAdmin`) and are never offered for your own row; block and unblock need ADMIN, but an ADMIN cannot act on a SUPERADMIN. `changeUserRole` writes a `RoleChangeLog` row in the same transaction. `/admin/users/[id]` opens only for role USER.
- Orders admin has **no list**: `/admin/orders` is a search (full order id redirects to `/admin/orders/<id>`, `BW-XXXX` code lists matches, junk gets an error) plus the list of orders with an open payment issue. «Отметить решённым» (`resolvePaymentIssue`) needs a non-empty comment.
- Requests: the status picker (`StatusPicker`) offers «Открыта», «В работе», «Закрыта», plus «Лист ожидания» for EXPEDITION requests only.
- **Caching:** the root layout calls `auth()`, so public pages should render per request, but `/about` and `/faq` also set `revalidate = 3600`. Only the FAQ API calls `revalidatePath`; the team actions do not. Whether `/about` shows a new member at once is not known until the red phase (Finding 2).

**Labels in the walk form (locator impact)**
- `WalkSectionMain`, `WalkSectionDateTime`, ticket rows and the cover URL input have **no `for`/`id` association**: «Подзаголовок», «Описание», «Начало», «Окончание», «Локация» are bare `<label>`s. Only «Название» and «Подпись к фото» are associated. So `getByLabel` fails for most fields (Finding 1).

## Decisions

### 1. What is covered, and why
Walks (the busiest flow, with the status machine and public visibility), FAQ (create, edit, hide, reorder, delete), team, orders (search and resolving a payment issue), requests, users (block, session, roles) and permissions. **Expeditions are deferred (P3c):** they use the same shared form sections and the same status actions as walks, so P3 covers the pattern; what is different (spots, days, waiting-list requests) is a second round with its own seed. BirdID, alert recipients, exports and downloads, mobile admin: out (see Out of scope).

### 2. Isolation: P3 writes only rows it owns
- **Marker.** Everything P3 creates or seeds is named with the prefix `[E2E-P3]` (walk title, FAQ question, team member name, request name) or uses an email under `@example.test` (already swept by the seed). Names carry a per-attempt tag `w<workerIndex>r<retry>n<counter>` (about 8 characters; the team name column is 50), Latin only (so a slug is predictable and never empty).
- **No shared row is mutated.** `BUY_WALK`, `SOLD_OUT_WALK`, `HOLD_WALK`, `E2E_EXPEDITION`, `E2E_USER`, `E2E_USER2`, `E2E_ADMIN` and the seeded guide are read-only for P3 (the guide may be chosen in a walk form, and `E2E_ADMIN` is the actor). A Vitest guard (SC13) fails if an `admin-edit` spec imports the mutable seed rows of other projects.
- **P3-owned seed rows** (new, fixed ids, `e2e/fixtures/seedData.ts`, each used by exactly one spec file):
  | Row | Used by | Why |
  |---|---|---|
  | `E2E_SUPERADMIN` (SUPERADMIN, fourth state `SUPERADMIN_STATE`) | `users-roles` | role change, delete controls |
  | `P3_STALE_SUPERADMIN` (SUPERADMIN, session minted in the test, no state file) | `refusals` | demoted mid-session |
  | `P3_USER_BLOCK`, `P3_USER_ROLE` (USER) | `users-block`, `users-roles` | block target, role-change target |
  | `P3_BUYER` (USER) | `orders`, `walk-edit` | owns the P3 orders below |
  | `P3_GUIDE` (team member `[E2E-P3] Guide`) | `team`, `walk-edit` | guide of the P3 sold walk (delete guard) |
  | `P3_SOLD_WALK` (ACTIVE, capacity 5, one ticket type, one paid order with one ticket) | `walk-edit`, `team` | "capacity below sold", guide guard |
  | `P3_ISSUE_ORDER` (PAID order on `P3_SOLD_WALK`, `paymentIssue` = `Oversold: walk <id> has 6 paid tickets for capacity 5`, no ticket) | `orders` | resolve flow |
- **Order on the public list.** The public walk list shows the first cards and an expand button, ordered by start. All P3 walks start **after** the seeded ones (`2099-12-31T18:00Z` for the seeded P3 walk; created walks use `2099-12-31T23:00` Moscow), so `[E2E] Buy walk` keeps its place for the `pages` test. The page object expands the list when it has to look for a P3 card.
- **Cleanup.** (a) The seed reset deletes everything P3 owns, children first: tickets, order items, orders, ticket types, `RoleChangeLog` rows (by target or actor), walks, FAQ, team members and requests with the marker, then the P3 users. It runs twice in CI, so it must be idempotent. (b) A per-test **auto fixture** `p3` (new, in `e2e/fixtures/index.ts`) deletes the rows whose name contains this attempt's tag, **in teardown, so it also runs after a failure**, and restores the shared P3 rows the file owns (block flag and `sessionVersion`, role, `paymentIssueResolved*`, walk capacity) **before** each test. Scoping by tag means one worker's cleanup never deletes another worker's rows when projects run in parallel locally.
- **Retries.** CI has `retries: 1` and one worker. A retried attempt has a new tag and starts from restored shared rows, so it never trips over what the failed attempt left. Tests inside one file run serially (`fullyParallel: false` on the project); different files run on different workers locally and own different rows.
- **Admin lists.** Created rows live for one test, so the `admin` project's `?q=E2E` list still shows the seeded rows on page 1 (a handful of extra rows, far below the page size). Noted as a risk, not worked around.

### 3. Arrange through the database, act through the UI
Server actions leave no API to arrange state, and filling a walk form from scratch costs seconds. So: **create** and **validation** flows are driven fully through the UI; flows that start from "an existing walk" (publish, edit, status) **insert the starting row through `pg`** (`e2e/support/adminDb.ts`, over a new `query` method on `TestDb`; local database only, same guard as `db.ts`), then act in the UI and assert in three places:
1. the **admin UI** (success banner, badge, list tab);
2. the **public site** (a **guest** window: new fixture `guestView`, the mirror of `adminView`: `browser.newContext({ baseURL, httpCredentials })` with no state, so the observer is a real visitor, not a logged-in admin);
3. the **database** (`pg`, read-only helpers: status, capacity, `publishedBy`, `RoleChangeLog`, `blockedAt`, `sessionVersion`, request status), polled with `expect.poll` where the UI is optimistic. Never a fixed sleep.

### 4. Server-side refusal is tested for what is reachable
A server action cannot be called without the UI, so "ADMIN cannot do a SUPERADMIN action" is checked two ways: (a) **UI absence** (no role select and no «Удалить» on any row, no block button on SUPERADMIN rows or on your own row, as ADMIN); (b) **the server refusing**: a SUPERADMIN opens `/admin/users`, the account is demoted to ADMIN in the database in the meantime (the session survives and drops to ADMIN, see `validateAdminToken`), the role change is confirmed in the stale page: `requireSuperAdmin` throws, the database is unchanged and there is no `RoleChangeLog` row. The REST routes get direct request checks (FAQ 401/403, upload 401/400).

### 5. SUPERADMIN
Seeded (`E2E_SUPERADMIN`, same bcrypt scheme and the shared test password as `E2E_ADMIN`, `passwordResetRequired: false`; no test logs in with it). `auth.setup.ts` gets a fourth account and `authStates.ts` a `SUPERADMIN_STATE`. The JWT is built by a shared helper `e2e/support/sessionCookie.ts` (`mintSessionCookie(user, sessionVersion)`), extracted from `auth.setup.ts` so the setup and the in-test sessions (blocked user, stale SUPERADMIN) use one code path. Only `users-roles` uses the state file.

### 6. Uploads
- **Real S3 is not tested** (not configured in CI; a network call to a missing endpoint would be slow and flaky). Everywhere a cover or photo is needed, the test types the URL `/images/parks/gbs.jpg` into «или вставьте ссылку».
- **The upload UI is tested at the browser boundary:** `page.route('**/api/admin/upload*')` answers `{ url: '/images/parks/gbs.jpg' }` (and in a second test `500 { error: 'upload failed' }`). The test picks a small generated PNG (`setInputFiles` with a buffer) and asserts that the app sent a multipart `POST` to `?folder=walks` with a `file` field of type `image/jpeg` (the client resize), that the preview shows the returned URL, and that the failure shows the message and keeps the URL empty. No app code changes; the stub is the browser-side substitute for S3.
- **The route's own checks** (401 for a USER, 400 `file required` for an admin without a file) need no S3 and are tested in `refusals`. The `PutObject` success path and the public-read ACL stay untested (Out of scope).

### 7. Project, CI and time
- New project `admin-edit`: `testMatch: /tests\/admin-edit\/.+\.spec\.ts$/` (does not match the `admin` project's `tests/admin/`), `Desktop Chrome`, `storageState: ADMIN_STATE`, `cookieConsent: 'accepted'` (public pages are visited), `fullyParallel: false`, timeout 60 s (forms are slow), `dependencies: ['setup']`, placed after `admin` in the config so that with one worker it runs last. **Local target only**, never staging (it writes). `isolateIp` is not needed (no rate-limited endpoint is hit).
- New CI command, exactly: `pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms --project=pages --project=mobile --project=admin-edit`. `__tests__/ci-workflows.test.ts` asserts that string. `playwright.yml` is unchanged.
- **Time:** about 4.5 minutes today. About 30 new tests, a third of them long form fills (3 to 6 s each), the rest quick. Estimate +2.5 to 3.5 minutes, so 7 to 8 minutes, far below `timeout-minutes: 25`. No new env or secrets.

### 8. Locators
Roles, labels and visible text first. Walk-form fields without a label are reached through their field container (the `<div>` that holds the label text, then `input`/`textarea`), placeholders (ticket rows: «Название типа», «Не указана», «0», «Описание (необязательно)»; cover: «https://...»), and the drop zone's name «Загрузить фото». **No `data-testid` is added and no file under `app/`, `components/` or `lib/` changes.** Existing ids reused: `faq-question`. If a container locator proves unworkable in the red phase, the fallback is a `data-testid` on that single input, listed here before it is added (none planned). Modals by their title (`getByRole('dialog', { name })`; verify the role in the red phase).

### 9. Mail and logging
None of the covered actions sends mail (publish, cancel, block, role, resolve, team, FAQ): the cancel modal itself says participants are not notified. The alert recipients and the test alert email stay out. `admin:audit` log lines go to the server's stdout in CI; **no test asserts log lines**. The persisted audit, `RoleChangeLog`, is asserted.

## What to build
- `e2e/support/adminDb.ts` (pg-backed helpers over `TestDb.query`): `insertWalk`, `walkByTitle`, `setWalkStatus`, `insertRequest`, `requestStatus`, `userState`, `resetUser`, `roleChanges`, `issueState`, `resetIssue`, `faqRows`, `teamMemberByName`, `cleanupTag(db, tag)`, `p3Tag(testInfo)`, `p3Name(tag, label)`. Pure parts (tag and name format, the SQL's parameters) are unit-tested.
- `e2e/support/sessionCookie.ts`; `auth.setup.ts` and `authStates.ts` extended; `guestView` and the `p3` auto fixture in `e2e/fixtures/index.ts`.
- Page objects (`e2e/pages/`): `AdminWalkForm`, `AdminWalksList`, `AdminFaq`, `AdminTeam`, `AdminUsers`, `AdminOrders`, `AdminRequests`, `ConfirmDialog`, `PublicWalks` (list card with expand, detail page).
- Seed: P3 rows as in Decision 2 and the reset additions; `playwright.config.ts` project `admin-edit`; `ci.yml`; docs §12.
- Specs in `e2e/tests/admin-edit/`: `walk-create`, `walk-publish`, `walk-edit`, `walk-status`, `faq`, `team`, `orders`, `requests`, `users-block`, `users-roles`, `refusals` (`.spec.ts`).

## Success criteria
`E` = Playwright spec under `e2e/tests/admin-edit/`; `V` = Vitest file under `__tests__/`. "Public" means the guest window.

**Walks**
- [ ] **SC1** (`E walk-create.spec.ts`): on `/admin/walks/new` «Создать черновик» is disabled until the title, the start and a guide are set; an end earlier than the start shows «Дата окончания не может быть раньше даты начала» and creates nothing. A valid walk (tagged title, start `2099-12-31T23:00`, guide `E2E Guide`, one ticket type «Взрослый» 1500 ₽ x 10) lands on `/admin/walks/<uuid>` with the badge «Черновик». In the database: `status DRAFT`, `capacity 10`, `priceKopecks 150000`, `createdBy` = the admin's email, one ticket type. Public: `/walks/<slug>` is 404 and `/walks` has no card for it; the admin tab «Черновики» lists it. **Cover:** with the upload route stubbed, picking a PNG sends a multipart `POST /api/admin/upload?folder=walks` whose `file` is `image/jpeg`, and the preview shows the stubbed URL; with a stubbed 500 `{ error: 'upload failed' }` the message shows and the URL stays empty.
- [ ] **SC2** (`E walk-publish.spec.ts`; draft inserted through `pg`): «Опубликовать» is disabled on a draft with missing fields; after all required fields are filled but not saved it is still disabled; after «Сохранить» and reopening it is enabled. Clicking it shows «Прогулка успешно опубликована» and the badge «Активна»; in the database `status ACTIVE`, `publishedAt` set, `publishedBy` = the admin's id. Public: `/walks` has the card, `/walks/<slug>` answers 200 with the `h1` = title, the subtitle, the description, the ticket type name and price, and a «Купить» button.
- [ ] **SC3** (`E walk-edit.spec.ts`; ACTIVE P3 walk inserted through `pg`, plus `P3_SOLD_WALK`): changing the title, description and a ticket price and adding a second ticket type, then «Сохранить», shows the new values on the public page (same slug, still 200) and none of the old ones. Clearing «Подзаголовок» and saving shows «Не заполнены обязательные поля: Подзаголовок» and changes nothing in the database. On `P3_SOLD_WALK` (capacity 5, 1 sold) setting the quantity to 0 shows «Продано билетов: 1» and «Мест всего (0) меньше, чем уже продано билетов (1)», saving is refused, and the database capacity is still 5. «← Прогулки» with unsaved changes opens «Несохранённые изменения»; «Уйти без сохранения» leaves and the database is unchanged.
- [ ] **SC4** (`E walk-status.spec.ts`; walks inserted through `pg`): cancelling an ACTIVE walk through «Отменить прогулку» and the modal sets `CANCELLED`; public `/walks/<slug>` is 404 and `/walks` has no card; the admin tab «Отменённые» lists it. «Вернуть в активные» sets `ACTIVE` and the card and page are back. A CANCELLED walk whose start is in the past has no «Вернуть в активные». «Удалить черновик» and «Удалить» sets `DELETED` (the row is kept), the walk is in no admin tab and the public page is 404. **Visibility matrix** (status set through `pg`): `/walks/<slug>` is 404 for `DRAFT`, `CANCELLED`, `PAST` and `DELETED`; a card is on `/walks` only for ACTIVE with a future start (an ACTIVE walk with a past start has no card).

**FAQ**
- [ ] **SC5** (`E faq.spec.ts`): saving an empty form shows an `alert` on both fields and `aria-invalid="true"` and sends no request. A tagged question and answer saved through the form appear in `/admin/faq` with «Опубликовано» and on `/faq` (the answer after opening the item). Editing the question changes `/faq`; unchecking «Опубликован» shows «Скрыт» in admin and removes it from `/faq`; «Удалить» and the modal «Удалить вопрос?» removes it from both and from the database.
- [ ] **SC6** (`E faq.spec.ts`; three items created through `POST /api/admin/faq`): dragging the third question onto the first reorders `faq-question` to 3, 1, 2, «Сохранение порядка…» goes away, a reload keeps the order, `/faq` shows the three in that order, and their `order` values are distinct and ascending. With `**/api/admin/faq/reorder` aborted, the same drag shows `alert` «Не удалось сохранить порядок» and the list returns to its old order.

**Team**
- [ ] **SC7** (`E team.spec.ts`): a name of spaces only is refused with «Укажите имя»; a valid form without a photo with «Загрузите фото». A member with a tagged name, photo URL `/images/parks/gbs.jpg`, education, achievements and a profile link appears in `/admin/team` and on `/about` (the browser's own `required` validation is not asserted). Editing the name shows the new name on `/about` and not the old; «Удалить участника» and «Удалить» removes it from both. On `P3_GUIDE` (guide of an ACTIVE walk) the delete is refused with a message starting «Участник назначен гидом на 1» and the member still exists in the database.

**Orders and requests**
- [ ] **SC8** (`E orders.spec.ts`): pasting the full id of the seeded `BUYER_ORDER` into the search opens `/admin/orders/<id>` with «Заказ», «Оплачен» status, «Билетов» 1 and the buyer's email, and no resolve form. Pasting its `BW-XXXX` code lists it; junk shows «Не похоже на номер заказа или код BW-XXXX…»; an unknown id shows «Заказ не найден». `P3_ISSUE_ORDER` is in the open-issues list and its page shows «Требует проверки» with the Russian oversold sentence naming `[E2E-P3] Sold walk`. «Отметить решённым» with an empty comment (and with spaces only) shows «Напишите, что сделано» and changes nothing; with a comment the page shows «Проблема решена» and the comment, `paymentIssueResolvedAt`, `paymentIssueResolvedById` (= the admin) and `paymentIssueResolution` are set, and the order is gone from the open-issues list.
- [ ] **SC9** (`E requests.spec.ts`; a `QUESTION` request inserted through `pg`): the status picker offers «Открыта», «В работе», «Закрыта» and **no** «Лист ожидания»; choosing «В работе» changes the badge, the database `status` becomes `IN_PROGRESS` (polled), and after a reload the row still shows «В работе». Choosing the current status sends no change.

**Users and permissions**
- [ ] **SC10** (`E users-block.spec.ts`; `P3_USER_BLOCK` with a session minted in a second window): searching `e2e-p3-block` lists only that user; as ADMIN there is no role select and no «Удалить» on it, but there is «Заблокировать». «Заблокировать» and the modal shows «Заблокирован», the tab «blocked» lists it, the database has `blockedAt` set and `sessionVersion` +1; **the user's already-open session stops working**: reloading `/profile` in their window ends on `/login?returnUrl=%2Fprofile`. «Разблокировать» clears `blockedAt`, and **the old session is still dead** (`/profile` still redirects). An ADMIN sees no block button on his own row or on a SUPERADMIN row (`?tab=SUPERADMIN`).
- [ ] **SC11** (`E users-roles.spec.ts`; `SUPERADMIN_STATE`): on `P3_USER_ROLE` the role select and «Удалить» are present, on the SUPERADMIN's own row there are no controls. Choosing ADMIN and «Изменить» shows the role ADMIN, and the database has `role ADMIN` and exactly one `RoleChangeLog` row (`fromRole USER`, `toRole ADMIN`, `changedByUserId` = the SUPERADMIN). «Назад» in the modal restores the select and writes nothing.
- [ ] **SC12** (`E refusals.spec.ts`): **stale SUPERADMIN:** with `/admin/users` open, the account is demoted to ADMIN in the database, then the role change on `P3_USER_ROLE` is confirmed: the database role of the target is unchanged and there is no `RoleChangeLog` row. **REST:** `GET` and `POST /api/admin/faq` answer 401 for a guest and 403 for a USER (`USER_STATE`) with `{ error }`, and 200 for the admin; `POST /api/admin/upload` answers 401 for a USER and 400 `file required` for the admin with no file (S3 is never reached); an invalid FAQ body answers 400 with `error` and `issues`.

**Guards and infrastructure**
- [ ] **SC13** (`V __tests__/e2e/adminDb.test.ts`, `seed.test.ts`, `seedData.test.ts` (updated), `admin-edit-isolation.test.ts`): the tag and name format (marker prefix, at most 50 characters, Latin only) and cleanup scoped to one tag; the seed creates the P3 rows with the fixed ids and the P3 order, deletes `RoleChangeLog` before users and every marked row before creating, makes the same calls on a second run, and still fails on a non-local `DATABASE_URL` before any DB call; an `admin-edit` spec importing `BUY_WALK`, `SOLD_OUT_WALK`, `HOLD_WALK`, `E2E_EXPEDITION`, `E2E_USER` or `E2E_USER2` fails the guard; `mintSessionCookie` names the cookie `__Secure-authjs.session-token` over https and `authjs.session-token` otherwise.
- [ ] **SC14** (`V __tests__/ci-workflows.test.ts`; docs; gate): the E2E job's command is exactly the nine `--project` flags in Decision 7, after the seed and build steps; `playwright.yml` still runs only `--project=smoke`; the `admin` project is unchanged and `admin-edit` has no `staging` target. `docs/developer-guide.en.md` and `.ru.md` (identical) §12 gain the project, the P3 marker and cleanup rules, the `guestView` and `p3` fixtures, the upload stub, and the new CI time. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass. On a PR into `staging` the job passes with `retries: 1` in under 25 minutes, and the seed run twice leaves no `[E2E-P3]` row behind.

## Edge cases
- A walk title with a Latin tag gives a predictable slug; the tests still read the slug from the database by title and never compute it.
- Public pages are compared in a guest window; the admin's own window would show the same data but is not a visitor.
- Draft publish is disabled while anything is unsaved (`canPublish` needs `!isDirty`): the test saves first.
- `datetime-local` values are Moscow time (`parseMoscowDatetimeLocal`); tests type `2099-12-31T23:00`.
- The walk list collapses after the first cards: the page object clicks the list's expand button before looking for a P3 card.
- Optimistic UIs (request status, FAQ order) are asserted against the database with `expect.poll`.
- A walk with a sold ticket cannot go below it; a draft can never have tickets, so deleting a walk with tickets is not reachable from the UI.

## Error cases
- A failed `pg` helper (a missing seeded P3 row) fails with the row's name, not a bare locator timeout.
- A server refusal (stale SUPERADMIN, guide on an active walk) leaves the database unchanged; this is asserted by reading it, never by the wording of an error page.
- A failing test still cleans up: the `p3` fixture deletes in teardown.
- Running `admin-edit` against a non-local `BASE_URL` or `DATABASE_URL` fails before any write.

## Out of scope
- Expeditions (P3c), BirdID admin, alert recipients and the test alert email (sends mail), exports and downloads, `CopyWalkButton`, user delete and the double-confirm, mobile admin, visual checks.
- The S3 `PutObject` success path and the public-read ACL; the walk participants tab (`WalkTicketsTab`) beyond what SC3 reads.
- Reading `admin:audit` log lines.
- Fixing app bugs: see Findings. No test asserts buggy behaviour.
- Staging runs of anything here.

## Findings (not in scope)
None of this was run; items marked "verify" are the red phase's first job.
1. **Walk form labels are not associated with their inputs** (Подзаголовок, Описание, Начало, Окончание, Локация, ticket rows, cover URL): screen readers announce unnamed fields, and `getByLabel` cannot be used. For the a11y agent.
2. **Verify: team changes may not show on `/about` at once.** The team actions call no `revalidatePath` and `/about` has `revalidate = 3600`; it works only if the root layout's `auth()` makes the route dynamic. If SC7 fails on this, the owner decides: fix the app, or `test.fixme` that single assertion with the reason. Same check for `/walks` (it has no `revalidate`).
3. **Refused user actions end in an error boundary.** `changeUserRole`, `blockUser`, `unblockUser`, `deleteUser` and the request actions `throw` (walks and orders return an `ActionResult`), so a refusal has no inline message. SC12 therefore asserts the database, not the screen.
4. **No server-side validation in `createWalkFull` / `updateWalkFull`**: title, end after start, non-negative prices and an existing guide are checked only in the browser. Not testable through the UI; noted for a security review.
5. **Grammar bug in the guide guard message:** «Участник назначен гидом на 1 активных событие» (the plural form is picked wrongly for 1). SC7 asserts only the prefix «Участник назначен гидом на 1».
6. **`PAST` is never set by an admin action**; the visibility matrix arranges it in the database. If a cron sets it, it is outside this spec.
7. **Admin cancel does not notify buyers**, by design (the modal says so); noted for the owner as a process gap.
8. Already known and unchanged: checkout 500 for an unknown `walkId`; no walk status or date check in checkout (so SC4 deliberately does not assert the public page of an ACTIVE walk with a past start); every stub purchase logs "checkout widget failed"; `/oferta` placeholders; phone menu a11y; cookie choice unused; `/media` subtitle; `/birdid` h1 without its row.

## Technical notes
**Files likely affected:** `playwright.config.ts`, `.github/workflows/ci.yml`, `e2e/seed.ts`, `e2e/fixtures/{seedData,index}.ts`, `e2e/support/{db,adminDb,sessionCookie,authStates}.ts`, `e2e/tests/auth.setup.ts`, `e2e/pages/{AdminWalkForm,AdminWalksList,AdminFaq,AdminTeam,AdminUsers,AdminOrders,AdminRequests,ConfirmDialog,PublicWalks}.ts`, `e2e/tests/admin-edit/*.spec.ts` (11 files), `__tests__/e2e/{adminDb,seed,seedData,admin-edit-isolation}.test.ts`, `__tests__/ci-workflows.test.ts`, `docs/developer-guide.{en,ru}.md`. Nothing under `app/`, `components/`, `lib/`.
**Constraints:** no app change; `admin` stays read-only; P3 never mutates a row another project reads; writes only against a local database; no real mail; no fixed sleeps; drag uses Playwright's `dragTo` (if the HTML5 drag proves unreliable in the red phase, dispatch `dragstart`/`dragover`/`drop` with a `DataTransfer` instead).
**Dependencies:** `@playwright/test`, `pg` and `next-auth/jwt` (already used), no new packages.

## Decisions (owner, 2026-12-15)
1. One spec, two PRs: **P3a** = SC1–SC7 (walks, FAQ, team) plus the infrastructure they need; **P3b** = SC8–SC12 (orders, requests, users, refusals). SC13–SC14 are delivered by whichever PR adds what they check.
2. Expeditions are deferred (P3c), decided after P3.
3. Walk-form `for`/`id` labels: a separate a11y change later; tests locate fields through their containers meanwhile.
4. `/about` served stale after a team change: **fixed in the app in P3a** (the team actions revalidate `/about`), and SC7 asserts the change shows at once.
5. The seeded SUPERADMIN gets the same test password hash as `E2E_ADMIN`.
6. An ACTIVE walk whose date has passed keeps its public page for now (the scheduled job moves it to PAST); part of the tracked checkout date issue.

## Implementation notes (P3a, 2026-12-15)
- **`/about` is not stale:** SC7 passed without an app change (the root layout's `auth()` renders it per request), so Decision 4's fix was not made: no failing test, no change.
- **Guide delete message (app fix, approved):** in a production build the refusal reached the admin as «Minified React error #441», because `deleteTeamMember` threw. It now returns an `ActionResult` (`types/actionResult.ts`) and `DeleteMemberButton` shows `error`. The unit tests in `__tests__/admin/team-actions.test.ts` were changed to the returned contract first.
- **Admin walk tabs** are «Активные», «Черновики», «Все» (no «Отменённые»): SC4 finds a cancelled walk on «Все» with `status=CANCELLED`.
- **Team photo:** the photo URL field is `type="url"` inside a `<form>`, so the browser rejects a relative path; the test uses `https://placeholder.example.com/…` (allowed in `next.config.ts` for test data).
- `P3_BUYER` is part of `E2E_USERS`, so the seed creates and deletes it with the other users.

## Implementation notes (P3b, 2026-12-15)
- **SC8 uses P3's own paid order** (`P3_SOLD_ORDER`) for the search checks, not the shared `BUYER_ORDER`: the isolation guard forbids admin-edit specs from importing it.
- **Restores are per file, not in the `p3` fixture.** Locally the spec files run in parallel; a fixture that restored every P3 row before each test unblocked `users-block`'s user halfway through its test. Each file now restores only the rows it owns in `beforeEach` (`restoreUser`, `restoreIssueOrder`, `restoreP3SoldWalk`); the fixture only tags and cleans up.
- **`refusals` has its own target user** (`P3_USER_REFUSAL`), so it never races `users-roles` for `P3_USER_ROLE`.
- **Walks inserted by tests use the seeded «E2E Guide»**, so `P3_GUIDE` guides only the sold walk and the team spec's «на 1» count is stable under parallel runs.
- `mintSessionCookie` (`e2e/support/sessionCookie.ts`) now builds every test session, including `auth.setup.ts`'s four saved states (`SUPERADMIN_STATE` is new).
