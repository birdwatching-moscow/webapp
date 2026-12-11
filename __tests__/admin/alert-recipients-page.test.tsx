import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'

const { authMock, findManyMock, saveMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findManyMock: vi.fn(),
  saveMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/alerts' }))
vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { alertRecipient: { findMany: findManyMock } } }))
vi.mock('@/app/admin/alerts/_actions', () => ({ saveAlertRecipients: saveMock }))

import AdminAlertsPage from '@/app/admin/alerts/page'
import { AlertRecipientsForm } from '@/app/admin/alerts/AlertRecipientsForm'

const HEADING = 'Кому приходят письма об ошибках'
const ADD_LABEL = 'Добавить адрес'
/** Success messages hide after ~4 s. */
const STATUS_HIDE_MS_EXPECTED = 4000
const ADMIN_NOTE = 'Изменять список может только суперадминистратор.'
const BETTERSTACK_NOTE = 'Уведомления BetterStack (мониторинг доступности и логов) приходят участникам команды в BetterStack и настраиваются там.'

const renderAs = async (role: 'ADMIN' | 'SUPERADMIN') => {
  authMock.mockResolvedValue({ user: { id: 'me', role } })
  return render(await AdminAlertsPage())
}

/** The list the form sent to the server action. */
const sentList = (call = 0) => String((saveMock.mock.calls[call][1] as FormData).get('recipients')).split('\n')

beforeEach(() => {
  vi.clearAllMocks()
  process.env.ALERT_EMAIL = 'env1@x.ru,env2@x.ru'
  findManyMock.mockResolvedValue([{ email: 'a@x.ru' }, { email: 'b@x.ru' }])
  saveMock.mockResolvedValue({ ok: true, changed: true })
})

afterEach(() => {
  delete process.env.ALERT_EMAIL
})

describe('/admin/alerts — recipients section', () => {
  it('SC28: SUPERADMIN gets the heading, every address with «Удалить», and an add field with «Добавить»', async () => {
    await renderAs('SUPERADMIN')
    expect(screen.getByRole('heading', { level: 2, name: HEADING })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Удалить a@x.ru' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Удалить b@x.ru' })).toBeInTheDocument()
    expect(screen.getByLabelText(ADD_LABEL)).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Добавить' })).toBeInTheDocument()
    expect(screen.getByText(BETTERSTACK_NOTE)).toBeInTheDocument()
  })

  it('SC29: ADMIN sees the list read-only with the note, and no form', async () => {
    await renderAs('ADMIN')
    expect(screen.getByText('a@x.ru')).toBeInTheDocument()
    expect(screen.getByText('b@x.ru')).toBeInTheDocument()
    expect(screen.getByText(ADMIN_NOTE)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /Удалить|Добавить/ })).toBeNull()
  })

  it('SC30: source label «Список задан в админке» when the DB list is non-empty (both roles)', async () => {
    await renderAs('ADMIN')
    expect(screen.getByText('Список задан в админке')).toBeInTheDocument()
  })

  it('SC30: source label «Список по умолчанию на сервере» and the env list when the DB list is empty', async () => {
    findManyMock.mockResolvedValue([])
    await renderAs('ADMIN')
    expect(screen.getByText('Список по умолчанию на сервере')).toBeInTheDocument()
    expect(screen.getByText('env1@x.ru')).toBeInTheDocument()
  })

  it('SC31: a DB read failure renders the fallback list with the default label instead of crashing', async () => {
    findManyMock.mockRejectedValue(new Error('db down'))
    await renderAs('SUPERADMIN')
    expect(screen.getByText('Список по умолчанию на сервере')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Удалить env1@x.ru' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Удалить env2@x.ru' })).toBeInTheDocument()
  })

  it('reads only the email column from the DB', async () => {
    await renderAs('ADMIN')
    expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({ select: { email: true } }))
  })
})

