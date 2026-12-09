import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = {
  id: string
  orderId: string
  walkId: string
  quantity: number
  reminderSentAt: Date | null
  order: { id: string; status: string; paidAt: Date | null; user: { email: string; deletedAt: Date | null } }
  walk: {
    title: string
    startsAt: Date
    location: string
    status: string
    reminderDaysBefore: number | null
    ticketDateTime: string | null
    meetingPoint: string | null
    directions: string | null
    accompaniment: string | null
    importantInfo: string | null
  }
}

const { store, deliverMailMock, prismaMock } = vi.hoisted(() => {
  const store: { rows: Row[] } = { rows: [] }

  const sameValue = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b

  const matches = (row: Row, where: Record<string, unknown>) =>
    (['orderId', 'walkId', 'reminderSentAt'] as const).every(k =>
      !(k in where) || sameValue(row[k], where[k]))

  const clone = (r: Row): Row => ({
    ...r,
    order: { ...r.order, user: { ...r.order.user } },
    walk: { ...r.walk },
  })

  return {
    store,
    deliverMailMock: vi.fn(),
    prismaMock: {
      orderItem: {
        // Simulates the DB: only rows not yet reminded. All other filtering is the job's business.
        findMany: vi.fn<(args?: unknown) => Promise<Row[]>>(async () => store.rows.filter(r => r.reminderSentAt === null).map(clone)),
        updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: { reminderSentAt: Date | null } }) => {
          const hit = store.rows.filter(r => matches(r, where))
          hit.forEach(r => { r.reminderSentAt = data.reminderSentAt })
          return { count: hit.length }
        }),
      },
    },
  }
})

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ deliverMail: deliverMailMock, sendMail: vi.fn() }))
vi.mock('@/lib/appLogger', () => ({
  createAppLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
}))

import { sendWalkReminders } from '@/lib/reminders/sendWalkReminders'

// Moscow is UTC+3 all year. "MSK" helper: msk('2026-12-14T12:00') → Date for 12:00 Moscow.
const msk = (local: string) => new Date(`${local}:00+03:00`)

const WALK_START = msk('2026-12-14T12:00')
const PAID_EARLY = msk('2026-12-01T10:00')

let seq = 0
function addRow(overrides: {
  orderId?: string
  walkId?: string
  quantity?: number
  order?: Partial<Row['order']>
  user?: Partial<Row['order']['user']>
  walk?: Partial<Row['walk']>
} = {}): Row {
  const row: Row = {
    id: `item-${++seq}`,
    orderId: overrides.orderId ?? 'order-1',
    walkId: overrides.walkId ?? 'walk-1',
    quantity: overrides.quantity ?? 1,
    reminderSentAt: null,
    order: {
      id: overrides.orderId ?? 'order-1',
      status: 'PAID',
      paidAt: PAID_EARLY,
      ...overrides.order,
      user: { email: 'buyer@example.com', deletedAt: null, ...overrides.user },
    },
    walk: {
      title: 'Утиная прогулка',
      startsAt: WALK_START,
      location: 'Парк Сокольники',
      status: 'ACTIVE',
      reminderDaysBefore: 1,
      ticketDateTime: '14 декабря · 12:00',
      meetingPoint: 'У входа',
      directions: null,
      accompaniment: null,
      importantInfo: null,
      ...overrides.walk,
    },
  }
  store.rows.push(row)
  return row
}

beforeEach(() => {
  vi.clearAllMocks()
  store.rows = []
  seq = 0
  deliverMailMock.mockResolvedValue(true)
})

// WALK_START = 14 Dec 12:00 Moscow. For N=1: D = 13 Dec 11:00, L = 13 Dec 12:00.
const IN_WINDOW = msk('2026-12-13T11:30')
const LATER_IN_WINDOW = msk('2026-12-13T11:45')

