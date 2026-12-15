# Spec: e2e-p3c (admin editing of expeditions, seen through the public site)

**Goal:** The E2E suite drives what an admin does with expeditions (create, publish, edit content, programme days, spots, status, and the waiting-list requests that follow) through the admin UI, checks the result on the public site and in the database, and does so without changing the app or touching rows other projects rely on.

Builds on `dev/specs/e2e-p3/spec.md` (P3a, P3b: both "Implementation notes" read). It reuses the `admin-edit` project, the `p3` and `guestView` fixtures, `adminDb.ts`, `ConfirmDialog`, the tag and cleanup rules and the Vitest guards. The `admin` project stays a read-only pass.

## Findings from the code (these shape the design)

**Admin flows (`app/admin/expeditions/**`)**
- Server actions only (`_actions.ts`: `createExpedition`, `updateExpedition`, `publishExpedition`, `cancelExpedition`, `reactivateExpedition`, `deleteExpedition`, `copyExpedition`), so the UI is the only way to drive them; arrange through `pg`, act in the UI, assert in three places (admin UI, guest window, database), as in P3.
- **Create** (`/admin/expeditions/new`): «Создать черновик» is enabled with a **title and a start date only** (no guide, unlike walks). It creates a `DRAFT` with `spotsLeft = totalSpots = sum of ticket quantities`, no days, and **goes to `/admin/expeditions?tab=draft`, not to the edit page**. Dates are `<input type="date">`, stored as UTC midnight (`new Date('2099-12-20')`); `durationDays` is filled from the dates. The new form has no «Подпись к фото» for the cover and no ticket descriptions.
- **Edit** (`/admin/expeditions/[id]`, two tabs «Описание экспедиции» and «Программа (N)»): «Сохранить» returns to the list. «Опубликовать» (DRAFT only) is enabled only with nothing unsaved and every item of `getPublishErrors()` filled: description, both dates, duration, cover, at least one guide, «О поездке» title and text, difficulty, one «Будем искать» photo, one «Важно знать» item, one ticket type with name, price and quantity (a description on every type when there are two or more), one included and one excluded item, at least one day, and for every day title, description, photo and photo credit. An ACTIVE expedition enforces the same list on save («Не заполнены обязательные поля: …»). Statuses: «Отменить экспедицию» (ACTIVE) and «Удалить черновик» (DRAFT, soft delete to `DELETED`) confirm in a modal; «Вернуть в активные» shows for CANCELLED with a future start. Cancel notifies nobody (the modal says so).
- **Spots:** «Мест всего» is read-only (sum of the ticket quantities); «Мест осталось» is editable and checked live and again in the action (`spotsLeftError`: `0 ≤ left ≤ total`). Changing quantities does not move «Мест осталось».
- **Days:** one day per calendar day between the dates (`syncDaysToDates`), extra «День 0» can be added and is the only day with «Удалить день»; days are reordered by dragging a `draggable` card, which renumbers the cards (the content moves with the card). Shortening the end date drops the days beyond the range.
- **Multi-valued:** up to 3 guides (4th checkbox disabled, «Максимум 3 гида»), up to 3 «Будем искать» photos, up to 15 checklist items, up to 5 ticket types.
- `deleteExpedition` refuses an expedition with requests («Нельзя удалить экспедицию с заявками.»).
- **Expeditions are not sold.** No checkout, order or ticket refers to an expedition (only `/api/requests`, the requests export and the upload route do). Ticket types are price tiers shown on the page, so there is nothing to pay.

**Public side**
- `/expeditions` (`getActiveExpeditions`): only `ACTIVE` with `startsAt >= now`, all cards, no collapse. `/expeditions/<slug>` (`getExpeditionBySlug`): `notFound()` unless `ACTIVE` (no date check, as on walks).
- **Request form, real behaviour** (`app/(site)/expeditions/[slug]/page.tsx`): `useModal = hasTickets && spotsLeft > 0`.
  - Tickets and spots: a button «Оставить заявку» opens a **modal** (`ContactModal`); no inline form. A request made there is stored **`OPEN`**.
  - `spotsLeft = 0`: banner «Мест нет», the hero button «Записаться» is hidden, and the inline form «Запишитесь в лист ожидания» is shown (stored **`WAITLIST`**).
  - No ticket types (spots above 0): no banner, the hero button is shown, and the same waiting-list form is shown.
  - The heading «Хотите записаться в эту экспедицию?» (the "normal inline form") can **never render**: the inline form exists only when `!useModal`, and then `waitingList` is always true (Finding 2). No test asserts it.
