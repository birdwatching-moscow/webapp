import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentProps } from 'react'

// birdid-application-form SC15: the external form link is gone from /admin/birdid and the code.

const { authMock, birdIdMock, birdIdTicketTypeMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  birdIdMock: { upsert: vi.fn() },
  birdIdTicketTypeMock: { deleteMany: vi.fn() },
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => ({ get: () => null }),
}))
vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { birdId: birdIdMock, birdIdTicketType: birdIdTicketTypeMock } }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))

import { BirdIdEditForm } from '@/app/admin/birdid/BirdIdEditForm'

type Props = ComponentProps<typeof BirdIdEditForm>

const initial = {
  id: 'singleton',
  title: 'Bird ID',
  startsAt: '2030-03-01',
  endsAt: '2030-05-01',
  durationDays: 62,
  durationHours: 40,
  difficulty: 2,
  schedule: 'По субботам',
  seminars: 'Лекции',
  includedInPrice: [],
  notIncluded: [],
  registrationDeadline: '2030-02-20',
  registrationOpen: true,
  teamMemberIds: [1],
  ticketTypes: [{ name: 'Стандартный', priceKopecks: 1_500_000, capacity: 0, description: null, sortOrder: 0 }],
} as Props['initial']

beforeEach(() => {
  vi.clearAllMocks()
  window.scrollTo = vi.fn()
  authMock.mockResolvedValue({ user: { id: 'u1', role: 'ADMIN', email: 'admin@example.test' } })
  birdIdMock.upsert.mockResolvedValue({})
  birdIdTicketTypeMock.deleteMany.mockResolvedValue({})
})

describe('/admin/birdid edit form', () => {
  it('has no «Ссылка на форму» field', () => {
    render(<BirdIdEditForm initial={initial} guides={[{ id: 1, name: 'Алексей' }]} />)
    expect(screen.queryByText(/Ссылка на форму/)).toBeNull()
  })

  it('«Сохранить» does not ask for a form link', () => {
    render(<BirdIdEditForm initial={initial} guides={[{ id: 1, name: 'Алексей' }]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(screen.queryByText(/Ссылка на форму/)).toBeNull()
  })
})

describe('saveBirdId', () => {
  it('writes no formUrl to the database', async () => {
    const { saveBirdId } = await import('@/app/admin/birdid/_actions')
    await saveBirdId({
      title: 'Bird ID',
      startsAt: '2030-03-01',
      endsAt: '2030-05-01',
      durationHours: 40,
      difficulty: 2,
      schedule: 'По субботам',
      seminars: 'Лекции',
      includedInPrice: [],
      notIncluded: [],
      registrationDeadline: '2030-02-20',
      registrationOpen: true,
      teamMemberIds: [1],
      ticketTypes: [{ name: 'Стандартный', priceKopecks: 1_500_000, capacity: 0 }],
    })
    expect(birdIdMock.upsert).toHaveBeenCalledTimes(1)
    const args = birdIdMock.upsert.mock.calls[0][0] as { create: object; update: object }
    expect('formUrl' in args.create).toBe(false)
    expect('formUrl' in args.update).toBe(false)
  })
})

describe('no formUrl left in the code', () => {
  const ROOTS = ['app', 'components', 'lib', 'docs']
  const EXTENSIONS = /\.(ts|tsx|md)$/

  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? files(path) : EXTENSIONS.test(name) ? [path] : []
    })

  it.each(ROOTS)('%s/ never mentions formUrl', (root) => {
    const hits = files(join(process.cwd(), root)).filter(f => readFileSync(f, 'utf8').includes('formUrl'))
    expect(hits).toEqual([])
  })
})
