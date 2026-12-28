# Spec: open-issues-digest

**Goal:** Once a day the alert recipients get one email listing every payment issue that has been open for more than 24 hours, so a flagged order is not forgotten now that each mismatch/oversell emails only once. Nothing is sent when there are none.

## Code facts that shape this spec (verified 2026-12-12)

- **"Open"** = `paymentIssue != null && paymentIssueResolvedAt == null` (`isPaymentIssueOpen` in `lib/admin/paymentIssue.ts`; the same filter as a Prisma `where` in `findOpenIssues`, `app/admin/orders/OpenIssuesTable.tsx`). `/admin/orders` lists them newest first, max 50, with the buyer email. `/admin/orders/[id]` shows the issue and the resolve form. Resolving writes `paymentIssueResolvedAt` (`app/admin/orders/_actions.ts`), so a resolved order drops out of the digest on its own.
- **There is no flagged-at column.** `Order` has `paymentIssue`, `paymentIssueResolvedAt/ById/Resolution`, `createdAt`, `updatedAt`. `paymentIssueData` (`applyPaymentResult.ts`) writes only the text and clears the resolution when the text changes.
- **`updatedAt` is unusable.** It is `@updatedAt`, so Prisma bumps it on every `order.update`, including the same-text rewrite that `mismatch-alert-repeats` Decision 2 deliberately keeps (webhook redelivery), and on `markAwaitingPayment`, the PAID transition and resolve. "Open since `updatedAt`" would restart the 24 h on a redelivery.
- **`createdAt` is never later than the flag time.** An issue is written only for an order that already exists, by the webhook or by the job (job window: order created 20 min to 48 h ago). So `createdAt <= flagTime`: using `createdAt` can list an issue **earlier** than 24 h after flagging (typically minutes early; worst case a late webhook), but **never later**, so nothing is silently skipped. An early reminder is harmless: the immediate alert already went out.
- **Cron pattern** (`app/api/cron/reconcile-payments/route.ts`): `CRON_SECRET` env check (500 `Not configured` + `log.error`), `isAuthorizedCronRequest` (401 + `log.warn`), `try/catch` (500 `Internal error` + `log.error`), `GET` and `POST` share `handle`, `runtime = 'nodejs'`, `dynamic = 'force-dynamic'`. The crontab line pings a BetterStack heartbeat only on 2xx (`curl --fail-with-body ... &&`). Heartbeats for reconcile are created by hand (not in `scripts/ops/betterstack-setup.mjs`; its test pins five heartbeats).
- **Time zone.** The walk-reminder job runs hourly, so `dev/infrastructure.md` says the server TZ does not matter. A **daily** line does depend on the server TZ for the clock hour. Moscow has no DST (UTC+3 fixed), so an hour can be fixed once the server TZ is known (see O-4).
- **Mail.** `deliverMail({ to, kind, data })` (`lib/mail.ts`) returns `false` both when `POSTBOX_KEY_ID` is unset (logs `mail not configured` at warn, once per process) and when SES fails (logs `mail send failed` at error via its own logger, which bypasses `alertSink`). `data` is `Record<string, string>`. `buildTemplate` is an exhaustive `switch` over `MailKind`, so a new kind needs a new case. Existing helpers: `appUrl()`, `esc`, `emailHtml`, `rowHero`, `rowBody`, `rowNote`, `rowButton`, `formatMoscowDayMonth/Time`, `ticketPlural`/`daysPlural` pattern for Russian plurals. Subject origin pattern: `[${origin}] ...` (`errorAlertTemplate`, `alertTestTemplate`).
- **Recipients.** `readAlertRecipients()` (`lib/alertRecipients.ts`) reads the DB, falls back to `ALERT_EMAIL`/`ADMIN_EMAIL`, never throws; returns `{ list, fromAdmin }`.
- **Do not use `log.error`/`alertSink` to send the digest.** `error` level trips «Error spike» (>10 per 5 min) and the 5 min per-`scope:msg[0..60]` cooldown would swallow a second digest; the content is a list, not an error.
- **Support reference.** `makeSupportReference(orderId)` = `BW-` + last 4 hex chars of the id, not unique. List it for recognition, plus the full link for the unambiguous id.
- **Privacy.** The issue text is built in `applyPaymentResult` (amounts, walk ids, minutes late; no buyer data). `findOpenIssues` selects `user.email`; the digest must not.
- Alerts docs: `lib/admin/alertsContent.ts` (`ALERT_GROUPS`; heartbeats under «Сайт и сервер», site emails under «Письма от сайта»); `__tests__/admin/alerts-page.test.tsx` pins the full name list in order (`EXPECTED_ALERTS`, `SITE_EMAILS`) and `when.length + action.length < 320`.

