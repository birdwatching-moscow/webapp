import { describe, it, expect } from 'vitest'
import {
  assertTarget,
  basicAuthHeader,
  browseThresholds,
  checkoutThresholds,
  readConfig,
} from '@/perf/k6/lib/config.js'

// performance-testing [R2] SC14 (ci profile), SC15 (staging basic auth)

describe('ci profile (SC14)', () => {
  it('readConfig accepts PROFILE=ci', () => {
    expect(readConfig({ BASE_URL: 'http://localhost:3000', PROFILE: 'ci' }).profile).toBe('ci')
  })

  it('readConfig still rejects an unknown profile', () => {
    expect(() => readConfig({ BASE_URL: 'http://localhost:3000', PROFILE: 'stress' })).toThrow(/PROFILE/)
  })

  it('the guard treats ci like smoke: any non-production host, production never', () => {
    expect(() => assertTarget({ baseUrl: 'https://staging.example.ru', scenario: 'browse', profile: 'ci' })).not.toThrow()
    expect(() => assertTarget({ baseUrl: 'https://birdwatching.moscow', scenario: 'browse', profile: 'ci' })).toThrow(/production/i)
  })

  it('browse: ci keeps error and check thresholds but drops every latency threshold', () => {
    const ci = browseThresholds('ci')
    expect(ci).toMatchObject({ http_req_failed: ['rate<0.01'], checks: ['rate>0.99'] })
    expect(Object.keys(ci).filter(k => k.startsWith('http_req_duration'))).toEqual([])
  })

  it.each(['smoke', 'load'])('browse: %s keeps p95 < 500 ms for each of the five pages', (profile) => {
    const thresholds = browseThresholds(profile)
    for (const page of ['home', 'walks', 'walk', 'expeditions', 'expedition']) {
      expect(thresholds[`http_req_duration{page:${page}}`]).toEqual(['p(95)<500'])
    }
  })

  it('checkout: the counts always apply, exactly winners / losers / zero others', () => {
    for (const profile of ['ci', 'smoke']) {
      expect(checkoutThresholds({ profile, winners: 10, losers: 40 })).toMatchObject({
        checkout_ok: ['count>=10', 'count<=10'],
        checkout_full: ['count>=40', 'count<=40'],
        checkout_other: ['count<=0'],
      })
    }
  })

  it('checkout: ci drops the latency threshold, other profiles keep p95 < 1000 ms', () => {
    expect(checkoutThresholds({ profile: 'ci', winners: 10, losers: 40 })).not.toHaveProperty('http_req_duration{endpoint:checkout}')
    expect(checkoutThresholds({ profile: 'smoke', winners: 10, losers: 40 })['http_req_duration{endpoint:checkout}'])
      .toEqual(['p(95)<1000'])
  })
})

describe('basicAuthHeader (SC15)', () => {
  const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64')

  it('builds Basic base64(user:pass) when both are set', () => {
    expect(basicAuthHeader('staging', 's3cret', b64)).toEqual({ Authorization: `Basic ${b64('staging:s3cret')}` })
  })

  it.each([
    ['no user', '', 'pass'],
    ['no password', 'user', ''],
    ['neither', undefined, undefined],
  ])('adds no header with %s', (_name, user, pass) => {
    expect(basicAuthHeader(user, pass, b64)).toEqual({})
  })
})
