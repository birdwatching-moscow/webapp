# Spec: Admin-editable error-alert recipients

Branch: `admin-alerts-page` (same branch and PR as the «Алерты» tab, PR #153 — human decision)

**Goal:** Let a SUPERADMIN change, on `/admin/alerts`, who receives the site's error-alert emails, and notify the old and new recipients whenever the list changes.

## Story

As a SUPERADMIN, I want to change who receives the site's error-alert emails from the admin panel, so that I don't need server access to edit `ALERT_EMAIL`, and the team is told whenever the list changes.

## Current state

- `lib/alertSink.ts` is a synchronous `LogSink`. For `level === 'error'` it reads `process.env.ALERT_EMAIL || ADMIN_EMAIL` (comma-separated), dedups per `scope:msg[0..60]` with a 5-min in-memory cooldown, and calls `sendMail({ kind: 'error-alert' })` fire-and-forget. `ALERT_EMAIL` is used nowhere else. `ADMIN_EMAIL` is in `lib/constants.ts`.
- `lib/mail.ts`: `MailKind` union + `buildTemplate`; no template for "recipients changed".
- Admin auth pattern: `app/admin/users/_actions.ts` with `requireAdmin()` / `requireSuperAdmin()`; audit via `createAppLogger('admin:audit')` and `log.warn('admin action: …', { actorId, … })`, ids only.
- `/admin/alerts` (`app/admin/alerts/page.tsx`, server component, `lib/admin/alertsContent.ts`, `page.module.css`) exists in PR #153. ADMIN and SUPERADMIN can both open admin pages.
- No settings/config table exists. Migrations are hand-written SQL (latest prefix `20261210000002`). Tests mock Prisma.
- BetterStack alerts (uptime, heartbeats, log alerts) notify BetterStack team members, not `ALERT_EMAIL`.

## What to build

### A. Storage: table `AlertRecipient`
```
model AlertRecipient {
  id          String   @id @default(uuid())
  email       String   @unique @db.VarChar(254)   // stored trimmed + lower-cased
  createdAt   DateTime @default(now()) @db.Timestamptz
  createdById String?                              // FK User.id, ON DELETE SET NULL
}
```
Chosen over a generic key/value `AppSetting`: addresses are validated, typed rows with a DB-level unique constraint (no duplicates even under concurrent saves), no JSON parsing at read time, and nothing else needs settings yet (YAGNI). Hand-written migration `prisma/migrations/20261211000001_alert_recipients/migration.sql` (CREATE TABLE, unique index on `email`, FK to `"User"` with `ON DELETE SET NULL`). Saving replaces the whole list inside one `prisma.$transaction` (read old rows, `deleteMany`, `createMany`).

### B. Recipient resolution (`lib/alertRecipients.ts`, server-only)
`createRecipientCache({ load, now, ttlMs = 60_000, fallback })` returns:
- `getRecipients(): string[]` — **synchronous, never awaits, never throws**.
- `setRecipients(list: string[]): void` — replaces the cache immediately and marks it fresh (used right after a save, same process).

Rules:
1. Effective recipients = cached DB list if non-empty; else `ALERT_EMAIL` env (comma-separated, trimmed, empties dropped); else `[ADMIN_EMAIL]`. `fallback()` is read on every call (env is not cached).
2. Initial state is "never loaded": `getRecipients()` returns the fallback and starts one background `load()`.
3. If `now() - lastAttemptAt >= ttlMs`, `getRecipients()` returns the current value and starts one background refresh. At most one load is in flight at a time. `lastAttemptAt` is set when a load **starts**, so a failing DB is retried at most once per `ttlMs` (no hammering).
4. A successful load replaces the cache, including with an empty array (known-empty DB list means fallback applies).
5. A failed load (rejection or sync throw) keeps the previous cached list unchanged (or "never loaded" if none), is swallowed, and logs at `warn` level only. It must not log at `error`, which would re-enter `alertSink`.
6. A load that resolves after a newer `setRecipients` call must not overwrite it (use a version counter).
7. The production loader dynamic-imports Prisma inside the function (avoids a `logger -> alertSink -> prisma -> logger` import cycle) and selects only `email`, ordered by `createdAt`.
8. A module-level singleton `getAlertRecipients` / `setAlertRecipients` wraps the cache for `alertSink` and the server action.

`alertSink` replaces its `process.env.ALERT_EMAIL || ADMIN_EMAIL` line with `getRecipients()`; cooldown, key, detail building and fire-and-forget send are otherwise unchanged. The sink stays synchronous.

Staleness bound: each Node process has its own cache. In a multi-process deployment other processes pick up a change within `ttlMs` (60 s) plus the next alert; only the saving process updates instantly.

### C. Validation (`lib/alerts/recipientsSchema.ts`, Zod, shared by UI and action)
Input is one string (textarea); entries are split on newlines, commas and semicolons. Each is trimmed and lower-cased, empties dropped, duplicates removed (first occurrence wins). Constants: `MAX_ALERT_RECIPIENTS = 10`, max length 254 per address. Output: `string[]` of 1–10 valid emails.

Russian messages (exact):
- empty list: «Нужен хотя бы один адрес»
- more than 10: «Не больше 10 адресов»
- invalid address: «Некорректный адрес: <address>»

### D. Server action (`app/admin/alerts/_actions.ts`, `saveAlertRecipients`)
Flow:
1. `requireSuperAdmin()` (fresh `auth()` check, not trusting the UI). ADMIN, USER or no session -> `{ ok: false, error: 'Нет доступа' }`, no DB access, no mail, no log of success.
2. Validate (C). Invalid -> `{ ok: false, error }`, no DB writes.
3. In one transaction: read current DB rows (`oldDb`), and if the new set equals `oldDb` as a set -> return `{ ok: true, changed: false }` (no write, no mail, no log). Otherwise replace rows with `createdById = actorId`.
4. `oldEffective` = `oldDb` if non-empty, else the env/`ADMIN_EMAIL` fallback at that moment. Notification and log use `oldEffective`, so env-default recipients are told too. Moving from the env default to a DB list identical to it counts as a change.
5. After commit: `setAlertRecipients(newList)`; audit `log.warn('admin action: alert recipients changed', { actorId, oldCount, newCount })` (no addresses); send one email via `sendMail({ kind: 'alert-recipients-changed', to: union(oldEffective, newList), data })`; `revalidatePath('/admin/alerts')`; return `{ ok: true, changed: true }`.
6. Mail failure never fails or rolls back the save (`sendMail` swallows errors); the list is already saved.

New `MailKind` `alert-recipients-changed`; subject «Получатели алертов изменены». Body (HTML via `esc()` and text): old list, new list (one address per line), «Изменил: <actor name>» (name looked up from `User.name` by `actorId`, never the id), and the time in Europe/Moscow. `data` stays `Record<string, string>` (lists joined by `\n`). Actor name is user-controlled and must be escaped.

Concurrency: two SUPERADMINs saving at once -> last committed write wins. A unique-constraint conflict (`P2002`) from interleaved transactions returns `{ ok: false, error: 'Список изменили одновременно, попробуйте ещё раз' }`; nothing is half-saved (transaction).

### E. UI on `/admin/alerts` (new section at the top)
Heading «Кому приходят письма об ошибках». Shows:
- the current effective list (one address per row);
- source label: «Список задан в админке» (DB list non-empty) or «Список по умолчанию на сервере» (env/default fallback);
- one sentence: «Уведомления BetterStack (мониторинг доступности и логов) приходят участникам команды в BetterStack и настраиваются там.»

ADMIN: list read-only, no form, no save button, note «Изменять список может только суперадминистратор.»
SUPERADMIN (revised 2026-12-11 for non-technical admins): a **list of addresses**, each with an «Удалить» button (accessible name «Удалить <address>») that turns into an inline confirmation «Удалить этот адрес?» with «Да» / «Отмена»; below it an input labelled «Добавить адрес» (placeholder `name@example.ru`) with an «Добавить» button (Enter also adds). Every add/remove **saves immediately** by sending the full new list to `saveAlertRecipients` (one notification email per change — changes are rare). Client-side checks before sending use the **same email check as the login/registration forms** (`validateEmail` from `utils/validateAuthFields.ts`, shared `Input` component): empty → «Введите почту, чтобы продолжить», invalid → «Введите почту в формате name@example.ru» (field marked `aria-invalid`, error cleared on edit); the server validates each address with the shared `emailField` (`lib/validation/fields.ts`); duplicate (case-insensitive) → «Этот адрес уже в списке»; «Добавить» disabled at 10 addresses with the hint «Можно добавить не больше 10 адресов»; the «Удалить» button of the last remaining address is disabled with the hint «Должен остаться хотя бы один адрес». Success messages «Адрес добавлен» / «Адрес удалён» (`role="status"`), server errors in `role="alert"`. Buttons disabled while saving. The form is a small client component; the rest of the page stays a server component.

The page reads the list fresh from the DB (`select: { email }`), not from the cache. If that read fails, the page renders the fallback list with the default-source label rather than crashing.

### F. Docs
`.env.example` and `dev/infrastructure.md`: `ALERT_EMAIL` documented as the default/fallback used only while the admin list is empty; mention the 60 s cache and that BetterStack recipients are configured in BetterStack. Update `lib/admin/alertsContent.ts` copy only where it currently says alerts go to `ALERT_EMAIL`.

## Success criteria

Resolution and cache (`__tests__/lib/alertRecipients.test.ts`, fake loader and fake clock)
- [x] SC1: Never loaded -> `getRecipients()` returns the fallback immediately (synchronously) and calls `load` exactly once.
- [x] SC2: After the loader resolves `['a@x.ru']`, `getRecipients()` returns `['a@x.ru']` regardless of `ALERT_EMAIL`.
- [x] SC3: Loader resolves `[]` -> returns `ALERT_EMAIL` list; with `ALERT_EMAIL` unset -> `[ADMIN_EMAIL]`; with `ALERT_EMAIL=" a@x.ru , ,b@x.ru"` -> `['a@x.ru','b@x.ru']`.
- [x] SC4: Within `ttlMs` no second load; at `now >= lastAttempt + ttlMs` exactly one background refresh starts, and `getRecipients()` still returns the old value synchronously.
- [x] SC5: Loader rejects (and, separately, throws synchronously) -> `getRecipients()` does not throw, the previously cached list is retained, no `error`-level log is emitted; the next attempt happens only after `ttlMs`.
- [x] SC6: Two `getRecipients()` calls while a load is pending -> `load` called once.
- [x] SC7: `setRecipients(['n@x.ru'])` -> immediately returned; a slower in-flight load that resolves afterwards with older data does not overwrite it.

Alert sink (`__tests__/lib/alertSink.test.ts`, extended)
- [x] SC8: An `error` record sends `error-alert` to the effective list from the cache (single address -> string, several -> array, as today).
- [x] SC9: Non-error records send nothing; cooldown per `scope:msg[0..60]` (5 min) unchanged.
- [x] SC10: With the loader rejecting (DB down) the sink still sends to the fallback and returns synchronously (returns `undefined`, not a promise).

Validation (`__tests__/lib/recipientsSchema.test.ts`)
- [x] SC11: `" A@X.ru \nb@x.ru,\nA@x.ru"` -> `['a@x.ru','b@x.ru']` (trimmed, lower-cased, deduplicated, split on newline/comma/semicolon).
- [x] SC12: Empty or whitespace-only input -> «Нужен хотя бы один адрес».
- [x] SC13: 11 distinct valid addresses -> «Не больше 10 адресов»; exactly 10 passes.
- [x] SC14: `not-an-email` -> «Некорректный адрес: not-an-email»; an address over 254 chars is rejected.

Server action (`__tests__/admin/alerts-actions.test.ts`, mocked `auth`, `prisma`, `sendMail`, logger)
- [x] SC15: ADMIN, USER and no session -> `{ ok: false }`, no Prisma call, no `sendMail`, no audit log.
- [x] SC16: SUPERADMIN, valid new list -> rows replaced inside one `$transaction` with `createdById = actorId`; returns `{ ok: true, changed: true }`.
- [x] SC17: Invalid input (SC12–SC14 cases) -> `{ ok: false, error }` with the exact Russian message; no transaction, mail or log.
- [x] SC18: After a change, `sendMail` is called once with `kind: 'alert-recipients-changed'` and `to` = union of old effective and new addresses (deduplicated); an address present only in the old list is included.
- [x] SC19: When the DB list was empty, the old effective list (from `ALERT_EMAIL`, or `ADMIN_EMAIL` if unset) is included in `to` and in the old-list body data.
- [x] SC20: Email data contains the actor's `name` (from `User.name`), not the id; a name containing `<script>` is escaped in the rendered HTML.
- [x] SC21: Audit log: exactly one `log.warn('admin action: alert recipients changed', { actorId, oldCount, newCount })`; serialised log call arguments contain no `@`.
- [x] SC22: Saving a set identical to the DB list (different order or case) -> `{ ok: true, changed: false }`; no write, no mail, no log, cache unchanged.
- [x] SC23: After a change, `getAlertRecipients()` returns the new list immediately and `revalidatePath('/admin/alerts')` was called.
- [x] SC24: `sendMail` rejecting or resolving without sending -> action still returns `{ ok: true, changed: true }`, list saved.
- [x] SC25: Transaction throws `P2002` -> `{ ok: false, error: 'Список изменили одновременно, попробуйте ещё раз' }`, no mail, no audit log, cache unchanged. Any other DB error -> `{ ok: false, error: 'Не удалось сохранить список' }`, no mail.
- [x] SC26: Two sequential saves A then B -> the final DB state and cache equal B (last write wins).

Mail template (`__tests__/lib/mail.test.ts`, extended)
- [x] SC27: `alert-recipients-changed` renders subject «Получатели алертов изменены», both lists, actor name and a Moscow-time timestamp in HTML and text; all interpolated values escaped.

Page (`__tests__/admin/alerts-page.test.tsx`)
- [x] SC28: SUPERADMIN: heading «Кому приходят письма об ошибках», every address listed with an «Удалить <address>» button, an input labelled «Добавить адрес» and an «Добавить» button.
- [x] SC29: ADMIN: the list and the note «Изменять список может только суперадминистратор.» are shown; no textarea, no «Сохранить».
- [x] SC30: Source label is «Список задан в админке» when the DB list is non-empty and «Список по умолчанию на сервере» when empty; the BetterStack sentence is present for both roles.
- [x] SC31: Prisma read failure on the page -> page renders with the fallback list and default label, no throw.
- [x] SC32: Form: adding a valid address sends the full list (old + new) and shows «Адрес добавлен»; Enter adds; empty / invalid addresses show the login form's messages («Введите почту, чтобы продолжить» / «Введите почту в формате name@example.ru»), duplicates «Этот адрес уже в списке», none of them calling the action; «Добавить» disabled at 10 addresses (with hint); «Удалить» asks «Удалить этот адрес?», «Отмена» does nothing, «Да» sends the list without it and shows «Адрес удалён»; success messages hide by themselves after 4 s; the last address cannot be removed (disabled + hint); a server error appears in `role="alert"`.

Migration / docs
- [x] SC33: Migration SQL creates `"AlertRecipient"` with a unique index on `email` and the `createdById` FK `ON DELETE SET NULL`; `prisma validate` and `pnpm typecheck` pass.
- [x] SC34: `.env.example` and `dev/infrastructure.md` describe `ALERT_EMAIL` as the fallback used while the admin list is empty (file-content test or manual check).
- [x] SC35: `pnpm lint`, `pnpm typecheck` and `pnpm test:run` pass.

## Edge cases
- DB down: alerts still go out to the cached list, else to the env/default fallback (SC5, SC10). The admin page degrades (SC31); saving fails with a generic error (SC25).
- Empty DB list (never saved, or table cleared manually): env, then `ADMIN_EMAIL`. A SUPERADMIN cannot save an empty list via the UI (SC12), so there is no UI path to "no recipients".
- `ALERT_EMAIL` unset: falls back to `ADMIN_EMAIL` (SC3).
- Process just started: first alerts before the first load completes use the fallback (SC1). Accepted; a startup prefetch is not required.
- Concurrent saves by two SUPERADMINs: last committed write wins; interleaved-transaction conflicts surface as a retry message (SC25, SC26).
- Multiple processes: separate caches; staleness bounded by `ttlMs` (60 s) plus the next alert (SC4).
- Actor's `User.name` is missing/the user was deleted mid-request: the action fails with the generic error before saving (the actor row is required for the notice).
- Same address in different case or repeated: normalized and deduplicated (SC11).
- Recipient equals the actor or is the only old address: still emailed (union).

## Error cases
- Non-SUPERADMIN call: `{ ok: false, error: 'Нет доступа' }`, nothing happens (SC15).
- Validation errors: exact Russian messages, nothing written (SC17).
- Notification mail fails: the save stands and the failure is logged only by `sendMail`'s existing handling (SC24).
- Cache loader failure: logged at `warn`, never at `error` (to prevent alert loops) (SC5).
- Concurrency/DB errors: see SC25.

## Out of scope
- BetterStack recipients (uptime monitors, heartbeats, log alerts); the page only states that they are configured there.
- Per-alert or per-severity routing; different lists for different scopes.
- SMS, Telegram, or other channels.
- «Отправить тестовое письмо» button (needs rate limiting and its own template; separate spec if wanted).
- Change history UI; email verification of new addresses; unsubscribe links.
- Cross-process cache invalidation (pub/sub, Redis); the 60 s TTL is the mechanism.
- Changing alert content, cooldown, or what counts as an alert.

## Technical notes
**Files likely affected:** `prisma/schema.prisma` + `prisma/migrations/20261211000001_alert_recipients/migration.sql`; new `lib/alertRecipients.ts`, `lib/alerts/recipientsSchema.ts`; `lib/alertSink.ts`; `lib/mail.ts` (`MailKind`, `buildTemplate`, new template); new `app/admin/alerts/_actions.ts`, new client form component in `app/admin/alerts/` (one component per file); `app/admin/alerts/page.tsx`, `page.module.css`; `lib/admin/alertsContent.ts`; `.env.example`; `dev/infrastructure.md`; tests listed above (`__tests__/lib/`, `__tests__/admin/`).
**Constraints:** `alertSink` synchronous, no DB await; Prisma `select` only needed fields; no emails in logs; server action only (no API route); named constants for TTL (`60_000`), max recipients (10), max address length (254); mobile-first CSS; default to Server Components; migration applied through the `.env.production`-based Prisma config.
**Dependencies:** existing Zod, `lib/auth/permissions.ts`, `lib/mail.ts`, `createAppLogger`. No new packages.
**Test approach:** cache and sink tests inject a fake `load` and fake `now` (no real timers, no Prisma); action tests mock `auth`, `prisma.$transaction`, `sendMail`, logger and `revalidatePath`; page tests render the server component with mocked `auth`/Prisma for both roles. The singleton is reset between tests.

## Resolved questions (human, 2026-12-11)
1. Startup prefetch of the list: **no** — first alerts after boot use the `ALERT_EMAIL` fallback.
2. Source label shown to ADMIN too: **yes**.
3. «Отправить тестовое письмо» button: **follow-up spec** (out of scope here).
4. Missing actor user row → generic error before saving: **accepted**.
