# Spec: Remove admin «Письма» tab, send ticket-info emails and walk reminders

Branch: `remove-admin-events-messages`

**Goal:** Replace the unused per-walk custom email texts with emails built from «Информация в билете» (purchase email enriched, new scheduled reminder email).

## Story

As an admin, I want one place («Информация в билете») to describe a walk, so that buyers get that information in their purchase email and in an automatic reminder before the walk, without me writing separate email texts.

## Current state

- «Письма» tab (`WalkEmailTab.tsx`) edits `purchaseEmailSubject/Body`, `emailSubject/Body`, `reminderDaysBefore`. Nothing sends them: they are only saved, copied, exported and validated.
- `sendOrderPaidMail` (`lib/payments/applyPaymentResult.ts`) sends `order-paid` via `sendMail` (`lib/mail.ts`); `sendMail` returns void and swallows errors.
- No reminder template, scheduler or sent-tracking exists. Deployed on a Selectel VPS (system cron available, server TZ may be UTC).

## What to build

### A. Admin UI and data cleanup
1. Remove the «Письма» tab (both sub-tabs «При покупке», «Напоминание») from `WalkEditForm` and the «Email» tab from `WalkNewForm`; delete `WalkEmailTab.tsx` and `walk-email-tab.module.css`. `WalkNewForm` gets the «Информация в билете» tab (same `WalkTicketInfoTab` as the edit form, all five fields + reminder selector), so both new and existing walks have it; its values are sent to `createWalkFull`.
2. Move the selector «За сколько дней до прогулки» (buttons 1-5, default 1) into the «Информация в билете» section. New help text: «Напоминание с информацией из билета отправляется за указанное количество дней до начала прогулки.»
3. Prisma migration dropping `Walk.purchaseEmailSubject`, `purchaseEmailBody`, `emailSubject`, `emailBody` (keep `reminderDaysBefore`). Remove the fields from create/update/copy actions, Excel export route, form state, `getPublishErrors` (purchase subject/body requirement) and `getEmailPairErrors`.
4. Update admin manual copy (`lib/admin/manualContent.ts` ~160, 161, 170, 200; `dev/specs/admin-manual/spec.md` ~28-29): no mention of the «Письма» tab; describe the reminder selector inside «Информация в билете».

### B. Purchase email (`order-paid`)
Keeps all current content. When the order contains exactly one walk, additionally renders the ticket-info sections, in this order, each omitted if empty/whitespace: «Дата и время» (`ticketDateTime`), «Место встречи» (`meetingPoint`), «Как добраться» (`directions`), «Сопровождение» (`accompaniment`), «Важная информация» (`importantInfo`). Multi-walk orders: no ticket-info sections (unchanged email).

### C. Reminder email (`walk-reminder`, new kind in `sendMail`)
- Subject: `Напоминание: «<Title>» — <день недели>, <D месяца> <YYYY>, <location>` e.g. `Напоминание: «Утиная прогулка» — понедельник, 14 декабря 2026, Парк Сокольники`. Date from `startsAt` in Europe/Moscow: lowercase full weekday, Russian genitive month, 4-digit year, no «г.». If location is empty, omit `, <location>`.
- Hero heading «Напоминание о прогулке»; body line «Прогулка уже через N дн.» with correct plural (1 → «завтра»; 2-4 → «через 2 дня»; 5 → «через 5 дней»; wording: «Прогулка уже через 2 дня.» / «Прогулка завтра.»).
- Contains everything from the purchase email (title, date/time, location, ticket count, button «Смотреть билеты» → `/tickets`, «Заказ: <id>») plus the ticket-info sections from B (always the single walk this reminder is about, even in multi-walk orders).
- Ticket count = sum of `quantity` of the order's items for that walk.

### D. Rich-text rendering of ticket info in emails (shared helper)
- HTML: all text escaped via `esc()`; `[text](url)` becomes `<a href="url">text</a>` only for `http:`/`https:` URLs (href escaped); any other scheme (`javascript:`, `data:`, relative) is rendered as the literal plain text `[text](url)` escaped. Line breaks preserved (`\n` → `<br>`).
- Plain-text part: `text (url)`; line breaks preserved; non-http links left as literal text.

