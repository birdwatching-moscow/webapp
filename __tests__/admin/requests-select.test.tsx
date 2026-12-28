import { describe, it, expect, vi, beforeEach } from 'vitest'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { findAll } from './helpers/elementTree'

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: { request: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/app/admin/requests/_actions', () => ({
  deleteRequest: vi.fn(),
  updateRequestStatus: vi.fn(),
  getRequestMessage: vi.fn(),
}))

import { RequestsSection } from '@/app/admin/requests/RequestsSection'
import { RequestsTable } from '@/app/admin/requests/RequestsTable'

// What the DB would return if the query still selected everything: the section must not ask for it.
const DB_ROW = {
  id: 'req-a', type: 'CERTIFICATE', name: 'Анна', email: 'a@test.com', status: 'NEW',
  createdAt: new Date('2026-12-01T07:00:00Z'), expedition: { title: 'Байкал' },
}

const runSection = async (): Promise<ReactNode> => {
  const Section = RequestsSection as unknown as (p: { params: Record<string, string> }) => Promise<ReactNode>
  return Section({ params: {} })
}

beforeEach(() => {
  vi.clearAllMocks()
  prismaMock.request.count.mockResolvedValue(1)
  prismaMock.request.findMany.mockResolvedValue([DB_ROW])
})

describe('requests list loads no message text (C11)', () => {
  it('findMany uses select, no include, and does not select message', async () => {
    await runSection()
    const args = prismaMock.request.findMany.mock.calls[0][0]
    expect(args.include).toBeUndefined()
    expect(args.select).toBeDefined()
    expect(args.select).not.toHaveProperty('message')
    expect(args.select.expedition).toEqual({ select: { title: true } })
  })

  it('rows passed to RequestsTable have no message field', async () => {
    const tree = await runSection()
    const [table] = findAll(tree, el => el.type === RequestsTable)
    expect(table).toBeDefined()
    const rows = (table.el as ReactElement<{ requests: Record<string, unknown>[] }>).props.requests
    expect(rows).toHaveLength(1)
    expect(rows[0]).not.toHaveProperty('message')
    expect(rows[0]).toMatchObject({ id: 'req-a', name: 'Анна', expeditionTitle: 'Байкал' })
    expect(isValidElement(table.el)).toBe(true)
  })
})