## Decisions

1. **"Open longer than 24 h" = open and `createdAt <= now - 24 h`. No migration.** Rejected: `updatedAt` (resets, see facts). Rejected for this iteration: a `paymentIssueFlaggedAt` column (exact, but needs a migration, a change to `paymentIssueData`, and breaks exact-shape assertions on its data in `applyPaymentResult*` tests; see Alternative below). The email wording says «Заказ создан …», not «открыт с …», so it never claims an exactness it lacks.
   - *Alternative if exactness is required (O-1):* hand-written migration `ALTER TABLE "Order" ADD COLUMN "paymentIssueFlaggedAt" TIMESTAMPTZ;`, backfill `UPDATE "Order" SET "paymentIssueFlaggedAt" = "updatedAt" WHERE "paymentIssue" IS NOT NULL;`, `CHECK (("paymentIssue" IS NULL) OR ("paymentIssueFlaggedAt" IS NOT NULL))` only after the backfill, set in `paymentIssueData` when the text changes (and not on the same-text rewrite). Would be a separate spec.
2. **No idempotency marker.** Schedule once a day; a manual second call sends a second email. A DB marker needs a table/column; an in-memory flag resets on restart and gives false safety. The digest is a reminder, a duplicate is harmless. A failed run (500, no heartbeat) is not retried until the next day.
3. **Pure job + thin route**, like reconcile: `lib/jobs/sendOpenIssuesDigest.ts` exports `sendOpenIssuesDigest(now: Date)`; the route does auth/status/logging only.
4. **Query:** `where` = shared open-issue filter `{ paymentIssue: { not: null }, paymentIssueResolvedAt: null }` plus `createdAt: { lte: now - 24 h }`; `count` for the total, `findMany` `orderBy: createdAt asc` (oldest first), `take: OPEN_ISSUES_DIGEST_MAX_LISTED`, `select: { id, createdAt, paymentIssue }` only. Put the open filter in `lib/admin/paymentIssue.ts` as one exported constant and use it in `findOpenIssues` too (equal value, so its tests stay green) to avoid two definitions of "open".
5. **One email, one `deliverMail` call** with `to` = `readAlertRecipients().list`, new `MailKind` `'open-issues-digest'`. The list is capped at `OPEN_ISSUES_DIGEST_MAX_LISTED = 20` (constants in `lib/constants.ts`: that, and `OPEN_ISSUES_DIGEST_MIN_AGE_HOURS = 24`); the rest is «и ещё N» with a link to `/admin/orders` (where «Требуют проверки» is the default view).
6. **Content** (Russian). Subject `[<origin>] Требуют проверки: N заказов` (N = total, plural: заказ / заказа / заказов). Hero «Требуют проверки», subtitle with N. Per order: `BW-XXXX`, short id (first 8 chars), the issue text, «Заказ создан <дата, время (МСК)>», link `${APP_URL}/admin/orders/<id>`. Plain-text part mirrors the list. No buyer email/name/phone, no ticket details. Data is passed as strings: `total`, `now` (ISO), `items` (JSON array of `{ id, issue, createdAt }`).
7. **Send failure and mail not configured are the same outcome:** `deliverMail` false → route 500 `{ error: 'Send failed', open, listed }`, `log.warn('open payment issues digest not sent', { open, listed })` (warn: `mail send failed` is already an error elsewhere; a second error would double-alert). No heartbeat ping, so a broken digest is noticed within a day. Local dev without Postbox therefore returns 500, same as walk reminders.
8. **Logging:** on success `log.info('open payment issues digest sent', { open, listed, orderIds })` (ids only, no issue text). It matches none of the BetterStack queries in `dev/infrastructure.md` §4 (does not start with `payment amount mismatch`, `payment reconciled`, `walk oversold`, `webhook`). Nothing logged when there are zero.
9. **Cron/heartbeat:** daily; heartbeat `open-issues-digest-staging` / `open-issues-digest-prod`, period 1 day, grace 2 h, created by hand (same precedent as `payment-reconcile-*`; `betterstack-setup.mjs` and its test stay untouched). The heartbeat is pinged on every 2xx, including the "nothing to send" day.

## What to build

