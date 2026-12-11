import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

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
const TEXTAREA_LABEL = 'Адреса, по одному в строке'
const ADMIN_NOTE = 'Изменять список может только суперадминистратор.'
const BETTERSTACK_NOTE = 'Уведомления BetterStack (мониторинг доступности и логов) приходят участникам команды в BetterStack и настраиваются там.'

const renderAs = async (role: 'ADMIN' | 'SUPERADMIN') => {
  authMock.mockResolvedValue({ user: { id: 'me', role } })
  return render(await AdminAlertsPage())
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.ALERT_EMAIL = 'env1@x.ru,env2@x.ru'
  findManyMock.mockResolvedValue([{ email: 'a@x.ru' }, { email: 'b@x.ru' }])
})

afterEach(() => {
  delete process.env.ALERT_EMAIL
})

describe('/admin/alerts — recipients section', () => {
  it('SC28: SUPERADMIN gets the heading, a labelled textarea prefilled one per line, and «Сохранить»', async () => {
    await renderAs('SUPERADMIN')
    expect(screen.getByRole('heading', { level: 2, name: HEADING })).toBeInTheDocument()
    expect(screen.getByLabelText(TEXTAREA_LABEL)).toHaveValue('a@x.ru\nb@x.ru')
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeInTheDocument()
    expect(screen.getByText(BETTERSTACK_NOTE)).toBeInTheDocument()
  })

  it('SC29: ADMIN sees the list read-only with the note, and no form', async () => {
    await renderAs('ADMIN')
    expect(screen.getByText('a@x.ru')).toBeInTheDocument()
    expect(screen.getByText('b@x.ru')).toBeInTheDocument()
    expect(screen.getByText(ADMIN_NOTE)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Сохранить' })).toBeNull()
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
    expect(screen.getByLabelText(TEXTAREA_LABEL)).toHaveValue('env1@x.ru\nenv2@x.ru')
  })

  it('reads only the email column from the DB', async () => {
    await renderAs('ADMIN')
    expect(findManyMock).toHaveBeenCalledWith(expect.objectContaining({ select: { email: true } }))
  })
})

describe('AlertRecipientsForm (SC32)', () => {
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))

  it.each([
    [{ ok: true, changed: true }, 'Получатели сохранены'],
    [{ ok: true, changed: false }, 'Список не изменился'],
  ])('result %j → «%s»', async (result, message) => {
    saveMock.mockResolvedValue(result)
    render(<AlertRecipientsForm initialValue="a@x.ru" />)
    submit()
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('shows the action error in a role="alert" region', async () => {
    saveMock.mockResolvedValue({ ok: false, error: 'Нужен хотя бы один адрес' })
    render(<AlertRecipientsForm initialValue="" />)
    submit()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Нужен хотя бы один адрес'))
  })

  it('sends the textarea value as "recipients"', async () => {
    saveMock.mockResolvedValue({ ok: true, changed: true })
    render(<AlertRecipientsForm initialValue="a@x.ru" />)
    fireEvent.change(screen.getByLabelText(TEXTAREA_LABEL), { target: { value: 'c@x.ru' } })
    submit()
    await waitFor(() => expect(saveMock).toHaveBeenCalled())
    const formData = saveMock.mock.calls[0][1] as FormData
    expect(formData.get('recipients')).toBe('c@x.ru')
  })
})
