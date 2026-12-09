import { describe, it, expect } from 'vitest'
import { evaluatePm2 } from '@/scripts/ops/check-pm2.mjs'

const app = (name: string, status: string, restarts: number) => ({ name, status, restarts })

describe('evaluatePm2 — crash-loop and errored detection', () => {
  it('healthy when apps are online and restarts did not grow past the threshold', () => {
    const res = evaluatePm2({ birdwatching: 34 }, [app('birdwatching', 'online', 36)], 3)
    expect(res.healthy).toBe(true)
    expect(res.problems).toEqual([])
  })

  it('unhealthy when an app restarted more than the threshold since the last check', () => {
    const res = evaluatePm2({ 'birdwatching-prod': 23 }, [app('birdwatching-prod', 'online', 650)], 3)
    expect(res.healthy).toBe(false)
    expect(res.problems).toEqual(['birdwatching-prod restarted 627 times since last check'])
  })

  it('unhealthy when an app is errored', () => {
    const res = evaluatePm2({}, [app('birdwatching', 'errored', 0)], 3)
    expect(res.healthy).toBe(false)
    expect(res.problems).toEqual(['birdwatching is errored'])
  })

  it('an intentionally stopped app is not a problem', () => {
    const res = evaluatePm2({ 'birdwatching-prod': 24 }, [app('birdwatching-prod', 'stopped', 24)], 3)
    expect(res.healthy).toBe(true)
  })

  it('first run (no previous snapshot) cannot detect a loop and stays healthy', () => {
    const res = evaluatePm2(null, [app('birdwatching', 'online', 500)], 3)
    expect(res.healthy).toBe(true)
  })

  it('a reset counter (pm2 delete + start) is treated as a fresh start, not a loop', () => {
    const res = evaluatePm2({ 'birdwatching-prod': 627 }, [app('birdwatching-prod', 'online', 0)], 3)
    expect(res.healthy).toBe(true)
  })

  it('returns the new snapshot of restart counts to store for the next run', () => {
    const res = evaluatePm2({}, [app('a', 'online', 5), app('b', 'stopped', 2)], 3)
    expect(res.snapshot).toEqual({ a: 5, b: 2 })
  })

  it('reports every problem, not just the first', () => {
    const res = evaluatePm2({ a: 0 }, [app('a', 'online', 10), app('b', 'errored', 0)], 3)
    expect(res.problems).toHaveLength(2)
  })
})
