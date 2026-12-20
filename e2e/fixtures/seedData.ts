// Fixed ids, slugs and prices shared by e2e/seed.ts and the specs. No Prisma import: specs load this file.
// Every id is a valid v4 UUID (checkout validates walkId with z.string().uuid()).

const uuid = (n: number) => `e2e00000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** Every email the suite creates or seeds ends with this; the seed's reset relies on it. */
export const E2E_TEST_EMAIL_DOMAIN = '@example.test'

export const E2E_USER = { id: uuid(1), email: 'e2e-buyer@example.test', name: 'E2E Buyer', role: 'USER' } as const
export const E2E_USER2 = { id: uuid(2), email: 'e2e-other@example.test', name: 'E2E Other', role: 'USER' } as const
/** Logged in through the real code flow by exactly one test (one code request per email per test). */
export const E2E_LOGIN_USER = { id: uuid(3), email: 'e2e-login@example.test', name: 'E2E Login', role: 'USER' } as const

/** Test-only admin password (latin, PASSWORD_MIN_LENGTH+); the seed stores only its bcrypt hash. */
const E2E_ADMIN_PASSWORD = 'E2e-Admin-Password-0123456789'

export const E2E_ADMIN = {
  id: uuid(4),
  email: 'e2e-admin@example.test',
  name: 'E2E Admin',
  role: 'ADMIN',
  password: E2E_ADMIN_PASSWORD,
  passwordResetRequired: false,
} as const

/** An admin whose password must be reset: logging in with the right password still fails. */
export const E2E_ADMIN_RESET = {
  id: uuid(5),
  email: 'e2e-admin-reset@example.test',
  name: 'E2E Admin Reset',
  role: 'ADMIN',
  password: E2E_ADMIN_PASSWORD,
  passwordResetRequired: true,
} as const

/** e2e-p3: owns the paid order on the P3 sold walk; only the admin-edit project uses it. */
export const P3_BUYER = { id: uuid(501), email: 'e2e-p3-buyer@example.test', name: 'E2E P3 Buyer', role: 'USER' } as const

/** e2e-p3b: a SUPERADMIN (session file SUPERADMIN_STATE), with the shared test password like E2E_ADMIN. */
export const E2E_SUPERADMIN = {
  id: uuid(502),
  email: 'e2e-superadmin@example.test',
  name: 'E2E Superadmin',
  role: 'SUPERADMIN',
  password: E2E_ADMIN_PASSWORD,
  passwordResetRequired: false,
} as const

/** e2e-p3b: demoted to ADMIN in the database while its page is open (its session is minted in the test). */
export const P3_STALE_SUPERADMIN = { id: uuid(503), email: 'e2e-p3-stale@example.test', name: 'E2E P3 Stale', role: 'SUPERADMIN' } as const
/** e2e-p3b: blocked and unblocked by the ADMIN. */
export const P3_USER_BLOCK = { id: uuid(504), email: 'e2e-p3-block@example.test', name: 'E2E P3 Block', role: 'USER' } as const
/** e2e-p3b: its role is changed by the SUPERADMIN (users-roles only). */
export const P3_USER_ROLE = { id: uuid(505), email: 'e2e-p3-role@example.test', name: 'E2E P3 Role', role: 'USER' } as const
/** e2e-p3b: the stale SUPERADMIN tries to change its role (refusals only; never the same row as users-roles). */
export const P3_USER_REFUSAL = { id: uuid(506), email: 'e2e-p3-refusal@example.test', name: 'E2E P3 Refusal', role: 'USER' } as const

// e2e-p4-login: login edge cases (auth-edge project). Each row is changed by exactly one spec file, which
// restores it in beforeEach (e2e/support/authDb.ts restoreAccount).
const p4Admin = (n: number, tag: string, name: string) =>
  ({ id: uuid(n), email: `e2e-p4-${tag}@example.test`, name, role: 'ADMIN', password: E2E_ADMIN_PASSWORD, passwordResetRequired: false } as const)

/** Blocked before it asks for a code (blocked-login). */
export const P4_BLOCK_USER = { id: uuid(701), email: 'e2e-p4-block-user@example.test', name: 'E2E P4 Block User', role: 'USER' } as const
/** Blocked before the code step (blocked-login). */
export const P4_BLOCK_ADMIN_CODE = p4Admin(702, 'block-admin-code', 'E2E P4 Block Admin Code')
/** Blocked between the code and the password step (blocked-login). */
export const P4_BLOCK_ADMIN_PW = p4Admin(703, 'block-admin-pw', 'E2E P4 Block Admin Pw')
/** Requests and uses reset links (password-reset). */
export const P4_RESET_ADMIN = p4Admin(704, 'reset-admin', 'E2E P4 Reset Admin')
/** Logs in after a reset (password-reset). */
export const P4_RESET_ADMIN_LOGIN = p4Admin(705, 'reset-admin-login', 'E2E P4 Reset Login')
/** An admin with no password yet: the code step leads to «Создайте пароль» (admin-password-step). */
export const P4_FIRST_ADMIN = { id: uuid(706), email: 'e2e-p4-first-admin@example.test', name: 'E2E P4 First Admin', role: 'ADMIN' } as const
/** The password a reset or a first login sets: latin, at least PASSWORD_MIN_LENGTH, not the seeded one. */
export const P4_NEW_PASSWORD = 'E2e-P4-New-Password-0123456789'

export const E2E_USERS = [
  E2E_USER, E2E_USER2, E2E_LOGIN_USER, E2E_ADMIN, E2E_ADMIN_RESET,
  P3_BUYER, E2E_SUPERADMIN, P3_STALE_SUPERADMIN, P3_USER_BLOCK, P3_USER_ROLE, P3_USER_REFUSAL,
  P4_BLOCK_USER, P4_BLOCK_ADMIN_CODE, P4_BLOCK_ADMIN_PW, P4_RESET_ADMIN, P4_RESET_ADMIN_LOGIN, P4_FIRST_ADMIN,
] as const

/** The code the login tests plant in place of the emailed one. */
export const E2E_LOGIN_CODE = '1234'

export const E2E_GUIDE_NAME = 'E2E Guide'

/** Far in the future, so the walks never turn into past walks. */
export const E2E_STARTS_AT = '2099-12-31T07:00:00.000Z'

export const ADULT_TICKET = 'Взрослый'
export const CHILD_TICKET = 'Детский'

/** Room for every purchase the suite (and its retries) ever makes. */
const LARGE_CAPACITY = 100_000

export const BUY_WALK = {
  id: uuid(101),
  slug: 'e2e-buy-walk',
  title: '[E2E] Buy walk',
  capacity: LARGE_CAPACITY,
  priceKopecks: 150_000,
  ticketTypes: [
    // priceKopecks null: inherits the walk price (1500 ₽)
    { id: 900_001, name: ADULT_TICKET, priceKopecks: null },
    { id: 900_002, name: CHILD_TICKET, priceKopecks: 50_000 },
  ],
} as const

/** Capacity 1, filled by E2E_USER2's ticket. */
export const SOLD_OUT_WALK = {
  id: uuid(102),
  slug: 'e2e-sold-out-walk',
  title: '[E2E] Sold-out walk',
  capacity: 1,
  priceKopecks: 150_000,
  ticketTypes: [{ id: 900_003, name: ADULT_TICKET, priceKopecks: null }],
} as const

/** Capacity 1, never paid for: the decline and capacity-error tests hold its one seat. */
export const HOLD_WALK = {
  id: uuid(103),
  slug: 'e2e-hold-walk',
  title: '[E2E] Hold walk',
  capacity: 1,
  priceKopecks: 150_000,
  ticketTypes: [{ id: 900_004, name: ADULT_TICKET, priceKopecks: null }],
} as const

export const E2E_WALKS = [BUY_WALK, SOLD_OUT_WALK, HOLD_WALK] as const

/** E2E_USER's own paid order on the buy walk: the ticket-page owner test and the profile card use it. */
export const BUYER_ORDER = { id: uuid(201), userId: E2E_USER.id, walkId: BUY_WALK.id, ticketId: uuid(301) } as const

/** E2E_USER2's paid order on the sold-out walk: the "someone else's order/ticket" tests use it. */
export const FOREIGN_ORDER = { id: uuid(202), userId: E2E_USER2.id, walkId: SOLD_OUT_WALK.id, ticketId: uuid(302) } as const

export const E2E_ORDERS = [BUYER_ORDER, FOREIGN_ORDER] as const

/** No order or ticket ever has this id. */
export const MISSING_ID = uuid(999)

/** The BirdID page is read from this singleton row (lib/birdid.ts); without it the page has no heading. */
export const E2E_BIRDID = { id: 'singleton', title: '[E2E] BirdID' } as const

export const E2E_EXPEDITION = { id: uuid(401), slug: 'e2e-expedition', title: '[E2E] Expedition' } as const

// ─── e2e-p3: rows owned by the admin-edit project ────────────────────────────────────────────
// No other project reads these, and admin-edit never writes the rows above. Everything P3 names
// starts with this marker; the seed reset and the per-test cleanup delete by it.

export const P3_MARKER = '[E2E-P3]'


/** Guide of the sold walk: deleting it must be refused. Also the guide of walks the tests insert. */
export const P3_GUIDE = { id: 900_101, name: `${P3_MARKER} Guide` } as const

/** ACTIVE, capacity 5, one ticket sold: the quantity cannot go below 1. Starts after every other seeded walk. */
export const P3_SOLD_WALK = {
  id: uuid(601),
  slug: 'e2e-p3-sold-walk',
  title: `${P3_MARKER} Sold walk`,
  capacity: 5,
  priceKopecks: 150_000,
  startsAt: '2099-12-31T18:00:00.000Z',
  ticketTypes: [{ id: 900_201, name: ADULT_TICKET, priceKopecks: null }],
} as const

export const P3_SOLD_ORDER = { id: uuid(611), userId: P3_BUYER.id, walkId: P3_SOLD_WALK.id, ticketId: uuid(621) } as const

/** e2e-p3b: a PAID order with an open payment issue on the sold walk (no ticket: it is the oversold one). */
export const P3_ISSUE_ORDER = {
  id: uuid(612),
  userId: P3_BUYER.id,
  walkId: P3_SOLD_WALK.id,
  paymentIssue: `Oversold: walk ${P3_SOLD_WALK.id} has 6 paid tickets for capacity 5`,
} as const