### E. Reminder job
- Route `GET`/`POST` `app/api/cron/walk-reminders/route.ts`, `export const dynamic = 'force-dynamic'`. Auth: header `Authorization: Bearer <CRON_SECRET>`, compared with `crypto.timingSafeEqual` (length-checked). Missing/wrong header -> 401. `CRON_SECRET` unset/empty -> 500 `{ error }`, nothing queried or sent (never treat an empty secret as a match).
- Triggered hourly by system cron on the VPS; add the crontab line and env var to `dev/infrastructure.md` (e.g. `0 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/walk-reminders`).
- Response 200 `{ sent, skipped, failed }` (numbers).
- **Dedup field:** new nullable `OrderItem.reminderSentAt` (`@db.Timestamptz`). Placed on `OrderItem`, not `Order`, because one order can contain several walks and each needs its own flag. An order may hold several items for the same walk (ticket types), so the unit of work is the group (orderId, walkId): the claim updates all items of that group at once.
- **Claim (atomic):** `updateMany({ where: { orderId, walkId, reminderSentAt: null }, data: { reminderSentAt: now } })`; proceed to send only if `count > 0`. Two concurrent invocations: only one gets `count > 0` for a group.
- **Send outcome:** new `deliverMail` returns `Promise<boolean>` (true = accepted by provider; false = failed or skipped because `POSTBOX_KEY_ID` unset). `sendMail` stays `Promise<void>` and delegates to it. If the reminder send returns false or throws, release the claim (`reminderSentAt: null` for the group) so the next hourly run retries. Residual risk accepted: process crash between claim and send loses that reminder (at-most-once).
- **Eligibility** (all must hold, evaluated at run time `now`):
  - `walk.status = ACTIVE`; `order.status = PAID`; `order.user` not deleted (and has an email); items' `reminderSentAt` null.
  - `walk.startsAt > now`.
  - Window (exact hours, server-TZ independent): `N = reminderDaysBefore ?? 1`; **reminder moment** `D = startsAt − N×24h − 1h`; **deadline** `L = startsAt − 24h`. Eligible when `D <= now <= L`. With hourly runs this sends in the run one hour before exactly N days ahead (same clock hour), so the email always arrives at least N full days (and never less than 24h) before the start. A failed/missed run is retried by later runs until `L`; for N=1 the window is one hour, so a failed N=1 send is not retried (accepted).
  - Late purchase: if `order.paidAt >= D` the reminder is skipped (not marked sent; it stays ineligible on every run). The purchase email already covered it.
  - `daysLeft` in the email = Moscow calendar-day difference between `now` and `startsAt` (always >= 1 inside the window).
- No resend after the fact: changing `reminderDaysBefore` or `startsAt` after a reminder was sent does not trigger another one.

## Success criteria

Admin UI / cleanup
- [x] SC1: Edit and new walk forms render no «Письма» tab, no «При покупке»/«Напоминание» sub-tabs and no subject/body inputs.
- [x] SC2: «Информация в билете» exists in both the new and the edit form and shows «За сколько дней до прогулки» with buttons 1-5, default 1 on a new walk (and on an existing walk with null), selected value = stored `reminderDaysBefore` on edit, and the new help text exactly as in A2; the old help text is absent.
- [x] SC3: Publishing a walk no longer requires or validates any email subject/body; `getEmailPairErrors` no longer exists; other publish rules unchanged.
- [x] SC4: Create, update and copy walk actions neither read nor write the four dropped fields; `reminderDaysBefore` is still persisted and copied.
- [x] SC5: Walk Excel export has no columns for the four fields; other columns unchanged.
- [x] SC6: The Prisma migration drops exactly the four columns and adds `OrderItem.reminderSentAt`; `pnpm typecheck` passes with no references to the dropped fields (`Grep` for `purchaseEmail|emailSubject|emailBody` in app/lib/components/__tests__ returns nothing, except migration files).
- [x] SC7: Admin manual copy contains no reference to the «Письма» tab.