- The status is decided by the browser: `ContactForm` sends `isWaitlist`, and `POST /api/requests` stores `WAITLIST` for it. A request needs an `ACTIVE` expedition (404 otherwise). The route sends two mails (admin, confirmation); the P1 `forms` project already submits the same form, and no test here asserts mail.
- Admin `/admin/requests` shows the expedition title under the type and in the detail panel; the status picker (`StatusPicker`) offers «Лист ожидания», «Открыта», «В работе», «Закрыта» for EXPEDITION requests and no «Лист ожидания» for the rest.
- Rate limit: 3 contact requests per 10 minutes per IP (`CONTACT_FORM_LIMIT`).

**Reuse and locators**
- The expedition form uses the walk form's sections, so labels are mostly unassociated (P3 Finding 1) and several labels repeat on one page: «Заголовок» (О поездке, each checklist item), «Текст», «Описание» (each day). Associated: «Название», «Подпись к фото» (cover, edit only), «Мест осталось».

## Decisions

### 1. What is covered, and why
The flows an admin repeats and visitors see: create, publish, edit of text, lists, tickets, guides, programme, spots, status, and the waiting list (public form to admin picker). Out: copy, upload success path, BirdID (see Out of scope).

### 2. Isolation
- **No new seed rows.** Every expedition P3c needs is inserted per test through `pg`, tagged `[E2E-P3] <label> <tag>` (`p3.name`), and deleted by the `p3` fixture in teardown. `E2E_EXPEDITION` is never read or written (the guard in `admin-edit-isolation.test.ts` already lists it; keep it listed). The shared `E2E Guide` is read-only: a form may tick it, `pg` links it. **`P3_GUIDE` is not used**: the team spec counts its active events.
- **Extra guides** (SC4) are inserted per test as tagged team members, so they vanish with the tag.
- **Dates.** Created and inserted expeditions start `2099-12-20` and end `2099-12-22` (3 days), **before** `E2E_STARTS_AT` (`2099-12-31T07:00Z`), so in the admin list (`tab=all`, newest first) the seeded `[E2E] Expedition` keeps its place for the `admin` project. `/expeditions` lists everything, so no card position matters.
- **`cleanupTag(db, tag)` must also delete expeditions** (children first): `Request` rows of tagged expeditions (by `expeditionId`), then `ExpeditionDay`, `ExpeditionTicketType`, the `Expedition` rows (`title LIKE %tag%`; the implicit guide join table cascades, verify in the red phase), and only then the existing walk, FAQ, team member (tagged guides) and request-by-name deletes. The empty-tag guard stays.
- **Seed reset** (`e2e/seed.ts`) additionally deletes, before the team members, the requests, days, ticket types and expeditions whose title starts with `P3_MARKER`. Idempotent (CI runs the seed twice).
- **Parallel files.** Every test owns only rows it creates, so no per-file restore is needed.

### 3. Helpers (`e2e/support/adminDb.ts`, over `TestDb.query`)
- `insertExpedition(db, { title, status, complete, startsAt?, endsAt?, spots?: { total, left }, withTickets?, guideNames?, omit? })`: mirrors `insertWalk`. `complete: true` fills everything publishing needs (3 days with title, description, `/images/parks/gbs.jpg` and credit, a gallery item, a checklist item, about title and text, difficulty 4, included and excluded items, one ticket type «Стандартный» 90000 ₽ x 8 with a description, guide `E2E Guide`, `durationDays` 3); `complete: false` fills only what «Создать черновик» needs. `omit` leaves named publish-required fields empty (SC2 uses `excludedItems`). Returns `{ id, slug }`. Slug `e2e-p3-<8 chars of the id>`.
- Read helpers: `expeditionById`, `expeditionByTitle` (status, slug, spots, `durationDays`, `createdBy`, `publishedAt`, `publishedBy`), `expeditionChildren` (days with numbers and titles, ticket types, guide names).
- `insertTeamMember(db, name)`, `requestByEmail(db, email)`, and `insertRequest` gains optional `expeditionId` and `status`.
- Pure parts are unit-tested (SC11). Reads come from the database, never from computed values (slugs, as in P3).

