import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

// admin-faq SC28–SC30: the admin FAQ list.

const { reorderFaqMock, deleteFaqMock, refreshMock } = vi.hoisted(() => ({
  reorderFaqMock: vi.fn(),
  deleteFaqMock: vi.fn(),
  refreshMock: vi.fn(),
}))

vi.mock('@/lib/api/faq', () => ({
  reorderFaq: reorderFaqMock,
  deleteFaq: deleteFaqMock,
  listFaq: vi.fn(),
  createFaq: vi.fn(),
  updateFaq: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: refreshMock }) }))

import { FaqList } from '@/app/admin/faq/FaqList'

const ITEMS = [
  { id: 10, question: 'Первый?', answer: 'А', order: 1, published: true },
  { id: 20, question: 'Второй?', answer: 'Б', order: 2, published: false },
  { id: 30, question: 'Третий?', answer: 'В', order: 3, published: true },
]

const questions = () => screen.getAllByRole('listitem').map(li => within(li).getByTestId('faq-question').textContent)
const row = (question: string) => screen.getByText(question).closest('li') as HTMLElement

const drag = (from: string, to: string) => {
  fireEvent.dragStart(row(from))
  fireEvent.dragOver(row(to))
  fireEvent.drop(row(to))
  fireEvent.dragEnd(row(from))
}

beforeEach(() => {
  vi.clearAllMocks()
  reorderFaqMock.mockResolvedValue(undefined)
  deleteFaqMock.mockResolvedValue(undefined)
})

describe('FaqList — rows (SC28)', () => {
  it('shows every item, including unpublished, in order', () => {
    render(<FaqList initialItems={ITEMS} />)
    expect(questions()).toEqual(['Первый?', 'Второй?', 'Третий?'])
  })

  it('each row has «Изменить» linking to the edit page and an «Удалить» button', () => {
    render(<FaqList initialItems={ITEMS} />)
    const second = row('Второй?')
    expect(within(second).getByRole('link', { name: 'Изменить' })).toHaveAttribute('href', '/admin/faq/20')
    expect(within(second).getByRole('button', { name: 'Удалить' })).toBeInTheDocument()
  })

  it('shows the status badge «Опубликовано» / «Скрыт»', () => {
    render(<FaqList initialItems={ITEMS} />)
    expect(within(row('Первый?')).getByText('Опубликовано')).toBeInTheDocument()
    expect(within(row('Второй?')).getByText('Скрыт')).toBeInTheDocument()
  })

  it('shows «Пока нет вопросов» when the list is empty', () => {
    render(<FaqList initialItems={[]} />)
    expect(screen.getByText('Пока нет вопросов')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).toBeNull()
  })
})

describe('FaqList — drag-and-drop reorder (SC29)', () => {
  it('moves the row and sends { id, order: index+1 } for every item', async () => {
    render(<FaqList initialItems={ITEMS} />)
    drag('Третий?', 'Первый?')
    expect(questions()).toEqual(['Третий?', 'Первый?', 'Второй?'])
    await waitFor(() => expect(reorderFaqMock).toHaveBeenCalledWith([
      { id: 30, order: 1 },
      { id: 10, order: 2 },
      { id: 20, order: 3 },
    ]))
  })

  it('shows «Сохранение порядка…» while saving', async () => {
    reorderFaqMock.mockReturnValue(new Promise(() => {}))
    render(<FaqList initialItems={ITEMS} />)
    drag('Первый?', 'Второй?')
    expect(await screen.findByText('Сохранение порядка…')).toBeInTheDocument()
  })

  it('a failed save restores the order and shows «Не удалось сохранить порядок»', async () => {
    reorderFaqMock.mockRejectedValue(new Error('400'))
    render(<FaqList initialItems={ITEMS} />)
    drag('Первый?', 'Третий?')
    expect(await screen.findByText('Не удалось сохранить порядок')).toBeInTheDocument()
    expect(questions()).toEqual(['Первый?', 'Второй?', 'Третий?'])
  })
})

describe('FaqList — delete (SC30)', () => {
  const openConfirm = (question: string) =>
    fireEvent.click(within(row(question)).getByRole('button', { name: 'Удалить' }))

  it('asks for confirmation before deleting', () => {
    render(<FaqList initialItems={ITEMS} />)
    openConfirm('Второй?')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(deleteFaqMock).not.toHaveBeenCalled()
  })

  it('cancel closes the dialog and deletes nothing', () => {
    render(<FaqList initialItems={ITEMS} />)
    openConfirm('Второй?')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Назад' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(deleteFaqMock).not.toHaveBeenCalled()
  })

  it('confirm calls deleteFaq(id) and refreshes', async () => {
    render(<FaqList initialItems={ITEMS} />)
    openConfirm('Второй?')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    await waitFor(() => expect(deleteFaqMock).toHaveBeenCalledWith(20))
    await waitFor(() => expect(refreshMock).toHaveBeenCalled())
  })

  it('a failed delete shows «Не удалось удалить вопрос» and keeps the row', async () => {
    deleteFaqMock.mockRejectedValue(new Error('500'))
    render(<FaqList initialItems={ITEMS} />)
    openConfirm('Второй?')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Удалить' }))
    expect(await screen.findByText('Не удалось удалить вопрос')).toBeInTheDocument()
    expect(screen.getByText('Второй?')).toBeInTheDocument()
    expect(refreshMock).not.toHaveBeenCalled()
  })
})
