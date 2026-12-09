# Spec: Rate limiting on sensitive endpoints (roadmap #46)

Branch: `add-rate-limiting`

## Story

As the site operator, I want the auth flow and checkout protected from abuse, so that
attackers can't brute-force passwords/codes, mail-bomb inboxes, or spam payment creation.

## Current state (already shipped)

- `lib/rateLimit.ts` — in-memory **fixed-window** counter, per-scope budgets (`RATE_LIMITS`),
  plus per-email (`checkEmailCodeRateLimit`) and contact-form limiters.
- 6 auth routes + `/api/checkout` call `checkRateLimit` and return 429 + `Retry-After`,
  each with a copy-pasted 7-line block.

## Gaps this feature closes

1. Fixed window allows up to 2× budget across a window boundary → **sliding-window log**.
2. Duplicated 429 blocks → **one helper** (`withRateLimit` / `enforceRateLimit`).
3. Unprotected auth POSTs → **cover** Auth.js credential sign-in and both password-reset routes.
4. Expired keys are never removed → **prune** stale entries so memory stays bounded.

## Decisions

- **Budgets unchanged** for existing scopes (per IP, per minute). Each route keeps its own
  scope — a shared bucket broke normal login before (see `__tests__/api/rate-limit-scopes.test.ts`).
- **New scopes** (per IP, 1-minute window):

  | Scope                  | Route                                              | Budget |
  |------------------------|----------------------------------------------------|--------|
  | `signIn`               | `POST /api/auth/callback/*` (Auth.js credentials)   | 10/min |
  | `requestPasswordReset` | `POST /api/auth/8qfzgof9uev06a/request-password-reset` | 5/min |
  | `resetPassword`        | `POST /api/auth/8qfzgof9uev06a/reset-password`      | 5/min  |

- **Algorithm — sliding-window log.** Per key, store timestamps of *allowed* requests.
  On each check: drop timestamps `<= now - windowMs`; if `count >= maxRequests` → blocked,
  else record `now` and allow. **Blocked requests are not recorded** (a client that keeps
  hammering is not locked out forever, and `Retry-After` stays truthful).
  `retryAfterSeconds = max(1, ceil((oldest + windowMs - now) / 1000))`.
  Applies to all limiters in the module (scoped, per-email, contact form) — they share `check()`.
- **Pruning.** At most once per `PRUNE_INTERVAL_MS` (60 s), a check sweeps the store it
  touches and deletes keys with no timestamps inside their window. No timers (`setInterval`)
  — sweep happens lazily on access, so tests and the server don't hold open handles.
- **Helpers** (in `lib/api/withRateLimit.ts` — a separate module so existing tests that
  mock `@/lib/rateLimit` with only `checkRateLimit` keep working unedited):
  - `enforceRateLimit(key, scope): Promise<NextResponse | null>` (async — awaits `checkRateLimit`, like the old inline code) — returns the 429 response or `null`.
    Used by checkout (keyed by user id, *after* the 401 check, as today).
  - `withRateLimit(scope, handler)` — wraps an IP-keyed route handler; key = `getClientIp(req)`.
    Handler is not called when blocked.
  - Standard 429 body: `{ error: 'Too many requests' }`, header `Retry-After: <seconds>`.
- **Auth.js sign-in 429 shape.** `next-auth/react` `signIn(..., { redirect: false })` does
  `new URL(data.url)` on the response, so a plain `{ error }` body would throw client-side.
  The `[...nextauth]` POST wrapper returns, for `/api/auth/callback/*` only:
  status 429, `Retry-After`, body `{ url: '<origin>/api/auth/error?error=RateLimited&code=<retryAfterSeconds>' }`.
  Client then receives `{ ok: false, status: 429, error: 'RateLimited', code: '<seconds>' }`
  (`signIn()` copies the `code` query param onto the result).
- **Sign-in UI.** Every `signIn()` caller checks `signInRateLimitMessage(result)` first
  (`lib/auth/rateLimitMessage.ts`): for `error === 'RateLimited'` it returns
  «Слишком много попыток входа. Попробуйте снова через N минут.» (N from `code`, rounded up,
  min 1; falls back to the `signIn` window when `code` is missing/invalid), otherwise `null`.
  A rate-limited sign-in is **not** shown as a wrong code/password and does **not** count
  towards the OTP attempt limit in `AuthFlow`. `SIGN_IN_RATE_LIMITED_ERROR` lives in
  `lib/constants.ts` so server and client share it. The reset-password page keeps its
  fallback to `/login` on any sign-in failure.
  Other Auth.js POSTs (`signout`, `session`, `csrf`) are **not** limited. GET is untouched.
- Per-email limit (`code_rate_limited` body) in `register` / `request-login-code` stays as-is.

## Out of scope

- Distributed/shared store (single VPS process; no Redis — by design).
- Per-email limit on password-reset requests.

## Success criteria

### Algorithm (`__tests__/lib/rateLimit.test.ts`)
- [ ] SC1 Each scope allows exactly `maxRequests` within `windowMs`, the next is blocked.
- [ ] SC2 **No boundary burst:** `max` requests at t=windowMs−1ms, then at t=windowMs+1ms
      the next request is still blocked (fixed window would allow it).
