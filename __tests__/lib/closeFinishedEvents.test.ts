import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { prismaMock, log } = vi.hoisted(() => ({
  prismaMock: { walk: { updateMany: vi.fn() }, expedition: { updateMany: vi.fn() } },
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { runCloseFinishedEvents } from '@/lib/jobs/closeFinishedEvents'

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.walk.updateMany.mockResolvedValue({ count: 0 })
  prismaMock.expedition.updateMany.mockResolvedValue({ count: 0 })
})

describe('runCloseFinishedEvents — failures reach the logger', () => {
  it('logs an error and does not throw when the DB update fails', async () => {
    const err = new Error('db down')
    prismaMock.walk.updateMany.mockRejectedValue(err)
    await expect(runCloseFinishedEvents()).resolves.toBeUndefined()
    expect(log.error).toHaveBeenCalledWith('closing finished events failed', { err })
  })

  it('logs nothing when it succeeds', async () => {
    await runCloseFinishedEvents()
    expect(prismaMock.walk.updateMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.expedition.updateMany).toHaveBeenCalledTimes(1)
    expect(log.error).not.toHaveBeenCalled()
  })
})

describe('register() uses the logging wrapper', () => {
  it('instrumentation.ts no longer swallows job errors into console.error', () => {
    const source = readFileSync(join(process.cwd(), 'instrumentation.ts'), 'utf8')
    expect(source).toContain('runCloseFinishedEvents')
    expect(source).not.toContain('.catch(console.error)')
  })
})