### 4. Public and admin page objects
- **`AdminEventForm` base class** extracted from `AdminWalkForm` (`field(label)`, badge, save, publish, delete, reactivate, tickets, cover URL, message); `AdminWalkForm` keeps its public API and now extends it, so the P3 specs are the regression test for the refactor. `AdminExpeditionForm` adds the two tabs, «← Экспедиции», «Отменить экспедицию», `section(title)` (scopes repeated labels to the section whose `h2` reads that title), `day(n)`, `difficulty(n)`, the included, excluded, gallery and checklist rows by their placeholders, and `spotsLeft` (`getByLabel`).
- `PublicExpedition` (list card by `a[href]`, detail sections by heading, the waiting-list and modal forms, `ContactFormPage` reused).
- **No `data-testid`.** Locators: placeholders (`Например: Экспедиция в горный Дагестан`, `Например: Что взять с собой`, `Например: Трансфер по маршруту`, `Например: Авиаперелёт`, `Вид птицы и автор фото`, `https://...`, ticket row placeholders as in P3), section headings, the guide checkboxes by name, tabs and tab panels by role on the public programme. If a drag target proves unlocatable in the red phase, the fallback is one `data-testid` on the day card, listed here before it is added (none planned).

### 5. Project, fixtures, CI and time
- Reuse **`admin-edit`** (ADMIN_STATE, `fullyParallel: false`, timeout 60 s, local only). The CI `--project` list and `ci-workflows.test.ts` do not change. No new env or secrets.
- **Fixture change** (`e2e/fixtures/index.ts`): `guestView` also applies the `cookieConsent` init script and carries `extraHTTPHeaders`, so `isolateIp` reaches the visitor window. Without it the cookie banner can cover the form and the visitor shares one IP.
- **Waiting-list requests are created through the real public form, not `pg`**, in `expedition-waitlist.spec.ts` with `test.use({ isolateIp: true })`: the point of the test is that the page state decides `WAITLIST` versus `OPEN` (the browser sends the flag), which `pg` cannot show. The cost is the 3-per-10-minutes limit per IP: each test submits one request from its own IP (`uniqueIp`), so retries and parallel files never meet. The status-picker test (SC9) arranges its requests through `pg`, because nothing there depends on the form.
- **Time:** E2E job about 4.75 minutes now. About 21 new tests, 8 of them long form fills (3 to 6 s). Estimate +2 to 3 minutes (7 to 8 in total), far below `timeout-minutes: 25`.

## What to build
- `e2e/support/adminDb.ts` additions (Decision 3); `cleanupTag` extended; seed reset extended.
- `e2e/fixtures/index.ts`: `guestView` (consent, headers).
- `e2e/pages/AdminEventForm.ts` (new base), `AdminWalkForm.ts` (extends it), `AdminExpeditionForm.ts`, `PublicExpedition.ts`.
- Specs in `e2e/tests/admin-edit/`: `expedition-create`, `expedition-publish`, `expedition-edit`, `expedition-days`, `expedition-spots`, `expedition-waitlist`, `expedition-requests`, `expedition-status` (`.spec.ts`).
- Vitest updates, docs §12 (EN and RU, identical).

## Success criteria
`E` = Playwright spec under `e2e/tests/admin-edit/`; `V` = Vitest file under `__tests__/`. "Public" means the guest window. Money text is compared with whitespace normalised (`toLocaleString('ru-RU')` uses non-breaking spaces).

