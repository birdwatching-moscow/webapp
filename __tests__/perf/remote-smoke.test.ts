import { describe, it, expect } from 'vitest'
import { browseThresholds, homeAnswerProblem } from '@/perf/k6/lib/config.js'

// performance-testing [R3] SC19–SC21, from the first staging smoke:
// a typo in STAGING_USER gave a minute of 401s; staging had no detail pages and the run still passed them;
// total time from the tester's machine is mostly network, not the app.

const PAGES = ['home', 'walks', 'walk', 'expeditions', 'expedition']

describe('remote runs limit server time, local runs total time (SC19)', () => {
  it('remote: p95 < 500 ms on http_req_waiting per page, no http_req_duration limits', () => {
    const t = browseThresholds('smoke', { remote: true })
    for (const page of PAGES) expect(t[`http_req_waiting{page:${page}}`]).toEqual(['p(95)<500'])
    expect(Object.keys(t).filter(k => k.startsWith('http_req_duration'))).toEqual([])
  })

  it('local: p95 < 500 ms on http_req_duration per page, as before', () => {
    const t = browseThresholds('load', { remote: false })
    for (const page of PAGES) expect(t[`http_req_duration{page:${page}}`]).toEqual(['p(95)<500'])
    expect(Object.keys(t).filter(k => k.startsWith('http_req_waiting'))).toEqual([])
  })

  it('ci has no latency limits, remote or not', () => {
    for (const remote of [true, false]) {
      const keys = Object.keys(browseThresholds('ci', { remote }))
      expect(keys.filter(k => k.startsWith('http_req_duration') || k.startsWith('http_req_waiting'))).toEqual([])
    }
  })
})

describe('a missing walk or expedition page fails the run (SC20)', () => {
  it.each([
    ['smoke', false], ['smoke', true], ['load', false], ['ci', false],
  ] as const)('%s (remote: %s) fails on any skipped detail page', (profile, remote) => {
    expect(browseThresholds(profile, { remote }).skipped_detail).toEqual(['count<=0'])
  })
})

describe('homeAnswerProblem: stop early with a hint (SC21)', () => {
  it('200 is fine', () => {
    expect(homeAnswerProblem(200, true)).toBeNull()
    expect(homeAnswerProblem(200, false)).toBeNull()
  })

  it('401 without credentials: say which variables to set', () => {
    expect(homeAnswerProblem(401, false)).toMatch(/STAGING_USER.*STAGING_PASS/)
  })

  it('401 with credentials: say they were rejected', () => {
    expect(homeAnswerProblem(401, true)).toMatch(/rejected/i)
  })

  it('any other status: name it', () => {
    expect(homeAnswerProblem(503, false)).toMatch(/503/)
    expect(homeAnswerProblem(0, false)).toMatch(/not reachable/i)
  })
})