- [ ] SC3 Once the oldest allowed request leaves the window, exactly one more is allowed.
- [ ] SC4 Blocked requests are not recorded: after hammering 100× while blocked, a request
      is allowed as soon as the oldest allowed timestamp expires.
- [ ] SC5 `retryAfterSeconds` = seconds until the oldest timestamp leaves the window,
      integer, ≥ 1, ≤ `windowMs/1000`.
- [ ] SC6 Keys and scopes are independent (different IP / different scope not affected).
- [ ] SC7 Per-email and contact-form limiters use the same sliding semantics (SC1–SC2).
- [ ] SC8 New scopes exist with budgets from the table above.
- [ ] SC9 **Pruning:** after N distinct keys go stale and `PRUNE_INTERVAL_MS` passes,
      the next check leaves the store holding only live keys (`_storeSizeForTesting()`).
- [ ] SC10 Existing tests in `__tests__/lib/rateLimit.test.ts` stay green without edits
      (if one encodes fixed-window behaviour, raise it — don't change it silently).

### Helpers (`__tests__/lib/withRateLimit.test.ts`)
- [ ] SC11 `withRateLimit`: under budget → handler called, its response returned unchanged.
- [ ] SC12 `withRateLimit`: over budget → 429, `Retry-After` header = `retryAfterSeconds`,
      body `{ error: 'Too many requests' }`, handler **not** called.
- [ ] SC13 `withRateLimit` keys by `getClientIp(req)` (X-Real-IP / last X-Forwarded-For).
- [ ] SC14 `enforceRateLimit` returns `null` when allowed, the 429 response when blocked.

### Routes
- [ ] SC15 All 6 existing auth routes + checkout still use their own scope and key
      (`__tests__/api/rate-limit-scopes.test.ts` stays green).
- [ ] SC16 `request-password-reset` and `reset-password` return 429 + `Retry-After` once
      their scope budget is spent, without touching Prisma or mail.
- [ ] SC17 `POST /api/auth/callback/<provider>` over budget → 429, `Retry-After`,
      body `{ url }` whose `error` query param is `RateLimited`; Auth.js handler not called.
- [ ] SC18 `POST /api/auth/signout` is never rate-limited (handler called even when the
      `signIn` budget is spent).
- [ ] SC19 No route file contains an inline `HTTP_STATUS_TOO_MANY_REQUESTS` block for
      `checkRateLimit` anymore (per-email / contact-form 429s excepted).

### Sign-in UI (added after implementation review)
- [ ] SC21 Sign-in 429 `url` carries `code=<retryAfterSeconds>` (`rate-limit-new-routes.test.ts`).
- [ ] SC22 `signInRateLimitMessage`: `RateLimited` + `code` → message with minutes; missing/invalid
      `code` → default window; any other error or `undefined` → `null` (`rateLimitMessage.test.ts`).
- [ ] SC23 Login page: rate-limited sign-in on the code step and the admin password step shows
      the message, not `invalidCode` / `wrongCredentials`; register page code step likewise.
- [ ] SC24 AuthFlow: rate-limited sign-in shows the message, not `invalidCode`, and does not
      count as a wrong attempt (5 rate-limited submits do not disable the input).

### Gate
- [ ] SC20 `pnpm test:run`, `pnpm typecheck`, `pnpm lint` pass.

## Edge & error cases

- Missing IP headers → key `'unknown'` (existing `getClientIp` behaviour) — all such
  clients share one bucket. Acceptable behind nginx, which always sets `X-Real-IP`.
- Clock: uses `Date.now()`; tests drive it with `vi.useFakeTimers()` / `vi.setSystemTime`.
- Checkout: unauthenticated request → 401 and **no** budget consumed (limit runs after auth).
- Validation errors (400) still consume budget — the limit runs before body parsing, as today.
- Server restart clears all counters (in-memory; accepted).

## Files touched

- `lib/rateLimit.ts` — sliding log, pruning, new scopes, export `CONTACT_FORM_LIMIT`, `PRUNE_INTERVAL_MS`, `_storeSizeForTesting`
- `lib/api/withRateLimit.ts` — `withRateLimit`, `enforceRateLimit`, `enforceSignInRateLimit` (Auth.js 429 shape)
- `app/api/auth/{check-email,request-login-code,register,verify-login-code,verify-registration-code,set-initial-password}/route.ts`
- `app/api/auth/8qfzgof9uev06a/{request-password-reset,reset-password}/route.ts`
- `app/api/auth/[...nextauth]/route.ts`
- `app/api/checkout/route.ts`
- `__tests__/setup.ts` — reset limiter store before each test (existing reset-password
  test files make 7–10 calls from one IP; without isolation they'd hit the new 5/min budget)
- Tests: `__tests__/lib/rateLimit.test.ts` (extend), `__tests__/lib/withRateLimit.test.ts` (new),
  `__tests__/api/rate-limit-new-routes.test.ts` (new)
