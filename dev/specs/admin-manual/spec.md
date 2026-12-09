# Spec: Admin manual («Инструкция»)

**Goal:** Give ADMIN and SUPERADMIN users a plain-Russian, in-panel manual at `/admin/help` that explains what each role can and cannot do in every admin area.

**Users:** non-technical staff with role ADMIN or SUPERADMIN. Page UI text is Russian; code, tests and this spec are English.

## What to build

1. **Route** `/admin/help` (Server Component, `app/admin/help/page.tsx`). Access is inherited from `app/admin/layout.tsx` (non-admins get 404); no extra guard code beyond reading the role.
2. **Typed content module** `lib/admin/manualContent.ts` (business logic lives in `lib/`). Exports plain typed data: `MANUAL_SECTIONS` (id, title, intro, can[], steps[], restrictions[]), `PERMISSION_MATRIX` (rows: label, `admin: boolean`, `superadmin: boolean`, `source` file path), `FAQ`. No JSX, no `any`. The page only renders it.
3. **Sidebar link**: add `{ label: 'Инструкция', href: ROUTES.admin.help }` to `SECONDARY` in `components/admin/AdminNav.tsx`, after «Пользователи». Add `help: '/admin/help'` to `ROUTES.admin` in `utils/routes.ts`.
4. **Page structure** (single h1 «Инструкция для администратора», then h2 per block, h3 for tasks):
   - Role card: «Ваша роль: ADMIN» or «Ваша роль: SUPERADMIN» plus one line on what it means.
   - Table of contents: anchor links to section ids.
   - «Кратко: кто что может»: permission matrix, `<table>` with `<caption>`, `<th scope="col">` (ADMIN, SUPERADMIN) and `<th scope="row">`. Cells show "✓ Можно" / "✗ Нельзя" (text, not colour only). No «Только SUPERADMIN» badge — the ✓/✗ cells are enough (human decision after review). When an ADMIN views the page, SUPERADMIN-only rows are marked «Недоступно для вашей роли».
   - One section per admin area: Прогулки, Экспедиции, BirdID, Заявки, Команда, Пользователи. Each has «Что можно», step-by-step for common tasks, and a «Нельзя / ограничения» callout.
   - «Вход в админку».
   - **Current position in contents** (added after review): while the reader scrolls, the TOC link of the section they are in is highlighted and carries `aria-current="location"`. Rule: the active section is the last one whose top has scrolled to within `ACTIVE_SECTION_OFFSET_PX` of the viewport top; before any has, the first section is active; when the page is scrolled to the bottom, the last section is active (short last sections can never reach the top). Implemented as one client component (`ManualToc`) + a hook (`hooks/useActiveSection.ts`) + a pure function (`utils/activeSection.ts`). Justification for client JS: the CSS-only alternative (`scroll-target-group` / `:target-current`) is not supported in Safari. Scroll listener is passive and throttled with `requestAnimationFrame`.
   - «Частые вопросы / Что делать, если…» using native `<details>/<summary>` (no client JS).
5. **Styles**: `app/admin/help/page.module.css` (or `ManualPage.module.css`), mobile-first, `min-width` breakpoints (desktop 1248px), no inline styles, existing tokens only (`--color-*`, `--space-*`, `--font-size-*`, `--size-text-max`). Visible `:focus-visible` outline on links and `<summary>`. Body text max width `--size-text-max`.
6. **Components** (one per file, in `components/admin/manual/`): `ManualRoleCard`, `ManualToc`, `ManualPermissionTable`, `ManualSection`, `ManualFaq`. All Server Components.

## Manual content (facts that must be stated accurately; source in brackets)

Roles [`lib/auth/permissions.ts`]: ADMIN = admin areas; SUPERADMIN = everything ADMIN can plus role changes and user deletion.

