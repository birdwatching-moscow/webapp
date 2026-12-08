import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { user: { findMany: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import UsersPage from '@/app/admin/users/page'

const user = (id: string, role: string) => ({
  id, email: `${id}@test.com`, name: id, role, blockedAt: null, createdAt: new Date('2026-01-01T00:00:00Z'),
})

beforeEach(() => {
  vi.clearAllMocks()
  authMock.mockResolvedValue({ user: { id: 'me', role: 'SUPERADMIN' } })
  prismaMock.user.findMany.mockResolvedValue([
    user('buyer', 'USER'), user('admin', 'ADMIN'), user('boss', 'SUPERADMIN'),
  ])
})

const rowFor = (email: string) => screen.getByText(email).closest('tr') as HTMLElement

describe('/admin/users — link to purchases', () => {
  it('a USER email links to their purchases page', async () => {
    render(await UsersPage({ searchParams: Promise.resolve({}) }))
    expect(within(rowFor('buyer@test.com')).getByRole('link', { name: 'buyer@test.com' }))
      .toHaveAttribute('href', '/admin/users/buyer')
  })

  it.each(['admin', 'boss'])('%s (not USER) email is not a link', async (id) => {
    render(await UsersPage({ searchParams: Promise.resolve({}) }))
    expect(within(rowFor(`${id}@test.com`)).queryByRole('link', { name: `${id}@test.com` })).toBeNull()
  })
})