**Create, publish, edit**
- [ ] **SC1** (`E expedition-create.spec.ts`): on `/admin/expeditions/new`, «Создать черновик» is disabled until the title and the start date are set (no guide needed); an end date not after the start shows «Дата окончания не может быть раньше даты начала» and creates nothing (no row with the title). A valid expedition (tagged title, start `2099-12-20`, end `2099-12-22`, cover `/images/parks/gbs.jpg` typed into «или вставьте ссылку», guide `E2E Guide`, one ticket type «Стандартный» 90000 ₽ x 8) lands on `/admin/expeditions?tab=draft` with the title listed. In the database: `status DRAFT`, `totalSpots 8`, `spotsLeft 8`, `durationDays 3`, `createdBy` = the admin's email, one ticket type with `priceKopecks 9000000`, one guide, no days. Public: `/expeditions/<slug>` is 404 and `/expeditions` has no card for it. With `**/api/admin/upload*` stubbed, picking a PNG sends a multipart `POST` to `?folder=expeditions` and the preview shows the stubbed URL.
- [ ] **SC2** (`E expedition-publish.spec.ts`; complete draft inserted with `omit: ['excludedItems']`): «Опубликовать» is disabled; adding one «Не входит в стоимость» item leaves it disabled (unsaved); after «Сохранить» (back on the list) and reopening it is enabled. Clicking it shows «Экспедиция успешно опубликована» and the badge «Активна»; the database has `status ACTIVE`, `publishedAt` set, `publishedBy` = the admin's id. Public: `/expeditions` has the card; `/expeditions/<slug>` answers 200 with the `h1` = title, the description, the about title and text, the gallery caption, a programme tab «1 день» with the day's title, the guide name «E2E Guide», the checklist title, the ticket description and price «90 000 ₽», the included and the excluded items, the spots «8/8» with «мест осталось», the difficulty 4, and the button «Оставить заявку». The duration is asserted by its number (`3`), not its word (Finding 5).
- [ ] **SC3** (`E expedition-edit.spec.ts`; complete ACTIVE expedition inserted): changing the title, «Короткое описание», the about text, one included and one excluded item and the ticket price, adding one checklist item, then «Сохранить», shows the new values on the public page (same slug, still 200) and none of the old ones. Adding a second ticket type with no description and saving shows «Не заполнены обязательные поля: Описание для каждого типа билета» and changes nothing in the database; with a description and a blank price it saves and the page shows the second card with «По запросу». Clearing «Короткое описание» shows «Не заполнены обязательные поля: Описание» and changes nothing. «← Экспедиции» with unsaved changes opens «Несохранённые изменения»; «Уйти без сохранения» leaves and the database is unchanged.
- [ ] **SC4** (`E expedition-edit.spec.ts`; ACTIVE expedition inserted, three tagged extra guides inserted): the guide list shows the four members; after three are ticked the fourth checkbox is disabled with «Максимум 3 гида»; after saving, the public page lists exactly the three names and `expeditionChildren` has three guides; unticking one and saving removes that name from the page. «+ Добавить фото» disappears at three «Будем искать» photos.

**Programme**
- [ ] **SC5** (`E expedition-days.spec.ts`; complete ACTIVE expedition inserted): the «Программа (3)» tab shows «День 1» to «День 3». Editing day 2's title and saving shows the new title in the public tab «2 день» and not the old one. «+ Добавить день 0» adds «День 0»; saving it empty on an ACTIVE expedition shows «Не заполнены обязательные поля» naming «Название каждого дня программы» and stores nothing; filled (title, description, photo URL, credit) it saves, the public page has a «0 день» tab, and «Удалить день» removes it (database and page). Dragging day 3 onto day 1 renumbers the cards: after saving, public tab «1 день» shows the former day 3's title and the database `dayNumber` values are 1, 2, 3. Setting the end date to `2099-12-21` and saving leaves two days (two tabs, two rows).