Same for both roles:
- **Прогулки** [`app/admin/walks/_actions.ts`, `WalkEditForm.tsx`, `page.tsx`]: tabs «Активные», «Черновики», «Все» (search, dates, statuses, guides, «Скачать Excel»). «+ Добавить прогулку» creates a draft. Statuses: Черновик, Активна, Завершена, Отменена. Edit tabs: «Описание прогулки», «Письма», «Информация в билете», «Проданные билеты» (not for drafts; «Скачать Excel» of participants). «Опубликовать»: drafts only, all fields filled AND saved (tooltip «Заполните и сохраните все поля для публикации»). «Копировать»: copies saved data only, new draft dated ~7 days from today. «Отменить прогулку»: active only, participants are NOT notified automatically. «Вернуть в активные»: only if cancelled and start time not passed. «Удалить черновик»: drafts only; blocked with sold tickets («Нельзя удалить прогулку с проданными билетами.»). Editing only in Черновик and Активна; other statuses read-only. Unsaved-changes warning on leave.
- **Информация в билете tab** [`_sections/WalkTicketInfoTab.tsx`, `_sections/WalkReminderDays.tsx`]: ticket-info fields feed the ticket page, the purchase email and the reminder email; «За сколько дней до прогулки» (1–5) sets when the reminder goes out (never later than 24h before the start; late purchases get none). See `dev/specs/remove-admin-events-messages/spec.md`.
- **Экспедиции** [`app/admin/expeditions/_actions.ts`, `ExpeditionEditForm.tsx`]: same lifecycle; gallery max 3 images; delete blocked if it has requests («Нельзя удалить экспедицию с заявками.»); cancellation notifies nobody (verified: confirm text in `ExpeditionEditForm.tsx:890` reads «Участники не будут уведомлены автоматически.»).
- **BirdID** [`app/admin/birdid/_actions.ts`]: one record; dates, schedule, seminars, price inclusions, ticket types, team, registration deadline, registration open/closed toggle; one «Сохранить».
- **Заявки** [`app/admin/requests/*`]: types Экспедиция, Сертификат, Вопрос, Частное мероприятие; statuses Новая (automatic), Лист ожидания (expedition requests only), Открыта, В работе, Закрыта; change status; «Удалить» (permanent, confirm); filters; «Скачать Excel».
- **Команда** [`app/admin/team/_actions.ts`]: add/edit (name, photo, «Образование», «Достижения», «Профиль», all required), reorder, delete; delete blocked while the member is a guide on ACTIVE walks/expeditions («Сначала снимите его с событий.»). Photo upload is admin-only [`app/api/admin/upload/route.ts`].
- **Пользователи, view** [`app/admin/users/page.tsx`, `[id]/page.tsx`]: tabs (all / USER / ADMIN / SUPERADMIN / blocked), search, «Скачать Excel» on «Все»; clicking a USER row opens purchase history.

Differences [`app/admin/users/_actions.ts`, `page.tsx` canBlock/canManage, `lib/auth/sessionGuard.ts`]:
- Change role: SUPERADMIN only; not own role; not the last SUPERADMIN. SUPERADMIN demoted to ADMIN stays signed in with fewer rights; any other role change signs the person out (USER promoted to ADMIN logs in via the admin password flow).
- Block/unblock: ADMIN may block/unblock USER and ADMIN, not SUPERADMIN. SUPERADMIN may block anyone except self and the last active SUPERADMIN. Blocking signs the person out everywhere; unblocking allows login again (old sessions stay ended).
- Delete user: SUPERADMIN only; double confirmation; irreversible; not self, not the last SUPERADMIN; deleted user is signed out.
- Nobody can block/delete themselves (buttons hidden on own row).

**Вход в админку** [`lib/auth/authorize.ts`, `app/(site)/(auth)/login/page.tsx`, `lib/constants.ts`]: email, then code from email, then password. First login: set a password (minimum 16 characters). «Забыли пароль?»: reset link valid 1 hour; reset signs out other sessions; if reset is required, login is refused until done. Stays signed in up to 2 weeks. Blocked accounts cannot log in.

**Language rules:** plain Russian; no "JWT", "session", "slug", "server action", "database", "токен", "API", "Prisma". Buttons and tabs are quoted exactly as in the UI using «».

## Success criteria
Each maps to a Vitest test (`__tests__/admin/manual-*.test.tsx|ts`).

