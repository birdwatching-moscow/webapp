import { describe, it, expect } from 'vitest'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { buildDockerArgs, combineExitCodes, K6_IMAGE, resolveProfile, VERIFY_STEP } from '@/perf/scripts/run-k6.mjs'

// performance-testing SC8: k6 runs in Docker with a pinned image and safe mounts.

const PERF_DIR = 'C:\\Users\\me\\project\\perf'

const args = () =>
  buildDockerArgs({
    script: 'browse.js',
    perfDir: PERF_DIR,
    env: { BASE_URL: 'http://host.docker.internal:3000', PROFILE: 'smoke' },
  })

describe('buildDockerArgs', () => {
  it('pins the k6 image to an exact version, never latest', () => {
    expect(K6_IMAGE).toMatch(/^grafana\/k6:\d+\.\d+\.\d+$/)
    expect(args()).toContain(K6_IMAGE)
    expect(args().join(' ')).not.toMatch(/:latest/)
  })

  it('runs a throwaway container', () => {
    expect(args().slice(0, 2)).toEqual(['run', '--rm'])
  })

  it('mounts the k6 scripts read-only and .data writable, with --mount (Windows drive letters are safe)', () => {
    const a = args()
    const mounts = a.filter((_, i) => a[i - 1] === '--mount')
    expect(mounts).toContain(`type=bind,source=${join(PERF_DIR, 'k6')},target=/perf/k6,readonly`)
    expect(mounts).toContain(`type=bind,source=${join(PERF_DIR, '.data')},target=/perf/.data`)
    expect(a).not.toContain('-v')
  })

  it('passes every env value with -e', () => {
    const a = args()
    expect(a).toContain('BASE_URL=http://host.docker.internal:3000')
    expect(a).toContain('PROFILE=smoke')
    expect(a[a.indexOf('BASE_URL=http://host.docker.internal:3000') - 1]).toBe('-e')
  })

  it('lets the container reach the host app', () => {
    expect(args()).toContain('--add-host=host.docker.internal:host-gateway')
  })

  it('ends with k6 run <script>', () => {
    expect(args().slice(-3)).toEqual([K6_IMAGE, 'run', '/perf/k6/browse.js'])
  })

  it('skips empty env values', () => {
    const a = buildDockerArgs({ script: 'browse.js', perfDir: PERF_DIR, env: { BASE_URL: 'http://x', EMPTY: undefined } })
    expect(a.join(' ')).not.toContain('EMPTY')
  })
})

// [R2] `PROFILE=ci pnpm perf:smoke` must run the ci profile, though the script passes «smoke».
describe('resolveProfile', () => {
  it('PROFILE from the environment wins over the script argument', () => {
    expect(resolveProfile('smoke', 'ci')).toBe('ci')
  })

  it('falls back to the argument, then to smoke', () => {
    expect(resolveProfile('load', undefined)).toBe('load')
    expect(resolveProfile(undefined, '')).toBe('smoke')
  })
})

// The DB check is most useful when k6 fails, so it always runs after a rush (first local run: k6 failed on latency,
// `&&` skipped verify-checkout).
describe('checkout rush: verify always runs', () => {
  it('verify-checkout is the step after a rush, and only after a rush', () => {
    expect(VERIFY_STEP['checkout-rush']).toEqual(['exec', 'tsx', 'perf/scripts/verify-checkout.ts'])
    expect(VERIFY_STEP).not.toHaveProperty('browse')
  })

  it.each([
    [0, 0, 0],
    [99, 0, 99],
    [0, 1, 1],
    [99, 1, 99],
  ])('k6 exit %i + verify exit %i → %i', (k6, verify, expected) => {
    expect(combineExitCodes(k6, verify)).toBe(expected)
  })

  it('a k6 that did not report a status counts as failed', () => {
    expect(combineExitCodes(null, 0)).toBe(1)
  })

  it('perf:checkout no longer chains verify with && (it would be skipped on a k6 failure)', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
    expect(pkg.scripts['perf:checkout']).toBe('node perf/scripts/run-k6.mjs checkout-rush')
  })
})