**Spots and the waiting list**
- [ ] **SC6** (`E expedition-spots.spec.ts`; complete ACTIVE expedition, 8 spots): «Мест всего» shows 8 and becomes 12 when a ticket quantity is raised by 4, while «Мест осталось» keeps its value. «Мест осталось» = 99 shows the live alert «Не может быть больше, чем мест всего (8)» with `aria-invalid="true"`; «Сохранить» shows «Мест осталось: не может быть больше, чем мест всего (8)» and the database `spotsLeft` is unchanged; -1 shows «Не может быть меньше 0». With 3 saved, the public hero shows «3/8» and «мест осталось» and the button «Оставить заявку». With 0 saved, the public page shows the banner «Мест нет» and the heading «Запишитесь в лист ожидания», and no «Оставить заявку»; setting 3 again brings the button back.
- [ ] **SC7** (`E expedition-waitlist.spec.ts`; three ACTIVE expeditions inserted through `pg`): *tickets and spots*: «Оставить заявку» is shown, there is no banner «Мест нет», no inline heading «Запишитесь в лист ожидания», and the hero «Записаться» is shown; clicking «Оставить заявку» opens a dialog titled «Оставить заявку» with the form. *Spots 0*: banner «Мест нет», heading «Запишитесь в лист ожидания», no «Оставить заявку», no hero «Записаться». *No ticket types, 8 spots*: heading «Запишитесь в лист ожидания», no banner «Мест нет», no «Оставить заявку».
- [ ] **SC8** (`E expedition-waitlist.spec.ts`; `isolateIp`): a visitor fills the inline form of a sold-out expedition (name `p3.name('Waitlist')`, a `@example.test` email, a message, consent), `POST /api/requests` answers 201, and the page shows «Вы записаны в лист ожидания. Если появятся свободные места — мы с вами свяжемся.». The database has one request with `type EXPEDITION`, `status WAITLIST`, `expeditionId` = the expedition. In `/admin/requests?q=<email>` the row shows the expedition title and the badge «Лист ожидания». A visitor who submits the modal on an expedition with spots gets 201 and the database has `status OPEN`, with the badge «Открыта» in admin. A form submitted with an empty name or an invalid email sends no request and shows an `alert`.
- [ ] **SC9** (`E expedition-requests.spec.ts`; EXPEDITION request with `status WAITLIST` inserted through `pg`): the status picker offers «Лист ожидания», «Открыта», «В работе», «Закрыта» (the QUESTION picker in P3 SC9 has no «Лист ожидания»). Choosing «В работе» changes the badge, the database `status` becomes `IN_PROGRESS` (polled), and after a reload the row still shows it; choosing «Лист ожидания» again stores `WAITLIST`.

**Status**
- [ ] **SC10** (`E expedition-status.spec.ts`; expeditions inserted through `pg`): cancelling an ACTIVE expedition through «Отменить экспедицию» and the modal «Отменить экспедицию?» sets `CANCELLED`; the public page is 404 and `/expeditions` has no card; the admin «Все» tab with `status=CANCELLED` lists it, and its edit page shows «Отменена», the read-only banner and no «Сохранить». «Вернуть в активные» sets `ACTIVE` and card and page are back. A CANCELLED expedition whose start is in the past has no «Вернуть в активные». «Удалить черновик» and the modal «Удалить черновик?» set `DELETED` (the row is kept), the expedition is on no admin tab, its admin page and its public page answer 404. A DRAFT that has a request (inserted through `pg`) cannot be deleted: «Нельзя удалить экспедицию с заявками.» is shown and the status stays `DRAFT`. **Visibility matrix** (status set through `pg`): `/expeditions/<slug>` is 404 for `DRAFT`, `CANCELLED`, `PAST` and `DELETED`; a card is on `/expeditions` only for ACTIVE with a future start (an ACTIVE one with a past start has no card; its page is not asserted, see Finding 7).

