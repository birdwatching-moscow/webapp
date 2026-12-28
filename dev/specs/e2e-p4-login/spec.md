# Spec: e2e-p4-login (login edge cases left out of P1)

**Goal:** The PR-time `E2E (local app)` job also drives, through the real UI, the login paths P1 left out: finishing a registration, resending and refusing codes, blocked accounts, the admin password reset, the first admin password and the sign-in rate limit, with no change to the app and no weakened limit.

Builds on `dev/specs/e2e-p1/spec.md` (its "Out of scope" list is this spec's input) and on P2/P3. It reuses the planted-code technique (`plantLoginCode`), `isolateIp`, `uniqueEmail`, `mintSessionCookie`, the `pg`-backed `db` fixture and the rule "each spec file restores only the seeded rows it owns, in `beforeEach`".

## Findings from the code (these shape the design)

**What the screens really do (this changes what can be asserted)**
- Only `/login` has a resend timer. `LoginCodeForm` sets `canResend` with a client-side `setTimeout` of `LOGIN_CODE_TTL_MS` measured from `codeSentAt`. `/register` offers resend only after a rejected code. Both also offer it after any rejected code (`rejectCode`).
- The code is checked in different places per account type, so the message differs:
  - New email (registration, on `/register` or the `/login` name step): `verify-registration-code` answers `expired_code` and `too_many_attempts`, so the page shows `AUTH_ERRORS.expiredCode` and «Слишком много попыток. Новый код можно отправить через 1 минуту.».
  - ADMIN: `verify-login-code` does the same checks, same messages.
  - Registered USER: `verify-login-code` checks only the CSRF token and answers `{ next: 'session' }`; the code is checked by `signIn('login-code')`, which fails with one message for wrong, expired, used and exhausted codes (the comment on `authorizeLoginCode` says this is deliberate). So an expired or exhausted code shows `AUTH_ERRORS.invalidCode`, never the expired or too-many text. This spec asserts that, as the current contract.
- Attempts: `LOGIN_CODE_MAX_ATTEMPTS` is 5 per code row. A wrong guess raises `attempts` of the live row (in `authorizeLoginCode` or in `verify-*-code`). With `attempts` at 5 the right code is refused too and is not consumed.
- Blocked accounts:
  - `check-email` ignores `blockedAt`, so a blocked USER sees the normal code step. `request-login-code` writes no code and sends no mail for a blocked account (`registered: false`, which the page ignores).
  - A blocked USER: `authorizeLoginCode` throws `AccountBlockedError` before it looks at the code, so any four digits show `AUTH_ERRORS.accountBlocked`.
  - A blocked ADMIN at the code step: `verify-login-code` answers `{ next: 'session' }` (no role disclosure), then `signIn('login-code')` returns null for a non-USER, so the page shows `AUTH_ERRORS.invalidCode`.
  - `AUTH_ERRORS.accountBlocked` for an ADMIN appears only at the password step (`authorizeAdminTwoFactor`), i.e. when the block happens after the code step.
- Admin password reset:
  - The request page `/<hidden>/reset-password` is reached from the link «Забыли пароль?», which exists only on the password step. So even the request-form test must pass the code step (one code request).
  - `request-password-reset` deletes the admin's unused tokens, stores `sha256(rawToken)` (64 hex) with `expiresAt = now + PASSWORD_RESET_TOKEN_TTL_MS` (1 h), mails `APP_URL/<hidden>/reset-password/<rawToken>`, and answers the same body for unknown and USER emails. Mail is not sent in CI.
  - `reset-password` looks the token up by `sha256(rawToken)` (unique), refuses missing, used and expired tokens with 400 `{ code: 'invalid_link' }`, then in one update sets the bcrypt hash, `passwordResetRequired = false`, `sessionVersion + 1` and `usedAt`. It returns an `AdminLoginChallenge`, and the page signs in with `signIn('admin-2fa')` and goes to `/`.
  - The hash is computed inline in both routes (no shared helper like `hashLoginCode`), so the test helper repeats `sha256`. The happy-path test fails if the scheme drifts.
- First admin password: `verify-login-code` answers `{ next: 'set-password' }` for an ADMIN with `passwordHash = null`. The page then shows «Создайте пароль», `set-initial-password` stores the hash and issues a fresh challenge, and `signIn('admin-2fa')` completes. Its unit tests mock all of this, so no test yet crosses the real DB. The new-password fields and rules (`validateNewPasswordPair`: latin only, then `PASSWORD_MIN_LENGTH` = 16, then match) are the same component as on the reset page.
- Sign-in limit: `signIn` is 10 per 60 s per IP on `POST /api/auth/callback/*`. It is **not** reachable through the code step: `verifyCode` has the same budget (10) and runs before `signIn`, so the 11th code attempt is stopped by `verifyCode`. It is reachable at the admin password step: a wrong password does not consume the challenge, so the same page can submit 10 passwords and then an 11th. Its message is «Слишком много попыток входа. Попробуйте снова через 1 минуту.» (the window is 60 s, so N is always 1).
- Per-email code budget: 3 requests per 60 s, shared by `request-login-code` and `register`. A resend is one more request. A test that needs more than one request per email cannot use a seeded email: a CI retry (new worker, usually under 60 s) would make the 4th request fail. The same holds for a refused resend: `checkEmailCodeRateLimit` runs before the old row is deleted, so a refused resend leaves the previous code valid.
- Seed reset: P1 said "the reset sweeps `@example.test`", but it does so only for `loginCode`, `adminLoginChallenge` and `request`. **Users are deleted only by seeded id or seeded email.** A user created by a registration test would survive a re-seed. This spec adds the sweep (see Seed).
- `AuthFlow` (the purchase modal, `context="purchase"`) is a separate flow with its own client-side attempt counter and no resend. It is not the `/login` page and is out of scope here.

## Decisions

### 1. Time: three clocks, three tools
| What | Where it lives | Tool |
|---|---|---|
| Code row lifetime (`expiresAt`) | server, compared with the server's real clock | age the row through `pg`: `plantExpiredLoginCode` (a thin wrapper over `plantLoginCode` with `now` set `LOGIN_CODE_TTL_MS + 1 s` in the past). The app is not told, so it is the real expiry path |
| «Отправить код снова» after 5 minutes (`/login` only) | browser, client-side `setTimeout` | `page.clock.install()` before `goto`, then `page.clock.fastForward(...)`. No wait, and the server row stays valid (the test needs nothing from it) |
| Rate-limit windows (60 s per email and per IP), token TTL (1 h) | server memory / planted `expiresAt` | never waited for: reach the limit by counting requests on the test's own IP and email; plant token times explicitly |

Why not wait 5 real minutes: it is 5 minutes of CI time for one assertion. Why not `pg` for the resend button: the button is driven by a browser timer, so aging the DB row does not show it. The Playwright clock API is used from the installed `@playwright/test` (1.66); its exact behaviour (time keeps flowing after `install`, `fastForward` fires one due timer) is to be confirmed in the red phase. Fallback if it cannot be used: cover the timer with a React Testing Library fake-timer test of `app/(site)/(auth)/login/page.tsx` and keep only the wrong-code path in Playwright.

### 2. Project: a new `auth-edge`, not an extension of `auth`
- `auth` is fully parallel and its tests only read seeded rows. These tests change seeded rows (password hash, `blockedAt`, `sessionVersion`, tokens), so they must run one at a time per file, like `admin-edit` (`fullyParallel: false`), each file restoring the rows it owns.
- Own report name; a failing password reset is not mixed with the P1 screen tests.
- Config: `testMatch: /tests\/auth-edge\/.+\.spec\.ts$/` (does not match `tests/auth/`, because `auth-edge` has no `/` after `auth`), `devices['Desktop Chrome']`, `isolateIp: IS_LOCAL`, guest state (the default), `dependencies: ['setup']`, a named timeout constant (60 s, like `ADMIN_EDIT_TEST_TIMEOUT_MS`), placed after `auth` in the config.
- CI: the exact command is the current one with one flag appended (the order of flags does not decide run order):
  `pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms --project=pages --project=mobile --project=admin-edit --project=auth-edge`
  `__tests__/ci-workflows.test.ts` asserts exactly that string. `playwright.yml` is unchanged (it runs only `--project=smoke`). No new env or secrets.

### 3. Which accounts: seeded where state is the subject, throwaway where requests are the subject
- **Seeded rows** (six, `P4_*`, ids `uuid(701)`..`uuid(706)`, all `@example.test`), used when the row's persistent state is what is tested and the test needs **at most one code request per attempt** (a retry then makes 2, below the limit of 3):

  | Row | Role / password | Used by |
  |---|---|---|
  | `P4_BLOCK_USER` | USER | SC6 (blocked USER) |
  | `P4_BLOCK_ADMIN_CODE` | ADMIN + password | SC6 (blocked before the code step) |
  | `P4_BLOCK_ADMIN_PW` | ADMIN + password | SC6 (blocked between code and password) |
  | `P4_RESET_ADMIN` | ADMIN + password | SC7, SC8 (rules, reset), SC9; one code request in total (SC7) |
  | `P4_RESET_ADMIN_LOGIN` | ADMIN + password | SC8 (login after a reset); one code request |
  | `P4_FIRST_ADMIN` | ADMIN, `passwordHash = null` | SC10 (first password); one code request |

  All admin rows share the existing test password constant and carry the cost-4 hash from the seed. `P4_NEW_PASSWORD` is a new constant (latin, 16+ characters, different from the seed password).
- **Per-attempt accounts** through a new fixture `ownedAccounts`: `email(tag)` returns a `uniqueEmail` that is deleted in teardown even if the test fails (for registrations the app itself creates), and `createUser({ role, password? })` inserts a row first (bcrypt cost 4 for an admin). Used by every test that needs more than one request per email (resend, five wrong codes, expired code) or only a throwaway identity (sign-in limit), and by both registration-completion tests. Teardown deletes, children first: the email's `LoginCode` and `AdminLoginChallenge` rows, its `PasswordResetToken` rows, then the `User` row. The helper refuses any email outside `@example.test`.
- Each seeded row is imported by exactly one spec file, and no `auth-edge` spec imports a row another project reads (`E2E_USER`, `E2E_USER2`, `E2E_LOGIN_USER`, `E2E_ADMIN`, `E2E_ADMIN_RESET`, `E2E_SUPERADMIN`, `P3_*`). A Vitest file enforces this, like `admin-edit-isolation.test.ts`.
- Each spec file restores its own rows in `beforeEach` with a new `restoreAccount(db, row)`.

### 4. Rules that carry over (and two new ones)
- One code request per seeded email per test; per-attempt emails for anything more.
- Own `X-Real-IP` per test (`isolateIp`), so `sendCode` (5/min), `verifyCode` (10/min), `signIn` (10/min), `requestPasswordReset` and `resetPassword` (5/min) never carry over.
- **New:** plant a known code before typing any code that must be wrong too (the app's random code is `0000` once in 10,000 runs), as P1 did. The two places where the old code is typed after a resend (SC3) cannot plant, and are the only ones with a 1-in-10,000 chance of a false failure; a CI retry makes it 1 in 10^8.
- **New:** a spec that types several wrong codes waits for each attempt's response (`page.waitForResponse` on the verify or sign-in POST), never for the error text, because the text is identical each time.

## What to build

### Seed (`e2e/seed.ts`, `e2e/fixtures/seedData.ts`)
- `seedData.ts` (no Prisma import) adds the six `P4_*` rows, `P4_NEW_PASSWORD` and the admin rows' `password` (absent on `P4_FIRST_ADMIN`; the seed already writes `passwordHash: null` for a row without `password`). They join `E2E_USERS`, so the existing id/email-based reset covers them.
- The reset also deletes **every `User` whose email ends with `@example.test`** (after tickets, orders and role logs, before the seeded-id delete) and `passwordResetToken` rows of those users, so a user left by a failed or killed registration test is gone after the next `pnpm e2e:seed`.

### Test support
- `e2e/support/db.ts`: `plantExpiredLoginCode(db, email, code)`, `loginCodeRows(db, email)` (`attempts`, `usedAt`, `expiresAt`, `codeHash`).
- `e2e/support/authDb.ts` (new, `pg` only, local DB only, children first): `restoreAccount`, `createTestUser`, `deleteAccountByEmail`, `blockAccount`, `plantResetToken(db, userId, rawToken, { expiresAt?, usedAt? })` (stores `sha256(rawToken)`), `resetTokensFor(db, userId)`, `credentialsOf(db, id)` (`passwordHash`, `passwordResetRequired`, `sessionVersion`, `blockedAt`), `challengesFor(db, email)`.
- `e2e/fixtures/index.ts`: the `ownedAccounts` fixture.
- Page objects: `LoginPage` gains `notice` (`role=status`), the set-password fields and the «Сохранить и войти» button; new `ResetRequestPage` and `ResetPasswordPage`. The reset link is built as `${ROUTES.resetPassword}/${rawToken}` from `@/utils/routes`, so the hidden segment is never typed in a test; the request page is reached only through the «Забыли пароль?» link.
- `playwright.config.ts`: the `auth-edge` project. `ci.yml` and `__tests__/ci-workflows.test.ts`: the command above.
- Docs: `docs/developer-guide.en.md` and `.ru.md` (kept identical), E2E section: the project, the six rows, the three clocks, and the two new rules.

## Success criteria
`E` = Playwright spec under `e2e/tests/auth-edge/`; `V` = Vitest file under `__tests__/`. Messages come from `AUTH_ERRORS` / `AUTH_LABELS`, not from copied strings, except the two rate-limit sentences, which are asserted literally.

**Registration**
- [ ] **SC1** (`E registration-complete.spec.ts`: "creates the account and signs in after /register", "... after the /login name step"): with an `ownedAccounts.email` and no User, the UI reaches the code step, the test plants `1234` and types it. The browser ends on `/profile` (on `/login?returnUrl=%2Fwalks`, on `/walks`), the cookie `authjs.session-token` exists, and the page shows the email. The DB has exactly one `User` for the email: role `USER`, the typed name, `passwordHash` null, `blockedAt` null; its `LoginCode` row has `usedAt` set. After the test (also a failed one) no User, code or token row remains for the email; a second run of `pnpm e2e:seed` also removes such a user.

**Resend**
- [ ] **SC2** (`E code-resend.spec.ts`: "offers resend after a wrong code", "offers resend after the code lifetime"): for a per-attempt USER on `/login`, «Отправить код снова» is absent at the code step. After a wrong code (planted code, `0000`) it appears with `AUTH_ERRORS.invalidCode`. In a second test, with `page.clock` installed before `goto`, it is absent after `LOGIN_CODE_TTL_MS - 1 s` and present after `LOGIN_CODE_TTL_MS + 1 s`, with no code typed.
- [ ] **SC3** (`E code-resend.spec.ts`: "a resent code replaces the old one", "limits resends per email and keeps the last code valid"):
  - Replace: after a wrong code, the click shows «Новый код отправлен. Проверьте почту.», hides the button and empties the boxes. The DB then holds exactly one unused row whose hash differs from the old code's. Typing the old code shows `AUTH_ERRORS.invalidCode`; planting `5678` and typing it signs in and lands on `/profile`.
  - Limit: three resends in a minute for one email (the 4th request including the first one) answer «Код уже был отправлен. Запросить новый можно через 1 минуту.», the page stays on the code step, and the row planted before that click is still there: typing it signs in.

**Refused codes**
- [ ] **SC4** (`E code-failures.spec.ts`: "an expired code is refused: registration / admin / registered user"): a code planted with `plantExpiredLoginCode` and typed gives, for a new email, `AUTH_ERRORS.expiredCode`, a visible resend button, no User and no cookie. A resend then plants and accepts a fresh code and completes the registration (cleaned up by `ownedAccounts`). For an ADMIN the same message, no password step, no `AdminLoginChallenge` row and no cookie. For a registered USER `AUTH_ERRORS.invalidCode` (by design, see Findings), the resend button and no cookie.
- [ ] **SC5** (`E code-failures.spec.ts`: "five wrong codes: registered user / registration"): after `LOGIN_CODE_MAX_ATTEMPTS` wrong codes (each awaited), the DB row has `attempts` 5 and `usedAt` null. The right code planted at `attempts = 5` is refused too: a registered USER sees `AUTH_ERRORS.invalidCode`, a new email sees «Слишком много попыток. Новый код можно отправить через 1 минуту.»; no cookie, the code stays unused, and no User is created. Resend, plant, type: a registered USER lands on `/profile`.

**Blocked accounts** (`E blocked-login.spec.ts`)
- [ ] **SC6**:
  - "a blocked user": with `P4_BLOCK_USER` blocked in the DB before the page opens, the email step reaches the code step; no active code row exists (none was sent). A valid planted code is typed: `AUTH_ERRORS.accountBlocked`, still `/login`, no cookie, `blockedAt` still set.
  - "a blocked admin at the code step": with `P4_BLOCK_ADMIN_CODE` blocked first, a valid planted code gives `AUTH_ERRORS.invalidCode`, no password step, no `AdminLoginChallenge` row, no cookie.
  - "an admin blocked at the password step": with `P4_BLOCK_ADMIN_PW`, the code step passes and the password step shows; the test blocks the account in the DB; the right password then gives `AUTH_ERRORS.accountBlocked`, no cookie, and the challenge stays unused.

**Admin password reset** (`E password-reset.spec.ts`, one file, tests in order, rows restored in `beforeEach`)
- [ ] **SC7** ("requests a reset link through «Забыли пароль?»"): `P4_RESET_ADMIN` reaches the password step (planted code), clicks the link (path is `ROUTES.resetPassword`, heading «Сброс пароля»), submits its email, and sees «Проверьте почту» with «Мы отправили ссылку для сброса пароля.». The DB has exactly one token for the admin: `usedAt` null, `tokenHash` matching `/^[0-9a-f]{64}$/`, `expiresAt` within one minute of now plus `PASSWORD_RESET_TOKEN_TTL_MS`. A second request leaves exactly one unused token with a different hash. An unknown email and `E2E_USER`'s email (read only) show the same success screen and create no token.
- [ ] **SC8** (three tests; the link is opened with a planted raw token, as the mail link would be):
  - "the reset form enforces the password rules": a Cyrillic password shows `AUTH_LABELS.adminSetPassword.latinOnly`; 15 latin characters show `tooShort`; a different confirmation shows `mismatch`. No reset request is sent, the token stays unused and `passwordHash` is unchanged.
  - "resetting signs in, revokes old sessions and consumes the link": a second browser context holds a session minted for `P4_RESET_ADMIN` (`sessionVersion` 0) that opens `/admin/walks`. The reset with `P4_NEW_PASSWORD` ends on `/` with a session cookie, and `/admin/walks` shows «Прогулки» in that window. The DB shows `bcrypt.compareSync(new, hash)` true and old false, `passwordResetRequired` false, `sessionVersion` 1, and the token `usedAt` set. The minted window now ends on `/login` (path) when reloaded, and the same link submitted again shows `AUTH_ERRORS.resetLinkInvalid`.
  - "after a reset the old password is refused and the new one works": with `P4_RESET_ADMIN_LOGIN`, after the reset (cookies cleared), the code and password steps refuse the old password with `AUTH_ERRORS.wrongCredentials` (no cookie) and accept the new one, landing on `/admin/walks`.
- [ ] **SC9** ("an expired, used or unknown link is refused", once per case, for `P4_RESET_ADMIN`): a token with `expiresAt` in the past, a token with `usedAt` set, and a token never stored each show `AUTH_ERRORS.resetLinkInvalid` after a valid password pair, a «Запросить новую ссылку» button that links to `ROUTES.resetPassword`, no submit button, no cookie; `passwordHash` and `sessionVersion` are unchanged.

**Admin password step** (`E admin-password-step.spec.ts`)
- [ ] **SC10**:
  - "a first-login admin creates a password": `P4_FIRST_ADMIN` (null hash) passes the code step and sees «Создайте пароль»; a mismatched confirmation shows `mismatch`; a valid pair «Сохранить и войти» lands on `/admin/walks`. The DB holds a hash that matches the new password, `passwordResetRequired` false, `sessionVersion` 0, and a cookie exists.
  - "the sign-in limit stops password guessing": a per-attempt admin passes the code step; ten wrong passwords each show `AUTH_ERRORS.wrongCredentials` (each awaited); the 11th submission, with the **right** password, shows «Слишком много попыток входа. Попробуйте снова через 1 минуту.», no cookie, and the challenge stays unused.

**Infrastructure**
- [ ] **SC11** (`V __tests__/e2e/seed.test.ts` updated; `seedData.test.ts` updated; `db.test.ts` updated; `authDb.test.ts` new; `auth-edge-isolation.test.ts` new):
  - The seed creates the six P4 rows with the right roles; the first admin's hash is null, the others bcrypt-match their password; it deletes `@example.test` users and their reset tokens, and a second run makes identical calls. A non-local `DATABASE_URL` still fails before any DB call.
  - Seed data: new ids are distinct valid v4 uuids, emails end with `@example.test`, `P4_NEW_PASSWORD` passes `latinOnlyError` and `PASSWORD_MIN_LENGTH` and differs from the seed password.
  - Helpers (recording fake): `plantExpiredLoginCode` stores `hashLoginCode(code)` with `expiresAt` before now; `plantResetToken` stores the sha256 hex of the raw token (compared with an independent `createHash`) and the given times; `restoreAccount` deletes the account's codes, challenges and tokens children-first, resets `blockedAt`, `sessionVersion`, `passwordResetRequired` and the hash (null or bcrypt-matching); `deleteAccountByEmail` refuses an email outside `@example.test`.
  - Isolation: every P4 row is imported by exactly one `auth-edge` spec and no spec imports a row used by another project.
- [ ] **SC12** (`V __tests__/ci-workflows.test.ts` updated; docs; gate): the E2E job's command is exactly the one in Decision 2, and `playwright.yml` still runs only `--project=smoke`; `auth-edge` is defined in `playwright.config.ts` with `fullyParallel: false` and `isolateIp`; `docs/developer-guide.en.md` and `.ru.md` describe it identically; `pnpm test:run`, `pnpm lint` and `pnpm typecheck` pass; on a PR into `staging` the E2E job passes with `retries: 1` within its `timeout-minutes` and without secrets.

## Edge cases
- A retried test gets a new IP and, for per-attempt accounts, a new email; a seeded row is restored by `beforeEach` and used for one code request, so a retry makes 2 (limit 3).
- Planting replaces the app's own row, so `attempts` starts at 0; the five-wrong-codes tests count from there.
- A wrong admin password does not consume the challenge: the 11th submission in SC10 needs no new code.
- A resent code can equal the old one once in 10,000 (SC3, see Decision 4).
- The refused resend (429) runs before the old row is deleted: the planted row survives.
- A reset token is single use and unique by hash: two tests planting the same raw token would collide, so each draws a fresh random token.
- `page.clock` changes only the browser: the server row, rate-limit windows and cookie expiry use real time.
- The `/profile` check after registration reads the email from the page, as P1 SC7 does.
- Admin pages that list users (P2/P3 specs) now see more rows: if a list paginates, the red phase checks that the seeded rows those specs read are still on the first page.

## Error cases
- The DB is unreachable or not local from a test process: every `pg` helper throws the guard's message and the test fails (never skips).
- A 429 on a test's own IP means the isolation header was not applied; the failure names `isolateIp`.
- Mail is unconfigured: expected; no test reads mail. A 500 from `request-login-code`, `register`, `request-password-reset` or `reset-password` fails the test.
- Teardown that cannot delete a throwaway account fails the test with the email in the message.

## Out of scope
- Fixing app behaviour (see Findings). No test asserts a behaviour listed there as a defect.
- `AuthFlow` in the purchase modal (its own counter, no resend), the checkout login, `/register` resend after a timer (there is none).
- Blocking an account after its session exists (covered by `admin-edit/users-block` and the session guard unit tests) and a blocked USER who is blocked between code and sign-in (same code path as SC6 "a blocked user").
- Email delivery, the contents of the mail, `Postbox`.
- A password-only login for an admin (no UI path) and SUPERADMIN-specific behaviour.
- Rate limits of `check-email` and the per-email limit at the email step (P1 SC6, SC23).

## Findings (not in scope)
1. **A blocked USER learns they are blocked without a code.** Any four digits give `AUTH_ERRORS.accountBlocked`, because `authorizeLoginCode` throws before it checks the code, and `check-email` already says the account exists. A non-blocked account says «Неверный код». The test plants a valid code so it passes either way. For the owner.
2. **Different failure messages per account type.** A registered USER never sees the expired or too-many text (one message by design), while a new email and an ADMIN do. Not a defect; asserted as is.
3. **`/register` has no time-based resend**, `/login` does. A user who waits on `/register` sees the button only after a wrong code.
4. **Resend limit text differs by step.** At the email step a per-email limit (`code_rate_limited`) shows «Слишком много попыток. Новый код…», while on resend it shows «Код уже был отправлен…». Only the resend wording is asserted.
5. **Reset-token hashing is duplicated** in `request-password-reset` and `reset-password` (no shared helper). A change to one but not the other would break reset in production; the happy-path test would catch it.
6. **`request-password-reset` has no per-email limit**, only 5 per IP per minute. An admin's mailbox can be filled from several IPs. Observation.
7. **Stale code in `AuthFlow`**: `MAX_OTP_ATTEMPTS = 5` repeats `LOGIN_CODE_MAX_ATTEMPTS`, and the `screen` variant has `maxLength={6}` for a 4-digit code. The `screen` variant appears unused (only `context="purchase"` was found); not verified further.
8. **Seed reset did not sweep users by domain** (P1 assumed it did). Fixed here in the seed, which is test infrastructure.

## Technical notes
**Files likely affected:** `playwright.config.ts`, `.github/workflows/ci.yml`, `e2e/seed.ts`, `e2e/fixtures/{seedData,index}.ts`, `e2e/support/{db,authDb}.ts`, `e2e/pages/{LoginPage,ResetRequestPage,ResetPasswordPage}.ts`, `e2e/tests/auth-edge/{registration-complete,code-resend,code-failures,blocked-login,password-reset,admin-password-step}.spec.ts`, `__tests__/e2e/{seed,seedData,db,authDb,auth-edge-isolation}.test.ts`, `__tests__/ci-workflows.test.ts`, `docs/developer-guide.{en,ru}.md`. No file under `app/`, `components/`, `lib/` or `hooks/` changes.
**Constraints:** no change to the app or to any rate limit; local DB only for helpers (`assertLocalDatabase`); all data under `@example.test`; the hidden reset segment appears only through `ROUTES`; `smoke` stays free of `support/db` and `support/authDb`.
**Dependencies:** `@playwright/test` 1.66 (`page.clock`), `pg`, `bcryptjs`, `next-auth/jwt` (already used by `mintSessionCookie`). The Context7 docs tool was not available while writing this spec, so the `page.clock` details are unverified (Decision 1).

## Open questions
1. **Seeded vs throwaway accounts.** The brief asked for seeded users restored in `beforeEach` for the blocked and reset tests; that is done. Tests that need more than one code request per email (resend, five wrong codes, expired code, sign-in limit) use per-attempt accounts instead, because a CI retry would exceed the per-email limit of 3. OK?
2. **Seed sweep of all `@example.test` users** (new in the reset). It would also delete any other `@example.test` user a future spec creates, which is the intent. OK?
3. **Finding 1** (a blocked USER can learn the status without a code): fix later, accept, or ignore?
4. **`page.clock`** fallback (a React Testing Library timer test) if the clock proves unreliable with Next.js hydration: acceptable?
5. **CI time.** The new project is about 20 tests, mostly short, plus one 11-submission test; a rough guess is 2 to 3 minutes, to be measured on the first CI run. If the job's `timeout-minutes` is tight, should `auth-edge` run only on PRs into `staging`?
