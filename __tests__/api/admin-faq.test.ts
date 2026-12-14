import { describe, it, expect, vi, beforeEach } from 'vitest'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { Prisma } from '@/generated/prisma/client'

const { authMock, faqMock, transactionMock, revalidatePathMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  faqMock: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    aggregate: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  transactionMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { faq: faqMock, $transaction: transactionMock } }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

import { GET, POST } from '@/app/api/admin/faq/route'
import { PATCH as PATCH_ITEM, DELETE } from '@/app/api/admin/faq/[id]/route'
import { PATCH as PATCH_REORDER } from '@/app/api/admin/faq/reorder/route'

const BASE = 'http://localhost/api/admin/faq'
const ADMIN = { user: { id: 'a-1', role: 'ADMIN' } }

const jsonReq = (url: string, method: string, body?: unknown) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })

const ctx = (id: string) => ({ params: Promise.resolve({ id }) })

const callGet = () => GET(new NextRequest(BASE))
const callPost = (body: unknown) => POST(jsonReq(BASE, 'POST', body))
const callPatch = (id: string, body: unknown) => PATCH_ITEM(jsonReq(`${BASE}/${id}`, 'PATCH', body), ctx(id))
const callDelete = (id: string) => DELETE(new NextRequest(`${BASE}/${id}`, { method: 'DELETE' }), ctx(id))
const callReorder = (body: unknown) => PATCH_REORDER(jsonReq(`${BASE}/reorder`, 'PATCH', body))

const notFoundError = () =>
  new Prisma.PrismaClientKnownRequestError('Record not found', { code: 'P2025', clientVersion: 'test' })

const ITEMS = [
  { id: 1, question: 'Первый?', answer: 'Да', order: 1, published: true },
  { id: 2, question: 'Второй?', answer: 'Нет', order: 2, published: false },
  { id: 3, question: 'Третий?', answer: 'Может', order: 3, published: true },
]

const prismaCalled = () =>
  [...Object.values(faqMock), transactionMock].some(fn => fn.mock.calls.length > 0)

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue(ADMIN)
  faqMock.findMany.mockResolvedValue(ITEMS)
  faqMock.aggregate.mockResolvedValue({ _max: { order: 3 } })
  faqMock.findFirst.mockResolvedValue({ order: 3 })
  faqMock.create.mockImplementation(({ data }: { data: object }) => Promise.resolve({ id: 4, ...data }))
  faqMock.update.mockImplementation(({ where, data }: { where: { id: number }; data: object }) =>
    Promise.resolve({ ...ITEMS.find(i => i.id === where.id), ...data }))
  faqMock.delete.mockResolvedValue(ITEMS[0])
  // Array form (batch) and callback form (interactive) of $transaction.
  transactionMock.mockImplementation((arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: { faq: typeof faqMock }) => Promise<unknown>)({ faq: faqMock })
      : Promise.all(arg as Promise<unknown>[]))
})

describe('access (SC5)', () => {
  const calls: [string, () => Promise<Response>][] = [
    ['GET', callGet],
    ['POST', () => callPost({ question: 'В?', answer: 'О' })],
    ['PATCH [id]', () => callPatch('1', { published: false })],
    ['DELETE [id]', () => callDelete('1')],
    ['PATCH reorder', () => callReorder({ items: [{ id: 1, order: 1 }] })],
  ]

  it.each(calls)('%s → 401 without a session, no Prisma call', async (_name, call) => {
    authMock.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
    expect(prismaCalled()).toBe(false)
  })

  it.each(calls)('%s → 403 for a USER, no Prisma call', async (_name, call) => {
    authMock.mockResolvedValue({ user: { id: 'u-1', role: 'USER' } })
    expect((await call()).status).toBe(403)
    expect(prismaCalled()).toBe(false)
  })

  it('allows SUPERADMIN', async () => {
    authMock.mockResolvedValue({ user: { id: 's-1', role: 'SUPERADMIN' } })
    expect((await callGet()).status).toBe(200)
  })
})

describe('GET /api/admin/faq (SC6)', () => {
  it('returns all items, published and not, ordered by order then id', async () => {
    const res = await callGet()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(ITEMS)
    const args = faqMock.findMany.mock.calls[0][0]
    expect(args.where).toBeUndefined()
    expect(args.orderBy).toEqual([{ order: 'asc' }, { id: 'asc' }])
  })
})