**Guards and infrastructure**
- [ ] **SC11** (`V __tests__/e2e/adminDb.test.ts`, `seed.test.ts`, `admin-edit-isolation.test.ts`): `cleanupTag` issues the expedition deletes in this order: requests of tagged expeditions, days, ticket types, expeditions, and only then walks, FAQ, team members and requests by name; it still throws on an empty tag and its `LIKE` parameter cannot match the seeded `[E2E] Expedition`. `insertExpedition` builds a slug with the `e2e-p3-` prefix, links the guide named `E2E Guide` and never `P3_GUIDE`, makes as many days as the inclusive date range, fills every publish-required field when `complete` and leaves the `omit` fields empty. The seed reset deletes marked requests, days, ticket types and expeditions before the team members, makes the same calls on a second run and still fails on a non-local `DATABASE_URL` before any call. An `admin-edit` spec importing `E2E_EXPEDITION` fails the guard (it is already listed).
- [ ] **SC12** (`V __tests__/ci-workflows.test.ts`; docs; gate): the E2E job's command is unchanged (the nine `--project` flags of P3) and `admin-edit` has no `staging` target. `docs/developer-guide.en.md` and `.ru.md` (identical) §12 gain the expedition specs, the extended cleanup, `guestView` with consent and IP isolation, and the new CI time. `pnpm test:run`, `pnpm lint`, `pnpm typecheck` pass, and every P3a and P3b `admin-edit` spec still passes after the `AdminEventForm` extraction. On a PR into `staging` the job passes with `retries: 1` in under 25 minutes, and the seed run twice leaves no `[E2E-P3]` expedition, day, ticket type or request behind.

## Edge cases
- Dates are date-only: values are typed as `2099-12-20`; the edit page round-trips through `toISOString().slice(0, 10)`, so stored UTC midnight and shown date agree.
- Saving a DRAFT with dates generates empty days (title and description blank); that is not an error on a DRAFT and is not asserted.
- Publish is disabled while anything is unsaved (`!isDirty`): the test saves first.
- A repeated label («Заголовок», «Текст», «Описание») is always reached through its section or day card, never by position on the whole page.
- Day numbers: reordering renumbers all cards from 1 (or 0 when day 0 exists).
- The database, not the screen, proves a refusal.
- Request names carry the tag, so `cleanupTag` removes them even if the expedition delete is skipped by a failure.
- Optimistic UI (request status) is asserted against the database with `expect.poll`, never with a fixed sleep.

## Error cases
- A failed `pg` helper (a missing seeded row such as `E2E Guide`) fails with the row's name, not a bare locator timeout.
- A refused save (spots, missing fields, delete with requests) leaves the database unchanged, asserted by reading it.
- A failing test still cleans up: the `p3` fixture deletes in teardown, children first, so a failed run leaves no expedition behind for the next attempt or for the `pages` and `forms` projects.
- Running `admin-edit` against a non-local `BASE_URL` or `DATABASE_URL` fails before any write (unchanged).

## Out of scope
- Paying for an expedition: not possible today (expeditions are not sold, see Findings from the code). If sales are added, a separate spec.
- `CopyExpeditionButton` (the copy moves the start to today + 7, so it depends on the clock), BirdID, mobile admin, visual checks, the S3 success path and public-read ACL, the requests export, reading `admin:audit` logs, mail assertions, staging runs.
- Real image upload (the stubbed boundary check in SC1 is the only upload test).
- Fixing app bugs: see Findings. No test asserts buggy behaviour.
- Tracked and unchanged: checkout 500 for an unknown `walkId`; no walk status or date check in checkout; stub purchase logs "checkout widget failed"; `/oferta` placeholders; phone menu a11y; cookie choice unused; `/media` subtitle; `/birdid` h1 without its row; walk-form label associations; no server-side validation in `createWalkFull` and `updateWalkFull`; refused user actions end in an error boundary.

