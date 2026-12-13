import { describe, it, expect, vi, beforeEach } from 'vitest'
import { formatKopecksShort } from '@/utils/formatMoney'

const { prismaMock, deliverMailMock, readRecipientsMock, alertSinkSpy, log } = vi.hoisted(() => ({
  prismaMock: { order: { count: vi.fn(), findMany: vi.fn() } },
  deliverMailMock: vi.fn(),
  readRecipientsMock: vi.fn(),
  alertSinkSpy: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ deliverMail: deliverMailMock }))
vi.mock('@/lib/alertRecipients', () => ({ readAlertRecipients: readRecipientsMock }))
vi.mock('@/lib/alertSink', () => ({ alertSink: alertSinkSpy }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))

import { sendOpenIssuesDigest } from '@/lib/jobs/sendOpenIssuesDigest'
import { OPEN_PAYMENT_ISSUE_WHERE } from '@/lib/admin/paymentIssue'

const NOW = new Date('2026-12-12T06:00:00.000Z')
const HOUR = 3_600_000

const row = (n: number) => ({
  id: `00000000-0000-4000-8000-00000000${String(n).padStart(4, '0')}`,
  createdAt: new Date(NOW.getTime() - (30 + n) * HOUR),
  paymentIssue: `Amount mismatch: expected 150000 kopecks, received ${n} kopecks`,
  orderItems: [{ walk: { id: 'walk-1', title: 'Лесная прогулка' } }],
})

// Changed with human OK (walk-all-tickets): the email goes to admins, so the issue is in Russian.
const issueRu = (n: number) =>
  `Сумма оплаты не совпала с суммой заказа: ожидалось ${formatKopecksShort(150000)}, пришло ${formatKopecksShort(n)}.`

const withRows = (rows: ReturnType<typeof row>[], total = rows.length) => {
  prismaMock.order.count.mockResolvedValue(total)
  prismaMock.order.findMany.mockResolvedValue(rows)
}

const mailData = () => deliverMailMock.mock.calls[0][0].data as Record<string, string>

beforeEach(() => {
  vi.clearAllMocks()
  withRows([row(1), row(2)])
  readRecipientsMock.mockResolvedValue({ list: ['a@x.ru', 'b@x.ru'], fromAdmin: true })
  deliverMailMock.mockResolvedValue(true)
})

describe('sendOpenIssuesDigest — sends one email (SC-1)', () => {
  it('mails every alert recipient once and reports the counts', async () => {
    await expect(sendOpenIssuesDigest(NOW)).resolves.toEqual({ open: 2, listed: 2, sent: true, orderIds: [row(1).id, row(2).id] })
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    const args = deliverMailMock.mock.calls[0][0]
    expect(args.kind).toBe('open-issues-digest')
    expect(args.to).toEqual(['a@x.ru', 'b@x.ru'])
    expect(mailData().total).toBe('2')
    expect(JSON.parse(mailData().items)).toEqual([
      { id: row(1).id, issue: issueRu(1), createdAt: row(1).createdAt.toISOString() },
      { id: row(2).id, issue: issueRu(2), createdAt: row(2).createdAt.toISOString() },
    ])
  })
})

describe('sendOpenIssuesDigest — nothing to report (SC-2)', () => {
  it('sends nothing and does not even read the recipients', async () => {
    withRows([], 0)
    await expect(sendOpenIssuesDigest(NOW)).resolves.toEqual({ open: 0, listed: 0, sent: false, orderIds: [] })
    expect(deliverMailMock).not.toHaveBeenCalled()
    expect(readRecipientsMock).not.toHaveBeenCalled()
  })
})

describe('sendOpenIssuesDigest — query (SC-3, SC-4)', () => {
  it('open issues on orders created at least 24 h ago, oldest first, only the fields it needs', async () => {
    await sendOpenIssuesDigest(NOW)
    const where = { ...OPEN_PAYMENT_ISSUE_WHERE, createdAt: { lte: new Date(NOW.getTime() - 24 * HOUR) } }
    expect(prismaMock.order.count).toHaveBeenCalledWith({ where })
    const args = prismaMock.order.findMany.mock.calls[0][0]
    expect(args.where).toEqual(where)
    expect(args.orderBy).toEqual({ createdAt: 'asc' })
    expect(args.take).toBe(20)
    expect(args.select).toEqual({
      id: true, createdAt: true, paymentIssue: true,
      orderItems: { select: { walk: { select: { id: true, title: true } } } },
    })
  })

  it('the shared open filter excludes resolved and unflagged orders', () => {
    expect(OPEN_PAYMENT_ISSUE_WHERE).toEqual({ paymentIssue: { not: null }, paymentIssueResolvedAt: null })
  })
})

describe('sendOpenIssuesDigest — cap (SC-5)', () => {
  it('lists 20 of 25 and passes the total', async () => {
    withRows(Array.from({ length: 20 }, (_, i) => row(i)), 25)
    await expect(sendOpenIssuesDigest(NOW)).resolves.toMatchObject({ open: 25, listed: 20, sent: true })
    expect(mailData().total).toBe('25')
    expect(JSON.parse(mailData().items)).toHaveLength(20)
  })
})

describe('sendOpenIssuesDigest — send failure (SC-9)', () => {
  it('reports sent: false when the provider refuses', async () => {
    deliverMailMock.mockResolvedValue(false)
    await expect(sendOpenIssuesDigest(NOW)).resolves.toMatchObject({ open: 2, listed: 2, sent: false })
  })
})

describe('sendOpenIssuesDigest — never on the error-alert path (SC-12)', () => {
  it('no log.error and no alertSink on success', async () => {
    await sendOpenIssuesDigest(NOW)
    expect(log.error).not.toHaveBeenCalled()
    expect(alertSinkSpy).not.toHaveBeenCalled()
  })
})
