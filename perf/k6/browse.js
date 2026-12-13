// Scenario 1: a visitor browsing. Run via `pnpm perf:smoke` / `pnpm perf:browse` (see perf/README.md).
import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter } from 'k6/metrics'
import { assertTarget, PAGE_P95_MS, readConfig } from './lib/config.js'
import { discoverSlugs } from './lib/pages.js'

const config = readConfig(__ENV)
// Init context: a throw here aborts the run before any request
assertTarget({ ...config, scenario: 'browse' })

const PAGES = ['home', 'walks', 'walk', 'expeditions', 'expedition']

const PROFILES = {
  smoke: { executor: 'constant-vus', vus: 1, duration: '1m' },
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
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    ...Object.fromEntries(PAGES.map((page) => [`http_req_duration{page:${page}}`, [`p(95)<${PAGE_P95_MS}`]])),
  },
}

const skippedDetail = new Counter('skipped_detail')

const MIN_THINK_S = 1
const MAX_THINK_S = 3
const think = () => sleep(MIN_THINK_S + Math.random() * (MAX_THINK_S - MIN_THINK_S))

function visit(path, page) {
  const res = http.get(`${config.baseUrl}${path}`, { tags: { page } })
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
  visit('/', 'home')
  visitDetail(visit('/walks', 'walks'), 'walks', 'walk')
  visitDetail(visit('/expeditions', 'expeditions'), 'expeditions', 'expedition')
}