1. `lib/constants.ts`: `OPEN_ISSUES_DIGEST_MIN_AGE_HOURS = 24`, `OPEN_ISSUES_DIGEST_MAX_LISTED = 20`.
2. `lib/admin/paymentIssue.ts`: exported open-issue `where` constant; `findOpenIssues` uses it.
3. `lib/jobs/sendOpenIssuesDigest.ts`: returns `{ open: number; listed: number; sent: boolean }`. `open === 0` → no recipients lookup, no mail, `sent: false`. Else builds `items`, calls `deliverMail`, returns `sent` from its result.
4. `app/api/cron/open-issues-digest/route.ts` (`GET|POST`, logger scope `cron:open-issues-digest`). Statuses: 401 wrong/missing header, 500 `Not configured` (no `CRON_SECRET`), 500 `Internal error` (throw; `log.error`), 500 send failed (Decision 7), 200 `{ open, listed, sent }` otherwise.
5. `lib/mail.ts`: `MailKind` + `'open-issues-digest'`, `openIssuesDigestTemplate` (escape every interpolated string with `esc`; the issue text is stored data), `case` in `buildTemplate`, a plural helper for «заказ».
6. Docs: `lib/admin/alertsContent.ts` (below), `lib/admin/manualContent.ts` (near line 336: one sentence «Раз в сутки на почту алертов приходит список заказов, которые ждут проверки больше суток»), `dev/infrastructure.md` (new section «Open issues digest cron» after «Payment reconciliation cron», heartbeat rows in §3, crontab lines, `Heartbeat` list note that it is created by hand).
   - `alertsContent` «Сайт и сервер», after `payment-reconcile-...`: name `open-issues-digest-staging / open-issues-digest-prod`; when «Больше суток не запускалась ежедневная проверка заказов, требующих проверки, или она закончилась ошибкой.»; action «Напоминания о забытых заказах не придут. Сообщите разработчикам.»
   - `alertsContent` «Письма от сайта», before the catch-all `… failed (другие ошибки)`: name `Требуют проверки: N заказов`; when «Раз в сутки, если есть заказы с проблемой оплаты, которые не отмечены решёнными больше суток.»; action «Откройте каждый заказ по ссылке из письма, разберитесь и отметьте проблему решённой. Если решённых нет — письма не будет.» (`when + action < 320`).
   - Update the existing mismatch entry copy (see Contradictions): keep «один раз», `Заказы`, `/решённ/`; append that unresolved orders are repeated in a daily list.
7. `dev/infrastructure.md` crontab (daily, example 09:00 Moscow; hour set per server TZ, O-4):
   ```
   0 9 * * * curl -sS --fail-with-body -X POST -w "\n" -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/open-issues-digest >> /home/deploy/cron-open-issues-digest.log 2>&1 && curl -fsS -m 10 https://uptime.betterstack.com/api/v1/heartbeat/<open-issues-digest-staging-id> > /dev/null
   ```
   Production: port `3001`, `.cron-walk-reminders-prod`, `cron-open-issues-digest-prod.log`, `open-issues-digest-prod` heartbeat.

## Success criteria

