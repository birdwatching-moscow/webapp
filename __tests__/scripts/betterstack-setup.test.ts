import { describe, it, expect } from 'vitest'
import { buildDesired, planChanges, withoutUnauthorizedAttributes } from '@/scripts/ops/betterstack-setup.mjs'

const ENV = {
  PROD_URL: 'https://birdwatching.moscow',
  STAGING_URL: 'https://staging.example.test',
  STAGING_BASIC_USER: 'u',
  STAGING_BASIC_PASS: 'p',
  PROD_HOME_KEYWORD: 'Наблюдаем за птицами',
  PROD_WALKS_KEYWORD: 'Ближайшие прогулки',
  STAGING_HOME_KEYWORD: 'Наблюдаем за птицами',
}

describe('buildDesired', () => {
  it('describes the three keyword monitors with SSL/domain expiry and staging basic auth', () => {
    const { monitors } = buildDesired(ENV)
    expect(monitors.map(m => m.pronounceable_name)).toEqual(['prod-site', 'prod-walks', 'staging-site'])

    const prodSite = monitors[0]
    expect(prodSite).toMatchObject({
      url: 'https://birdwatching.moscow/',
      monitor_type: 'keyword',
      required_keyword: 'Наблюдаем за птицами',
      ssl_expiration: 14,
      domain_expiration: 30,
    })
    expect(monitors[1]).toMatchObject({ url: 'https://birdwatching.moscow/walks', required_keyword: 'Ближайшие прогулки' })
    expect(monitors[2]).toMatchObject({
      url: 'https://staging.example.test/',
      auth_username: 'u',
      auth_password: 'p',
      ssl_expiration: 14,
    })
  })

  it('describes the six heartbeats with period and grace in seconds', () => {
    const { heartbeats } = buildDesired(ENV)
    expect(heartbeats).toEqual([
      { name: 'walk-reminders-staging', period: 3600, grace: 900 },
      { name: 'walk-reminders-prod', period: 3600, grace: 900 },
      { name: 'server-disk', period: 3600, grace: 900 },
      { name: 'server-pm2', period: 3600, grace: 900 },
      // Checked every 5 min: alerts after ~15 min without a healthy sample, so short spikes (a deploy build) do not.
      { name: 'server-resources', period: 600, grace: 300 },
      { name: 'db-backup-prod', period: 86400, grace: 7200 },
    ])
  })

  it('throws listing every missing variable, so nothing is created half-configured', () => {
    expect(() => buildDesired({ PROD_URL: 'https://x' })).toThrow(/STAGING_URL[\s\S]*PROD_HOME_KEYWORD/)
  })

  it('strips a trailing slash from the base URLs', () => {
    const { monitors } = buildDesired({ ...ENV, PROD_URL: 'https://birdwatching.moscow/' })
    expect(monitors[1].url).toBe('https://birdwatching.moscow/walks')
  })
})

describe('planChanges — idempotent by name', () => {
  const desired = buildDesired(ENV)

  it('creates everything on an empty account', () => {
    const plan = planChanges(desired, { monitors: [], heartbeats: [] })
    expect(plan.createMonitors).toHaveLength(3)
    expect(plan.createHeartbeats).toHaveLength(6)
  })

  it('skips monitors and heartbeats that already exist with the same name', () => {
    const plan = planChanges(desired, {
      monitors: [{ attributes: { pronounceable_name: 'prod-site' } }],
      heartbeats: [{ attributes: { name: 'server-disk' } }, { attributes: { name: 'db-backup-prod' } }],
    })
    expect(plan.createMonitors.map(m => m.pronounceable_name)).toEqual(['prod-walks', 'staging-site'])
    expect(plan.createHeartbeats.map(h => h.name)).toEqual([
      'walk-reminders-staging', 'walk-reminders-prod', 'server-pm2', 'server-resources',
    ])
  })
})

describe('withoutUnauthorizedAttributes — plans without expiry checks', () => {
  it('drops the attributes the plan rejected and reports them', () => {
    const spec = { pronounceable_name: 'prod-site', url: 'https://x/', ssl_expiration: 14, domain_expiration: 30, email: true }
    const error = {
      errors: 'Please upgrade your account before using these attributes',
      unauthorized_attributes: { ssl_expiration: 'not in plan', domain_expiration: 'not in plan' },
    }
    const result = withoutUnauthorizedAttributes(spec, error)
    expect(result).toEqual({
      spec: { pronounceable_name: 'prod-site', url: 'https://x/', email: true },
      dropped: ['ssl_expiration', 'domain_expiration'],
    })
  })

  it('returns null for any other error, so it is not retried', () => {
    expect(withoutUnauthorizedAttributes({ pronounceable_name: 'a', url: 'u' }, { errors: 'Invalid url' })).toBeNull()
  })

  it('returns null when the rejected attributes are not in the spec (nothing to drop, retry would loop)', () => {
    const error = { unauthorized_attributes: { sms: 'not in plan' } }
    expect(withoutUnauthorizedAttributes({ pronounceable_name: 'a', url: 'u' }, error)).toBeNull()
  })
})
