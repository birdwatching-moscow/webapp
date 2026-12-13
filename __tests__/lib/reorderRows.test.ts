import { describe, it, expect, vi, beforeEach } from 'vitest'

const { transactionMock } = vi.hoisted(() => ({ transactionMock: vi.fn() }))

vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: transactionMock } }))

import { reorderRows, idsToOrder } from '@/lib/reorderRows'

// Prisma's $transaction takes PrismaPromises; plain promises stand in for them here.
const makeUpdate = () => vi.fn((id: number, order: number) => Promise.resolve({ id, order }) as never)

beforeEach(() => {
  vi.clearAllMocks()
  transactionMock.mockImplementation((ops: unknown[]) => Promise.all(ops))
})

describe('idsToOrder (admin-faq SC16)', () => {
  it('assigns positions 1..n by index', () => {
    expect(idsToOrder([7, 3, 5])).toEqual([
      { id: 7, order: 1 },
      { id: 3, order: 2 },
      { id: 5, order: 3 },
    ])
  })
})

describe('reorderRows (admin-faq SC16)', () => {
  it('runs one update per row inside a single $transaction', async () => {
    const update = makeUpdate()
    await reorderRows([{ id: 2, order: 1 }, { id: 1, order: 2 }], update)

    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(2)
    expect(update).toHaveBeenNthCalledWith(1, 2, 1)
    expect(update).toHaveBeenNthCalledWith(2, 1, 2)
    const [ops] = transactionMock.mock.calls[0] as [unknown[]]
    expect(ops).toHaveLength(2)
  })

  it('uses the given order values, not the index', async () => {
    const update = makeUpdate()
    await reorderRows([{ id: 9, order: 5 }], update)
    expect(update).toHaveBeenCalledWith(9, 5)
  })

  it('propagates a transaction failure', async () => {
    transactionMock.mockRejectedValue(new Error('db down'))
    const update = makeUpdate()
    await expect(reorderRows([{ id: 1, order: 1 }], update)).rejects.toThrow('db down')
  })
})
