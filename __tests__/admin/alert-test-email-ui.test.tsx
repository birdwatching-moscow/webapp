import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { authMock, findManyMock, saveMock, sendTestMock } = vi.hoisted(() => ({
  authMock: vi.fn(),
  findManyMock: vi.fn(),
  saveMock: vi.fn(),
  sendTestMock: vi.fn(),
}))

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/alerts' }))
vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: { alertRecipient: { findMany: findManyMock } } }))
vi.mock('@/app/admin/alerts/_actions', () => ({ saveAlertRecipients: saveMock, sendAlertTestEmail: sendTestMock }))

import AdminAlertsPage from '@/app/admin/alerts/page'
import { AlertTestEmailButton } from '@/app/admin/alerts/AlertTestEmailButton'

const BUTTON = 'Отправить тестовое письмо'
const PENDING = 'Отправляем…'
const HINT = 'Отправит тестовое письмо всем адресам из списка выше'
const OK_COPY = 'Тестовое письмо принято почтовым сервисом. Адресов: 2. Проверьте почту в течение минуты.'
const FAILURES = [
  ['not-configured', 'Почта не настроена на этом сервере. Сообщите разработчикам.'],
  ['send-failed', 'Почтовый сервис не принял письмо. Подробности в BetterStack: запись «mail send failed». Сообщите разработчикам.'],
  ['no-recipients', 'Список получателей пуст: письма об ошибках некому отправлять.'],
  ['throttled', 'Тестовое письмо уже отправляли. Повторите через 42 с.'],
  ['forbidden', 'Нет доступа'],
  ['error', 'Не удалось отправить, попробуйте ещё раз'],
] as const

const renderAs = async (role: 'ADMIN' | 'SUPERADMIN') => {
  authMock.mockResolvedValue({ user: { id: 'me', role } })
  return render(await AdminAlertsPage())
}

const press = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: BUTTON })) })
}

beforeEach(() => {
  vi.clearAllMocks()
  findManyMock.mockResolvedValue([{ email: 'a@x.ru' }, { email: 'b@x.ru' }])
  sendTestMock.mockResolvedValue({ ok: true, count: 2 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('/admin/alerts — test email button (SC-14)', () => {
  it('SUPERADMIN sees the button and its hint', async () => {
    await renderAs('SUPERADMIN')
    expect(screen.getByRole('button', { name: BUTTON })).toBeInTheDocument()
    expect(screen.getByText(HINT)).toBeInTheDocument()
  })

  it('ADMIN sees neither', async () => {
    await renderAs('ADMIN')
    expect(screen.queryByRole('button', { name: BUTTON })).toBeNull()
    expect(screen.queryByText(HINT)).toBeNull()
  })
})

describe('AlertTestEmailButton — states (SC-15)', () => {
  it('calls the action once and is disabled with «Отправляем…» while pending', async () => {
    let resolve!: (v: unknown) => void
    sendTestMock.mockReturnValue(new Promise(r => { resolve = r }))
    render(<AlertTestEmailButton />)
    await press()
    expect(sendTestMock).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: PENDING })).toBeDisabled()
    await act(async () => { resolve({ ok: true, count: 2 }) })
    expect(screen.getByRole('button', { name: BUTTON })).toBeEnabled()
  })

  it('shows the success copy as a status', async () => {
    render(<AlertTestEmailButton />)
    await press()
    expect(screen.getByRole('status')).toHaveTextContent(OK_COPY)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each(FAILURES)('shows the %s copy as an alert', async (code, error) => {
    sendTestMock.mockResolvedValue({ ok: false, code, error })
    render(<AlertTestEmailButton />)
    await press()
    expect(screen.getByRole('alert')).toHaveTextContent(error)
  })

  it('keeps the result on screen (no auto-hide: the component sets no timers)', async () => {
    render(<AlertTestEmailButton />)
    await press()
    expect(screen.getByRole('status')).toHaveTextContent(OK_COPY)
    const source = readFileSync(join(process.cwd(), 'app', 'admin', 'alerts', 'AlertTestEmailButton.tsx'), 'utf8')
    expect(source).not.toMatch(/setTimeout|setInterval/)
  })

  it('clears the previous result when pressed again', async () => {
    render(<AlertTestEmailButton />)
    await press()
    expect(screen.getByRole('status')).toBeInTheDocument()
    sendTestMock.mockReturnValue(new Promise(() => {}))
    await press()
    expect(screen.queryByText(OK_COPY)).toBeNull()
  })
})
