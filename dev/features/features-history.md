# Features History

<!-- Completed features are appended here by /feature complete -->

## Globe Interactivity

**Branch:** 
**Completed:** 

### Goals


### Summary

---

## Add Database Schema

**Branch:** add-database-schema
**Completed:** 2026-05-31

### Goals

- `prisma/schema.prisma` — all entities, enums, relations, and indexes
- `prisma/migrations/` — initial migration via `prisma migrate dev --name init`, including raw SQL for partial email index and CHECK constraints
- `prisma/seed.ts` — sample walks, expeditions (with days + guides), and team members
- `lib/constants.ts` — shared field-length and range constants (used by both Zod and Prisma)

### Summary

Implemented the full Prisma data layer. Schema covers all entities with proper relations and enums. Eight CHECK constraints and a partial unique index on `User.email` are applied via raw SQL in the migration (Prisma can't express them in schema). Money stored as integer kopecks. Seed populates walks, expeditions with days and guides, and team members.

---

## Authentication

**Branch:** add-authentication
**Completed:** 2026-06-01

### Goals

- Auth.js v5 Credentials provider with JWT session strategy
- Registration, login, logout, and password reset flows
- `PasswordResetToken` model + migration (SHA-256 hashed tokens, 1h TTL)
- Route protection in `proxy.ts` for `/account/*` and `/admin/*`
- Auth pages: login, register, reset-password (request + confirm)
- Stub mail sender in `lib/mail.ts` (console.log in dev, ready for SMTP)
- Zod validation schemas for all auth flows in `lib/validation/auth.ts`
- `Request` model simplified: single `name` field, `status` removed
- `docker-compose.yml` for local PostgreSQL
- CI fixed to use pnpm; `typecheck` script added

### Summary

Implemented full email + password auth on Auth.js v5. Split config pattern used: edge-compatible `auth.config.ts` for `proxy.ts`, full Node.js config in `lib/auth.ts` with Prisma + bcrypt. Password reset uses SHA-256 hashed tokens stored in a separate `PasswordResetToken` table — raw token goes only in the email link. All email lookups filter `deletedAt: null` to handle soft-deleted accounts correctly. UI is minimal forms only; design comes later.

---

## Admin Panel CRUD

**Branch:** admin-panel-crud
**Completed:** 2026-06-11

### Goals

- `SUPERADMIN` role, middleware updates, `lib/auth/permissions.ts` helpers
- Admin shell layout: sidebar, role badge, logout
- Events CRUD: list with filters/search/pagination, create, edit, publish/cancel/restore/delete
- Team CRUD: list, create, edit (deletion blocked if linked to events)
- Requests list: filters, row-click detail modal, status toggle (NEW ↔ WAITLIST)
- Users list (SUPERADMIN only): role change, block/unblock, role history modal
- shadcn/ui installed; all Zod validation with inline errors; success toasts
- Schema migrations: SUPERADMIN role, RoleChangeLog, RequestStatus, blockedAt

### Summary

Full admin panel built with Next.js App Router Server Actions. Four sections covering events, team, requests, and users. Events support full lifecycle management including slug auto-generation, expedition days, guide assignment, and ticket-aware delete guard. Users section is SUPERADMIN-gated with transactional role changes logged to RoleChangeLog. Auth guards added per-page (defense-in-depth on top of layout). `useAdminAction` hook extracts shared server-action pattern. `ensureUniqueSlug` uses crypto.randomUUID with retry loop. Cross-field `spotsLeft <= totalSpots` validation on both client and server.

---

## Walk / Expedition Schema Split

**Branch:** walk-expedition-split
**Completed:** 2026-06-29

### Goals

- Replace the single `Event` Prisma model with two dedicated models — `Walk` and `Expedition`
- Eliminate nullable-by-convention fields; make type-specific constraints explicit in the schema
- Zero TypeScript errors with no remaining references to `Event` model or `EventType` enum

### Summary

Replaced the polymorphic `Event` model with `Walk` (ticketed, single guide FK) and `Expedition` (spot-based, M2M guides, multi-day). Migration drops the `Event` table and all `EventType` references, creates the two new tables with proper constraints, renames the `Ticket.eventId` FK to `walkId`, and adds `expeditionId` to `Request`. Seed updated to populate both models. All admin CRUD updated to use the new models.

---

## Django Admin Setup

**Branch:** django-setup
**Completed:** 2026-06-29

### Goals

- Bootstrap Django project in `django_admin/` connected to the same PostgreSQL DB as the Next.js app
- Read-only `managed=False` models mirroring all Prisma tables
- `AppUserAuthBackend` authenticates Django admin logins via the app's `User` table — no separate credential management

### Summary

Created the full `django_admin/` project: Django 5, jazzmin, psycopg2-binary, bcrypt. Settings parse `DATABASE_URL` manually; `MIGRATION_MODULES = {'birdwatch': None}` prevents Django from touching Prisma-managed tables. Seven `managed=False` models mirror Walk, Expedition (M2M guides via `_ExpeditionToTeamMember`), ExpeditionDay, AppUser, TeamMember, Request, and RoleChangeLog. `AppUserAuthBackend` looks up by email with deleted/blocked filters, verifies bcrypt hash, gates on ADMIN/SUPERADMIN role, and syncs `is_superuser` on every login. 11 unit tests using `SimpleTestCase` (no live DB required).

---

## Django Admin Registration

**Branch:** django-admin-registration
**Completed:** 2026-06-30

### Goals

- Register admin classes for Walk, Expedition, Request, AppUser, and TeamMember
- Russian verbose names and sidebar ordering via Jazzmin
- `block_users` / `unblock_users` actions available to all staff (ADMIN + SUPERADMIN)
- `change_role` action (SUPERADMIN only) with intermediate form, own-account skip, last-SUPERADMIN guard, and `RoleChangeLog` insert

### Summary

Implemented five `ModelAdmin` classes in `django_admin/birdwatch/admin.py`. `WalkAdmin` includes a `price_roubles` computed column (kopecks ÷ 100). `RequestAdmin` and `AppUserAdmin` disable add/delete. `AppUserAdmin` exposes three bulk actions: `block_users` (all-or-nothing last-SUPERADMIN guard), `unblock_users`, and `change_role` (SUPERADMIN-only, intermediate `TemplateResponse` form, per-row skip for own account and last-SUPERADMIN, UUID-keyed `RoleChangeLog` inserts). `get_actions` override strips `change_role` from the dropdown for non-superuser staff. 26 unit tests using `SimpleTestCase` with full mocking — no live DB required.

---

## Admin Navigation Button

**Branch:** admin-navigation-button
**Completed:** 2026-06-30

### Goals

- ADMIN and SUPERADMIN see `<a href="/admin/">Админка</a>` on the homepage; USER and unauthenticated users see nothing
- Dev-only `next.config.ts` rewrite proxies `/admin/:path*` to `http://localhost:8000/admin/:path*`

### Summary

Converted `app/page.tsx` to an async Server Component that calls `auth()` and conditionally renders the Django admin link for privileged roles. Added a dev-only `rewrites()` entry to `next.config.ts` (returns empty array in production/test). Added `__tests__/setup.ts` with global `afterEach(cleanup)` to fix Testing Library DOM accumulation across tests (needed because `vi.globals` is not enabled). Auth mock uses `auth as unknown as Mock<() => Promise<Session | null>>` to resolve Auth.js v5 overload ambiguity in `tsc --noEmit`.

---

## Django Production Deploy

**Branch:** django-production-deploy
**Completed:** 2026-06-30

### Goals

- Env-driven `DEBUG`, `SECRET_KEY`, and `ALLOWED_HOSTS` with startup guards when `DEBUG=false`
- `STATIC_ROOT = BASE_DIR / 'staticfiles'` and absolute `STATIC_URL = '/static/'` for collectstatic
- `USE_X_FORWARDED_HOST` and `SECURE_PROXY_SSL_HEADER` for nginx reverse-proxy
- `gunicorn>=22.0` in `requirements.txt`

### Summary

Made Django admin production-ready on the Selectel VPS. Settings now read `DEBUG`, `SECRET_KEY`, and `ALLOWED_HOSTS` from environment variables. Two `ImproperlyConfigured` guards prevent startup when `DJANGO_DEBUG=false` and either `DJANGO_ALLOWED_HOSTS` or `DJANGO_SECRET_KEY` is missing. `STATIC_URL` changed from relative `'static/'` to absolute `'/static/'`; `STATIC_ROOT` added at `BASE_DIR / 'staticfiles'`. `USE_X_FORWARDED_HOST = True` and `SECURE_PROXY_SSL_HEADER` configured so nginx proxy headers are trusted. `gunicorn>=22.0` added to `requirements.txt`. 13 unit tests using `SimpleTestCase` (no live DB required); run with `DJANGO_DEBUG=true DATABASE_URL=<url> python manage.py test birdwatch`.

---

## Django Admin CRUD

**Branch:** django-admin-crud
**Completed:** 2026-06-30

### Goals

- Walk CRUD: create/edit/delete with auto UUID, auto slug from title, auto `createdAt`; publish/cancel/restore bulk actions
- Expedition CRUD: create/edit/delete with auto UUID, auto slug, auto `createdAt`, `spotsLeft` initialised to `totalSpots`; `ExpeditionDay` managed as inline; publish/cancel/restore bulk actions
- TeamMember CRUD: create/edit/delete with `profileLinks` array handled via newline-separated textarea
- Request: `toggle_status` bulk action (NEW ↔ WAITLIST); add/delete remain disabled

### Summary

Expanded Django admin to replace the previously removed Next.js admin panel. `WalkAdmin` and `ExpeditionAdmin` both override `save_model` to auto-generate UUID primary keys, slugs (from title via `slugify` with uniqueness retry), and `createdAt` timestamps on creation. `ExpeditionAdmin` also initialises `spotsLeft = totalSpots` on create and manages `ExpeditionDay` rows via `ExpeditionDayInline` (UUID-generated in `save_formset`). Both models get publish/cancel/restore bulk actions that update `status`, `publishedAt`, and `publishedBy`. `TeamMemberAdmin` uses a custom `TeamMemberForm` that exposes `profileLinks` as a newline-separated textarea, converting to/from the PostgreSQL array on save. `RequestAdmin` gains a `toggle_status` action (NEW ↔ WAITLIST) while keeping add/delete disabled. 24 `SimpleTestCase` tests, no live DB required.

---

## Next.js Admin Panel

**Branch:** nextjs-admin
**Completed:** 2026-08-03

### Goals

- Replace Django admin with a custom Next.js admin panel (Walks, Expeditions, Team, Requests, Users)
- Remove all Django infrastructure from the repository
- Middleware role-gates for `/admin/*`: unauthenticated → login, USER → home, ADMIN blocked from `/admin/users`
- Server Actions with full CRUD lifecycle, slug auto-generation (Cyrillic transliteration), gallery fields
- `galleryUrl` on Walk, `galleryUrls[]` on Expedition + migration

### Summary

Replaced the Django admin process with a Next.js App Router admin panel. All five sections (Walks, Expeditions, Team, Requests, Users) implemented as Server Components with Server Actions. Role-gated middleware handles three redirect scenarios. Slug utility transliterates Cyrillic and retries up to 5 times on collision. Walk gallery is a single optional URL; Expedition gallery is an array of up to 5 URLs. Users section is SUPERADMIN-only with transactional role changes logged to RoleChangeLog. 348 tests across 42 files; zero TypeScript build errors.

---

## Passwordless OTP

**Branch:** passwordless-otp
**Completed:** 2026-08-03

### Goals

- `USER` accounts log in with a 6-char email OTP (valid 5 min, 5-attempt cap) — no password required
- `ADMIN`/`SUPERADMIN` keep password login at `/login/password`; `PASSWORD_MIN_LENGTH` raised to 16
- All existing ADMIN/SUPERADMIN accounts flagged `passwordResetRequired = true` by migration — must reset before next login
- Sessions live 2 weeks with sliding renewal
- `middleware.ts` written so sliding renewal actually fires
- `User.passwordHash` made nullable; USER rows nulled by migration; `LoginCode` model added
- Registration drops the password field; password-reset flow silently skips USER accounts
- Django admin immune to `TypeError` 500 when a USER email is entered

### Summary

Implemented passwordless OTP login for USER accounts alongside retained password login for ADMIN/SUPERADMIN at `/login/password`. `LoginCode` model stores SHA-256 hashed 6-char codes with 5-minute TTL and 5-attempt cap. `User.passwordHash` made nullable; existing USER hashes nulled by migration. All ADMIN/SUPERADMIN accounts flagged `passwordResetRequired = true`. Session sliding renewal wired correctly in middleware. Registration and password-reset flows updated to skip USER accounts.

---

## Admin First-Login Password

**Branch:** verify_login
**Completed:** 2026-08-10

### Goals

- `POST /api/auth/verify-login-code` returns `{ next:'set-password', challengeToken }` when ADMIN/SUPERADMIN has `passwordHash === null`; returns `{ next:'password', challengeToken }` when passwordHash is set
- `POST /api/auth/set-initial-password`: valid challenge + password → saves hash, marks challenge used, issues new challenge, returns `{ challengeToken }`; invalid challenge → 401; user already has password → 400; short password → 400; rate limit → 429
- Login page `set-password` step: shows after `{ next:'set-password' }`, has password + confirm fields, validates match client-side, calls `set-initial-password` then `signIn('admin-2fa')` with returned token
- `pnpm test:run`, `pnpm lint`, `pnpm build` all pass

### Summary

Added forced password setup for ADMIN/SUPERADMIN accounts with no passwordHash. `verify-login-code` now returns `next:'set-password'` for such accounts; the new `set-initial-password` endpoint validates the challenge token, hashes and saves the password, issues a fresh challenge, and returns a new token so the login page can proceed directly to `signIn('admin-2fa')`. `AdminLoginChallenge` table added via migration. Login page gains a `set-password` step with password + confirm fields and client-side match validation.

---

## YooKassa Payment Integration

**Branch:** yookassa-payment
**Completed:** 2026-07-30

### Goals

- `POST /api/checkout` — authenticated, rate-limited; creates `Order` + `OrderItem` rows in one locked transaction; calls ЮKassa Smart Payment and returns `{ orderId, confirmationUrl }`
- `POST /api/payments/yookassa/webhook` — IP-allowlist check, Zod parse, dispatches to `applyPaymentResult`
- `lib/payments/applyPaymentResult.ts` — idempotent state machine for `succeeded`/`canceled`/`pending`; creates tickets and sends mail on success
- `GET /api/orders/[id]` — owner-only status polling endpoint
- `YOOKASSA_MODE=stub` runs the full state machine with zero outbound HTTP; switching to live is env-only
- 54-ФЗ receipt support via `lib/payments/receipt.ts`; all money as integer kopecks, never floats
- `OrderItem`, `Order.expiresAt`, `Order.paidAt`, `Order.paymentIssue` schema additions

### Summary

Implemented the full YooKassa Smart Payment flow. Checkout transaction uses authoritative server-side pricing (no client-supplied amounts), holds seats for 20 minutes via `expiresAt`, and clears cart atomically. `applyPaymentResult` is the single reconciliation point for both webhooks and return-page polling — idempotent on duplicate delivery. `YOOKASSA_MODE=stub` (default) requires no API key: a dev confirmation page at `/dev/yookassa/[paymentId]` fires real-shaped webhook notifications to exercise the full state machine locally. Hand-wrote and registered the migration via `prisma migrate resolve --applied` due to pre-existing DB drift.

---

## HTTP Security Headers

**Branch:** security-headers
**Completed:** 2026-08-23

### Goals

- Export `SECURITY_HEADERS` from `next.config.ts` with four static headers: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`
- `headers()` function returns one source entry matching `'/:path*'`
- `reactCompiler: true` retained; `pnpm test:run` and `pnpm build` pass

### Summary

Added four HTTP security headers to every route via a `headers()` export in `next.config.ts`. `SECURITY_HEADERS` is a named export so tests can import it directly without running Next.js. CSP explicitly excluded — tracked separately in roadmap Step 17. HSTS remains at the Nginx level per infrastructure conventions.

---

## POST /api/requests

**Branch:** requests-api
**Completed:** 2026-08-22

### Goals

- Public `POST /api/requests` accepting EXPEDITION and PRIVATE_WALK request types (no auth required)
- Zod discriminated union validation — 400 on bad input; both branches `.strict()`
- Expedition existence + ACTIVE status check — 404 on miss or non-ACTIVE
- 201 `{ id }` on success, row in DB with `status='NEW'`
- `dev/roadmap.md` updated with completed-features table
- `HTTP_STATUS_CREATED = 201` added to `lib/constants.ts`

### Summary

Added `POST /api/requests` — a public, unauthenticated endpoint that creates `Request` rows for expedition join requests and private walk enquiries. Uses a Zod discriminated union keyed on `type`: EXPEDITION requires a `expeditionId` UUID and checks the expedition exists with `status='ACTIVE'` before inserting; PRIVATE_WALK requires `message` and uses `.strict()` to reject any stray `expeditionId`. Route delegates JSON parsing and error shaping to the shared `validateRequest` helper, wraps Prisma calls in try/catch with a 500 fallback, and uses `HTTP_STATUS_CREATED` rather than a magic number. 21 tests covering all spec criteria and edge cases.

---

## Header

**Branch:** header
**Completed:** 2026-11-03

### Goals

- Replace `components/Header.tsx` stub with a mobile-first Header matching Figma
- Desktop (≥1248px): logo left + nav row right + context-dependent CTA
- Mobile: slim bar with hamburger → full-screen overlay
- CTA adapts to auth state: Войти / Личный кабинет / Выйти
- Pre-load session in `layout.tsx` to eliminate CTA flash on reload
- CSP fix for Google Fonts; background/foreground colors on `body`
- `.container` utility class (16px mobile → 96px desktop)
- `/book` placeholder page; `/team` → `/about` rename
- `className="container"` on all auth page `<main>` elements

### Summary

Implemented full Header with CSS Modules (mobile-first). Mobile overlay is `position: fixed; inset: 0` with body scroll-lock. Auth state via `useSession`; `signOut({ redirectTo: '/' })` for Выйти. Session pre-loaded server-side in `app/layout.tsx` via `await auth()` and passed to `SessionProvider` to eliminate the loading flash. CSP updated to allow `fonts.googleapis.com` (style-src) and `fonts.gstatic.com` (font-src). Global `.container` utility added for consistent horizontal gutters. 32 tests.

---

## App Wiring

**Branch:** app-wiring
**Completed:** 2026-08-25

### Goals

- `next.config.ts` `remotePatterns` for `storage.yandexcloud.net` so `next/image` can serve Yandex Object Storage images
- `POST /api/admin/upload` — admin-only route uploading images to S3 and returning the public URL
- `components/Providers.tsx` + `app/layout.tsx` wiring: `SessionProvider` and `NavigationGuardProvider` mounted without making the root layout a Client Component

### Summary

Wired the three missing infrastructure pieces needed before admin image management works end-to-end. Added `remotePatterns` for `storage.yandexcloud.net` to `next.config.ts`. Created `POST /api/admin/upload` — validates session role (ADMIN/SUPERADMIN), enforces image MIME allow-list and 5 MB cap, uploads via the existing `s3` client with `public-read` ACL and a `uploads/<uuid>.<ext>` key, and returns the public URL. Created `components/Providers.tsx` as the sole new `'use client'` boundary wrapping `SessionProvider` and `NavigationGuardProvider`; root layout stays a Server Component. CSP `img-src` updated in `middleware.ts` to allow `storage.yandexcloud.net`. Contact page removed. jsdom `Request.formData()` patched in test setup to handle `File` objects correctly with Vitest 4.

## Alert Coverage Gaps

**Branch:** alert-coverage-gaps
**Completed:** merged in PR #154

### Goals

- Every unhandled server error in any route, server action or page reaches the logs at error level (alert email + BetterStack) via `onRequestError` in `instrumentation.ts`
- Email sending failures (login codes, tickets) are logged to BetterStack without going through `alertSink`, plus a BetterStack «Email sending failed» log alert, an entry on `/admin/alerts` and in `dev/infrastructure.md`
- No secrets, addresses, codes, headers or request bodies in any log record

### Summary

Spec and handoff in `dev/specs/alert-coverage-gaps/`. Merged into `staging` via PR #154 (entry added retroactively).

## Admin List Loading

**Branch:** admin-list-loading-a, admin-list-loading-b, admin-list-loading-c
**Completed:** 2026-12-13

### Goals

- Admin navigation gives instant feedback: neutral `loading.tsx` skeletons and list tables streamed in keyed `<Suspense>` boundaries
- Shared `parsePage` (no `NaN`, clamps to the last page) and `AdminPagination` instead of duplicated pagination code
- Users and purchase history paginated (25 / 20 per page) instead of loading up to 200 / all rows
- Indexes for the list queries; requests list loads only the fields it shows

### Summary

Spec `dev/specs/admin-list-loading/spec.md`, delivered in three PRs into `staging`. **#175 (A):** `loading.tsx` with `AdminPageSkeleton` in the admin root and five sections; walks, expeditions and requests split into an immediate shell (header, tabs, filters) and an async `*Section` in `<Suspense key={listKey(params)}>` with `AdminTableSkeleton`; tab badge counts stream separately; `parsePage`/`fetchClampedPage`/`AdminPagination` (fixes the `?page=abc` crash); guides queried only on the «Все» tab; `app/admin/error.tsx` using Next 16.4 `retry()`. **#176 (B):** users (25/page, `UsersSection` calls `auth()` itself), purchase history (20/page, user lookup and `notFound()` stay in the shell) and orders (BW-code matches and open issues stream; full-id lookup stays in the shell because it redirects); existing page tests kept their assertions via the `resolveServerTree` test helper. **#178 (C):** migration `20261213000001_admin_list_indexes` (`Ticket(walkId)`, `Request(createdAt)`, `User(createdAt)`, `Order(userId, createdAt)`); requests list no longer selects `message`, the modal fetches it via `getRequestMessage(id)` with a «Загрузка…» state (no preview, Decision 6). Out of scope: infinite scroll, virtualization, client-side lists. Side fix during the feature: #177 stops counting deploy restarts as a pm2 crash loop.

## Private Request Types

**Branch:** private-request-types
**Completed:** 2026-12-13

### Goals

- Private requests are stored as walk, consultation or lecture instead of one `PRIVATE_EVENT` type
- Each private page opens its own form; the consultations page no longer shows the walk form
- Admins filter requests by private kind, or by all private requests at once

### Summary

Spec `dev/specs/private-request-types/spec.md`, merged into `staging` via PR #180. Migration `20261213000002_split_private_request_types` renames `PRIVATE_EVENT` → `PRIVATE_WALK` and adds `PRIVATE_CONSULTATION` and `PRIVATE_LECTURE`; existing private requests became walks, because their kind was never recorded. `POST /api/requests` rejects `PRIVATE_EVENT` with 400, and the team email subject names the kind. `PrivateRequestButton.formType` is now required. `/admin/requests`:
- The «Тип» filter has a «Частные» group checkbox (indeterminate when only some kinds are selected; toggling it keeps other selected types), with helpers in `app/admin/requests/_typeFilter.ts`.
- Private rows show the kind and a muted «Частная заявка» line.
- Side fix: «Скачать Excel» now honours the type filter by reusing `buildRequestsWhere`.

## Admin Orders Rename and Seat Checks

**Branch:** admin-orders-rename
**Completed:** 2026-12-13

### Goals

- The admin «Заказы» section gets a clearer name
- Expeditions: «Мест осталось» can't exceed «Мест всего»
- Walks: total seats can't drop below tickets already sold

### Summary

Merged into `staging` via PR #181. The section is renamed «Покупки» (nav, heading, back link, manual, alert hints), matching the purchases section on a user's page. A single item is still a «заказ», and the URL `/admin/orders` is unchanged. Seat checks run live in the edit forms and again on save; the shared rules are in `lib/admin/spots.ts`.
- **Expeditions:** red field and message, `max` on the input, save blocked. `updateExpedition` rejects the value before any write.
- **Walks:** the form shows «Продано билетов: N» and marks every «Количество» field when the total drops below N. `updateWalkFull` now runs as one interactive transaction that takes the same `FOR UPDATE` lock on the walk row as checkout.
- **Limits:** walks are checked on the total only, because tickets don't record their type. Seats held by unpaid orders aren't counted; the oversold alert covers that case.

## Performance Testing (k6)

**Branch:** performance-testing
**Completed:** 2026-12-13

### Goals

- Repeatable k6 load tests for the main visitor flows: browsing and buying the last seats of a walk
- Prove checkout never oversells under concurrent buyers (roadmap item 43)
- Run automatically on PRs without touching staging or production

### Summary

Spec `dev/specs/performance-testing/spec.md` (option 2, revisions R2 and R3), merged into `staging` via PR #184. Usage and safety rules are in `perf/README.md`.

**Scenarios** (k6 in Docker, `grafana/k6:2.4.0` pinned):
- `perf/k6/browse.js`: home → walks → a walk → expeditions → an expedition. Profiles `smoke`, `load` (~5 visitors/s) and `ci` (no latency limits).
- `perf/k6/checkout-rush.js`: 50 buyers for 10 seats; exactly 10 succeed and 40 are refused.

**Scripts:** `perf/scripts/` seeds tagged test data and makes session cookies with `next-auth/jwt` `encode`. `verify-checkout` checks the DB after the rush; it always runs, even when k6 fails. `cleanup` deletes only tagged data.

**Safety:** production is always refused. The rush and the DB scripts run only locally. The seed requires the YooKassa stub, or a `test_` key in live mode.

**CI:** `.github/workflows/perf.yml` builds the app with its own Postgres on PRs into `staging`/`main` and runs seed, rush and browse (~2 min). It uses no secrets. `k6/check-email.js` moved to `perf/k6/`.

**Local results:** 3 rushes, no overselling; p95 of checkout was 744–798 ms after warm-up, and 1.13 s on a cold start. Browse load: p95 115–135 ms per page, 0 errors.

**R3, after the first staging smoke:**
- Remote runs limit server time (`http_req_waiting`), because total time from the tester's machine was mostly network.
- A listing without walks or expeditions fails the run.
- A 401 stops the run at once with a hint.
- The R3 commits went straight to `staging` without a PR; `perf.yml` was run on `staging` by hand afterwards (green).

**Open:** SC12, the staging smoke with the R3 rules. It needs upcoming walks and expeditions on staging, and the staging basic-auth password should be rotated first.

## Dependabot and CI for Staging

**Branch:** dependabot-config, dependabot-config-main, ci-staging-prs, e2e-after-deploy, e2e-after-deploy-main
**Completed:** 2026-12-13

### Goals

- Dependency updates arrive as PRs into `staging` that one breaking update can't block
- Every PR into `staging`, Dependabot's included, gets lint, typecheck, unit tests and build
- E2E tests staging after the deploy, not during it

### Summary

Triggered by Dependabot #182, which bumped `typescript` ^5 → ^7 inside a 14-package group: typescript-eslint (via eslint-config-next) refuses TS 7, so lint crashed for all updates.

**Dependabot (#186 into `staging`, #187 into `main`):**
- `target-branch: staging`.
- A `nextjs` group first (`next` + `eslint-config-next`).
- The big groups take only minor and patch, so each major update gets its own PR.
- `typescript` majors are ignored until typescript-eslint supports TS 7.
- Dependabot reads its config only from `main`, hence the companion PR. #182 and #183 were closed.
- Updates merged afterwards: #193 (prod group, `next` 16.5.1), #195 (`eslint-config-next` 16.5.1), #191 (`@testing-library/jest-dom` 8; needs Vitest 5 and Node ≥ 22, both met), #197 (dev group).

**CI (#192):**
- `ci.yml` also runs on PRs into `staging`.
- `playwright.yml` skips E2E for Dependabot PRs: those runs get no repository secrets (`BASE_URL` was empty), and E2E tests the deployed staging, not the PR. `merge-reports` is skipped when E2E was.

**E2E after deploy (#198 into `staging`, #199 into `main`):**
- `playwright.yml` runs on `workflow_run` of Deploy (`completed`, branch `staging`, conclusion `success`) instead of on the push. On push it had started together with the deploy and tested the previous version.
- Checkouts use `github.event.workflow_run.head_sha`, because `workflow_run` defaults to the latest commit of `main`.
- The file must be on `main`, because `workflow_run` reads it from the default branch.
- Verified: Deploy finished 20:33:41, E2E started 20:33:42 on the deployed commit `045ee19`, all shards green.

**Tests:** `__tests__/dependabot-config.test.ts` and `__tests__/ci-workflows.test.ts`. Both are text checks with CRLF normalised.
