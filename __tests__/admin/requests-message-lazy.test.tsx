import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within, fireEvent } from '@testing-library/react'

const { getRequestMessageMock } = vi.hoisted(() => ({ getRequestMessageMock: vi.fn() }))

vi.mock('@/app/admin/requests/_actions', () => ({
  deleteRequest: vi.fn(),
  updateRequestStatus: vi.fn(),
  getRequestMessage: getRequestMessageMock,
}))

import { RequestsTable, type RequestRow } from '@/app/admin/requests/RequestsTable'

const LOADING = 'Загрузка…'
const LOAD_ERROR = 'Не удалось загрузить сообщение'

const row = (id: string, name: string): RequestRow => ({
  id, name, email: `${id}@test.com`, type: 'CERTIFICATE', expeditionTitle: null,
  status: 'NEW', createdAt: '1 дек. 2026, 10:00',
})

const ROWS = [row('req-a', 'Анна'), row('req-b', 'Борис')]

/** A promise the test resolves or rejects by hand. */
const deferred = <T,>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const openRow = (name: string) => fireEvent.click(screen.getByText(name, { selector: 'td' }))
const dialog = () => screen.getByRole('dialog')

beforeEach(() => {
  vi.clearAllMocks()
})

describe('request modal loads the message on open (C18)', () => {
  it('opens immediately with the details and «Загрузка…», calls the action once, then shows the text', async () => {
    const pending = deferred<string>()
    getRequestMessageMock.mockReturnValue(pending.promise)
    render(<RequestsTable requests={ROWS} />)

    openRow('Анна')
    expect(within(dialog()).getByText('Анна')).toBeInTheDocument()
    expect(within(dialog()).getByText('req-a@test.com')).toBeInTheDocument()
    expect(within(dialog()).getByText(LOADING)).toBeInTheDocument()
    expect(getRequestMessageMock).toHaveBeenCalledTimes(1)
    expect(getRequestMessageMock).toHaveBeenCalledWith('req-a')

    await act(async () => { pending.resolve('Полный текст заявки Анны') })
    expect(within(dialog()).getByText('Полный текст заявки Анны')).toBeInTheDocument()
    expect(within(dialog()).queryByText(LOADING)).toBeNull()
  })

  it('on failure keeps the modal open and shows an error line', async () => {
    getRequestMessageMock.mockRejectedValue(new Error('Forbidden'))
    render(<RequestsTable requests={ROWS} />)

    await act(async () => { openRow('Анна') })
    expect(within(dialog()).getByText('Анна')).toBeInTheDocument()
    expect(within(dialog()).getByText(LOAD_ERROR)).toBeInTheDocument()
    expect(within(dialog()).queryByText(LOADING)).toBeNull()
  })

  it('a slow answer for the previous row never replaces the current row’s message', async () => {
    const slowA = deferred<string>()
    const fastB = deferred<string>()
    getRequestMessageMock.mockImplementation((id: string) => (id === 'req-a' ? slowA.promise : fastB.promise))
    render(<RequestsTable requests={ROWS} />)

    openRow('Анна')
    fireEvent.click(within(dialog()).getByRole('button', { name: /закрыть/i }))
    openRow('Борис')
    await act(async () => { fastB.resolve('Сообщение Бориса') })
    await act(async () => { slowA.resolve('Сообщение Анны') })

    expect(within(dialog()).getByText('Борис')).toBeInTheDocument()
    expect(within(dialog()).getByText('Сообщение Бориса')).toBeInTheDocument()
    expect(screen.queryByText('Сообщение Анны')).toBeNull()
  })
})
