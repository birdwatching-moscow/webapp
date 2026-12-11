import { describe, it, expect, vi, beforeEach } from 'vitest'

type Row = { email: string; createdById: string | null }

const { store, authMock, prismaMock, sendMailMock, log, revalidatePathMock, setAlertRecipientsMock, fallbackMock } = vi.hoisted(() => {
  const store: { rows: Row[]; failWith: unknown } = { rows: [], failWith: null }
  const tx = {
    alertRecipient: {
      findMany: vi.fn(async () => store.rows.map(r => ({ email: r.email }))),
      deleteMany: vi.fn(async () => { const count = store.rows.length; store.rows = []; return { count } }),
      createMany: vi.fn(async ({ data }: { data: Row[] }) => { store.rows = data.map(d => ({ ...d })); return { count: data.length } }),
    },
  }
  return {
    store,
    authMock: vi.fn(),
    sendMailMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    setAlertRecipientsMock: vi.fn(),
    fallbackMock: vi.fn(() => ['env@x.ru']),
    log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
    prismaMock: {
      _tx: tx,
      user: { findUnique: vi.fn() },
      $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => {
        if (store.failWith) throw store.failWith
        const snapshot = store.rows.map(r => ({ ...r }))
        try { return await cb(tx) } catch (e) { store.rows = snapshot; throw e }
      }),
    },
  }
})

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))
vi.mock('@/lib/alertRecipients', () => ({
  setAlertRecipients: setAlertRecipientsMock,
  fallbackAlertRecipients: fallbackMock,
}))

import { saveAlertRecipients } from '@/app/admin/alerts/_actions'
import { Prisma } from '@/generated/prisma/client'

const SUPERADMIN = { user: { id: 'su-1', role: 'SUPERADMIN' } }
const form = (value: string) => {
  const fd = new FormData()
  fd.set('recipients', value)
  return fd
}
const save = (value: string) => saveAlertRecipients(null, form(value))

beforeEach(() => {
  vi.clearAllMocks()
  store.rows = []
  store.failWith = null
  authMock.mockResolvedValue(SUPERADMIN)
  prismaMock.user.findUnique.mockResolvedValue({ name: 'Анна' })
  sendMailMock.mockResolvedValue(undefined)
  fallbackMock.mockReturnValue(['env@x.ru'])
})

describe('permissions (SC15)', () => {
  it.each([
    ['ADMIN', { user: { id: 'a-1', role: 'ADMIN' } }],
    ['USER', { user: { id: 'u-1', role: 'USER' } }],
    ['no session', null],
  ])('%s → { ok: false }, nothing touched', async (_label, session) => {
    authMock.mockResolvedValue(session)
    const res = await save('new@x.ru')
    expect(res).toEqual({ ok: false, error: 'Нет доступа' })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
  })
})

describe('validation (SC17)', () => {
  it.each([
    ['', 'Нужен хотя бы один адрес'],
    ['not-an-email', 'Некорректный адрес: not-an-email'],
  ])('%j → exact Russian error, nothing written', async (input, message) => {
    const res = await save(input)
    expect(res).toEqual({ ok: false, error: message })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
  })
})

