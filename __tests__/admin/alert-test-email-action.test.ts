import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { authMock, prismaMock, deliverMailMock, isMailConfiguredMock, alertSinkSpy, log } = vi.hoisted(() => ({
  authMock: vi.fn(),
  prismaMock: {
    alertRecipient: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
  },
  deliverMailMock: vi.fn(),
  isMailConfiguredMock: vi.fn(),
  alertSinkSpy: vi.fn(),
  log: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock('@/lib/auth', () => ({ auth: authMock }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/mail', () => ({ deliverMail: deliverMailMock, isMailConfigured: isMailConfiguredMock, sendMail: vi.fn() }))
vi.mock('@/lib/alertSink', () => ({ alertSink: alertSinkSpy }))
vi.mock('@/lib/appLogger', () => ({ createAppLogger: () => log }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// Real readAlertRecipients (DB, then env fallback), wrapped so one test can force an empty list:
// the real fallback never returns empty (it ends in ADMIN_EMAIL with a built-in default).
vi.mock('@/lib/alertRecipients', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, readAlertRecipients: vi.fn(actual.readAlertRecipients as (...a: unknown[]) => unknown) }
})

import { sendAlertTestEmail } from '@/app/admin/alerts/_actions'
import { readAlertRecipients } from '@/lib/alertRecipients'

const NOW = new Date('2026-12-12T09:00:00.000Z')
const SUPERADMIN = { user: { id: 'su-1', role: 'SUPERADMIN' } }
const COPY = {
  forbidden: 'Нет доступа',
  notConfigured: 'Почта не настроена на этом сервере. Сообщите разработчикам.',
  sendFailed: 'Почтовый сервис не принял письмо. Подробности в BetterStack: запись «mail send failed». Сообщите разработчикам.',
  noRecipients: 'Список получателей пуст: письма об ошибках некому отправлять.',
  error: 'Не удалось отправить, попробуйте ещё раз',
}

const allLogged = () => [...log.error.mock.calls, ...log.warn.mock.calls, ...log.info.mock.calls]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.clearAllMocks()
  process.env.ALERT_EMAIL = 'env@x.ru'
  authMock.mockResolvedValue(SUPERADMIN)
  prismaMock.alertRecipient.findMany.mockResolvedValue([{ email: 'a@x.ru' }, { email: 'b@x.ru' }])
  prismaMock.user.findUnique.mockResolvedValue({ name: 'Анна' })
  isMailConfiguredMock.mockReturnValue(true)
  deliverMailMock.mockResolvedValue(true)
})

afterEach(() => {
  vi.useRealTimers()
  delete process.env.ALERT_EMAIL
})

describe('sendAlertTestEmail — permissions (SC-1)', () => {
  it.each([
    ['ADMIN', { user: { id: 'a-1', role: 'ADMIN' } }],
    ['USER', { user: { id: 'u-1', role: 'USER' } }],
    ['no session', null],
  ])('%s gets «Нет доступа» and touches nothing', async (_label, session) => {
    authMock.mockResolvedValue(session)
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'forbidden', error: COPY.forbidden })
    expect(deliverMailMock).not.toHaveBeenCalled()
    expect(prismaMock.alertRecipient.findMany).not.toHaveBeenCalled()
    expect(allLogged()).toHaveLength(0)
  })

  it('a refused call does not use up the SUPERADMIN throttle budget', async () => {
    authMock.mockResolvedValueOnce({ user: { id: 'su-1', role: 'ADMIN' } })
    await sendAlertTestEmail()
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 2 })
  })
})

describe('sendAlertTestEmail — happy path (SC-2, SC-11)', () => {
  it('sends one alert-test mail to every recipient with the time and the actor name', async () => {
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 2 })
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
    const args = deliverMailMock.mock.calls[0][0]
    expect(args.kind).toBe('alert-test')
    expect(args.to).toEqual(['a@x.ru', 'b@x.ru'])
    expect(Number.isNaN(Date.parse(args.data.time))).toBe(false)
    expect(args.data.actorName).toBe('Анна')
    expect(JSON.stringify(args.data)).not.toContain('su-1')
  })

  it('fails with «error» before sending when the actor row is missing', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null)
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'error', error: COPY.error })
    expect(deliverMailMock).not.toHaveBeenCalled()
  })
})

describe('sendAlertTestEmail — recipients source (SC-3)', () => {
  it('reads the list fresh from the DB, email only', async () => {
    await sendAlertTestEmail()
    expect(prismaMock.alertRecipient.findMany).toHaveBeenCalledWith(expect.objectContaining({ select: { email: true } }))
  })

  it('uses the server fallback when the DB list is empty', async () => {
    prismaMock.alertRecipient.findMany.mockResolvedValue([])
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 1 })
    expect(deliverMailMock.mock.calls[0][0].to).toEqual(['env@x.ru'])
  })

  it('uses the server fallback when the DB read fails', async () => {
    prismaMock.alertRecipient.findMany.mockRejectedValue(new Error('db down'))
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 1 })
    expect(deliverMailMock.mock.calls[0][0].to).toEqual(['env@x.ru'])
  })

  it('never uses the in-memory alert cache', () => {
    const source = readFileSync(join(process.cwd(), 'app', 'admin', 'alerts', '_actions.ts'), 'utf8')
    expect(source).not.toContain('getAlertRecipients')
    expect(source).toContain('readAlertRecipients')
  })
})

