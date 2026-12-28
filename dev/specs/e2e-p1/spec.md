# Spec: e2e-p1 (auth screens, access control, admin smoke, request forms)

**Goal:** The PR-time `E2E (local app)` job also covers login and registration screens, route protection, a read-only pass over the admin pages, and the contact/private-booking forms, with no test-only backdoor in the app and no weakening of any rate limit.

Builds on `dev/specs/e2e-coverage/spec.md` (P0, merged). It reuses the seed, the `setup` project, the page objects and the CI job. It does not redesign them.

## Phasing (decided 2026-12-15)
Two PRs, in this order, on branch `e2e-p1` and then a follow-up branch:
- **P1a:** SC1–SC14, SC23–SC24, and the infrastructure SC25–SC30 for what P1a uses (projects `auth` and `admin`, `isolateIp`, the planted code, the seed users, `ADMIN_STATE`). The CI command in P1a lists the projects that exist at that point (`smoke api purchase auth admin`).
- **P1b:** SC15–SC22 (project `forms`, `api/requests.spec.ts`, the `adminPage` fixture), and adds `--project=forms` to the CI command.

The open-redirect fix (`safeRedirect` rejects control characters) ships first as its own PR (`fix-open-redirect`). SC13 then also covers it.

## Findings from the code (these shape the design)

**Login codes (`lib/login-code.ts`, `app/api/auth/*`)**
- A code is 4 digits (`LOGIN_CODE_LENGTH`), valid 5 minutes, at most 5 wrong attempts per code row.
- Only `sha256(normalised code)` is stored (`LoginCode.codeHash`). `hashLoginCode` is a pure function.
- `request-login-code` and `register` delete the email's unused rows, insert a new one, call `sendMail`, and return a CSRF token (HMAC of the email with `AUTH_SECRET`, 5 or 10 minute window).
- With `POSTBOX_KEY_ID` unset, `sendMail` logs and skips. The endpoints still return 200 with `csrfToken`, and the row is still written. A code is never readable from a response.
- For a USER, `verify-login-code` checks only the CSRF token and answers `{ next: 'session' }`. The code is checked and consumed by Auth.js `signIn('login-code')` (`authorizeLoginCode`). `verify-registration-code` checks the code, creates the User, and leaves the code for `signIn`.
- For an ADMIN, `verify-login-code` checks and consumes the code, creates an `AdminLoginChallenge`, and answers `{ next: 'password', challengeToken }`. Then `signIn('admin-2fa')` checks the challenge and the bcrypt password. `passwordResetRequired` and `blockedAt` are checked before bcrypt. A wrong password does not consume the challenge.
- Admins therefore always log in through the email code plus the password. There is no password-only path in the UI.

**Rate limits (`lib/rateLimit.ts`, `lib/clientIp.ts`)**
- `getClientIp` takes `X-Real-IP` first, then the last `X-Forwarded-For` entry, else `'unknown'`. In production nginx sets `X-Real-IP` to `$remote_addr`. Locally there is no nginx, so every test shares the bucket `'unknown'`, unless the test sets `X-Real-IP`.
- Per IP, per minute: `checkEmail` 10, `sendCode` 5 (request-login-code and register share it), `verifyCode` 10, `signIn` 10. `CONTACT_FORM_LIMIT` is 3 per 10 minutes per IP. The contact limit is checked before the honeypot and before validation, so invalid requests count.
- Per email, in memory: 3 code requests per 60 s (`EMAIL_CODE_LIMIT`), checked for unknown emails too. The limiter is in the app process, so it is shared by all projects and by retries.
- The P0 test `api/check-email.spec.ts` ("429 shape") fires up to 20 requests from the shared bucket and falls back to `test.skip`. It would exhaust the login page's `checkEmail` budget for a minute.

