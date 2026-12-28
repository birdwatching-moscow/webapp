import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'

const { authMock, prismaMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: { user: { findMany: vi.fn(), count: vi.fn() } },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }))

import UsersPage from '@/app/admin/users/page'
import { resolveServerTree } from './helpers/resolveServerTree'

const user = (id: string, role: string) => ({
  id, email: `${id}@test.com`, name: id, role, blockedAt: null, createdAt: new Date('2026-01-01T00:00:00Z'),
})

beforeEach(() => {
  vi.clearAllMocks()
  pushMock.mockReset()
  authMock.mockResolvedValue({ user: { id: 'me', role: 'SUPERADMIN' } })
  prismaMock.user.count.mockResolvedValue(3)
  prismaMock.user.findMany.mockResolvedValue([
    user('buyer', 'USER'), user('admin', 'ADMIN'), user('boss', 'SUPERADMIN'),
  ])
})

const rowFor = (email: string) => screen.getByText(email).closest('tr') as HTMLElement

describe('/admin/users — link to purchases', () => {
  it('a USER email links to their purchases page', async () => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    expect(within(rowFor('buyer@test.com')).getByRole('link', { name: 'buyer@test.com' }))
      .toHaveAttribute('href', '/admin/users/buyer')
  })

  it.each(['admin', 'boss'])('%s (not USER) email is not a link', async (id) => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    expect(within(rowFor(`${id}@test.com`)).queryByRole('link', { name: `${id}@test.com` })).toBeNull()
  })
})

describe('/admin/users — no controls on your own row', () => {
  it.each(['SUPERADMIN', 'ADMIN'])('%s sees no role select, block or delete on their own row', async (role) => {
    authMock.mockResolvedValue({ user: { id: 'me', role } })
    prismaMock.user.findMany.mockResolvedValue([user('me', role), user('buyer', 'USER')])
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    const own = rowFor('me@test.com')
    expect(within(own).queryByRole('combobox')).toBeNull()
    expect(within(own).queryByRole('button')).toBeNull()
    expect(within(rowFor('buyer@test.com')).getByRole('button', { name: 'Заблокировать' })).toBeInTheDocument()
  })
})

describe('/admin/users — hint about clickable rows', () => {
  const HINT = /Нажмите на строку пользователя с ролью USER/

  it('is shown when the list has USER rows', async () => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('is hidden when no row is clickable', async () => {
    prismaMock.user.findMany.mockResolvedValue([user('admin', 'ADMIN')])
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({ tab: 'ADMIN' }) })))
    expect(screen.queryByText(HINT)).toBeNull()
  })
})

describe('/admin/users — Excel export button', () => {
  const EXPORT = { name: 'Скачать Excel' }

  it('is shown on the «Все» tab', async () => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    expect(screen.getByRole('button', EXPORT)).toBeInTheDocument()
  })

  it.each(['USER', 'ADMIN', 'SUPERADMIN', 'blocked'])('is hidden on the %s tab', async (tab) => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({ tab }) })))
    expect(screen.queryByRole('button', EXPORT)).toBeNull()
  })
})

describe('/admin/users — whole USER row opens the purchases page', () => {
  it('clicking a USER row (outside its controls) opens their page', async () => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    fireEvent.click(within(rowFor('buyer@test.com')).getByText('buyer'))
    expect(pushMock).toHaveBeenCalledWith('/admin/users/buyer')
  })

  it.each(['admin', 'boss'])('clicking a %s row does nothing', async (id) => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    fireEvent.click(within(rowFor(`${id}@test.com`)).getByText(`${id}@test.com`))
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('clicking a control in a USER row does not open the page', async () => {
    render(await resolveServerTree(UsersPage({ searchParams: Promise.resolve({}) })))
    fireEvent.click(within(rowFor('buyer@test.com')).getByRole('button', { name: 'Заблокировать' }))
    expect(pushMock).not.toHaveBeenCalled()
  })
})