- [ ] SC-1: with 2 open orders older than 24 h, `sendOpenIssuesDigest` calls `deliverMail` once with `kind: 'open-issues-digest'`, `to` = the recipients from `readAlertRecipients().list`, and returns `{ open: 2, listed: 2, sent: true }`.
- [ ] SC-2: with no qualifying order, `deliverMail` and `readAlertRecipients` are not called; returns `{ open: 0, listed: 0, sent: false }`.
- [ ] SC-3: the Prisma `where` equals the open filter plus `createdAt: { lte: now - 24 h }` (boundary: exactly 24 h old is included, 23 h 59 min is not); `orderBy` `createdAt asc`; `select` is exactly `{ id, createdAt, paymentIssue }`.
- [ ] SC-4: a resolved issue (`paymentIssueResolvedAt` set) and an order with `paymentIssue: null` are excluded (asserted via the shared filter constant: `paymentIssueResolvedAt: null`, `paymentIssue: { not: null }`).
- [ ] SC-5: with 25 qualifying orders, 20 are listed, `total` = 25, `listed` = 20, the email says «и ещё 5» and links to `/admin/orders`.
- [ ] SC-6: the subject is `[<origin>] Требуют проверки: N заказов` with correct plural for 1, 2, 5, 11, 21 (`заказ`, `заказа`, `заказов`, `заказов`, `заказ`); N is the total, not the listed count.
- [ ] SC-7: html and text both contain, for each listed order: `BW-XXXX` (`makeSupportReference`), the issue text, the creation time in Moscow time, and the link `${APP_URL}/admin/orders/<id>` (no trailing-slash duplicate).
- [ ] SC-8 (privacy): neither the query `select` nor the email contains `user`, buyer email, buyer name or phone; an issue text containing `<script>` is HTML-escaped in the html part.
- [ ] SC-9: `deliverMail` returning `false` → job returns `sent: false` with `open > 0`; route answers 500 `{ error: 'Send failed', open, listed }`, logs `warn` `open payment issues digest not sent`, no `log.error`.
- [ ] SC-10: success path logs `info` `open payment issues digest sent` with `{ open, listed, orderIds }` (ids only, no issue text); route answers 200 `{ open, listed, sent: true }`; zero path answers 200 `{ open: 0, listed: 0, sent: false }` with no info log.
- [ ] SC-11 (route auth): no `CRON_SECRET` → 500 `Not configured` + one `log.error`, job not run; wrong/missing header → 401 + `log.warn`, job not run; `GET` and `POST` both work; job throws → 500 `Internal error` + `log.error`.
- [ ] SC-12: the digest is sent through `deliverMail` only: no `log.error` and no `alertSink` call on the success path.
- [ ] SC-13 (docs/copy): `ALERT_GROUPS` contains the heartbeat entry (after `payment-reconcile-...`) and the site-email entry (before `… failed (другие ошибки)`); each `when + action < 320`; the mismatch entry still has «один раз», `Заказы`, `/решённ/`.
- [ ] SC-14 (docs, review): `dev/infrastructure.md` has the cron section, both heartbeat rows (period 1 day, grace 2 h) and both crontab lines; the manual has the one-sentence note.
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests committed first as `test: ...`.

## Edge cases

- Issue flagged 23 h ago, order created 30 h ago: listed (createdAt rule, Decision 1); the email shows the creation time, not the flag time.
- Issue resolved between the query and the send: still listed once in that email; next day it is gone.
- Exactly one open order: subject `... Требуют проверки: 1 заказ`.
- Re-opened issue (changed text after a resolve, `paymentIssueData`): listed again once older than 24 h by `createdAt`, usually immediately; acceptable.
- Recipient list empty in DB: fallback `ALERT_EMAIL`/`ADMIN_EMAIL` (same as alerts).
- The same job run twice in one day (manual call): two emails (Decision 2).
- Staging and prod both send to their own recipients; subject origin tells them apart.
- Order status irrelevant (`PENDING`, `FAILED`, `PAID` with oversell all count).

## Error cases

- DB down: job throws → 500 `Internal error`, `log.error` (alert email, may itself fail), heartbeat not pinged.
- Postbox down or unconfigured: Decision 7.
- `readAlertRecipients` cannot throw (falls back); `deliverMail` cannot throw (returns false).
- Malformed `items` JSON in the template: not reachable (built by the job); the template still must not throw on an empty list (renders no rows).

## Out of scope

- A `paymentIssueFlaggedAt` column or any migration (Decision 1 alternative).
- Idempotency marker, per-recipient state, escalation, weekly digest, unsubscribe.
- Showing buyer email, amounts in a separate field, status badges.
- Changing `findOpenIssues` ordering/limits, or the `/admin/orders` page.
- Creating the BetterStack heartbeats in `betterstack-setup.mjs`.
- Telegram or any channel other than email.

## Technical notes

**Files likely affected:** `lib/constants.ts`, `lib/admin/paymentIssue.ts`, `app/admin/orders/OpenIssuesTable.tsx` (use the shared filter), `lib/jobs/sendOpenIssuesDigest.ts` (new), `app/api/cron/open-issues-digest/route.ts` (new), `lib/mail.ts`, `lib/admin/alertsContent.ts`, `lib/admin/manualContent.ts`, `dev/infrastructure.md`.
**Constraints:** no migration, no new dependency; Prisma `select` only the three fields; named constants (24, 20); mobile/CSS not involved; email styling reuses the existing row helpers.
**Dependencies:** `resolve-payment-issues` and `mismatch-alert-repeats` merged.

## SC to test mapping

| SC | Test file |
|---|---|
| 1-5, 9, 12 | `__tests__/lib/sendOpenIssuesDigest.test.ts` (new; mock `@/lib/prisma`, `@/lib/mail`, `@/lib/alertRecipients`) |
| 6-8 | `__tests__/lib/mail-open-issues-digest.test.ts` (new; style of `mail-alert-test.test.ts`) |
| 9-11 | `__tests__/api/cron-open-issues-digest.test.ts` (new; style of `cron-reconcile-payments.test.ts`) |
| 13 | `__tests__/admin/alerts-page.test.tsx` (names added, see table) |
| 14 | doc review |
| P1 | command exit codes |

