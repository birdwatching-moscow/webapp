# Spec: alert-test-email

**Goal:** A SUPERADMIN presses «Отправить тестовое письмо» on `/admin/alerts` and sees at once whether the alert-email path works (Postbox configured, provider accepts the mail, recipient list non-empty), instead of learning it from a real failure.

## Code facts that shape this spec (verified 2026-12-12)

- **`/admin/alerts`** (`app/admin/alerts/page.tsx`, server component). `canEdit = isSuperAdmin(role)`; the recipients section renders `<AlertRecipientsForm>` for SUPERADMIN and a read-only `<ul>` plus a note for ADMIN. The page's own `readRecipients()` reads `prisma.alertRecipient.findMany({ select: { email: true } })` fresh and falls back to `fallbackAlertRecipients()` on empty or DB error. It is local to the page file, not exported.
- **`AlertRecipientsForm.tsx`** is a client component using `useTransition` and calling the server action directly (not `useActionState`). Its success message auto-hides via `showStatus`, which starts `setTimeout` synchronously in the handler, never in `useEffect` (the flake rule; the test uses `vi.useFakeTimers({ shouldAdvanceTime: true })` and `act`). Errors render in `<p role="alert" className={styles.formError}>`, success in `<p role="status" className={styles.formSuccess}>`. Both classes exist in `page.module.css`.
- **`saveAlertRecipients`** (`_actions.ts`, `'use server'`): `auth()`, then `isSuperAdmin(session.user.role)`, else `{ ok: false, error: 'Нет доступа' }`. Audit logger `createAppLogger('admin:audit')`; `log.warn('admin action: alert recipients changed', { actorId, oldCount, newCount })`, ids and counts only. It looks up the actor's `name` with `prisma.user.findUnique` for the email. State type is `{ ok: true, ... } | { ok: false, error: string } | null`.
- **`deliverMail`** returns `false` both when `POSTBOX_KEY_ID` is unset and on a provider error, so the two cannot be told apart from the result. Not configured: `warn 'mail not configured'`, **once per process** (`notConfiguredLogged`). Provider error: `error 'mail send failed'` with `kind` and a redacted error, written through the **mail logger** (console + BetterStack, never `alertSink`). One SES call carries all recipients in one `ToAddresses`: the provider accepts or refuses the whole message, so there is one boolean for N addresses. `true` means «accepted by Postbox», not «delivered».
- **Real alerts** (`lib/alertSink.ts`) fire only for `level === 'error'`, via `getAlertRecipients()` (in-memory cache). The cache is `null` until the first background load finishes, so a fresh process returns the **fallback** list for a moment even when the DB has a list. A test that used the cache would be wrong in exactly that window.
- **`fallbackAlertRecipients()`** never returns empty: `ALERT_EMAIL`, else `[ADMIN_EMAIL]`, where `ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'birdwatching@mail.ru'`. The UI cannot save an empty DB list (min 1). So a real «no recipients» state is practically unreachable. The check stays as a cheap guard (SC-5).
- **Addresses are already visible** on the page to **both** ADMIN (read-only list) and SUPERADMIN, so a result line that shows addresses discloses nothing new. We still show only the count (shorter, nothing to leak into screenshots).
- **`lib/rateLimit.ts`**: scopes are a closed `RATE_LIMITS` object (`checkRateLimit(key, scope)`), in-memory sliding window, only allowed hits are recorded, and a block logs `warn 'rate limited'` with the scope label only. There is no «alert test» scope yet; `checkout` is keyed by user id, the same pattern we need.
- **BetterStack queries that must not match** (`dev/infrastructure.md` §4): Error spike `level = 'error'` (>10/5 min), `"mail send failed"`, `'rate limited'` (>50/10 min). A quoted search is a substring match, so a message such as `test alert email send failed` **would** match `"mail send failed"` («e**mail send failed**»).
- **Manual:** `PERMISSION_MATRIX` (`lib/admin/manualContent.ts`) has **no row for editing alert recipients**, which is already SUPERADMIN-only. The «Алерты» section says nothing about SUPERADMIN. The drift guard (`manual-content.test.ts`) requires each SUPERADMIN-only row's `source` file to exist and contain `isSuperAdmin`; `app/admin/alerts/_actions.ts` qualifies. `manual-page.test.tsx` counts rows from `PERMISSION_MATRIX.length` dynamically, so a new row breaks nothing. `SUPERADMIN_ONLY_IDS` in `manual-content.test.ts` is a hard-coded list checked with `arrayContaining`, so extending it is additive.

