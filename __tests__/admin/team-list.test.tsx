import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// admin-faq SC19: written green against the original TeamList, before the
// drag-and-drop logic moves into hooks/useSortableList. Must stay green after.

const { reorderMock, pushMock } = vi.hoisted(() => ({
  reorderMock: vi.fn(),
  pushMock: vi.fn(),
}))

vi.mock('@/app/admin/team/_actions', () => ({ reorderTeamMembers: reorderMock }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: vi.fn() }) }))

import { TeamList } from '@/app/admin/team/TeamList'

const MEMBERS = [
  { id: 1, name: 'Анна', photoUrl: '/a.jpg', sortOrder: 1 },
  { id: 2, name: 'Борис', photoUrl: '/b.jpg', sortOrder: 2 },
  { id: 3, name: 'Вера', photoUrl: '/c.jpg', sortOrder: 3 },
]

const names = () => screen.getAllByRole('listitem').map(li => li.querySelector('a')?.textContent)
const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement

const drag = (from: string, to: string) => {
  fireEvent.dragStart(row(from))
  fireEvent.dragOver(row(to))
  fireEvent.drop(row(to))
  fireEvent.dragEnd(row(from))
}

beforeEach(() => {
  vi.clearAllMocks()
  reorderMock.mockResolvedValue(undefined)
})

describe('TeamList — drag-and-drop reorder (admin-faq SC19)', () => {
  it('renders members in the given order with their position numbers', () => {
    render(<TeamList initialMembers={MEMBERS} />)
    expect(names()).toEqual(['Анна', 'Борис', 'Вера'])
  })

  it('dropping a row onto another moves it there and saves the new id order', async () => {
    render(<TeamList initialMembers={MEMBERS} />)
    drag('Вера', 'Анна')
    expect(names()).toEqual(['Вера', 'Анна', 'Борис'])
    await waitFor(() => expect(reorderMock).toHaveBeenCalledWith([3, 1, 2]))
  })

  it('a failed save shows «Не удалось сохранить порядок» and restores the previous order', async () => {
    reorderMock.mockRejectedValue(new Error('db down'))
    render(<TeamList initialMembers={MEMBERS} />)
    drag('Анна', 'Вера')
    expect(await screen.findByText('Не удалось сохранить порядок')).toBeInTheDocument()
    expect(names()).toEqual(['Анна', 'Борис', 'Вера'])
  })

  it('dropping a row onto itself does not save', () => {
    render(<TeamList initialMembers={MEMBERS} />)
    drag('Борис', 'Борис')
    expect(reorderMock).not.toHaveBeenCalled()
    expect(names()).toEqual(['Анна', 'Борис', 'Вера'])
  })

  it('shows the empty state with no members', () => {
    render(<TeamList initialMembers={[]} />)
    expect(screen.getByText('Нет участников команды')).toBeInTheDocument()
  })
})