## Existing assertions that could be affected

| Test | Assertion | Effect | Needs human OK? |
|---|---|---|---|
| `__tests__/admin/alerts-page.test.tsx` `EXPECTED_ALERTS` (line 32) | full ordered name list | **Breaks by design**: add `open-issues-digest-staging / open-issues-digest-prod` after `payment-reconcile-...` | **Yes** |
| same file, `SITE_EMAILS` (line 17) | ordered list of the site-email group | **Breaks by design**: add `Требуют проверки: N заказов` before `… failed (другие ошибки)` | **Yes** |
| same file, `< 320`, «один раз», `/решённ/`, `Заказы` | length and content of mismatch/oversell entries | Stay green if the appended copy keeps them (trim a word if over 320) | No |
| `__tests__/scripts/betterstack-setup.test.ts` line 36 | five heartbeats | Unaffected: new heartbeat is manual | No |
| `__tests__/lib/mail*.test.ts` | per-kind template tests | Additive; none enumerates every `MailKind` (verify at implementation) | No |
| `app/admin/orders` open-issues tests | `findOpenIssues` `where` | Stay green: same value from the shared constant | No (verify) |
| `__tests__/api/cron-reconcile-payments.test.ts` | reads `dev/infrastructure.md`? (`readFileSync` imported) | Check it does not pin sections that this spec reorders | No (verify) |

## Contradictions found

- **`mismatch-alert-repeats` O-6** put «Письмо приходит один раз» into the mismatch entry so an admin does not wait for a reminder. A reminder now exists, so that copy would be misleading unless amended: «Письмо приходит один раз; если проблема не отмечена решённой, раз в сутки придёт список». That spec's Out of scope «A periodic reminder» is exactly this follow-up.
- **"Open longer than 24 h"** cannot be measured exactly from the schema; `updatedAt` looks usable but is reset by the kept same-text rewrite (Decision 1).
- The infrastructure doc says the server TZ does not matter; that is true only for the hourly jobs, not for a daily clock-hour line.

## Open questions (recommended answer each)

- **O-1.** Age basis: `createdAt` (no migration, may remind early, never late), or a new `paymentIssueFlaggedAt` column (exact, migration + backfill from `updatedAt`, own spec)? Recommend **`createdAt`**.
- **O-2.** Send to all recipients in one email (addresses visible to each other, as in the alert-recipients-changed mail), or one per recipient? Recommend **one email** (they are one team list).
- **O-3.** Accept a duplicate email on a manual repeat call (no DB marker)? Recommend **yes**.
- **O-4.** Hour and server TZ: what is the server time zone? Recommend **09:00 Moscow**; if the server is UTC the line is `0 6 * * *`. Confirm with `timedatectl` on staging and prod before writing the lines.
- **O-5.** Heartbeat period 1 day / grace 2 h, created by hand, names `open-issues-digest-staging|prod`? Recommend **yes**.
- **O-6.** Mail not configured or send failure → 500 (no heartbeat ping), `warn` log only? Recommend **yes**.
- **O-7.** Listing cap 20, oldest first? Recommend **yes** (the oldest are the most forgotten).
- **O-8.** Approve the two changed assertions in `alerts-page.test.tsx` (`EXPECTED_ALERTS`, `SITE_EMAILS`)? Recommend **yes**.
- **O-9.** Add the one-sentence note to the admin manual (`manualContent.ts`)? Recommend **yes**.

## Human tasks (after merge, not code)

1. Create heartbeats `open-issues-digest-staging` and `open-issues-digest-prod` (period 1 day, grace 2 h) in BetterStack; pause prod while it is stopped.
2. Check the server time zone, then add the crontab lines on staging (and prod when it launches).
3. Test once manually: `curl -sS -w "\n%{http_code}\n" -X POST -H @/home/deploy/.cron-walk-reminders http://127.0.0.1:3000/api/cron/open-issues-digest` → `200` and `{ open, listed, sent }`.

## Decisions (Gate 1, 2026-12-12)
All recommended answers accepted (O-1 to O-9), including O-8: `alerts-page.test.tsx` `EXPECTED_ALERTS` and `SITE_EMAILS` each gain the new entry.