describe('AlertRecipientsForm — adding (SC32)', () => {
  const type = (value: string) => fireEvent.change(screen.getByLabelText(ADD_LABEL), { target: { value } })
  const clickAdd = () => fireEvent.click(screen.getByRole('button', { name: 'Добавить' }))

  it('adds a valid address: sends old + new list and shows «Адрес добавлен»', async () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type(' New@X.ru ')
    clickAdd()
    expect(await screen.findByText('Адрес добавлен')).toBeInTheDocument()
    expect(sentList()).toEqual(['a@x.ru', 'new@x.ru'])
  })

  it('Enter in the field adds too', async () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type('c@x.ru')
    fireEvent.submit(screen.getByLabelText(ADD_LABEL).closest('form')!)
    await waitFor(() => expect(saveMock).toHaveBeenCalled())
    expect(sentList()).toEqual(['a@x.ru', 'c@x.ru'])
  })

  it('an invalid address shows the same message as the login form, marks the field invalid, and is not sent', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type('not an email')
    clickAdd()
    expect(screen.getByRole('alert')).toHaveTextContent('Введите почту в формате name@example.ru')
    expect(screen.getByLabelText(ADD_LABEL)).toHaveAttribute('aria-invalid', 'true')
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('the error disappears as soon as the address is edited', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type('not an email')
    clickAdd()
    type('not an email@')
    expect(screen.queryByText('Введите почту в формате name@example.ru')).toBeNull()
  })

  it('a duplicate (any case) shows «Этот адрес уже в списке» and is not sent', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type('A@X.RU')
    clickAdd()
    expect(screen.getByText('Этот адрес уже в списке')).toBeInTheDocument()
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('an empty field shows «Введите почту, чтобы продолжить» (as on the login page) and is not sent', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    clickAdd()
    expect(screen.getByRole('alert')).toHaveTextContent('Введите почту, чтобы продолжить')
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('at 10 addresses «Добавить» is disabled with a hint', () => {
    render(<AlertRecipientsForm recipients={Array.from({ length: 10 }, (_, i) => `u${i}@x.ru`)} />)
    type('c@x.ru')
    expect(screen.getByRole('button', { name: 'Добавить' })).toBeDisabled()
    expect(screen.getByText('Можно добавить не больше 10 адресов')).toBeInTheDocument()
  })

  it('a server error is shown in role="alert"', async () => {
    saveMock.mockResolvedValue({ ok: false, error: 'Нет доступа' })
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    type('c@x.ru')
    clickAdd()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Нет доступа'))
  })
})

describe('AlertRecipientsForm — success message hides by itself (SC32)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('«Адрес удалён» disappears after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<AlertRecipientsForm recipients={['a@x.ru', 'b@x.ru']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Удалить a@x.ru' }))
    fireEvent.click(within(screen.getByText('Удалить этот адрес?').closest('li')!).getByRole('button', { name: 'Да' }))
    expect(await screen.findByText('Адрес удалён')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(STATUS_HIDE_MS_EXPECTED) })
    expect(screen.queryByText('Адрес удалён')).toBeNull()
  })

  it('«Адрес добавлен» disappears after a few seconds, but not immediately', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    fireEvent.change(screen.getByLabelText(ADD_LABEL), { target: { value: 'c@x.ru' } })
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }))
    expect(await screen.findByText('Адрес добавлен')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByText('Адрес добавлен')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(STATUS_HIDE_MS_EXPECTED) })
    expect(screen.queryByText('Адрес добавлен')).toBeNull()
  })
})

describe('AlertRecipientsForm — removing (SC32)', () => {
  it('asks for confirmation; «Отмена» does nothing', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru', 'b@x.ru']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Удалить a@x.ru' }))
    expect(screen.getByText('Удалить этот адрес?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.queryByText('Удалить этот адрес?')).toBeNull()
    expect(saveMock).not.toHaveBeenCalled()
  })

  it('«Да» sends the list without the address and shows «Адрес удалён»', async () => {
    render(<AlertRecipientsForm recipients={['a@x.ru', 'b@x.ru']} />)
    fireEvent.click(screen.getByRole('button', { name: 'Удалить a@x.ru' }))
    const row = screen.getByText('Удалить этот адрес?').closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: 'Да' }))
    expect(await screen.findByText('Адрес удалён')).toBeInTheDocument()
    expect(sentList()).toEqual(['b@x.ru'])
  })

  it('the last address cannot be removed (disabled, with a hint)', () => {
    render(<AlertRecipientsForm recipients={['a@x.ru']} />)
    expect(screen.getByRole('button', { name: 'Удалить a@x.ru' })).toBeDisabled()
    expect(screen.getByText('Должен остаться хотя бы один адрес')).toBeInTheDocument()
  })
})
