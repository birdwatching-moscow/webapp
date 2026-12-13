// Scenario 2: N buyers try to buy the last C seats of one walk at the same moment.
// Run via `pnpm perf:checkout` after `pnpm perf:seed` (see perf/README.md). Local app only.
import http from 'k6/http'
import exec from 'k6/execution'
import { sleep } from 'k6'
import { Counter } from 'k6/metrics'
import { assertTarget, CHECKOUT_P95_MS, readConfig } from './lib/config.js'

const config = readConfig(__ENV)
assertTarget({ ...config, scenario: 'checkout-rush' })

const SESSION_COOKIE_NAME = 'authjs.session-token'
const STATUS_OK = 200
const STATUS_BAD_REQUEST = 400
const STATUS_UNAUTHORIZED = 401
const STATUS_CONFLICT = 409
/** Time for every VU to be ready, so all requests leave together */
const START_DELAY_MS = 3000

let run
try {
  run = JSON.parse(open('/perf/.data/users.json'))
} catch {
  throw new Error('perf/.data/users.json not found or invalid: run pnpm perf:seed first')
}

const buyers = run.users.length
const winners = Math.min(buyers, run.seats)
const losers = buyers - winners
/** «exactly n» as two counter thresholds */
const exactly = (n) => [`count>=${n}`, `count<=${n}`]

export const options = {
  scenarios: {
    rush: { executor: 'per-vu-iterations', vus: buyers, iterations: 1, maxDuration: '1m' },
  },
  thresholds: {
    checkout_ok: exactly(winners),
    checkout_full: exactly(losers),
    checkout_other: ['count<=0'],
    [`http_req_duration{endpoint:checkout}`]: [`p(95)<${CHECKOUT_P95_MS}`],
  },
}

// 409 «places ran out» is an expected answer, not a failed request
http.setResponseCallback(http.expectedStatuses(STATUS_OK, STATUS_BAD_REQUEST, STATUS_CONFLICT))

const checkoutOk = new Counter('checkout_ok')
const checkoutFull = new Counter('checkout_full')
const checkoutOther = new Counter('checkout_other')

const postCheckout = (cookie, body, tags) =>
  http.post(`${config.baseUrl}/api/checkout`, JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', Cookie: `${SESSION_COOKIE_NAME}=${cookie}` },
    tags,
  })

export function setup() {
  if (run.usedAt) exec.test.abort(`this seed was already used at ${run.usedAt}: run pnpm perf:seed again`)

  // Side-effect free: an authenticated request with an invalid body is rejected with 400 before any DB write
  const res = postCheckout(run.users[0].cookie, {}, { endpoint: 'preflight' })
  if (res.status === STATUS_UNAUTHORIZED) {
    exec.test.abort('session cookies not accepted (401): AUTH_SECRET differs from the app, or the seed is stale')
  }
  if (res.status !== STATUS_BAD_REQUEST) exec.test.abort(`preflight expected 400, got ${res.status}`)

  return { startAt: Date.now() + START_DELAY_MS }
}

export default function ({ startAt }) {
  checkoutOk.add(0)
  checkoutFull.add(0)
  checkoutOther.add(0)

  const user = run.users[exec.vu.idInTest - 1]
  const wait = startAt - Date.now()
  if (wait > 0) sleep(wait / 1000)

  const res = postCheckout(user.cookie, { walkId: run.walkId, quantity: 1 }, { endpoint: 'checkout' })
  if (res.status === STATUS_OK) checkoutOk.add(1)
  else if (res.status === STATUS_CONFLICT && String(res.body).includes('CAPACITY_EXCEEDED')) checkoutFull.add(1)
  else {
    checkoutOther.add(1)
    console.warn(`unexpected checkout answer ${res.status}: ${String(res.body).slice(0, 200)}`)
  }
}
