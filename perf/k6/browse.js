// Scenario 1: a visitor browsing. Run via `pnpm perf:smoke` / `pnpm perf:browse` (see perf/README.md).
import http from 'k6/http'
import { check, sleep } from 'k6'
import exec from 'k6/execution'
import { Counter } from 'k6/metrics'
import encoding from 'k6/encoding'
import {
  assertTarget, basicAuthHeader, browseThresholds, homeAnswerProblem, hostOf, isLocalHost, readConfig,
} from './lib/config.js'
import { discoverSlugs } from './lib/pages.js'

const config = readConfig(__ENV)
// Init context: a throw here aborts the run before any request
assertTarget({ ...config, scenario: 'browse' })

const PROFILES = {
  smoke: { executor: 'constant-vus', vus: 1, duration: '1m' },
  // CI: a few full visits to prove every page renders; no latency limits (see browseThresholds)
  ci: { executor: 'per-vu-iterations', vus: 1, iterations: 3, maxDuration: '2m' },
  // ≈ 5 visitors/s at peak; each visit is 5 pages with think time, so ~40 visitors are on the site at once
  load: {
    executor: 'ramping-arrival-rate',
    startRate: 0,
    timeUnit: '1s',
    preAllocatedVUs: 50,
    maxVUs: 100,
    stages: [
      { target: 5, duration: '1m' },
      { target: 5, duration: '5m' },
      { target: 0, duration: '30s' },
    ],
  },
}

export const options = {
  scenarios: { browse: PROFILES[config.profile] },
  thresholds: browseThresholds(config.profile, { remote: !isLocalHost(hostOf(config.baseUrl)) }),
}

// Staging basic auth; empty when STAGING_USER / STAGING_PASS are not set
const headers = basicAuthHeader(__ENV.STAGING_USER, __ENV.STAGING_PASS, (s) => encoding.b64encode(s))

/** One look at the home page first: a 401 or a dead app stops the run with a hint instead of a minute of errors. */
export function setup() {
  const res = http.get(`${config.baseUrl}/`, { headers, tags: { page: 'setup' } })
  const problem = homeAnswerProblem(res.status, Boolean(headers.Authorization))
  if (problem) exec.test.abort(problem)
}

const skippedDetail = new Counter('skipped_detail')

const MIN_THINK_S = 1
const MAX_THINK_S = 3
const think = () => sleep(MIN_THINK_S + Math.random() * (MAX_THINK_S - MIN_THINK_S))

function visit(path, page) {
  const res = http.get(`${config.baseUrl}${path}`, { headers, tags: { page } })
  check(res, {
    [`${page}: status 200`]: (r) => r.status === 200,
    [`${page}: has <h1>`]: (r) => typeof r.body === 'string' && r.body.includes('<h1'),
  })
  think()
  return res
}

/** Opens a random detail page linked from the listing; an empty listing is skipped and counted. */
function visitDetail(listing, section, page) {
  const slugs = discoverSlugs(typeof listing.body === 'string' ? listing.body : '', section)
  if (slugs.length === 0) {
    skippedDetail.add(1, { page })
    return
  }
  visit(`/${section}/${slugs[Math.floor(Math.random() * slugs.length)]}`, page)
}

export default function () {
  skippedDetail.add(0)
  visit('/', 'home')
  visitDetail(visit('/walks', 'walks'), 'walks', 'walk')
  visitDetail(visit('/expeditions', 'expeditions'), 'expeditions', 'expedition')
}