- [ ] `AdminNav` renders a link «Инструкция» with `href="/admin/help"`, positioned after «Пользователи». `ROUTES.admin.help === '/admin/help'`.
- [ ] Page renders exactly one `h1`; heading levels never skip (no h3 before an h2 in a section).
- [ ] With role ADMIN the role card reads «Ваша роль: ADMIN»; with SUPERADMIN, «Ваша роль: SUPERADMIN».
- [ ] Permission matrix is a `<table>` with a `<caption>`, column `<th scope="col">` and row `<th scope="row">`; each cell contains text ("Можно"/"Нельзя"), not only an icon.
- [ ] Rows «Изменить роль», «Удалить пользователя», «Заблокировать SUPERADMIN» have `admin: false, superadmin: true` (the last: ADMIN false); rows for walks, expeditions, BirdID, requests, team, user list and block/unblock USER/ADMIN are true for both.
- [ ] For ADMIN, SUPERADMIN-only rows show «Недоступно для вашей роли»; for SUPERADMIN that marker is absent. No «Только SUPERADMIN» badge appears in the table for either role.
- [ ] Every `PRIMARY` and `SECONDARY` nav entry in `AdminNav` (except «Инструкция») has a `MANUAL_SECTIONS` entry whose title matches the label; each section `id` appears as an `href="#id"` in the table of contents and as an element `id` on the page.
- [ ] Each section has at least one "Нельзя / ограничения" item; the exact blocked-action messages listed above («Нельзя удалить прогулку с проданными билетами.», «Нельзя удалить экспедицию с заявками.», «Сначала снимите его с событий.») appear in the rendered text.
- [ ] FAQ contains entries «Не могу удалить прогулку», «Кнопка "Опубликовать" неактивна», «Участники не узнали об отмене», «Нужно дать человеку права админа» (answer says to ask a SUPERADMIN), rendered with `<details>/<summary>`.
- [ ] Rendered text (both roles) contains none of the forbidden words: JWT, session, сессия, slug, server action, database, база данных, токен, API, Prisma.
- [ ] Facts guard: constants quoted in the manual match code — password minimum length 16 and reset-link validity 1 hour are imported from `lib/constants.ts` (not hard-coded in the content module) or asserted equal to them.
- [ ] Drift guard: each `PERMISSION_MATRIX` row with `superadmin: true, admin: false` has a `source` path that exists on disk and whose file contains `isSuperAdmin`; test fails if a matrix source file is renamed/removed.
- [ ] CSS module contains no `max-width` media queries (only `min-width`), no inline `style=` in rendered HTML, and the table sits in a wrapper with `overflow-x: auto` (or stacks) so it does not overflow a 360px viewport.
- [ ] `pickActiveSection` returns: the first id when no section top has reached the offset; the last id whose top ≤ offset otherwise; the last id when scrolled to the bottom; `null` for an empty list.
- [ ] In the TOC exactly one link has `aria-current="location"`: the first on load, the matching one after a scroll, the last at the page bottom.
- [ ] `pnpm test:run`, `pnpm typecheck`, and `pnpm exec eslint` on changed files pass.

Manual (non-Vitest) checks: contrast of text/badges ≥ 4.5:1 against `--color-background` (verified: `--color-muted-foreground` #806870 on #fffff8 = 5.06:1, OK for body text); keyboard Tab reaches TOC links and every `<summary>` with a visible focus ring; no horizontal page scroll at 360px.

## Edge cases
- Rendered without a session (tests only; layout 404s in production): page does not throw, role card falls back to a neutral «Ваша роль: не определена» and no "unavailable" markers.
- ADMIN vs SUPERADMIN: differences limited to role card text and "unavailable" markers; all manual text is identical.
- Narrow screens (360px): long Russian words and the matrix table do not cause page-level horizontal scroll.
- Anchor jumps do not hide headings under a sticky header (use `scroll-margin-top` if the admin layout has one).
- Content drift: when permissions or button labels change, `manualContent.ts` must be updated in the same PR; the drift-guard tests are the safety net.

## Error cases
- Unknown role value from the session: treated as "не определена" (see above), not as SUPERADMIN.
- Non-admin or signed-out visitor requesting `/admin/help`: 404 via existing layout (covered by existing `__tests__/admin/layout.test.tsx` pattern; add one assertion that `/admin/help` is under that layout, no new guard).

## Out of scope
- Editing the manual from the UI; CMS storage.
- Internationalisation (Russian only).
- Search inside the manual; print/PDF export; screenshots/videos.
- Linking the manual from individual pages (contextual help), tooltips.
- Any change to actual permissions or admin features.

## Technical notes
**Files to create:** `app/admin/help/page.tsx`, `app/admin/help/page.module.css`, `lib/admin/manualContent.ts`, `components/admin/manual/{ManualRoleCard,ManualToc,ManualPermissionTable,ManualSection,ManualFaq}.tsx` (+ `.module.css` as needed), `__tests__/admin/manual-*.test.tsx`, `__tests__/admin/manual-content.test.ts`.
**Files to modify:** `components/admin/AdminNav.tsx`, `utils/routes.ts`; possibly existing nav test if one asserts the item list.
**Constraints:** Server Components only, except `ManualToc` (client, for the scroll position — see above); `<details>` for collapsing; mobile-first CSS Modules; tokens from `app/globals.css`; named exports (page default export as Next requires); no new dependencies; stay on current branch.
**Dependencies:** `lib/auth/permissions.ts` (role helpers), session read as in `app/admin/layout.tsx`, `lib/constants.ts`.

## Open questions
- Confirm route `/admin/help` and label «Инструкция» in the second group.
- ~~Is the badge/"unavailable" marker wording acceptable?~~ Resolved: «Только SUPERADMIN» badge removed; «Недоступно для вашей роли» kept for ADMIN.

Resolved: expedition cancel wording verified (see Экспедиции); there is no separate mobile admin menu — `AdminNav` is the only nav, rendered once in `app/admin/layout.tsx`; muted text contrast verified (5.06:1).
