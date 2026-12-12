import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LogRecord } from '@/lib/logger'

const { sendMailMock, recipients } = vi.hoisted(() => ({
  sendMailMock: vi.fn(),
  recipients: {
    list: ['fallback@x.ru'] as string[],
    loaded: false,
    getAlertRecipients: vi.fn(),
    isAlertRecipientsLoaded: vi.fn(),
    waitForAlertRecipients: vi.fn(),
  },
}))

vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
vi.mock('@/lib/alertRecipients', () => ({
  getAlertRecipients: recipients.getAlertRecipients,
  isAlertRecipientsLoaded: recipients.isAlertRecipientsLoaded,
  waitForAlertRecipients: recipients.waitForAlertRecipients,
}))

const UI_LIST = ['sp0lin4@yandex.ru', 'smekhova.p@gmail.com']

const record = (overrides: Partial<LogRecord> = {}): LogRecord => ({
  time: '2026-12-12T19:06:49.734Z',
  level: 'error',
  scope: 'client-error',
  msg: `checkout widget failed ${Math.random()}`,
  ...overrides,
} as LogRecord)

async function loadSink() {
  vi.resetModules()
  return (await import('@/lib/alertSink')).alertSink
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
  vi.clearAllMocks()
  sendMailMock.mockResolvedValue(undefined)
  recipients.list = ['fallback@x.ru']
  recipients.loaded = false
  recipients.getAlertRecipients.mockImplementation(() => recipients.list)
  recipients.isAlertRecipientsLoaded.mockImplementation(() => recipients.loaded)
  recipients.waitForAlertRecipients.mockImplementation(async () => {
    recipients.list = UI_LIST
    recipients.loaded = true
  })
})

describe('alertSink — the list from /admin/alerts, even right after a restart', () => {
  it('waits for the saved list before sending when it has not loaded yet', async () => {
    const sink = await loadSink()
    expect(sink(record(), '')).toBeUndefined() // still returns at once
    await flush()
    expect(recipients.waitForAlertRecipients).toHaveBeenCalledWith(expect.any(Number))
    expect(sendMailMock).toHaveBeenCalledTimes(1)
    expect(sendMailMock.mock.calls[0][0].to).toEqual(UI_LIST)
  })

  it('waits at most a few seconds', async () => {
    const sink = await loadSink()
    sink(record(), '')
    await flush()
    const timeout = recipients.waitForAlertRecipients.mock.calls[0][0] as number
    expect(timeout).toBeGreaterThan(0)
    expect(timeout).toBeLessThanOrEqual(5000)
  })

  it('sends at once, without waiting, when the list is already loaded', async () => {
    recipients.list = UI_LIST
    recipients.loaded = true
    const sink = await loadSink()
    sink(record(), '')
    expect(sendMailMock).toHaveBeenCalledTimes(1)
    expect(sendMailMock.mock.calls[0][0].to).toEqual(UI_LIST)
    expect(recipients.waitForAlertRecipients).not.toHaveBeenCalled()
  })

  it('never drops an alert: if the DB does not answer in time, it still goes to the fallback', async () => {
    recipients.waitForAlertRecipients.mockResolvedValue(undefined) // timed out, nothing loaded
    const sink = await loadSink()
    sink(record(), '')
    await flush()
    expect(sendMailMock).toHaveBeenCalledTimes(1)
    expect(sendMailMock.mock.calls[0][0].to).toBe('fallback@x.ru')
  })

  it('the 5-minute cooldown still applies while waiting', async () => {
    const sink = await loadSink()
    const same = record({ msg: 'same message' })
    sink(same, '')
    sink(same, '')
    await flush()
    expect(sendMailMock).toHaveBeenCalledTimes(1)
  })
})

describe('startup loads the saved list (instrumentation register)', () => {
  it('register() warms the alert recipients inside the nodejs block', () => {
    const source = readFileSync(join(process.cwd(), 'instrumentation.ts'), 'utf8')
    const callAt = source.indexOf('warmAlertRecipients(')
    expect(callAt).toBeGreaterThan(-1)
    const registerAt = source.indexOf('export async function register')
    const guardAt = source.lastIndexOf("if (process.env.NEXT_RUNTIME === 'nodejs'", callAt)
    expect(guardAt).toBeGreaterThan(registerAt)
    expect(source.slice(guardAt, callAt)).not.toMatch(/\r?\n}\r?\n/)
  })
})