**Route protection (`middleware.ts`, `lib/constants.ts`, `utils/safeRedirect.ts`)**
- `PROTECTED_PATH_PREFIXES` = `/profile`, `/tickets`, `/admin`; the match is the prefix itself or `prefix/...`, so `/profiles` is not protected. A guest gets a redirect to `/login?returnUrl=<pathname>` (the query string is dropped).
- A non-admin session on `/admin/*` is redirected to `/`. A session on `/login` or `/register` is redirected to `safeRedirect(returnUrl ?? callbackUrl)`; the fallback is `/` (the login page's own fallback after a login is `/profile`).
- `safeRedirect` allows only values that start with `/`, do not start with `//`, and contain no backslash.
- The middleware matcher excludes `/api`. API routes answer for themselves (401 and so on).
- `app/admin/layout.tsx` calls `notFound()` for a non-admin, but the middleware redirects first, so that path is not reachable from the browser.
- `/admin` is `redirect('/admin/walks')` inside the `app/admin/loading.tsx` boundary: the response may already be streaming, so the HTTP status can be 200, not 307. Admin outcomes are therefore asserted in a browser (final URL plus heading), never by the status of a redirect issued from a page. Only middleware redirects are asserted by status and `Location`.

**Admin sessions**
- `sessionGuard` re-reads the user on every request: id, `role` equal to the token's role, `sessionVersion` equal, not blocked or deleted. A JWT built like `auth.setup.ts` builds the USER ones works for an ADMIN row as well (`role: 'ADMIN'`, `sessionVersion: 0`). Admin pages need only `ADMIN`; the alerts page shows a read-only list to an ADMIN, and its edit form needs `SUPERADMIN`.
- The admin headings (`h1`): Прогулки (`/admin/walks`), Покупки (`/admin/orders`), Пользователи, Заявки, Экспедиции, FAQ, Команда, Алерты. `/admin` redirects to `/admin/walks`. A page that fails to render shows the `app/admin/error.tsx` heading «Не удалось загрузить страницу».

**Request forms (`app/api/requests/route.ts`, `components/ContactModal/*`)**
- One endpoint, `POST /api/requests`, six types (`EXPEDITION`, `CERTIFICATE`, `QUESTION`, `PRIVATE_WALK`, `PRIVATE_CONSULTATION`, `PRIVATE_LECTURE`). The body is strict (unknown fields are a 400). It needs no session, no CSRF token, no captcha. The only bot defence is the `_hp` honeypot: a non-empty `_hp` returns `201 { id: 'ok' }` and stores nothing, after the rate-limit check.
- Success: `201 { id: <uuid> }`, then two fire-and-forget mails to `ADMIN_EMAIL` and the sender. Both are skipped in CI.
- Pages: `/private-consultations` (button «Оставить заявку», `PRIVATE_CONSULTATION`), `/private-lectures` (`PRIVATE_LECTURE`), `/private-parks` (`PrivatePricing`, `PRIVATE_WALK`), `/certificates` (button «Написать», `CERTIFICATE`), and the inline form on `/expeditions/<slug>`. The seeded expedition has no ticket types, so its page shows the inline waiting-list form («Запишитесь в лист ожидания»); verify in the red phase.
- Client validation (no request is sent): name, email, message (all required) and the consent checkbox. Messages: `AUTH_ERRORS` and `CONTACT_FORM_LABELS`. Max lengths: name 50, email 254, message 2000.
- The admin list `/admin/requests?q=<text>` filters by name or email.

## Decisions

### 1. Code login without a backdoor: plant the code row from the test (recommended)
The test drives the real UI to the code step. By then the app has created its own row. The test then replaces the unused row for that email with `hashLoginCode('1234')` through a test-side DB helper (`e2e/support/db.ts`, `plantLoginCode(email, code)`), and types `1234` in the UI. From there everything is real production code: the CSRF token from the real response, `verify-*-code`, Auth.js `signIn`, the session cookie, the redirect.

Why this one:
- It needs no change in the app: no env switch, no fixed-code mode, no echo of the code.
- It reuses the app's `hashLoginCode`, so if the hashing scheme changes, the test fails instead of silently diverging.
- The only thing replaced is the email transport, which cannot be observed in CI anyway.
- Rejected: seeding a code row with a far-future expiry. The UI's own request deletes it, and a code is single-use, so a retry would fail. Rejected: guessing (4 digits, 5 attempts). Rejected: intercepting the browser response with `page.route`; it hides the real CSRF issue.
- The wrong-code state needs no planting at all: type `0000` while the row holds a random code.
- The helper builds its client with `connectLocalDb()`, which refuses a non-local `DATABASE_URL` (as the seed does). Only projects that run locally use it. `smoke` never does (SC guard in infrastructure below).

### 2. Admin login: both, one real login plus injected states
- **Injected state** `e2e/.auth/admin.json` (a third state, `ADMIN_STATE`), written by `auth.setup.ts` with the same JWT encoding as for the users (`role: 'ADMIN'`). It is used by every admin page test and by the forms tests that check the admin list.
- **One real login test** (code, then password, then the admin area), with a seeded admin whose bcrypt password is known to the test. A second seeded admin has `passwordResetRequired = true`, to cover the stale-password message. The hash is computed in the seed with a fixed cost-4 salt, so two seed runs write identical rows and no hash literal is committed.
- A SUPERADMIN is not seeded; ADMIN covers every page in scope.

### 3. Rate-limit plan
- **Per-test IP:** every test in `auth`, `forms` and `api` runs with its own `X-Real-IP` (an address in `198.18.0.0/15`, unique per worker, test and retry), so IP budgets never carry over between tests or projects. The app is not changed and no limit is relaxed: the header is honoured by design (nginx sets it in production). Browser tests add the header only to same-origin `/api/**` requests (`page.route`), so third-party font and image requests get no custom header. API tests use `extraHTTPHeaders`. It is an option fixture, `isolateIp`, set on the `auth`, `forms` and `api` projects, so `purchase` and `smoke` are untouched, and nothing is added when `BASE_URL` is not local.
- **Per-email budget:** the unit of use is "one code request per email per test". Every test that reaches the code step uses a new unique email (`e2e-<tag>-<random>@example.test`) or a seeded email that no other test uses (table below). A retry then makes 2 requests, below the limit of 3.

  | Email | Used by |
  |---|---|
  | `E2E_USER` | SC3 (code step only) |
  | `E2E_LOGIN_USER` (new) | SC7 |
  | `E2E_USER2` | SC8 |
  | `E2E_ADMIN` (new) | SC9 |
  | `E2E_ADMIN_RESET` (new) | SC10 |
  | unique per call | everything else, including the limit tests that need an unknown email |

- **Tests of the limits themselves** are deterministic because the bucket is theirs: 10 OK then 429 (`check-email`), 5 then 429 (`sendCode`), 3 then 429 (per email), 3 then 429 (`/api/requests`, using honeypot bodies so no rows are written).
- **Contact limit (3 per 10 minutes per IP):** every request counts, valid or not, so each test makes at most 3 `/api/requests` calls from its own IP. Client-side validation tests make none.
- Retried tests get a new IP and new emails, so a retry never sees the first attempt's budget.

### 4. Projects
New projects `auth`, `admin`, `forms`, so reports and `--project` runs name what failed. `api` is reused for the new endpoint specs. `smoke` stays read-only and gets two checks. All three new projects depend on `setup`. Matchers are anchored (`/tests\/auth\/.+\.spec\.ts$/`), so `api/auth-codes.spec.ts` does not match `auth`.

| Project | Specs | Default state | Notes |
|---|---|---|---|
| `smoke` | `e2e/tests/smoke/**` | none | runs on staging too: only `auth-pages.spec.ts` is added |
| `api` | `e2e/tests/api/**` | `USER_STATE` | add `isolateIp`; new `auth-codes.spec.ts`, `requests.spec.ts` (guests via `test.use`) |
| `purchase` | unchanged | | unchanged |
| `auth` | `e2e/tests/auth/**` | `GUEST_STATE` | `isolateIp`; describes pick `USER_STATE` where needed |
| `admin` | `e2e/tests/admin/**` | `ADMIN_STATE` | read-only |
| `forms` | `e2e/tests/forms/**` | `GUEST_STATE` | `isolateIp`; opens a second context with `ADMIN_STATE` through an `adminPage` fixture (created with `baseURL` and `httpCredentials` copied from the project) |

Parallelism: all new tests are safe in parallel (unique IP and emails, no shared mutable rows, admin tests read-only). CI still runs one worker. `purchase` stays serial.

### 5. Locators
Roles, labels, placeholders and visible text first. The OTP boxes are `getByRole('textbox', { name: 'Цифра N из 4' })`; the contact fields have placeholders (`Имя`, `Email`, `Комментарий`), the consent is a checkbox named «персональных данных». Errors are `role="alert"`. **No `data-testid` is planned.** If the red phase shows an unstable locator, the PR adds one and lists it. The brittle class-name locators in the P0 `LoginPage` are replaced.

## What to build

### Seed (`e2e/seed.ts`, `e2e/fixtures/seedData.ts`)
- `seedData.ts` adds (no Prisma import): `E2E_TEST_EMAIL_DOMAIN = '@example.test'`; `E2E_LOGIN_USER` (`e2e-login@example.test`, USER); `E2E_ADMIN` (`e2e-admin@example.test`, ADMIN, password constant of 16+ latin characters); `E2E_ADMIN_RESET` (`e2e-admin-reset@example.test`, ADMIN, `passwordResetRequired`); `E2E_LOGIN_CODE = '1234'`; a fixed `id` for `E2E_EXPEDITION`. `E2E_USERS` carries `role` per entry (five entries).
- The seed creates them (admins with the fixed-salt bcrypt hash, `sessionVersion 0`) and passes the fixed id to the expedition. The reset also deletes `loginCode`, `adminLoginChallenge` and `request` rows whose email ends with `@example.test` (every row a test creates uses that domain), and `passwordResetToken` of the seeded users. Ordering stays children before parents. The existing guard stays: local DB only.

### Test support
- `e2e/support/authStates.ts`: `ADMIN_STATE = 'e2e/.auth/admin.json'`. `auth.setup.ts`: a third setup test for the admin that checks `/admin/walks` shows the «Прогулки» heading before saving.
- `e2e/support/isolation.ts`: `uniqueIp(workerIndex, n)` and `uniqueEmail(tag)` (pure functions, unit-tested). The `isolateIp` option fixture and `adminPage`, `db` fixtures are registered in `e2e/fixtures/index.ts`.
- `e2e/support/db.ts` (local only): `plantLoginCode`, `activeLoginCodes(email)`, `userExists(email)`, `requestsByEmail(email)`; a worker-scoped fixture closes the client.
- Page objects: rewrite `LoginPage` (email field «Почта», «Получить код», «Зарегистрироваться», name step, code step, password step, `enterCode`), add `RegisterPage`, `OtpStep` (the 4 boxes, `enterCode(code)`), `ContactFormPage` (modal and inline form), `AdminPage` (`goto(path)`, `heading`).
- Schemas in `e2e/schemas/api.schemas.ts`: `RequestLoginCodeResponseSchema` (`{ ok: true, csrfToken, registered }`), `RegisterResponseSchema` (`{ ok: true, csrfToken }`), `CodeRateLimitedSchema` (`{ error: 'code_rate_limited', retryAfterSeconds }`), `InvalidCsrfSchema` (`{ error: 'invalid_csrf' }`), `VerifyLoginCodeSessionSchema` (`{ next: 'session' }`), `RequestCreatedSchema` (`{ id: uuid }`), `HoneypotAckSchema` (`{ id: 'ok' }`), `ExpeditionNotFoundSchema` (`{ error: 'Expedition not found' }`). Existing `ValidationErrorResponseSchema` and `RateLimitErrorSchema` are reused.

### Config and CI
- `playwright.config.ts`: the three projects and `isolateIp` as above; nothing else changes.
- `ci.yml` command: `pnpm exec playwright test --project=smoke --project=api --project=purchase --project=auth --project=admin --project=forms`. `__tests__/ci-workflows.test.ts` asserts exactly that string. Expected run time grows by about 3 to 4 minutes (within `timeout-minutes: 25`). No new env and no secrets: the job already has `DATABASE_URL` and `AUTH_SECRET` for the test processes. `playwright.yml` is not changed (it runs `--project=smoke`).
- Docs: `docs/developer-guide.en.md` §12 and `.ru.md` (kept identical) gain the new projects, the new seed users, the two techniques (per-test IP, planted code), and the rule "one code request per email per test".

## Success criteria
Each is covered by the named test. `E` = Playwright spec under `e2e/tests/`; `V` = Vitest file under `__tests__/`.

**Staging smoke (read-only, no data, no login)**
- [ ] **SC1** (`E smoke/auth-pages.spec.ts`): `/login` shows the heading «Войти», the field «Почта», and the button «Получить код», and nothing is submitted. A guest `GET /profile` without following redirects returns a 3xx whose `Location`, parsed against the base URL, has path `/login` and `returnUrl=/profile` (the host is not asserted: behind nginx it may differ).

**Login and registration screens (`auth`)**
- [ ] **SC2** (`E auth/login-screen.spec.ts`): the email step has «Войти», the field, «Получить код», and a «Зарегистрироваться» link to `/register`. An empty submit shows «Введите почту, чтобы продолжить»; `not-an-email` shows «Введите почту в формате name@example.ru»; in both cases no `/api/auth/*` request is made.
- [ ] **SC3** (`E auth/login-screen.spec.ts`): with `E2E_USER`'s email the page moves to the code step: heading «Введите код», subtitle `Если вы зарегистрированы, на <email> придёт код`, four digit boxes. `check-email` returned `registered: true` and `request-login-code` returned 200 with a `csrfToken` (mail unconfigured). The DB has exactly one active (unused, unexpired) row for the email and its `codeHash` matches `/^[0-9a-f]{64}$/`. «Назад» returns to the email step.
- [ ] **SC4** (`E auth/login-screen.spec.ts`): with a new unique email the page moves to the name step (heading «Регистрация»); an empty name shows «Введите имя, чтобы продолжить» and sends no request; a name moves to the code step with subtitle `Код подтверждения отправлен на <email>`. No User row exists for the email yet.
- [ ] **SC5** (`E auth/registration.spec.ts`): `/register` shows «Регистрация», the name and email fields and «Получить код». Empty fields show both required messages; a bad email shows the format message; no `/api/auth/register` request is made. A valid name and unique email reach the code step «Подтвердить почту» with subtitle `Код подтверждения отправлен на <email>`, one active hashed code row, and no User row. A wrong code (`0000`) shows «Неверный код. Проверьте его и попробуйте ещё раз.», clears the boxes, and shows «Отправить код снова».
- [ ] **SC6** (`E auth/login-screen.spec.ts`): after the test's own IP has used up `checkEmail` (10 requests through the API with the same IP), submitting a valid email shows «Слишком много попыток. Новый код можно отправить через N минут» (N from `Retry-After`) and stays on the email step.

**Code login (`auth`)**
- [ ] **SC7** (`E auth/code-login.spec.ts`): open `/login?returnUrl=%2Fwalks` and enter `E2E_LOGIN_USER`'s email. Type a wrong code: «Неверный код…» appears and the URL stays. The test then plants the code `1234` and types it: the browser lands on `/walks`, the cookie `authjs.session-token` exists, and `/profile` shows the user's email.
- [ ] **SC8** (`E auth/code-login.spec.ts`): open `/login?returnUrl=https%3A%2F%2Fevil.example` and log in as `E2E_USER2` with a planted code: the browser lands on `/profile` of the app origin, never on another host.

**Admin login (`auth`)**
- [ ] **SC9** (`E auth/admin-login.spec.ts`): `/login?returnUrl=%2Fadmin%2Fwalks`, `E2E_ADMIN`'s email, planted code: the password step «Введите пароль» appears. A wrong password shows «Неверный email или пароль.» and no session cookie exists. The right password lands on `/admin/walks` with the «Прогулки» heading.
- [ ] **SC10** (`E auth/admin-login.spec.ts`): the same flow with `E2E_ADMIN_RESET` and the right password shows «Пароль устарел. Запросите сброс пароля.», stays on `/login`, and sets no session cookie. The link «Забыли пароль?» opens a page with the heading «Сброс пароля» (the hidden path is reached through the link, never typed in the test).

**Access control (`auth`)**
- [ ] **SC11** (`E auth/access-control.spec.ts`): as a guest, `/profile`, `/tickets/<MISSING_ID>`, `/tickets`, `/admin` and `/admin/walks` each return 307 whose `Location` has path `/login` and `returnUrl` equal to the requested path. In a browser `/profile` ends on `/login?returnUrl=%2Fprofile` with the login heading. `/profiles` (a path that only starts with a protected prefix) is not redirected to `/login` (404).
- [ ] **SC12** (`E auth/access-control.spec.ts`): as `E2E_USER`, `/admin`, `/admin/walks` and `/admin/users` return 307 to the site root (`Location` path `/`); in a browser the user ends on `/`. `/profile` still returns 200 for the same user.
- [ ] **SC13** (`E auth/access-control.spec.ts`): as `E2E_USER`, `/login` and `/register` return 307 to `/` with no params, to `/profile` with `?returnUrl=/profile`, to `/walks` with `?callbackUrl=/walks`, and to `returnUrl` when both are given. Each of `returnUrl` = `https://evil.example`, `//evil.example`, `/\evil.example`, `%2F%2Fevil.example`, `javascript:alert(1)`, `/%09/evil.example` and `/%0A/evil.example` redirects to `/` on the app origin. A browser opening `/login` as a logged-in user ends on `/`.

**Admin smoke (`admin`, read-only)**
- [ ] **SC14** (`E admin/admin-pages.spec.ts`; `ADMIN_STATE` from `auth.setup.ts`): in a browser, `/admin` ends on `/admin/walks`. Each of `/admin/walks`, `/admin/orders`, `/admin/users`, `/admin/requests`, `/admin/expeditions`, `/admin/faq`, `/admin/team`, `/admin/alerts` responds 200, shows its `h1` (Прогулки, Покупки, Пользователи, Заявки, Экспедиции, FAQ, Команда, Алерты), shows the sidebar brand «Админка», and does not show «Не удалось загрузить страницу». The walks, expeditions, team and users lists each show one seeded row (`[E2E] Buy walk`, `[E2E] Expedition`, `E2E Guide`, `e2e-buyer@example.test`); if a default tab hides it, the test uses a read-only URL filter that shows it. `/admin/alerts` shows «Изменять список может только суперадминистратор.» for the ADMIN. No test clicks a button that changes data.

**Request forms (`forms` and `api`)**
- [ ] **SC15** (`E forms/contact-modal.spec.ts`, `/private-consultations`): «Оставить заявку» opens the modal «Заявка на консультацию». An empty submit shows the four messages (name, email, message, consent) and sends no `/api/requests` request; a 51-character name shows «Максимум 50 …»; `abc` as the email shows the format message.
- [ ] **SC16** (`E forms/contact-modal.spec.ts`): a valid submission (unique email and name, consent ticked) sends one request, `/api/requests` answers 201 with a uuid `id`, and the modal shows «Заявка отправлена» with the consultation success text. In the `adminPage` context, `/admin/requests?q=<unique email>` shows the submitted email and name in the table.
- [ ] **SC17** (`E forms/contact-modal.spec.ts`): a 500 from `/api/requests` (stubbed in the browser) shows «Не удалось отправить заявку. Попробуйте ещё раз.» and keeps the form. With the test's IP already at the contact limit (3 honeypot posts through the API), a valid submission shows «Нужно немного передохнуть» and «через N минут» (N from `Retry-After`) and no row is stored for the email.
- [ ] **SC18** (`E forms/contact-modal.spec.ts`): the buttons open the right form: `/private-lectures` «Оставить заявку» opens «Заявка на лекцию»; `/private-parks` «Оставить заявку» opens «Заявка на частную прогулку»; `/certificates` «Написать» opens «Заявка на сертификат». Nothing is submitted.
- [ ] **SC19** (`E forms/expedition-form.spec.ts`): `/expeditions/e2e-expedition` shows the waiting-list form; a valid submission shows «Вы записаны в лист ожидания…», and the admin list shows the row.
- [ ] **SC20** (`E api/requests.spec.ts`, guest, own IP per test): a valid body of each of the six types returns 201 with `RequestCreatedSchema` (`EXPEDITION` uses the seeded id; its `message` may be empty). With `_hp` set, the response is 201 `{ id: 'ok' }` (`HoneypotAckSchema`) and no row exists for the email. No cookie, header or token other than JSON is needed (there is no CSRF or captcha).
- [ ] **SC21** (`E api/requests.spec.ts`): each returns 400 parsed with `ValidationErrorResponseSchema`: empty object; unknown `type`; missing name; name of 51 characters; invalid email; email of 255 characters; missing message for `QUESTION` and for each `PRIVATE_*`; message of 2001 characters; an extra field; `EXPEDITION` with a non-uuid `expeditionId`; `isWaitlist: "yes"`; a non-JSON body. `issues` names the field where the body fails on one field. An `EXPEDITION` body with an unknown (but valid) uuid returns 404 `{ error: 'Expedition not found' }` (`ExpeditionNotFoundSchema`).
- [ ] **SC22** (`E api/requests.spec.ts`): on one IP, three honeypot posts return 201, and the 4th returns 429 (`RateLimitErrorSchema`) with a numeric `Retry-After` between 1 and 600. A 4th post with an invalid body also returns 429, not 400 (the limit runs first).

**Auth endpoints (`api`)**
- [ ] **SC23** (`E api/auth-codes.spec.ts`, guest, own IP; unique unknown emails):
  - `request-login-code` returns 200 with `RequestLoginCodeResponseSchema` and `registered: false`, and no `LoginCode` row exists.
  - An invalid email and a missing body return 400 (`issues.email`).
  - The 6th request in a minute returns 429 (`RateLimitErrorSchema`, `Retry-After`).
  - A 4th request for the same email in a minute returns 429 `{ error: 'code_rate_limited', retryAfterSeconds }` (`CodeRateLimitedSchema`).
  - `register` with a new email and name returns 200 with `RegisterResponseSchema`, and creates no User; an empty name returns 400.
  - `verify-login-code` without `x-csrf-token`, and with a token issued for another email, returns 403 (`InvalidCsrfSchema`); with a token from `request-login-code` it returns 200 `{ next: 'session' }` for an unknown email.
- [ ] **SC24** (`E api/check-email.spec.ts`, changed): the "429 shape" test runs on its own IP: exactly 10 requests return 200 and the 11th returns 429 with `Retry-After`; the loop and the `test.skip` are removed.

**Infrastructure**
- [ ] **SC25 Seed** (`V __tests__/e2e/seed.test.ts`, updated; `V __tests__/e2e/seedData.test.ts`, new): the seed creates five users with the roles above (the existing "both users" assertion is updated), the fixed expedition id, and the admin hashes. It deletes `loginCode`, `adminLoginChallenge` and `request` rows of `@example.test` before creating anything, and a second run makes identical calls. In `seedData.test.ts`: `bcryptjs.compareSync(E2E_ADMIN.password, <seed hash>)` is true, the password has at least `PASSWORD_MIN_LENGTH` latin characters, every seeded email ends with `@example.test`, every id is a distinct valid v4 uuid. A non-local `DATABASE_URL` still makes the seed fail before any DB call.
- [ ] **SC26 Test helpers** (`V __tests__/e2e/isolation.test.ts`, `V __tests__/e2e/db.test.ts`): `uniqueIp` returns valid, distinct IPv4 addresses in `198.18.0.0/15` for 10,000 consecutive calls and for different workers; `uniqueEmail` values are distinct and end with `@example.test`. `plantLoginCode` (with the recording Prisma fake) deletes the email's unused rows, then inserts a row whose `codeHash` equals `hashLoginCode(code)`, `attempts` 0 and `expiresAt` about `LOGIN_CODE_TTL_MS` ahead; the DB client factory refuses a non-local `DATABASE_URL`.
- [ ] **SC27 Smoke stays safe** (`V __tests__/e2e/smoke-isolation.test.ts`): no file under `e2e/tests/smoke/` imports `support/db` or `support/authStates`, so the staging suite needs no database and no login.
- [ ] **SC28 CI** (`V __tests__/ci-workflows.test.ts`, updated): the E2E job's command is exactly the six `--project` flags above, in the existing order after the seed and build steps; `playwright.yml` still runs only `--project=smoke`. On a PR into `staging`, the job passes with `retries: 1` in under 25 minutes with no secrets.
- [ ] **SC29 Docs**: `docs/developer-guide.en.md` and `.ru.md` (identical) describe the new projects, users, and the two techniques.
- [ ] **SC30 Gate**: `pnpm test:run`, `pnpm lint` and `pnpm typecheck` pass.

## Edge cases
- A retried test gets a fresh IP and fresh emails; planted rows are replaced, not accumulated.
- A planted code lives 5 minutes (`LOGIN_CODE_TTL_MS`). Each test plants right before typing.
- The wrong-code attempt raises `attempts` of the app's own row; planting replaces that row, so the right code starts from 0.
- A wrong admin password does not consume the challenge, so the right password then works without a second code.
- `/admin` via `request.get` may answer 200 (redirect inside the loading boundary); only the browser is used for it.
- A returnUrl with a query string is not asserted (the middleware keeps only the path).
- Email case: the endpoints lowercase emails; tests generate lowercase ones.
- Local re-run without re-seeding is safe for these specs: the data they create uses unique emails, and the seeded rows are read-only for them.

## Error cases
- DB unreachable or non-local from a test process: `plantLoginCode` and the other helpers throw a clear message; the test fails (never skips).
- Mail unconfigured: expected; no test reads mail. A 500 from `request-login-code` or `register` fails the tests.
- Persistent 429 on a test's own IP means the isolation header was not applied; the helper's failure message names `isolateIp`.
- An admin page that renders the error boundary fails SC14 (its heading «Не удалось загрузить страницу» is asserted absent).

## Out of scope
- P2: broad public-page smoke, header and footer links, console-error checks, mobile projects, the cookie banner.
- Completing a registration (verify the code, create the User, land on `/profile`): the agreed scope stops at the code step. Needs cleanup of a created User; see the open question.
- The "5 wrong codes" limit in the UI, the code resend button after TTL, blocked-account messages, admin set-initial-password flow, password-reset email and token pages beyond the one link in SC10.
- Admin mutations (create, edit, delete, role change, test alert email), SUPERADMIN-only features, admin exports.
- The `QUESTION` form UI (no page opens it), the expedition modal variant (needs ticket types), real mail delivery.
- Fixing app bugs (see Findings).

## Findings (not in scope)
No tests assert buggy behaviour.
1. **Open redirect: confirmed and fixed separately** (`fix-open-redirect`): `new URL('/	/evil.example', base)` resolved to `http://evil.example/`. SC13 covers `%09` and `%0A`.
2. **`X-Real-IP`: not exploitable in production.** nginx overwrites it with `$remote_addr`, and the firewall allows only 22/80/443 (`DEPLOY.md`), so the app port is not reachable directly. The suite may rely on it locally.
3. **4-digit codes.** The code space is 10,000; the limits are 5 guesses per code, 3 new codes per minute per email, and per-IP limits. The Prisma comment on `LoginCode.codeHash` still says "6-char space". Observation for the owner.
4. The middleware's logged-in fallback for `/login` is `/`, the login page's own is `/profile`. Inconsistent but harmless; SC13 asserts the current `/`.
5. Already known and unchanged: checkout 500 for an unknown `walkId`; no walk status/date check in checkout; every stub purchase logs "checkout widget failed".

## Technical notes
**Files likely affected:** `playwright.config.ts`, `.github/workflows/ci.yml`, `e2e/seed.ts`, `e2e/fixtures/{seedData,index}.ts`, `e2e/support/{authStates,db,isolation}.ts`, `e2e/pages/{LoginPage,RegisterPage,OtpStep,ContactFormPage,AdminPage}.ts`, `e2e/schemas/api.schemas.ts`, `e2e/tests/auth.setup.ts`, `e2e/tests/{smoke/auth-pages,auth/*,admin/admin-pages,forms/*,api/auth-codes,api/requests,api/check-email}.spec.ts`, `__tests__/e2e/{seed,seedData,isolation,db,smoke-isolation}.test.ts`, `__tests__/ci-workflows.test.ts`, `docs/developer-guide.{en,ru}.md`. No file under `app/`, `components/` or `lib/` changes.
**Constraints:** no change to the app or to a rate limit; local DB only for helpers; admin tests read-only; `smoke` needs nothing but the URL (and basic auth on staging); all test data uses `@example.test`.
**Dependencies:** `@playwright/test`, `zod`, `bcryptjs` (already a dependency), `dotenv`. The Playwright worker imports `@/lib/login-code` and the generated Prisma client through the `@/` alias; if Playwright's loader cannot import the generated client, fall back to the `pg` driver for the four helper queries. The exact way to override per-test headers for both the `page` and `request` fixtures is to be checked against the Playwright docs in the red phase.

## Decisions (owner, 2026-12-15)
1. Split into P1a and P1b (see Phasing).
2. Completing a registration stays out of scope.
3. SC1 joins the staging smoke.
4. The Playwright process may write `LoginCode` rows into the local DB (guarded to localhost).
5. Per-test `X-Real-IP` is accepted (see Finding 2).
6. The open redirect is fixed first, in its own PR.
