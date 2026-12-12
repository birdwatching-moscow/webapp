import { describe, it, expect } from 'vitest'
import { DEFAULT_THRESHOLDS, evaluateResources, parseMeminfo } from '@/scripts/ops/check-resources.mjs'

const MEMINFO = [
  'MemTotal:        2014856 kB',
  'MemFree:          123456 kB',
  'MemAvailable:     806000 kB',
  'Buffers:           51200 kB',
  'SwapTotal:       1048572 kB',
].join('\n')

const THRESHOLDS = { minAvailablePercent: 10, maxLoadPerCpu: 2 }
const memory = (availableKb: number) => ({ totalKb: 1000, availableKb })

describe('parseMeminfo', () => {
  it('reads MemTotal and MemAvailable in kB', () => {
    expect(parseMeminfo(MEMINFO)).toEqual({ totalKb: 2014856, availableKb: 806000 })
  })

  it('returns null when MemAvailable is missing', () => {
    expect(parseMeminfo('MemTotal:        2014856 kB\nMemFree: 1 kB')).toBeNull()
  })
})

describe('evaluateResources — memory and CPU thresholds', () => {
  it('defaults: alert below 10 % available memory or above 2× load per CPU', () => {
    expect(DEFAULT_THRESHOLDS).toEqual(THRESHOLDS)
  })

  it('healthy when memory and load are within the thresholds', () => {
    const res = evaluateResources({ memory: memory(400), load5: 1.2, cpus: 2 }, THRESHOLDS)
    expect(res).toEqual({ healthy: true, problems: [] })
  })

  it('unhealthy when available memory drops below the minimum', () => {
    const res = evaluateResources({ memory: memory(50), load5: 0.1, cpus: 2 }, THRESHOLDS)
    expect(res.healthy).toBe(false)
    expect(res.problems).toEqual(['available memory 5% < 10%'])
  })

  it('exactly the minimum available memory is still healthy', () => {
    expect(evaluateResources({ memory: memory(100), load5: 0.1, cpus: 2 }, THRESHOLDS).healthy).toBe(true)
  })

  it('unhealthy when the 5-minute load average exceeds CPUs × factor', () => {
    const res = evaluateResources({ memory: memory(400), load5: 4.5, cpus: 2 }, THRESHOLDS)
    expect(res.healthy).toBe(false)
    expect(res.problems).toEqual(['load average 4.50 > 4 (2 CPUs × 2)'])
  })

  it('a load exactly at the limit is still healthy', () => {
    expect(evaluateResources({ memory: memory(400), load5: 4, cpus: 2 }, THRESHOLDS).healthy).toBe(true)
  })

  it('unhealthy when memory could not be read, so a broken check does not stay silent', () => {
    const res = evaluateResources({ memory: null, load5: 0.1, cpus: 2 }, THRESHOLDS)
    expect(res.healthy).toBe(false)
    expect(res.problems).toEqual(['cannot read MemAvailable from /proc/meminfo'])
  })

  it('reports every problem, not just the first', () => {
    const res = evaluateResources({ memory: memory(10), load5: 9, cpus: 2 }, THRESHOLDS)
    expect(res.problems).toHaveLength(2)
  })
})
