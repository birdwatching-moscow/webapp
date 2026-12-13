import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

// private-request-types SC13: the Excel export honours the type filter and uses the shared labels.

const { authMock, findManyMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findManyMock: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { request: { findMany: findManyMock } } }))

import { GET } from '@/app/api/admin/requests/export/route'

const exportReq = (qs: string) => new NextRequest(`http://localhost/api/admin/requests/export${qs}`)

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { role: 'ADMIN' } })
  findManyMock.mockResolvedValue([])
})

describe('GET /api/admin/requests/export — filters', () => {
  it('passes the type filter to Prisma', async () => {
    const res = await GET(exportReq('?type=PRIVATE_LECTURE'))
    expect(res.status).toBe(200)
    const { where } = findManyMock.mock.calls[0][0]
    expect(where).toEqual({ AND: [{ type: { in: ['PRIVATE_LECTURE'] } }] })
  })

  it('combines search, status and type filters', async () => {
    await GET(exportReq('?q=anna&status=OPEN&type=PRIVATE_WALK&type=PRIVATE_CONSULTATION'))
    const { where } = findManyMock.mock.calls[0][0]
    expect(where.AND).toContainEqual({ status: { in: ['OPEN'] } })
    expect(where.AND).toContainEqual({ type: { in: ['PRIVATE_WALK', 'PRIVATE_CONSULTATION'] } })
    expect(where.AND).toHaveLength(3)
  })

  it('drops unknown types such as the legacy PRIVATE_EVENT', async () => {
    await GET(exportReq('?type=PRIVATE_EVENT'))
    expect(findManyMock.mock.calls[0][0].where).toEqual({})
  })

  it('returns 403 for a non-admin', async () => {
    authMock.mockResolvedValue({ user: { role: 'USER' } })
    const res = await GET(exportReq('?type=PRIVATE_LECTURE'))
    expect(res.status).toBe(403)
    expect(findManyMock).not.toHaveBeenCalled()
  })
})