## Decisions

1. **New mail kind `alert-test`** (not a reuse of `error-alert`). `error-alert`'s subject is `[origin] error in <scope>: <msg>`, which looks like a real incident and may trigger people's mail rules. The test subject is `[origin] ТЕСТ: проверка писем об ошибках`, the body says it is a test and needs no action. Same `origin` derivation as `errorAlertTemplate`, so recipients can see the right environment (staging vs production).
2. **Send with `deliverMail` directly**, never through `log.error` / `alertSink`. That would trip «Error spike» and bypass the 5-minute cooldown semantics, and it would also send *another* alert email.
3. **Recipients = fresh DB read, else fallback** (same logic as the page's `readRecipients`), not the cache. The test should answer «if I save this list, who gets mail», and must not depend on cache warm-up. Extract the page's `readRecipients` into `lib/alertRecipients.ts` as an exported `readAlertRecipients()` and use it from both the page and the action.
4. **Distinguish «not configured»** with a new exported `isMailConfigured()` in `lib/mail.ts` (`Boolean(process.env.POSTBOX_KEY_ID)`), also used inside `deliverMail`. The action checks it before sending, so the three outcomes (not configured / provider refused / ok) get different copy.
5. **Throttle:** new scope `alertTest: { maxRequests: 1, windowMs: ONE_MINUTE_MS }` in `RATE_LIMITS`, keyed by `actorId`. Per process, in memory, no Redis.
6. **BetterStack side:** the audit record `admin action: test alert email sent` (warn, scope `admin:audit`) is itself the probe for the log pipeline: the admin can find it in BetterStack Live tail by that message. No separate «test log» record (one record, one line to find). The page cannot confirm shipping (the logtail sink is fire-and-forget), so the UI does not claim it.
7. **Result is not auto-hidden.** It is diagnostic text that the admin may need to read twice, and it stays until the next press. No timers, so none of the timer-flake risk in new tests.

## What to build

1. `lib/mail.ts`: `MailKind` gets `'alert-test'`; `alertTestTemplate(data: { time, actorName })` and its `buildTemplate` case; exported `isMailConfigured()`.
   - Subject: `[<origin>] ТЕСТ: проверка писем об ошибках`.
   - Body (plain text and escaped HTML): «Это тестовое письмо. Его отправил <actorName> со страницы «Алерты» в <time МСК>. Если вы его получили, письма об ошибках работают. Ничего делать не нужно.»
   - No recipient list in the body.
2. `lib/alertRecipients.ts`: exported `readAlertRecipients(): Promise<{ list: string[]; fromAdmin: boolean }>`, moved from `page.tsx`. `page.tsx` imports it (no behaviour change).
3. `lib/rateLimit.ts`: scope `alertTest`.
4. `app/admin/alerts/_actions.ts`: `sendAlertTestEmail(): Promise<AlertTestState>`.
   - Order: `auth()` and `isSuperAdmin`, then throttle, then `isMailConfigured()`, then `readAlertRecipients()`, then actor name lookup, then `deliverMail`.
   - `AlertTestState = { ok: true; count: number } | { ok: false; code: 'forbidden' | 'throttled' | 'not-configured' | 'no-recipients' | 'send-failed' | 'error'; error: string }`.
   - Audit logs: SC-10.
5. `app/admin/alerts/AlertTestEmailButton.tsx` (new client component, `useTransition`): button «Отправить тестовое письмо», `role="status"` on success, `role="alert"` on failure. Rendered in the recipients section **only inside the `canEdit` branch** of `page.tsx`. Hint text under it: «Отправит тестовое письмо всем адресам из списка выше». ADMIN sees neither button nor hint.
6. `page.module.css`: spacing for the new block only; reuse `.formError`, `.formSuccess`, `.note`. Mobile-first, button full width on mobile (`fullWidth`), capped on desktop.
7. Docs: `lib/admin/manualContent.ts` new matrix row `alert-test-email` (`admin: false, superadmin: true`, source `app/admin/alerts/_actions.ts`, label «Алерты: отправить тестовое письмо получателям») and one `can` line in the «Алерты» section; `dev/infrastructure.md` §4 audit-log list gets the two new messages.

### Russian copy (exact)

| State | Text |
|---|---|
| ok | `Тестовое письмо принято почтовым сервисом. Адресов: N. Проверьте почту в течение минуты.` |
| not-configured | `Почта не настроена на этом сервере. Сообщите разработчикам.` |
| send-failed | `Почтовый сервис не принял письмо. Подробности в BetterStack: запись «mail send failed». Сообщите разработчикам.` |
| no-recipients | `Список получателей пуст: письма об ошибках некому отправлять.` |
| throttled | `Тестовое письмо уже отправляли. Повторите через N с.` |
| forbidden | `Нет доступа` (same as `saveAlertRecipients`) |
| error | `Не удалось отправить, попробуйте ещё раз` |
| pending | button label `Отправляем…`, disabled |

«Принято» is deliberate: it does not promise inbox delivery (spam, bounces); the admin confirms by opening the inbox.

## Success criteria

All server-side in `__tests__/admin/alert-test-email-action.test.ts` (mocks like `alert-recipients-action.test.ts`: `auth`, `prisma`, `@/lib/mail` with `deliverMail` and `isMailConfigured`, `appLogger`, a spy on `alertSink`; `_resetStoreForTesting()` in `beforeEach`).

- [ ] SC-1 (permissions): ADMIN, USER and no session -> `{ ok: false, code: 'forbidden', error: 'Нет доступа' }`; no `deliverMail`, no DB read, no log, **no throttle budget consumed** (a following SUPERADMIN call still succeeds).
- [ ] SC-2 (happy): SUPERADMIN, mail configured, DB list `[a, b]`, `deliverMail` -> `true`: `deliverMail` is called once with `kind: 'alert-test'`, `to` = both addresses, `data` containing `time` (parseable ISO) and `actorName`; result `{ ok: true, count: 2 }`.
- [ ] SC-3 (recipients source): the DB is read with `select: { email: true }`. An empty DB list sends to `fallbackAlertRecipients()`. A DB read error also sends to the fallback and does not fail the action. `getAlertRecipients` (cache) is never called.
- [ ] SC-4 (not configured): `isMailConfigured()` false -> `{ ok: false, code: 'not-configured' }`, `deliverMail` not called, no DB read.
- [ ] SC-5 (no recipients): a resolved empty list -> `code: 'no-recipients'`, `deliverMail` not called.
- [ ] SC-6 (provider refused): `deliverMail` -> `false` -> `code: 'send-failed'` with the BetterStack hint text. `deliverMail` rejecting (defensive) gives the same result, with no throw out of the action.
- [ ] SC-7 (throttle): a second call by the same actor within 60 s -> `code: 'throttled'`, `error` contains the remaining seconds (>= 1), `deliverMail` called once in total. A different actor id is not blocked. After 60 s (fake `Date.now`) it works again.
- [ ] SC-8 (no alert-path contamination): `alertSink` and every `log.error` are not called in any of the outcomes above. The kind passed is never `'error-alert'`.
- [ ] SC-9 (audit log, ok): exactly one `log.warn('admin action: test alert email sent', { actorId, recipientCount })` after a successful send, and none on failure.
- [ ] SC-10 (audit log, not sent): `not-configured`, `no-recipients` and `send-failed` write `log.warn('admin action: test alert email not sent', { actorId, reason })` (`reason` = the code). No logged message or context contains `@`, and no logged message contains `mail send failed` (it must not match the existing BetterStack alert).
- [ ] SC-11 (actor lookup): a missing actor row -> `code: 'error'` before sending; `actorName` goes into the mail, the actor **id** never does.
- [ ] SC-12 (template, `__tests__/lib/mail-alert-test.test.ts`): subject is `[<origin>] ТЕСТ: проверка писем об ошибках` and does not contain `error in`. Text and HTML both say it is a test and that no action is needed. `actorName` is HTML-escaped (`<script>` case). The body lists no recipient addresses. `deliverMail` with `kind: 'alert-test'` still returns `false` without `POSTBOX_KEY_ID`.
- [ ] SC-13 (`isMailConfigured`, same file): false when `POSTBOX_KEY_ID` is unset or empty, true when set.
- [ ] SC-14 (UI, `__tests__/admin/alert-test-email-ui.test.tsx`): SUPERADMIN sees the button «Отправить тестовое письмо» on the page; ADMIN sees neither the button nor the hint; the server action is not imported by the read-only branch.
- [ ] SC-15 (UI states): pressing the button calls the action once; while pending it is disabled and reads «Отправляем…». `{ ok: true, count: 2 }` shows the success copy in `role="status"`; each failure code shows its exact copy in `role="alert"`. The result is still on screen after 5 s (fake timers, no auto-hide). A new press clears the previous result first.
- [ ] SC-16 (page regression): `alert-recipients-page.test.tsx` and `alerts-page.test.tsx` pass with no assertion changed (they mock the page's `prisma` and `_actions`; add `sendAlertTestEmail` to the `_actions` mock factory if needed, mock-only). `readAlertRecipients` keeps the existing labels «Список задан в админке» / «Список по умолчанию на сервере».
- [ ] SC-17 (manual): `PERMISSION_MATRIX` has row `alert-test-email` with `admin: false, superadmin: true`; `'alert-test-email'` is added to `SUPERADMIN_ONLY_IDS` in `manual-content.test.ts`; the drift guard passes (source file contains `isSuperAdmin`); the «Алерты» section `can` mentions the button.
- [ ] SC-18 (docs, review): `dev/infrastructure.md` §4 audit-log list names `admin action: test alert email sent` and `... not sent` (`admin:audit`, ids and counts only) and says the first is the probe for the BetterStack pipeline.
- [ ] SC-P1: `pnpm test:run`, `pnpm typecheck`, `pnpm lint` exit 0. Failing tests are committed first as `test: ...`.

## Edge cases

- Fresh process, cache not loaded: the test uses the DB read, so it is correct (Decision 3).
- Double click: the button is disabled while pending, and the throttle stops a second send anyway.
- Several server processes: the throttle is per process, so the worst case is one test per minute per process. Acceptable.
- Two SUPERADMINs press at once: each has their own budget (key = actor id); both mails are sent. Acceptable (a SUPERADMIN-only, 1/min action).
- Recipient list edited right before pressing: the DB read is fresh; no cache staleness.
- The page was rendered before another SUPERADMIN changed the list: the test goes to the **current** DB list, which may differ from what the page shows. Only the count is shown, so it cannot mislead with stale addresses.
- Role downgraded after the page loaded: the action re-checks the session (SC-1).
- `ALERT_EMAIL` with only whitespace or commas: `fallbackAlertRecipients()` already falls through to `ADMIN_EMAIL`.

## Error cases

- Postbox key missing -> `not-configured` (no provider call, no log from `deliverMail`; our audit warn records it).
- Provider error (bad key, suspended sending, SES rejects an address) -> `send-failed`; `deliverMail` itself logs `error 'mail send failed'` with `kind: 'alert-test'`. **This is expected:** it fires the existing BetterStack «Email sending failed» alert (> 0 in 10 min) and counts once toward «Error spike». It is a real failure signal, so we do not suppress it.
- DB read failure -> fallback list, then the normal flow. Actor lookup failure -> `error`.
- Any unexpected exception in the action -> `{ ok: false, code: 'error' }`, never thrown to the client.

## Security and privacy

- Authorization is server-side in the action (`isSuperAdmin`); hiding the button is not the control. Server actions are public POST endpoints, so SC-1 covers ADMIN, USER and anonymous.
- The recipient is never client-supplied: the action takes no arguments, so it cannot be used to mail arbitrary addresses (no open relay).
- Throttle (1/min per actor) bounds mail volume to the alert recipients and Postbox reputation (bounce/complaint rates, see §5 of `dev/infrastructure.md`).
- Logs carry `actorId`, a count and a reason code only, never addresses or names. The mail body contains the actor's display name, as `alert-recipients-changed` already does, and no address list.

## Out of scope

- Delivery confirmation (open or bounce tracking); a per-recipient result; choosing recipients; sending to an address typed into the page.
- Testing the BetterStack alert rules or email themselves; showing whether the log shipped.
- A cron or scheduled self-test.
- Redis or cross-process throttling.
- Adding a row for the already-existing «edit alert recipients» permission (see O-3).

## Technical notes

**Files likely affected:** `lib/mail.ts`, `lib/alertRecipients.ts`, `lib/rateLimit.ts`, `app/admin/alerts/_actions.ts`, `app/admin/alerts/page.tsx`, new `app/admin/alerts/AlertTestEmailButton.tsx`, `app/admin/alerts/page.module.css`, `lib/admin/manualContent.ts`, `dev/infrastructure.md`. Tests: new `__tests__/admin/alert-test-email-action.test.ts`, `__tests__/admin/alert-test-email-ui.test.tsx`, `__tests__/lib/mail-alert-test.test.ts`; additive edits in `__tests__/admin/manual-content.test.ts` (and mock-only in the two alerts page tests if the `_actions` mock factory needs it). No schema change, no migration, no new env var.
**Constraints:** `useTransition`, no timers, no `'use client'` outside the button component; named constants for the throttle window and for the Russian copy; the action takes no input; `mail` logger and `alertSink` stay untouched.
**Dependencies:** none new.

## SC to test mapping

| SC | Test file |
|---|---|
| 1-11 | `__tests__/admin/alert-test-email-action.test.ts` |
| 12-13 | `__tests__/lib/mail-alert-test.test.ts` |
| 14-15 | `__tests__/admin/alert-test-email-ui.test.tsx` |
| 16 | existing `alert-recipients-page.test.tsx`, `alerts-page.test.tsx` (unchanged assertions) |
| 17 | `__tests__/admin/manual-content.test.ts` (and `manual-page.test.tsx`, unchanged) |
| 18 | doc review |
| P1 | command exit codes |

## Open questions (recommended answer each)

- **O-1.** Reuse `error-alert` or a new `alert-test` kind? Recommend the new kind (Decision 1): the subject and body must clearly say «test».
- **O-2.** Recipients from the fresh DB read or from the alert cache? Recommend the fresh DB read (Decision 3), which requires moving `readRecipients` into `lib/`. The alternative (the cache) is wrong right after a deploy.
- **O-3.** Should this spec also add the missing `PERMISSION_MATRIX` row for «edit alert recipients» (existing SUPERADMIN-only behaviour, not documented in the manual)? Recommend yes, one extra row `alert-recipients` with the same source file. It is a three-line docs fix, but it is outside this story, so please confirm.
- **O-4.** Extra BetterStack probe record (`info` «test alert»)? Recommend no: the `admin:audit` warn already ships (Decision 6). Add one only if you want a record that cannot be confused with an audit event.
- **O-5.** Throttle 1 per minute per actor, or longer? Recommend 1/min.
- **O-6.** Log the «not sent» outcomes (SC-10) or only the success? Recommend log both: a failed test is useful in BetterStack next to the `mail send failed` error. The wording is chosen so it cannot match that alert.
- **O-7.** Should the page lead text (page.tsx) also mention the button for SUPERADMIN, or only the hint under it? Recommend only the hint (no `page.tsx` copy tests to update).

## Decisions (Gate 1, 2026-12-12)
All recommended answers to the open questions are accepted (O-1 to O-7), including O-3: add the missing «edit alert recipients» SUPERADMIN-only row to the manual.
