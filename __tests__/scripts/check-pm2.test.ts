import { describe, it, expect } from 'vitest'
import { evaluatePm2, excuseDeployRestart, parseArgs } from '@/scripts/ops/check-pm2.mjs'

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

describe('excuseDeployRestart — a deploy restart is not a crash', () => {
  it('raises the deployed app’s stored count by exactly one', () => {
    expect(excuseDeployRestart({ birdwatching: 10, 'birdwatching-prod': 4 }, 'birdwatching'))
      .toEqual({ birdwatching: 11, 'birdwatching-prod': 4 })
  })

  it('does not mutate the stored state', () => {
    const state = { birdwatching: 10 }
    excuseDeployRestart(state, 'birdwatching')
    expect(state).toEqual({ birdwatching: 10 })
  })

  it('leaves the state alone when there is no snapshot yet (the first check only records)', () => {
    expect(excuseDeployRestart(null, 'birdwatching')).toBeNull()
  })

  it('leaves the state alone for an app the check has not seen yet', () => {
    expect(excuseDeployRestart({ other: 2 }, 'birdwatching')).toEqual({ other: 2 })
  })

  it('four deploys within an hour no longer trip the check', () => {
    let state: Record<string, number> | null = { birdwatching: 20 }
    for (let i = 0; i < 4; i++) state = excuseDeployRestart(state, 'birdwatching')
    expect(evaluatePm2(state, [app('birdwatching', 'online', 24)], 3).healthy).toBe(true)
  })

  it('crashes on top of deploys are still caught', () => {
    let state: Record<string, number> | null = { birdwatching: 20 }
    for (let i = 0; i < 4; i++) state = excuseDeployRestart(state, 'birdwatching')
    expect(evaluatePm2(state, [app('birdwatching', 'online', 28)], 3).healthy).toBe(false)
  })
})

describe('parseArgs — command line', () => {
  it('a heartbeat URL runs the check', () => {
    expect(parseArgs(['https://incidents.betterstack.com/api/v1/heartbeat/x']))
      .toEqual({ mode: 'check', heartbeatUrl: 'https://incidents.betterstack.com/api/v1/heartbeat/x' })
  })

  it('--deployed <app> records a deploy restart', () => {
    expect(parseArgs(['--deployed', 'birdwatching'])).toEqual({ mode: 'deployed', app: 'birdwatching' })
  })

  it.each([[[]], [['--deployed']], [['--deployed', '']]])('%j is a usage error', (argv) => {
    expect(parseArgs(argv)).toEqual({ mode: 'usage' })
  })
})