## Findings (not in scope)
None of this was run; items marked "verify" are the red phase's first job.
1. **The hero button «Записаться» links to `#payment`, which does not exist on the expedition page** (only the walk page has `id="payment"`; here the sections are `#pricing` and `#contact`). The button does nothing. Not asserted.
2. **The «Хотите записаться в эту экспедицию?» branch of `ExpeditionContactForm` is dead code**: the form renders only when `!useModal`, and then `waitingList` is always true. The real "normal" path is the modal behind «Оставить заявку», which the brief assumed to be an inline form. Delete the branch or give it a reachable case.
3. **`isWaitlist` comes from the browser and the server never checks the spots**: a direct `POST /api/requests` with `isWaitlist: true` for an expedition with free places stores `WAITLIST`, and without it for a sold-out one stores `OPEN`. Low impact (admin triage), for the owner.
4. **No server-side validation in `createExpedition` / `updateExpedition` / `publishExpedition`**: title length, end after start, difficulty range, non-negative prices and the required-field list are checked only in the browser, so a direct action call can publish an empty draft. `deleteExpedition` does not check the status either (only the UI hides the button for non-drafts). Same class as the tracked walk finding; for a security review.
5. **Grammar on the public page:** «3 дней» (plural form never chosen) and the tab «1 день» for every number («2 день», «0 день»). Tests assert the numbers, not the words.
6. **Shortening the dates silently drops programme days and their content** (no confirm), and an empty «Мест осталось» is stored as 0, which flips the page to the waiting list. UX questions for the owner; SC5 asserts only the day count after shortening.
7. **An ACTIVE expedition whose start has passed** is not listed but its page answers 200 and still takes requests (no date check), the same as the tracked walk checkout issue. SC10 does not assert that page.
8. **The delete modal says «без возможности восстановления»** but the delete is soft (`DELETED`, row kept).
9. **Cancel notifies nobody**, by design (the modal says so); a process gap, as for walks.
10. **Expedition form labels are unassociated** like the walk form's, and several repeat on one page; a11y agent (P3 Finding 1).

## Technical notes
**Files likely affected:** `e2e/support/adminDb.ts`, `e2e/seed.ts`, `e2e/fixtures/index.ts`, `e2e/pages/{AdminEventForm,AdminWalkForm,AdminExpeditionForm,PublicExpedition}.ts`, `e2e/tests/admin-edit/expedition-*.spec.ts` (8 files), `__tests__/e2e/{adminDb,seed,admin-edit-isolation}.test.ts`, `docs/developer-guide.{en,ru}.md`. Nothing under `app/`, `components/` or `lib/`. `playwright.config.ts`, `ci.yml` and `ci-workflows.test.ts` unchanged.
**Constraints:** no app change; `E2E_EXPEDITION`, `E2E Guide` and `P3_GUIDE` are never mutated; writes only against a local database; no fixed sleeps; drag uses `dragTo` first, and if the HTML5 drag proves unreliable in the red phase, dispatch `dragstart`/`dragover`/`drop` with a `DataTransfer` (as P3 SC6); the implicit guide join table name and its cascade are verified in the red phase.
**Dependencies:** `@playwright/test`, `pg` (already used); no new packages.

## Decisions (owner, 2026-12-15)
1. `CopyExpeditionButton` stays out of scope (it depends on the clock).
2. `AdminEventForm` is extracted from `AdminWalkForm`; the P3 specs are the regression check.
3. `guestView` gets the cookie-consent init script and the `isolateIp` header; the P3 specs that use it are rerun.
4. **Finding 1 (hero «Записаться» → missing `#payment`) is fixed in the app in this PR**, test first; Finding 2 (dead «Хотите записаться…» branch) stays a finding.
5. Programme days dropped when the dates shrink: the app is left as is; SC5 asserts only the day count.

## Implementation notes (2026-12-15)
- **App fix (approved): a draft expedition could never be published.** `WalkSectionDateTime` (date-only mode) recomputes the duration on mount and calls `onDurationDays`; the expedition form's handler always called `markDirty()`, so every opened expedition was «unsaved» and Publish (`!isDirty`) stayed disabled. The handler now ignores an unchanged value. Unit test: `__tests__/admin/expedition-form-dirty.test.tsx` (committed red first); E2E: SC2.
- **App fix (Decision 4): hero «Записаться»** now points to `#pricing` (where «Оставить заявку» is) or `#contact` (the waiting-list form) instead of the missing `#payment`. SC7 asserts the link's target exists on the page.
- Finding 6 stands as written: `syncDaysToDates` keeps one day per calendar day (plus day 0) and drops the rest with their content.
- The public price card shows a ticket type by its **description**, not its name; the public programme shows **one day at a time** (tabs).
- Playwright's `dragTo` does not fire the day cards' HTML5 drag events: `AdminExpeditionForm.dragDay` dispatches them (the spec's fallback).
- Admin form page objects wait for `networkidle` after `goto`: a field cleared before hydration was reset by React (one flaky run under full load).
- `insertExpedition` gives 8 spots whether or not it has ticket types.