describe('window (SC20, SC21, SC22)', () => {
  it('N=1: not sent one minute before D', async () => {
    addRow()
    await sendWalkReminders(msk('2026-12-13T10:59'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('N=1: sent at D', async () => {
    addRow()
    const res = await sendWalkReminders(msk('2026-12-13T11:00'))
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    expect(res.sent).toBe(1)
  })

  it('N=1: sent at the deadline (exactly 24h before)', async () => {
    addRow()
    await sendWalkReminders(msk('2026-12-13T12:00'))
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it('N=1: not sent one minute after the deadline', async () => {
    addRow()
    await sendWalkReminders(msk('2026-12-13T12:01'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('N=3: not sent at 10:59 three days before, sent at 11:00 with daysLeft 3', async () => {
    addRow({ walk: { reminderDaysBefore: 3 } })
    await sendWalkReminders(msk('2026-12-11T10:59'))
    expect(deliverMailMock).not.toHaveBeenCalled()
    await sendWalkReminders(msk('2026-12-11T11:00'))
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    expect(deliverMailMock.mock.calls[0][0].data.daysLeft).toBe('3')
  })

  it('reminderDaysBefore=null behaves as N=1', async () => {
    addRow({ walk: { reminderDaysBefore: null } })
    await sendWalkReminders(msk('2026-12-13T10:30'))
    expect(deliverMailMock).not.toHaveBeenCalled()
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })
})

describe('mail payload', () => {
  it('sends a walk-reminder to the buyer with walk data, ticket info and daysLeft', async () => {
    addRow({ quantity: 2 })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledWith({
      to: 'buyer@example.com',
      kind: 'walk-reminder',
      data: expect.objectContaining({
        orderId: 'order-1',
        eventTitle: 'Утиная прогулка',
        startsAt: WALK_START.toISOString(),
        location: 'Парк Сокольники',
        ticketCount: '2',
        daysLeft: '1',
        ticketDateTime: '14 декабря · 12:00',
        meetingPoint: 'У входа',
      }),
    })
  })
})

describe('hourly runs, missed runs, 24h minimum (SC23, SC24, SC25)', () => {
  it('hourly runs over 36 hours send exactly one email, at least 24h ahead', async () => {
    addRow()
    const start = msk('2026-12-13T00:00').getTime()
    for (let h = 0; h < 36; h++) {
      await sendWalkReminders(new Date(start + h * 3_600_000))
    }
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it('N=3: a first run late in the window still sends', async () => {
    addRow({ walk: { reminderDaysBefore: 3 } })
    await sendWalkReminders(msk('2026-12-12T20:00'))
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    expect(deliverMailMock.mock.calls[0][0].data.daysLeft).toBe('2')
  })

  it('N=3: not sent once less than 24h are left', async () => {
    addRow({ walk: { reminderDaysBefore: 3, startsAt: msk('2026-12-14T08:00') } })
    await sendWalkReminders(msk('2026-12-13T09:00'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('not sent at 23:00 the day before an 08:00 walk', async () => {
    addRow({ walk: { startsAt: msk('2026-12-14T08:00') } })
    await sendWalkReminders(msk('2026-12-13T23:00'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('never sent on the walk day itself', async () => {
    addRow({ walk: { startsAt: msk('2026-12-14T18:00'), reminderDaysBefore: 5 } })
    await sendWalkReminders(msk('2026-12-14T00:00'))
    await sendWalkReminders(msk('2026-12-14T09:00'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('not sent for a walk that already started', async () => {
    addRow({ walk: { startsAt: msk('2026-12-13T20:00'), reminderDaysBefore: 5 } })
    await sendWalkReminders(msk('2026-12-13T21:00'))
    expect(deliverMailMock).not.toHaveBeenCalled()
  })
})

describe('eligibility (SC26, SC27, SC28)', () => {
  it('control: eligible row in window is sent', async () => {
    addRow()
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it.each(['CANCELLED', 'DRAFT', 'PAST', 'DELETED'])('walk status %s → no reminder', async (status) => {
    addRow({ walk: { status } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it.each(['PENDING', 'AWAITING_PAYMENT', 'EXPIRED', 'FAILED'])('order status %s → no reminder', async (status) => {
    addRow({ order: { status } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('deleted user → no reminder', async () => {
    addRow({ user: { deletedAt: msk('2026-12-05T10:00') } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('filters on status, user and reminderSentAt in the DB query too', async () => {
    await sendWalkReminders(IN_WINDOW)
    const args = prismaMock.orderItem.findMany.mock.calls[0][0] as { where: Record<string, unknown> }
    expect(args.where).toMatchObject({
      reminderSentAt: null,
      order: expect.objectContaining({ status: 'PAID' }),
      walk: expect.objectContaining({ status: 'ACTIVE' }),
    })
  })
})

describe('late purchase (SC29)', () => {
  const D = msk('2026-12-13T11:00')

  it('paid after D → skipped, not marked', async () => {
    const row = addRow({ order: { paidAt: msk('2026-12-13T11:10') } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).not.toHaveBeenCalled()
    expect(row.reminderSentAt).toBeNull()
  })

  it('paid exactly at D → skipped', async () => {
    addRow({ order: { paidAt: D } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('paid one millisecond before D → sent', async () => {
    addRow({ order: { paidAt: new Date(D.getTime() - 1) } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })
})

describe('grouping (SC30, SC31)', () => {
  it('multi-walk order with both walks in window → one email per walk, flags per walk', async () => {
    const a = addRow({ walkId: 'walk-a', walk: { title: 'Утки', meetingPoint: 'Пруд' } })
    const b = addRow({ walkId: 'walk-b', walk: { title: 'Совы', meetingPoint: 'Лес' } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(2)
    const sent = deliverMailMock.mock.calls.map(c => c[0].data as Record<string, string>)
    expect(sent).toEqual(expect.arrayContaining([
      expect.objectContaining({ eventTitle: 'Утки', meetingPoint: 'Пруд' }),
      expect.objectContaining({ eventTitle: 'Совы', meetingPoint: 'Лес' }),
    ]))
    expect(a.reminderSentAt).not.toBeNull()
    expect(b.reminderSentAt).not.toBeNull()
  })

  it('multi-walk order with one walk out of window → only that walk is reminded', async () => {
    const a = addRow({ walkId: 'walk-a' })
    const b = addRow({ walkId: 'walk-b', walk: { startsAt: msk('2026-12-20T12:00') } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    expect(a.reminderSentAt).not.toBeNull()
    expect(b.reminderSentAt).toBeNull()
  })

  it('two items for the same walk → one email, count summed, both flagged', async () => {
    const a = addRow({ quantity: 2 })
    const b = addRow({ quantity: 1 })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    expect(deliverMailMock.mock.calls[0][0].data.ticketCount).toBe('3')
    expect(a.reminderSentAt).not.toBeNull()
    expect(b.reminderSentAt).not.toBeNull()
  })

  it('two orders for the same walk → one email each', async () => {
    addRow({ orderId: 'order-1' })
    addRow({ orderId: 'order-2', user: { email: 'other@example.com' } })
    await sendWalkReminders(IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(2)
  })
})

describe('dedup, failure, concurrency (SC32–SC35)', () => {
  it('marks rows after success; a second run in the window sends nothing', async () => {
    const row = addRow()
    await sendWalkReminders(IN_WINDOW)
    expect(row.reminderSentAt).toBeInstanceOf(Date)
    await sendWalkReminders(LATER_IN_WINDOW)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it('failed send releases the claim, other orders still processed, next run retries', async () => {
    const failing = addRow({ orderId: 'order-1' })
    const ok = addRow({ orderId: 'order-2' })
    deliverMailMock.mockImplementation(async ({ data }: { data: Record<string, string> }) => data.orderId !== 'order-1')

    const res = await sendWalkReminders(IN_WINDOW)
    expect(res).toMatchObject({ sent: 1, failed: 1 })
    expect(failing.reminderSentAt).toBeNull()
    expect(ok.reminderSentAt).not.toBeNull()

    deliverMailMock.mockResolvedValue(true)
    const retry = await sendWalkReminders(LATER_IN_WINDOW)
    expect(retry.sent).toBe(1)
    expect(failing.reminderSentAt).not.toBeNull()
  })

  it('a throwing send is treated as a failure', async () => {
    const row = addRow()
    deliverMailMock.mockRejectedValue(new Error('boom'))
    const res = await sendWalkReminders(IN_WINDOW)
    expect(res.failed).toBe(1)
    expect(row.reminderSentAt).toBeNull()
  })

  it('two concurrent runs send only once', async () => {
    addRow()
    await Promise.all([sendWalkReminders(IN_WINDOW), sendWalkReminders(IN_WINDOW)])
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it('admin edits after sending do not trigger another reminder', async () => {
    const row = addRow()
    await sendWalkReminders(IN_WINDOW)
    row.walk.startsAt = msk('2026-12-16T12:00')
    row.walk.reminderDaysBefore = 3
    await sendWalkReminders(msk('2026-12-13T11:00'))
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })
})