describe('POST /api/admin/faq (SC7, SC8)', () => {
  it('creates at the end of the list, trims input, published defaults to true → 201', async () => {
    const res = await callPost({ question: '  Новый?  ', answer: ' Ответ ' })
    expect(res.status).toBe(201)
    expect(faqMock.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { question: 'Новый?', answer: 'Ответ', published: true, order: 4 },
    }))
    expect(await res.json()).toMatchObject({ id: 4, question: 'Новый?', order: 4 })
    expect(revalidatePathMock).toHaveBeenCalledWith('/faq')
  })

  it('gets order 1 on an empty table', async () => {
    faqMock.aggregate.mockResolvedValue({ _max: { order: null } })
    faqMock.findFirst.mockResolvedValue(null)
    await callPost({ question: 'В?', answer: 'О' })
    expect(faqMock.create.mock.calls[0][0].data.order).toBe(1)
  })

  it('keeps published: false', async () => {
    await callPost({ question: 'В?', answer: 'О', published: false })
    expect(faqMock.create.mock.calls[0][0].data.published).toBe(false)
  })

  it.each([
    ['empty question', { question: '', answer: 'О' }, 'Введите вопрос'],
    ['whitespace question', { question: '   ', answer: 'О' }, 'Введите вопрос'],
    ['missing question', { answer: 'О' }, 'Введите вопрос'],
    ['empty answer', { question: 'В?', answer: '' }, 'Введите ответ'],
    ['whitespace answer', { question: 'В?', answer: ' \n ' }, 'Введите ответ'],
    ['missing answer', { question: 'В?' }, 'Введите ответ'],
    ['long question', { question: 'в'.repeat(201), answer: 'О' }, 'Вопрос не длиннее 200 символов'],
    ['long answer', { question: 'В?', answer: 'о'.repeat(2001) }, 'Ответ не длиннее 2000 символов'],
  ])('%s → 400 with the Russian message, nothing created', async (_label, body, message) => {
    const res = await callPost(body)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(message)
    expect(faqMock.create).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/admin/faq/[id] (SC9, SC10)', () => {
  it('updates only the provided fields and revalidates /faq', async () => {
    const res = await callPatch('2', { published: true })
    expect(res.status).toBe(200)
    expect(faqMock.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 2 },
      data: { published: true },
    }))
    expect(await res.json()).toMatchObject({ id: 2, published: true })
    expect(revalidatePathMock).toHaveBeenCalledWith('/faq')
  })

  it('trims question and answer', async () => {
    await callPatch('1', { question: ' В? ', answer: ' О ' })
    expect(faqMock.update.mock.calls[0][0].data).toEqual({ question: 'В?', answer: 'О' })
  })

  it.each([
    [{ question: '  ' }, 'Введите вопрос'],
    [{ answer: '' }, 'Введите ответ'],
    [{ question: 'В?', answer: '   ' }, 'Введите ответ'],
    [{}, 'Укажите хотя бы одно поле'],
  ])('%j → 400, nothing changed', async (body, message) => {
    const res = await callPatch('1', body)
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe(message)
    expect(faqMock.update).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('missing row → 404', async () => {
    faqMock.update.mockRejectedValue(notFoundError())
    const res = await callPatch('99', { published: false })
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe('Вопрос не найден')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it.each(['abc', '1.5', '-', '0', '-1'])('id %j → 400', async (id) => {
    const res = await callPatch(id, { published: false })
    expect(res.status).toBe(400)
    expect(faqMock.update).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/admin/faq/[id] (SC10, SC11)', () => {
  it('deletes the row → 200 { ok: true }, revalidates /faq', async () => {
    const res = await callDelete('1')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(faqMock.delete).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 } }))
    expect(revalidatePathMock).toHaveBeenCalledWith('/faq')
  })

  it('missing row → 404, no revalidate', async () => {
    faqMock.delete.mockRejectedValue(notFoundError())
    expect((await callDelete('99')).status).toBe(404)
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it.each(['abc', '1.5'])('id %j → 400', async (id) => {
    expect((await callDelete(id)).status).toBe(400)
    expect(faqMock.delete).not.toHaveBeenCalled()
  })
})

describe('malformed JSON (SC12)', () => {
  it('POST → 400', async () => {
    expect((await callPost('{not json')).status).toBe(400)
  })
  it('PATCH [id] → 400', async () => {
    expect((await callPatch('1', '{not json')).status).toBe(400)
  })
  it('PATCH reorder → 400', async () => {
    expect((await callReorder('{not json')).status).toBe(400)
  })
})

describe('PATCH /api/admin/faq/reorder (SC13–SC15)', () => {
  const FULL = [{ id: 3, order: 1 }, { id: 1, order: 2 }, { id: 2, order: 3 }]

  it('a full permutation → 200, all updates in one $transaction, revalidates /faq', async () => {
    const res = await callReorder({ items: FULL })
    expect(res.status).toBe(200)
    expect(transactionMock).toHaveBeenCalledTimes(1)
    expect(Array.isArray(transactionMock.mock.calls[0][0])).toBe(true)
    expect(faqMock.update).toHaveBeenCalledTimes(3)
    for (const { id, order } of FULL) {
      expect(faqMock.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id }, data: { order } }))
    }
    expect(revalidatePathMock).toHaveBeenCalledWith('/faq')
  })

  it.each([
    ['unknown id', [{ id: 1, order: 1 }, { id: 2, order: 2 }, { id: 99, order: 3 }]],
    ['missing an existing item', [{ id: 1, order: 1 }, { id: 2, order: 2 }]],
    ['duplicate ids', [{ id: 1, order: 1 }, { id: 1, order: 2 }, { id: 2, order: 3 }]],
    ['duplicate orders', [{ id: 1, order: 1 }, { id: 2, order: 1 }, { id: 3, order: 2 }]],
    ['empty array', []],
  ])('%s → 400, $transaction never called', async (_label, items) => {
    const res = await callReorder({ items })
    expect(res.status).toBe(400)
    expect(transactionMock).not.toHaveBeenCalled()
    expect(faqMock.update).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('a DB failure → 500 with a generic body, no revalidate', async () => {
    transactionMock.mockRejectedValue(new Error('connection lost at db.internal:5432'))
    const res = await callReorder({ items: FULL })
    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('db.internal')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('reorder is a static segment next to [id], and [id] rejects id "reorder"', async () => {
    const dir = join(process.cwd(), 'app', 'api', 'admin', 'faq')
    expect(existsSync(join(dir, 'reorder', 'route.ts'))).toBe(true)
    expect(existsSync(join(dir, '[id]', 'route.ts'))).toBe(true)
    expect((await callPatch('reorder', { items: FULL })).status).toBe(400)
    expect(faqMock.update).not.toHaveBeenCalled()
  })
})
