import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AxiosError, type AxiosResponse } from 'axios'

// admin-faq SC31–SC33, SC35: create/edit form and edit page.

const { createFaqMock, updateFaqMock, pushMock, refreshMock, notFoundMock, findUniqueMock } = vi.hoisted(() => ({
  createFaqMock: vi.fn(),
  updateFaqMock: vi.fn(),
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
  findUniqueMock: vi.fn(),
}))

vi.mock('@/lib/api/faq', () => ({
  createFaq: createFaqMock,
  updateFaq: updateFaqMock,
  listFaq: vi.fn(),
  deleteFaq: vi.fn(),
  reorderFaq: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  notFound: notFoundMock,
}))
vi.mock('@/lib/prisma', () => ({ prisma: { faq: { findUnique: findUniqueMock } } }))

import { FaqForm } from '@/app/admin/faq/FaqForm'
import EditFaqPage from '@/app/admin/faq/[id]/page'

const ITEM = { id: 7, question: 'Старый вопрос?', answer: 'Старый ответ', order: 2, published: false }

const questionField = () => screen.getByLabelText('Вопрос') as HTMLInputElement
const answerField = () => screen.getByLabelText('Ответ') as HTMLTextAreaElement
const publishedBox = () => screen.getByLabelText('Опубликован') as HTMLInputElement
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

const serverError = (status: number, error: string) =>
  new AxiosError('Request failed', String(status), undefined, undefined, {
    status, data: { error }, statusText: '', headers: {}, config: {},
  } as AxiosResponse)

beforeEach(() => {
  vi.clearAllMocks()
  createFaqMock.mockResolvedValue({ ...ITEM, id: 8 })
  updateFaqMock.mockResolvedValue(ITEM)
})

describe('FaqForm — both fields are required (SC31)', () => {
  it.each([
    ['both empty', '', ''],
    ['question empty', '', 'Ответ'],
    ['question whitespace', '   ', 'Ответ'],
  ])('%s: blocks submit and shows «Введите вопрос»', async (_label, q, a) => {
    render(<FaqForm />)
    type(questionField(), q)
    type(answerField(), a)
    submit()
    expect(await screen.findByText('Введите вопрос')).toBeInTheDocument()
    expect(questionField()).toHaveAttribute('aria-invalid', 'true')
    expect(createFaqMock).not.toHaveBeenCalled()
  })

  it.each([
    ['answer empty', 'Вопрос?', ''],
    ['answer whitespace', 'Вопрос?', ' \n '],
  ])('%s: blocks submit and shows «Введите ответ»', async (_label, q, a) => {
    render(<FaqForm />)
    type(questionField(), q)
    type(answerField(), a)
    submit()
    expect(await screen.findByText('Введите ответ')).toBeInTheDocument()
    expect(answerField()).toHaveAttribute('aria-invalid', 'true')
    expect(createFaqMock).not.toHaveBeenCalled()
  })

  it('both empty: shows both messages', async () => {
    render(<FaqForm />)
    submit()
    expect(await screen.findByText('Введите вопрос')).toBeInTheDocument()
    expect(screen.getByText('Введите ответ')).toBeInTheDocument()
  })

  it('editing: clearing the answer blocks the update', async () => {
    render(<FaqForm item={ITEM} />)
    type(answerField(), '   ')
    submit()
    expect(await screen.findByText('Введите ответ')).toBeInTheDocument()
    expect(updateFaqMock).not.toHaveBeenCalled()
  })

  it('over-limit values show the length messages and block submit', async () => {
    render(<FaqForm />)
    type(questionField(), 'в'.repeat(201))
    type(answerField(), 'о'.repeat(2001))
    submit()
    expect(await screen.findByText('Вопрос не длиннее 200 символов')).toBeInTheDocument()
    expect(screen.getByText('Ответ не длиннее 2000 символов')).toBeInTheDocument()
    expect(createFaqMock).not.toHaveBeenCalled()
  })

  it('shows character counters', () => {
    render(<FaqForm />)
    type(questionField(), 'Птицы?')
    type(answerField(), 'Да')
    expect(screen.getByText('6 / 200')).toBeInTheDocument()
    expect(screen.getByText('2 / 2000')).toBeInTheDocument()
  })
})

describe('FaqForm — create and edit (SC32)', () => {
  it('create: «Опубликован» is checked by default', () => {
    render(<FaqForm />)
    expect(publishedBox().checked).toBe(true)
  })

  it('create: sends trimmed values and goes back to the list', async () => {
    render(<FaqForm />)
    type(questionField(), '  Новый вопрос?  ')
    type(answerField(), '  Новый ответ  ')
    submit()
    await waitFor(() => expect(createFaqMock).toHaveBeenCalledWith({
      question: 'Новый вопрос?', answer: 'Новый ответ', published: true,
    }))
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin/faq'))
  })

  it('edit: prefills values and sends updateFaq(id, …)', async () => {
    render(<FaqForm item={ITEM} />)
    expect(questionField().value).toBe('Старый вопрос?')
    expect(answerField().value).toBe('Старый ответ')
    expect(publishedBox().checked).toBe(false)
    fireEvent.click(publishedBox())
    submit()
    await waitFor(() => expect(updateFaqMock).toHaveBeenCalledWith(7, {
      question: 'Старый вопрос?', answer: 'Старый ответ', published: true,
    }))
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith('/admin/faq'))
  })

  it('a server 400/404 shows the server message and stays on the page', async () => {
    updateFaqMock.mockRejectedValue(serverError(404, 'Вопрос не найден'))
    render(<FaqForm item={ITEM} />)
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Вопрос не найден')
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('an unexpected error shows a generic message and stays on the page', async () => {
    createFaqMock.mockRejectedValue(new Error('Network Error'))
    render(<FaqForm />)
    type(questionField(), 'В?')
    type(answerField(), 'О')
    submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось сохранить вопрос')
    expect(pushMock).not.toHaveBeenCalled()
  })

  it('disables the save button while saving', async () => {
    createFaqMock.mockReturnValue(new Promise(() => {}))
    render(<FaqForm />)
    type(questionField(), 'В?')
    type(answerField(), 'О')
    submit()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled())
  })
})

describe('FaqForm — markdown hint (SC35)', () => {
  it('lists the supported syntax', () => {
    render(<FaqForm />)
    expect(screen.getByText(/\*\*жирный\*\*/)).toBeInTheDocument()
  })
})

describe('edit page (SC33)', () => {
  const renderPage = async (id: string) => render(await EditFaqPage({ params: Promise.resolve({ id }) }))

  it.each(['abc', '1.5', '0'])('id %j → not found, no DB call', async (id) => {
    await expect(renderPage(id)).rejects.toThrow('NEXT_NOT_FOUND')
    expect(findUniqueMock).not.toHaveBeenCalled()
  })

  it('a missing row → not found', async () => {
    findUniqueMock.mockResolvedValue(null)
    await expect(renderPage('99')).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('an existing row → the form, prefilled', async () => {
    findUniqueMock.mockResolvedValue(ITEM)
    await renderPage('7')
    expect(findUniqueMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7 } }))
    expect(questionField().value).toBe('Старый вопрос?')
  })
})