Rendering helper
- [x] SC8: `[Карта](https://example.com/a?b=1&c=2)` -> `<a href="https://example.com/a?b=1&amp;c=2">Карта</a>` in HTML and `Карта (https://example.com/a?b=1&c=2)` in text.
- [x] SC9: `[x](javascript:alert(1))` and `[x](data:...)` produce no `<a>`; rendered as escaped literal text.
- [x] SC10: `<script>alert(1)</script>` or `<b>` in any ticket-info field or link text is escaped in HTML output.
- [x] SC11: Newlines in a field become `<br>` in HTML and stay newlines in text.

Purchase email
- [x] SC12: Single-walk order with all five ticket-info fields set -> HTML and text contain all five sections in the specified order with their headings, plus all pre-existing content (title, date/time, location, count, «Смотреть билеты», «Заказ: id»).
- [x] SC13: Empty or whitespace-only fields are omitted, heading included; all five empty -> email identical in content to today's.
- [x] SC14: Multi-walk order -> no ticket-info sections.

Reminder email
- [x] SC15: Subject equals `Напоминание: «Title» — понедельник, 14 декабря 2026, Location` for `startsAt = 2026-12-14T07:00Z`; for `startsAt = 2026-12-14T22:30Z` (already 15 December in Moscow) the date part is `вторник, 15 декабря 2026`; empty location -> subject ends with `2026`.
- [x] SC16: Body has heading «Напоминание о прогулке» and, by Moscow days left: 1 «Прогулка завтра.», N=2 «Прогулка уже через 2 дня.», N=5 «Прогулка уже через 5 дней.».
- [x] SC17: Body contains every item listed in C (purchase-email content + ticket-info sections), ticket count summed over the walk's items, ticket-info rules from SC13 apply.

Job: auth
- [x] SC18: No/incorrect `Authorization` header -> 401, nothing queried, nothing sent. Correct bearer -> 200.
- [x] SC19: `CRON_SECRET` unset or empty -> 500 even when the request sends `Bearer ` (empty); nothing sent.

Job: eligibility (fake timers, `TZ=UTC` test run)
- [x] SC20: Walk on 14 Dec 12:00 Moscow, N=1 (D = 13 Dec 11:00, L = 13 Dec 12:00): now 13 Dec 10:59 -> not sent; 11:00 -> sent; 12:00 (first run) -> sent; 12:01 -> not sent.
- [x] SC21: N=3 -> not sent at 11 Dec 10:59, sent at 11 Dec 11:00 with `daysLeft = 3`.
- [x] SC22: `reminderDaysBefore = null` behaves as N=1.
- [x] SC23: Hourly runs from 13 Dec 00:00 for 36 hours send exactly one email per (order, walk).
- [x] SC24: Missed runs (N=3): first run at 12 Dec 20:00 Moscow still sends (`daysLeft = 2`); walk at 14 Dec 08:00 with first run at 13 Dec 09:00 -> not sent (less than 24h left); walk already started -> not sent.
- [x] SC25: Never sent less than 24h before the start: walk 14 Dec 08:00, run 13 Dec 23:00 -> not sent; walk later the same day -> not sent.
- [x] SC26: CANCELLED walk, and any non-ACTIVE walk -> not sent.
- [x] SC27: Order PENDING / EXPIRED / FAILED (any non-PAID) -> not sent.
- [x] SC28: Deleted user -> not sent.
- [x] SC29: Late purchase: `paidAt` after `D` -> not sent and `reminderSentAt` stays null; `paidAt` exactly at `D` -> not sent; one millisecond earlier -> sent.
- [x] SC30: Multi-walk order with two walks both in window -> two emails, each about its own walk and with its own ticket-info; only the walk in window gets one if the other is not; flags set per walk.
- [x] SC31: Order with two items (different ticket types) for the same walk -> exactly one email; count = sum of quantities; both items get `reminderSentAt`.

Job: dedup, failure, concurrency
- [x] SC32: After a successful send, `reminderSentAt` is non-null on the group's items and a second run sends nothing.
- [x] SC33: `sendMail` resolving false or throwing -> `reminderSentAt` reset to null, counted in `failed`, other orders in the same run still processed; next run retries.
- [x] SC34: Two concurrent invocations for the same group -> `sendMail` called once (the second claim gets `count = 0`).
- [x] SC35: After sending, admin changes `reminderDaysBefore` or `startsAt` (still in the future) -> next run sends nothing for that group.
- [x] SC36: New `deliverMail` (same args as `sendMail`) returns true on provider success, false on provider error or missing `POSTBOX_KEY_ID`, never throws. `sendMail` keeps returning `void` (delegates to `deliverMail`) so existing callers and tests are untouched. The reminder job uses `deliverMail`.

