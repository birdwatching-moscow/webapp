export const MAX_EVENT_TITLE = 150
export const MAX_EVENT_SLUG = 200
export const MAX_EVENT_LOCATION = 100
export const MAX_NAME = 50
export const MAX_EMAIL = 254
export const MAX_URL = 2048
export const MAX_DESCRIPTION = 1000
export const MAX_EXPEDITION_DAY_TITLE = 150

export const MAX_GALLERY_IMAGES = 15
export const MAX_PROFILE_LINKS = 1
export const MAX_EXPEDITION_DAYS = 30
export const MAX_GUIDES_PER_EVENT = 5

// FAQ items on /faq, edited in /admin/faq
export const FAQ_QUESTION_MAX = 200
export const FAQ_ANSWER_MAX = 2000

// NOTE: applies to ADMIN/SUPERADMIN only — USER accounts are passwordless
export const PASSWORD_MIN_LENGTH = 16
export const BCRYPT_COST = 12
// NOTE: 1 hour TTL for password reset tokens
export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000

// Email one-time login code (USER accounts)
export const LOGIN_CODE_LENGTH = 4
export const LOGIN_CODE_ALPHABET = '0123456789'
export const LOGIN_CODE_TTL_MS = 5 * 60 * 1000
export const LOGIN_CODE_MAX_ATTEMPTS = 5
/** How often a new code may be requested for one email (per-email rate limit window). */
export const LOGIN_CODE_RESEND_WINDOW_MS = 60_000
export const ADMIN_CHALLENGE_TTL_MS = 10 * 60 * 1000
/** Window of the per-IP limit on Auth.js credential sign-in (POST /api/auth/callback/*). */
export const SIGN_IN_RATE_LIMIT_WINDOW_MS = 60_000
/**
 * `error` the sign-in 429 puts in its Auth.js error URL; next-auth/react's signIn()
 * returns it as `result.error` (and the wait in seconds as `result.code`).
 */
export const SIGN_IN_RATE_LIMITED_ERROR = 'RateLimited'

export const JSON_HEADERS = { 'Content-Type': 'application/json' } as const

export const MOS_TZ = 'Europe/Moscow'

/** Shown when a server action fails unexpectedly: in production its own message is hidden. */
export const UNEXPECTED_ERROR = 'Что-то пошло не так. Попробуйте ещё раз.'

export const LOGIN_CODE_PROVIDER_ID = 'login-code'
export const ADMIN_2FA_PROVIDER_ID = 'admin-2fa'

export const HTTP_STATUS_OK = 200
export const HTTP_STATUS_CREATED = 201
export const HTTP_STATUS_NO_CONTENT = 204
export const HTTP_STATUS_BAD_REQUEST = 400
export const HTTP_STATUS_UNAUTHORIZED = 401
export const HTTP_STATUS_FORBIDDEN = 403
export const HTTP_STATUS_NOT_FOUND = 404
export const HTTP_STATUS_CONFLICT = 409
export const HTTP_STATUS_PAYLOAD_TOO_LARGE = 413
export const HTTP_STATUS_TOO_MANY_REQUESTS = 429
export const HTTP_STATUS_INTERNAL_SERVER_ERROR = 500
export const HTTP_STATUS_BAD_GATEWAY = 502

export const HTTP_METHOD = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
} as const

// Query param names used in login redirects
export const RETURN_URL_PARAM = 'returnUrl'
export const CALLBACK_URL_PARAM = 'callbackUrl'
export const REGISTERED_PARAM = 'registered'

// Routes that require a session — extend as new protected pages land
export const LOGIN_PATH = '/login'
export const ADMIN_PATH_PREFIX = '/admin'
export const PROTECTED_PATH_PREFIXES = ['/profile', '/tickets', ADMIN_PATH_PREFIX] as const
// Pages a signed-in visitor has no business seeing
export const AUTH_PAGE_PATHS = ['/login', '/register'] as const

export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60 // 2 weeks
export const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60 // extend at most once per day

export const PAYMENT_HOLD_MINUTES = 15
// The checkout modal keeps polling this long after the hold ends: a payment made in the last
// seconds can still be confirmed by Robokassa's ResultURL callback.
export const PAYMENT_POLL_GRACE_SECONDS = 120

// Stuck-payment reconciliation (lib/jobs/reconcilePayments.ts, cron every 10 min)
export const RECONCILE_LOOKBACK_HOURS = 48
// Older than the hold plus a margin, so in-flight webhooks are never raced
export const RECONCILE_MIN_AGE_MINUTES = PAYMENT_HOLD_MINUTES + 5
export const RECONCILE_BATCH_SIZE = 50
// Pause between ЮKassa calls — our own conservative pacing, not a documented limit
export const RECONCILE_CALL_DELAY_MS = 250

// Daily «Требуют проверки» digest (lib/jobs/sendOpenIssuesDigest.ts)
export const OPEN_ISSUES_DIGEST_MIN_AGE_HOURS = 24
export const OPEN_ISSUES_DIGEST_MAX_LISTED = 20

// Daily cleanup of LoginCode / PasswordResetToken / AdminLoginChallenge (lib/jobs/cleanupExpiredTokens.ts).
// Rows are kept a day after expiry/use so the sign-in form can still say «код истёк» instead of «неверный код».
export const TOKEN_CLEANUP_RETENTION_MS = 24 * 60 * 60 * 1000

export const SORT_ASC = { sortOrder: 'asc' } as const

// ЮKassa: `description` and receipt `items[].description` are both capped at 128 chars [verify limit]
export const YOOKASSA_DESCRIPTION_MAX_LENGTH = 128

// Robokassa (dev/specs/robokassa-payment/spec.md). Limits from docs.robokassa.ru, checked 2026-12-24.
// `Description` on the payment form: up to 100 characters, no special characters.
export const ROBOKASSA_DESCRIPTION_MAX_LENGTH = 100
// Receipt `items[].name`, 54-ФЗ item name limit [verify against the cabinet]
export const ROBOKASSA_RECEIPT_NAME_MAX_LENGTH = 128
export const ROBOKASSA_OPSTATE_URL = 'https://auth.robokassa.ru/Merchant/WebService/Service.asmx/OpStateExt'
export const ROBOKASSA_IFRAME_SCRIPT_URL = 'https://auth.robokassa.ru/Merchant/bundle/robokassa_iframe.js'
export const ROBOKASSA_OPSTATE_TIMEOUT_MS = 10_000
export const ROBOKASSA_MODES = ['stub', 'test', 'live'] as const
// Must equal the hash algorithm chosen in the cabinet's technical settings (ripemd160 left out: not in OpenSSL 3 by default)
export const ROBOKASSA_HASH_ALGORITHMS = ['md5', 'sha1', 'sha256', 'sha384', 'sha512'] as const
// Receipt `tax` values [verify the list against the cabinet docs]
export const ROBOKASSA_RECEIPT_TAXES = ['none', 'vat0', 'vat10', 'vat110', 'vat20', 'vat120'] as const

// Return-page reconciliation poll cadence
export const ORDER_STATUS_POLL_INTERVAL_MS = 2000

// Yandex Cloud Postbox
export const POSTBOX_DEFAULT_FROM_ADDRESS = 'no-reply@localhost'
export const POSTBOX_DEFAULT_FROM_NAME = 'Птицы Москвы'

export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'birdwatching@mail.ru'
