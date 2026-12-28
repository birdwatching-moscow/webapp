import { describe, it, expect } from 'vitest'
import { assertTarget, isLocalHost } from '@/perf/k6/lib/config.js'

// performance-testing SC1, SC2: k6 runs never reach production; heavy runs stay local.

describe('isLocalHost', () => {
  it.each(['localhost', '127.0.0.1', 'host.docker.internal'])('%s is local', (host) => {
    expect(isLocalHost(host)).toBe(true)
  })

  it.each(['staging.example.ru', 'birdwatching.moscow', '10.0.0.5'])('%s is not local', (host) => {
    expect(isLocalHost(host)).toBe(false)
  })
})

describe('assertTarget — production is never a target (SC1)', () => {
  it.each([
    'https://birdwatching.moscow',
    'https://birdwatching.moscow/walks',
    'https://www.birdwatching.moscow',
    'HTTPS://BIRDWATCHING.MOSCOW',
  ])('rejects %s even for smoke', (baseUrl) => {
    expect(() => assertTarget({ baseUrl, scenario: 'browse', profile: 'smoke' })).toThrow(/production/i)
  })

  it('rejects a host listed in blockedHosts', () => {
    expect(() =>
      assertTarget({ baseUrl: 'https://other.example.ru', scenario: 'browse', profile: 'smoke', blockedHosts: ['other.example.ru'] }),
    ).toThrow(/blocked/i)
  })

  it('requires a BASE_URL', () => {
    expect(() => assertTarget({ baseUrl: '', scenario: 'browse', profile: 'smoke' })).toThrow(/BASE_URL/)
  })

  it.each([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://host.docker.internal:3000',
    'https://staging.example.ru',
  ])('allows smoke against %s', (baseUrl) => {
    expect(() => assertTarget({ baseUrl, scenario: 'browse', profile: 'smoke' })).not.toThrow()
  })
})

describe('assertTarget — heavy runs stay local (SC2)', () => {
  it('rejects browse load on a remote host without the flag', () => {
    expect(() => assertTarget({ baseUrl: 'https://staging.example.ru', scenario: 'browse', profile: 'load' }))
      .toThrow(/PERF_ALLOW_REMOTE_LOAD/)
  })

  it('allows browse load on a remote host with the flag', () => {
    expect(() =>
      assertTarget({ baseUrl: 'https://staging.example.ru', scenario: 'browse', profile: 'load', allowRemoteLoad: true }),
    ).not.toThrow()
  })

  it('the flag never opens production', () => {
    expect(() =>
      assertTarget({ baseUrl: 'https://birdwatching.moscow', scenario: 'browse', profile: 'load', allowRemoteLoad: true }),
    ).toThrow(/production/i)
  })

  it('allows browse load locally', () => {
    expect(() => assertTarget({ baseUrl: 'http://host.docker.internal:3000', scenario: 'browse', profile: 'load' }))
      .not.toThrow()
  })

  it('rejects checkout-rush on any remote host, even with the flag', () => {
    expect(() =>
      assertTarget({ baseUrl: 'https://staging.example.ru', scenario: 'checkout-rush', allowRemoteLoad: true }),
    ).toThrow(/local/i)
  })

  it('allows checkout-rush locally', () => {
    expect(() => assertTarget({ baseUrl: 'http://localhost:3000', scenario: 'checkout-rush' })).not.toThrow()
  })
})