describe('sendAlertTestEmail — failures (SC-4, SC-5, SC-6)', () => {
  it('not configured: no send, no DB read', async () => {
    isMailConfiguredMock.mockReturnValue(false)
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'not-configured', error: COPY.notConfigured })
    expect(deliverMailMock).not.toHaveBeenCalled()
    expect(prismaMock.alertRecipient.findMany).not.toHaveBeenCalled()
  })

  it('no recipients: no send', async () => {
    vi.mocked(readAlertRecipients).mockResolvedValueOnce({ list: [], fromAdmin: false })
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'no-recipients', error: COPY.noRecipients })
    expect(deliverMailMock).not.toHaveBeenCalled()
  })

  it('provider refused: «send-failed» with the BetterStack hint', async () => {
    deliverMailMock.mockResolvedValue(false)
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'send-failed', error: COPY.sendFailed })
  })

  it('a rejecting deliverMail gives the same result and does not throw', async () => {
    deliverMailMock.mockRejectedValue(new Error('boom'))
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: false, code: 'send-failed', error: COPY.sendFailed })
  })
})

describe('sendAlertTestEmail — throttle (SC-7)', () => {
  it('a second call within a minute is refused with the seconds left', async () => {
    await sendAlertTestEmail()
    vi.setSystemTime(new Date(NOW.getTime() + 20_000))
    const second = await sendAlertTestEmail()
    expect(second).toMatchObject({ ok: false, code: 'throttled' })
    const seconds = Number(/Повторите через (\d+) с\./.exec((second as { error: string }).error)?.[1])
    expect(seconds).toBeGreaterThanOrEqual(1)
    expect(deliverMailMock).toHaveBeenCalledTimes(1)
  })

  it('another SUPERADMIN is not blocked', async () => {
    await sendAlertTestEmail()
    authMock.mockResolvedValue({ user: { id: 'su-2', role: 'SUPERADMIN' } })
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 2 })
  })

  it('works again after a minute', async () => {
    await sendAlertTestEmail()
    vi.setSystemTime(new Date(NOW.getTime() + 61_000))
    await expect(sendAlertTestEmail()).resolves.toEqual({ ok: true, count: 2 })
    expect(deliverMailMock).toHaveBeenCalledTimes(2)
  })
})

describe('sendAlertTestEmail — never on the error-alert path (SC-8)', () => {
  it.each([
    ['ok', () => {}],
    ['not configured', () => isMailConfiguredMock.mockReturnValue(false)],
    ['send failed', () => deliverMailMock.mockResolvedValue(false)],
    ['actor missing', () => prismaMock.user.findUnique.mockResolvedValue(null)],
  ])('%s: no alertSink, no log.error, never kind error-alert', async (_label, setup) => {
    setup()
    await sendAlertTestEmail()
    expect(alertSinkSpy).not.toHaveBeenCalled()
    expect(log.error).not.toHaveBeenCalled()
    for (const [args] of deliverMailMock.mock.calls) expect(args.kind).not.toBe('error-alert')
  })
})

describe('sendAlertTestEmail — audit log (SC-9, SC-10)', () => {
  it('one warn after a successful send, ids and count only', async () => {
    await sendAlertTestEmail()
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.warn).toHaveBeenCalledWith('admin action: test alert email sent', { actorId: 'su-1', recipientCount: 2 })
  })

  it.each([
    ['not-configured', () => isMailConfiguredMock.mockReturnValue(false)],
    ['send-failed', () => deliverMailMock.mockResolvedValue(false)],
  ])('%s writes a «not sent» warn with the reason', async (reason, setup) => {
    setup()
    await sendAlertTestEmail()
    expect(log.warn).toHaveBeenCalledWith('admin action: test alert email not sent', { actorId: 'su-1', reason })
    expect(log.warn).not.toHaveBeenCalledWith('admin action: test alert email sent', expect.anything())
  })

  it('logs no addresses and nothing that matches the «mail send failed» alert', async () => {
    deliverMailMock.mockResolvedValue(false)
    await sendAlertTestEmail()
    vi.setSystemTime(new Date(NOW.getTime() + 61_000))
    deliverMailMock.mockResolvedValue(true)
    await sendAlertTestEmail()
    const json = JSON.stringify(allLogged())
    expect(json).not.toContain('@')
    for (const [msg] of allLogged()) expect(String(msg)).not.toContain('mail send failed')
  })
})
