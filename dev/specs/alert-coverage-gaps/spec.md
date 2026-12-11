# Spec: alert-coverage-gaps (items 1 and 2)

**Goal:** Every unhandled server error and every mail-send failure reaches BetterStack (and, for unhandled errors, the alert-recipient email) instead of only the server console.

## What to build

1. **Global `onRequestError`** exported from `instrumentation.ts`. It logs unhandled request errors through `createAppLogger('request-error')` at error level, so they reach the alert email (`alertSink`, 5-min cooldown per scope+msg) and BetterStack. This closes gaps A, B, D and E from the handoff.
2. **Mail failure logging** in `lib/mail.ts`. A dedicated logger replaces `console.error('[mail] send failed:', err)`. Its sink is the default console sink plus `createLogtailSink()` only, so it never emails an alert. This closes gaps C and F.
3. **BetterStack alert «Email sending failed (staging)»**, documented in `dev/infrastructure.md`, `lib/admin/alertsContent.ts` and `EXPECTED_ALERTS`.

## Success criteria

**onRequestError (`__tests__/instrumentation.test.ts`)**
- [ ] SC-1: `onRequestError` is exported and its type satisfies `Instrumentation.onRequestError` from `next`.
- [ ] SC-2: With `NEXT_RUNTIME !== 'nodejs'` (`'edge'` or unset) it does nothing: it does not import `@/lib/appLogger` and does not log.
- [ ] SC-3: With `NEXT_RUNTIME === 'nodejs'` and an `Error` it calls `createAppLogger('request-error')` and then `error('unhandled server error in <routePath>', ctx)`. `routePath` comes from `errorContext.routePath` (e.g. `/api/auth/verify-login-code`). The message contains no ids and no query string.
- [ ] SC-4: The context contains `method` (`request.method`), `routeType`, `routerKind`, `digest` (only if `error.digest` is a string), and `err` (the Error instance: name, message, stack are serialised by the logger).
- [ ] SC-5: A non-Error thrown value (string, number, `null`, `undefined`, plain object) is logged. The context holds `err` as `new Error(String(value))`, or a safe stringified form for objects. The handler does not throw.
- [ ] SC-6: Ignored, with no log call: errors whose `digest` is `NEXT_NOT_FOUND`, starts with `NEXT_HTTP_ERROR_FALLBACK;`, starts with `NEXT_REDIRECT;`, or equals `DYNAMIC_SERVER_USAGE` or `BAILOUT_TO_CLIENT_SIDE_RENDERING`. One test per digest/prefix. A digest such as `1234567` (Next's hash for real errors) is still logged.
- [ ] SC-7: Privacy. For a request with `path: '/reset-password?token=SECRET123&email=a@b.ru'`, headers `{ cookie: 'session=COOKIE123', authorization: 'Bearer BEARER123' }` and an error whose message is generic, none of `SECRET123`, `a@b.ru`, `COOKIE123`, `BEARER123` appears in the JSON of any record or call argument. Only `routePath` is used. `request.path` and `request.headers` are never read into the context.
- [ ] SC-8: The handler never throws or rejects: if the dynamic import fails, `createAppLogger` throws, or `error()` throws, the returned promise still resolves (the failure is swallowed, optionally with a plain `console.error`).
- [ ] SC-9: Routes that catch and log their own errors are not changed in this branch (no double alerts, no new try/catch).

**mail (`__tests__/lib/mail-logging.test.ts`)**
- [ ] SC-10: When the SES client rejects, `deliverMail` returns `false`, does not throw, and logs exactly one record: `level: 'error'`, `scope: 'mail'`, `msg: 'mail send failed'`. `sendMail` resolves to `undefined`.
- [ ] SC-11: The record context contains `kind`, `errorName` (provider error name), `statusCode` (`err.$metadata.httpStatusCode` when present, otherwise absent), and `errorMessage`. It contains no `stack` and no `err` object.
- [ ] SC-12: Privacy. Send with `to: 'secret.person@example.com'` and `data` containing a code (`'482915'`), a link (`'https://x.ru/reset/TOKEN987'`) and a name. The SES rejection message includes the recipient address (as SES does for «Email address is not verified»). None of the recipient, code, link, name, subject or body text appears in any record. Email-like substrings in `errorMessage` are replaced with `[email]`.
- [ ] SC-13: `alertSink` is never invoked and `mail.ts` does not import `@/lib/appLogger`. Test: mock `@/lib/alertSink` and assert zero calls after a failure. A static check also asserts that the source of `lib/mail.ts` does not contain `appLogger`.
- [ ] SC-14: The sink includes the logtail sink. With `LOGTAIL_TOKEN` and `LOGTAIL_INGESTING_HOST` set and `fetch` stubbed, a failure POSTs one payload with `message: 'mail send failed'`. Without those variables, nothing is POSTed and the console sink still receives the record.
- [ ] SC-15: A failing `kind: 'error-alert'` send logs `mail send failed`, returns `false`, and causes no further `sendMail` call (no recursion; `sesClientSendSpy` is called exactly once).
- [ ] SC-16: If building the template throws (e.g. an unknown kind), it is handled the same way: `false` plus one `mail send failed` record, and no throw.
- [ ] SC-17: With `POSTBOX_KEY_ID` unset, `deliverMail` returns `false`, does not call SES, and logs `mail not configured` at `warn` level, scope `mail`, once per process. A second and third call add no further record. A fresh module import (`vi.resetModules()` + re-import) re-arms the flag; no test-only export. A warn-level skip never reaches `alertSink` (see SC-13).
- [ ] SC-18: Existing mail tests (`mail.test.ts`, `mail-login-code.test.ts`, `mail-walk-emails.test.ts`, `mail-alert-recipients.test.ts`) pass unchanged. The success path still returns `true` and logs nothing.

**alerts docs (`__tests__/admin/alerts-page.test.tsx`)**
- [ ] SC-19: `EXPECTED_ALERTS` gains `'Email sending failed'` as the last entry of the «События на сайте» group. The existing «names match» test fails first, then passes once `alertsContent.ts` has the entry.
- [ ] SC-20: The new entry has non-empty `when` and `action` in plain Russian, and `when.length + action.length < 320`. Proposed copy: when «Письма с сайта не отправляются — коды входа и билеты не доходят.», action «Сообщите разработчикам срочно.»
- [ ] SC-21: `dev/infrastructure.md` «4. Log alerts» table has a row «Email sending failed» with condition `message = 'mail send failed'` (search `"mail send failed"`), threshold > 0 in 10 min, and a note that it does not send an alert email by design. This is a doc review item, not a test.

**Process**
- [ ] SC-22: `pnpm test:run`, `pnpm typecheck` and `pnpm lint` each exit 0 before any implementation commit. Failing tests are committed first as `test: ...`.

## Edge cases
- The same route failing repeatedly gives one alert email per 5 min (stable message, same scope). Different routes each give their own email.
- `errorContext.routePath` is empty or undefined: fall back to `unknown route` (message stays stable).
- `error.digest` is present on server-render errors in production. Log it so the user-facing «Номер обращения» can be matched to the log.
- `LOG_LEVEL` is `silent` under Vitest. Tests must either mock `@/lib/logger` / `@/lib/appLogger`, or pass `LOG_LEVEL=debug` and use `vi.resetModules()` (the `logtailSink.test.ts` pattern).
- The mail logger and its logtail sink are created lazily on first use, not at import. `LOGTAIL_*` is read at creation, so tests can set env and `vi.resetModules()`.
- Recipient list with several addresses: none logged. Only `kind` identifies the mail.
- `error-alert` and `alert-recipients-changed` kinds failing log the same `mail send failed` and are never re-sent.

## Error cases
- Logger or import failure inside `onRequestError`: swallowed (SC-8).
- BetterStack unreachable: handled by `logtailSink` (console-only, cooldown). No change.
- Postbox down: login codes fail, `mail send failed` goes to BetterStack, the BetterStack alert notifies the team by its own channel. No alert email is attempted via the same provider.
- Postbox rejects with a message containing the address: redacted (SC-12).

## Privacy rules
- Never log: `request.headers`, bodies, `request.path` (may hold `?token=`/email), recipient addresses, login codes, links, mail `data`, subject or body.
- `onRequestError` logs `routePath` only. Mail logs `kind`, error name, status code, redacted message.
- The logger already masks keys matching password/token/secret/cookie/api-key. Do not rely on it as the only protection.
- Exception: the error `message` and `stack` of an unhandled server error are logged as-is (same as every other `log.error` in the app). Stacks may include file paths but not request data.

## Out of scope
- Item 3 (G): browser error reporting from login and checkout pages.
- Item 4 (H): hourly reconciliation of stuck ЮKassa payments.
- Adding try/catch to `verify-login-code`, `check-email`, `set-initial-password`, `checkout`, `orders/[id]` (the global hook covers them).
- Reporting `renderSource` / `revalidateReason`.
- Alert email for mail failures. A Yandex Postbox bounce/complaint alert (`dev/infrastructure.md` §5).
- Production BetterStack source and alerts.

## Files to change
- `instrumentation.ts` (add `onRequestError`).
- `lib/mail.ts` (dedicated logger, `mail send failed`, once-only `mail not configured`, test reset helper).
- `lib/admin/alertsContent.ts` (new entry in group `events`).
- `dev/infrastructure.md` (new row in «4. Log alerts»).
- Tests: `__tests__/instrumentation.test.ts` (new), `__tests__/lib/mail-logging.test.ts` (new), `__tests__/admin/alerts-page.test.tsx` (`EXPECTED_ALERTS`).

**Constraints:** `lib/mail.ts` must not import `appLogger` or `alertSink` (the latter imports `mail.ts`, which would make a cycle). The handler is a server-only code path. Next catches errors thrown by `onRequestError` but ours must still never throw. The `NEXT_RUNTIME === 'nodejs'` guard plus a dynamic import keeps the edge bundle clean. Prefer the Edit tool (CRLF files).
**Dependencies:** Next 16.4.6 `Instrumentation.onRequestError` (signature verified in `node_modules`), `@aws-sdk/client-sesv2` error shape (`name`, `$metadata.httpStatusCode`).

## SC to test mapping

| SC | Test file |
|---|---|
| 1-9 | `__tests__/instrumentation.test.ts` |
| 10-17 | `__tests__/lib/mail-logging.test.ts` |
| 18 | existing `__tests__/lib/mail*.test.ts` |
| 19-20 | `__tests__/admin/alerts-page.test.tsx` |
| 21 | manual doc review (diff of `dev/infrastructure.md`) |
| 22 | command exit codes |

## Human tasks (not code)
- In BetterStack, create the alert: Explore logs, Log filtering, quoted search `"mail send failed"`, Create alert, value > 0 over the last 10 minutes, name «Email sending failed (staging)». Use the same steps as the other alerts in `dev/infrastructure.md` §4.
- Do the same on the production source when it exists.

## Decisions (Gate 1, 2026-12-11)
1. Log `errorMessage` with email-like substrings replaced by `[email]`, no stack (SC-11, SC-12).
2. Scope names `request-error` and `mail`.
3. `mail not configured` is logged once per process at warn in every environment.
4. «Once» is tested with `vi.resetModules()` + re-import; no test-only export.