## Edge cases
- Server timezone is UTC: all day arithmetic uses Europe/Moscow; covered by SC15, SC20, SC23.
- All ticket-info fields empty: purchase email unchanged, reminder still sent (title, date/time, location, count, button).
- Walk with no location: subject omits the location part.
- Same walk appearing in several items of one order: SC31.
- Link in ticket info with trailing text, multiple links in one line, malformed `[text](` : malformed input stays literal escaped text, never throws.
- Dropped columns hold existing data: it is discarded by the migration (intentional; never used for sending).

## Error cases
- Bad/missing auth: 401, logged as a warning (never the header value; not an error, so no alert email). Missing `CRON_SECRET`: 500, no sends.
- Mail failure: claim released, logged, counted in `failed`; route returns **500** with the counts when `failed > 0` (so an external heartbeat that pings only on a 2xx notices it), 200 otherwise. *(Amended 2026-12-09 for cron monitoring.)*
- DB error in the job query: 500, nothing partially marked beyond rows already claimed-and-sent.
- `POSTBOX_KEY_ID` unset (dev): treated as failure -> claim released, so dev runs do not burn reminders.

## Out of scope
- Admin ability to edit email wording, preview or test-send emails.
- Resending reminders manually or after admin edits; per-user opt-out; unsubscribe link.
- SMS/push channels; a job queue or in-app scheduler; retries beyond the next hourly run.
- Reminders for orders paid before this deploy beyond what eligibility already yields (no backfill).
- Ticket-info markdown beyond `[text](url)` (no bold, lists, images).
- Changing `order-paid` subject or other existing copy.

## Technical notes
**Files likely affected:** `app/admin/walks/[id]/WalkEditForm.tsx`, `app/admin/walks/new/WalkNewForm.tsx`, `app/admin/walks/_sections/WalkEmailTab.tsx` (delete), `walk-email-tab.module.css` (delete), the «Информация в билете» section component (+ CSS), `app/admin/walks/_actions.ts`, `app/api/admin/walks/export/route.ts`, `prisma/schema.prisma` + new migration, `lib/mail.ts` (`sendMail` boolean, `orderPaidTemplate`, new `walkReminderTemplate`), new `lib/mail/` or `utils/` ticket-info renderer for email, `lib/payments/applyPaymentResult.ts` (load walk ticket-info fields), new `lib/reminders/sendWalkReminders.ts` + `lib/reminders/moscowDay.ts`, `app/api/cron/walk-reminders/route.ts`, `lib/admin/manualContent.ts`, `dev/specs/admin-manual/spec.md`, `dev/infrastructure.md`, `.env.example`.
**Tests:** edit `__tests__/admin/walks-actions.test.ts` (references `emailSubject` ~lines 111, 137) — **requires explicit human approval**; any other test touching the dropped fields likewise. New: mail templates, link renderer, reminder job, cron route, form tests.
**Constraints:** Prisma `select` only needed fields; use named constants (reminder default 1, tz `Europe/Moscow`); no Redis; follow the TDD gate (failing tests committed first); migration run via the project's `.env.production`-based Prisma config (see local build env notes).
**Dependencies:** Yandex Postbox (existing); system cron on the VPS; new env var `CRON_SECRET` (long random string; add to `.env.production`, `.env.example`, infrastructure doc).

## Monitoring amendment (2026-12-09)
- [x] SC37: A wrong or missing `Authorization` header logs one warning without the header value; no error-level log.
- [x] SC38: A run with `failed > 0` returns 500 with `{ sent, skipped, failed }`; a run with `failed = 0` returns 200.

## Resolved questions (human, 2026-12-09)
1. Reminder ticket count = sum of quantities for that walk only.
2. At-most-once on crash between claim and send is accepted; no stale-claim timeout.
3. Subject date includes weekday and year (see C, SC15).
4. No admin-visible indicator of sent reminders.
5. Editing `__tests__/admin/walks-actions.test.ts` to remove the dropped email fields is approved.