describe('saving a new list (SC16, SC18, SC21, SC23)', () => {
  it('SC16: replaces rows in one transaction with createdById = actor', async () => {
    store.rows = [{ email: 'old@x.ru', createdById: 'x' }]
    const res = await save('New@x.ru\nsecond@x.ru')
    expect(res).toEqual({ ok: true, changed: true })
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
    expect(store.rows).toEqual([
      { email: 'new@x.ru', createdById: 'su-1' },
      { email: 'second@x.ru', createdById: 'su-1' },
    ])
  })

  it('SC18: emails the union of old and new recipients once, with both lists and the actor name', async () => {
    store.rows = [{ email: 'old@x.ru', createdById: 'x' }, { email: 'keep@x.ru', createdById: 'x' }]
    await save('keep@x.ru\nnew@x.ru')
    expect(sendMailMock).toHaveBeenCalledTimes(1)
    const { to, kind, data } = sendMailMock.mock.calls[0][0] as { to: string[]; kind: string; data: Record<string, string> }
    expect(kind).toBe('alert-recipients-changed')
    expect([...to].sort()).toEqual(['keep@x.ru', 'new@x.ru', 'old@x.ru'])
    expect(data.oldList).toBe('old@x.ru\nkeep@x.ru')
    expect(data.newList).toBe('keep@x.ru\nnew@x.ru')
    expect(data.actorName).toBe('Анна')
    expect(Number.isNaN(Date.parse(data.changedAt))).toBe(false)
  })

  it('SC19: with an empty DB list, the env fallback recipients are the "old" list and are told too', async () => {
    await save('new@x.ru')
    const { to, data } = sendMailMock.mock.calls[0][0] as { to: string[]; data: Record<string, string> }
    expect([...to].sort()).toEqual(['env@x.ru', 'new@x.ru'])
    expect(data.oldList).toBe('env@x.ru')
  })

  it('SC20: the email shows the actor name, never the id', async () => {
    await save('new@x.ru')
    expect(JSON.stringify(sendMailMock.mock.calls[0][0].data)).not.toContain('su-1')
  })

  it('SC21: one audit warning with ids and counts only — no addresses in the log', async () => {
    store.rows = [{ email: 'old@x.ru', createdById: 'x' }]
    await save('a@x.ru\nb@x.ru')
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.warn).toHaveBeenCalledWith('admin action: alert recipients changed', { actorId: 'su-1', oldCount: 1, newCount: 2 })
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('@')
  })

  it('SC23: updates the in-process cache and revalidates the page', async () => {
    await save('new@x.ru')
    expect(setAlertRecipientsMock).toHaveBeenCalledWith(['new@x.ru'])
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/alerts')
  })
})

describe('no-op and failures (SC22, SC24, SC25, SC26)', () => {
  it('SC22: the same set in another order/case → changed: false; no write, mail, log or cache update', async () => {
    store.rows = [{ email: 'a@x.ru', createdById: 'x' }, { email: 'b@x.ru', createdById: 'x' }]
    const res = await save('B@x.ru\na@x.ru')
    expect(res).toEqual({ ok: true, changed: false })
    expect(prismaMock._tx.alertRecipient.deleteMany).not.toHaveBeenCalled()
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(log.warn).not.toHaveBeenCalled()
    expect(setAlertRecipientsMock).not.toHaveBeenCalled()
  })

  it('SC24: a failing notification email does not fail the save', async () => {
    sendMailMock.mockRejectedValue(new Error('smtp down'))
    const res = await save('new@x.ru')
    expect(res).toEqual({ ok: true, changed: true })
    expect(store.rows.map(r => r.email)).toEqual(['new@x.ru'])
  })

  it('SC25: a unique-constraint conflict → retry message, no mail, nothing half-saved', async () => {
    store.rows = [{ email: 'old@x.ru', createdById: 'x' }]
    store.failWith = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' })
    const res = await save('new@x.ru')
    expect(res).toEqual({ ok: false, error: 'Список изменили одновременно, попробуйте ещё раз' })
    expect(sendMailMock).not.toHaveBeenCalled()
    expect(store.rows.map(r => r.email)).toEqual(['old@x.ru'])
  })

  it('SC25: any other DB error → generic error, no mail', async () => {
    store.failWith = new Error('db down')
    const res = await save('new@x.ru')
    expect(res).toEqual({ ok: false, error: 'Не удалось сохранить, попробуйте ещё раз' })
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('an unexpected DB error is logged at error level (alert email), without addresses', async () => {
    store.failWith = new Error('relation "AlertRecipient" does not exist')
    await save('new@x.ru')
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error.mock.calls[0][0]).toBe('saving alert recipients failed')
    expect(JSON.stringify(log.error.mock.calls)).toContain('AlertRecipient')
    expect(JSON.stringify(log.error.mock.calls)).not.toContain('new@x.ru')
  })

  it('a concurrent-edit conflict is not logged as an error (expected, user retries)', async () => {
    store.failWith = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' })
    await save('new@x.ru')
    expect(log.error).not.toHaveBeenCalled()
  })

  it('missing actor user row → generic error before saving', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null)
    const res = await save('new@x.ru')
    expect(res).toEqual({ ok: false, error: 'Не удалось сохранить, попробуйте ещё раз' })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
  })

  it('SC26: two sequential saves → the last one wins in DB and cache', async () => {
    await save('a@x.ru')
    await save('b@x.ru')
    expect(store.rows.map(r => r.email)).toEqual(['b@x.ru'])
    expect(setAlertRecipientsMock).toHaveBeenLastCalledWith(['b@x.ru'])
  })
})
