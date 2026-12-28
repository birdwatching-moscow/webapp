import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { MailKind } from '@/lib/mail'

const { sesClientSendSpy, alertSinkSpy } = vi.hoisted(() => ({
  sesClientSendSpy: vi.fn(),
  alertSinkSpy: vi.fn(),
}))

vi.mock('@aws-sdk/client-sesv2', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SESv2Client: function (this: any) { this.send = sesClientSendSpy },
  SendEmailCommand: function (input: unknown) { return input },
}))

vi.mock('@/lib/alertSink', () => ({ alertSink: alertSinkSpy }))

type Record_ = { level: string; scope: string; msg: string; [key: string]: unknown }

const RECIPIENT = 'secret.person@example.com'
const CODE = '482915'
const LINK = 'https://x.ru/reset/TOKEN987'
const NAME = 'Иннокентий'

const fetchMock = vi.fn()
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

let consoleSpies: ReturnType<typeof vi.spyOn>[] = []

/** Every argument written to the console, as text. */
const consoleOutput = (): string =>
  consoleSpies.flatMap(spy => spy.mock.calls.flat().map((arg: unknown) =>
    arg instanceof Error ? `${arg.name} ${arg.message} ${arg.stack}` : String(arg),
  )).join('\n')

/** JSON log records written by the default console sink (LOG_FORMAT=json). */
const records = (): Record_[] =>
  consoleSpies.flatMap(spy => spy.mock.calls.map((call: unknown[]) => call[0]))
    .flatMap(line => {
      if (typeof line !== 'string') return []
      try { return [JSON.parse(line) as Record_] } catch { return [] }
    })

const mailRecords = (msg: string) => records().filter(r => r.msg === msg)

/** Fresh module graph so the lazy logger and the «once» flag start clean. */
async function loadMail() {
  vi.resetModules()
  return import('@/lib/mail')
}

const sesRejection = (message: string, name = 'MessageRejected', httpStatusCode = 400) =>
  Object.assign(new Error(message), { name, $metadata: { httpStatusCode } })

beforeEach(() => {
  vi.clearAllMocks()
  process.env.POSTBOX_KEY_ID = 'test-key-id'
  process.env.POSTBOX_KEY_SECRET = 'test-key-secret'
  process.env.LOG_LEVEL = 'debug'
  process.env.LOG_FORMAT = 'json'
  sesClientSendSpy.mockResolvedValue({})
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(new Response(null, { status: 202 }))
  consoleSpies = (['error', 'warn', 'info', 'debug', 'log'] as const)
    .map(method => vi.spyOn(console, method).mockImplementation(() => {}))
})

afterEach(() => {
  delete process.env.POSTBOX_KEY_ID
  delete process.env.POSTBOX_KEY_SECRET
  delete process.env.LOG_LEVEL
  delete process.env.LOG_FORMAT
  delete process.env.LOGTAIL_TOKEN
  delete process.env.LOGTAIL_INGESTING_HOST
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('deliverMail — provider failure is logged (SC-10, SC-11)', () => {
  it('returns false and writes one «mail send failed» error record in the mail scope', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { deliverMail } = await loadMail()

    await expect(deliverMail({ to: RECIPIENT, kind: 'order-paid', data: {} })).resolves.toBe(false)

    const failures = mailRecords('mail send failed')
    expect(failures).toHaveLength(1)
    expect(failures[0]).toMatchObject({ level: 'error', scope: 'mail' })
  })

  it('sendMail resolves to undefined on failure', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { sendMail } = await loadMail()
    await expect(sendMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })).resolves.toBeUndefined()
    expect(mailRecords('mail send failed')).toHaveLength(1)
  })

  it('logs kind, errorName, statusCode and errorMessage — no stack, no err', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Sending quota exceeded', 'LimitExceededException', 429))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: RECIPIENT, kind: 'login-code', data: { code: CODE } })

    const [record] = mailRecords('mail send failed')
    expect(record).toMatchObject({
      kind: 'login-code',
      errorName: 'LimitExceededException',
      statusCode: 429,
      errorMessage: 'Sending quota exceeded',
    })
    expect(record).not.toHaveProperty('stack')
    expect(record).not.toHaveProperty('err')
  })

  it('omits statusCode when the error has no $metadata', async () => {
    sesClientSendSpy.mockRejectedValue(new TypeError('fetch failed'))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })

    const [record] = mailRecords('mail send failed')
    expect(record).toMatchObject({ errorName: 'TypeError', errorMessage: 'fetch failed' })
    expect(record).not.toHaveProperty('statusCode')
  })
})

describe('deliverMail — privacy (SC-12)', () => {
  it.each<[MailKind, Record<string, string>]>([
    ['login-code', { code: CODE }],
    ['password-reset', { link: LINK }],
    ['welcome', { name: NAME }],
  ])('never logs the recipient, %s data, subject or body', async (kind, data) => {
    sesClientSendSpy.mockRejectedValue(sesRejection(
      `Email address is not verified. The following identities failed the check in region RU-CENTRAL1: ${RECIPIENT}`,
    ))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: [RECIPIENT, 'other.person@example.com'], kind, data })

    const output = consoleOutput()
    for (const secret of [RECIPIENT, 'other.person@example.com', CODE, LINK, 'TOKEN987', NAME, 'Код для входа', 'Сброс пароля']) {
      expect(output).not.toContain(secret)
    }
    const [record] = mailRecords('mail send failed')
    expect(record.errorMessage).toContain('[email]')
  })
})

describe('mail logging never alerts by email (SC-13)', () => {
  it('does not call alertSink on a failure', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: RECIPIENT, kind: 'order-paid', data: {} })
    expect(mailRecords('mail send failed')).toHaveLength(1)
    expect(alertSinkSpy).not.toHaveBeenCalled()
  })

  it('lib/mail.ts does not import appLogger or alertSink', () => {
    const source = readFileSync(join(process.cwd(), 'lib', 'mail.ts'), 'utf8')
    expect(source).not.toContain('appLogger')
    expect(source).not.toContain('alertSink')
  })
})

describe('mail logging ships to BetterStack (SC-14)', () => {
  it('POSTs the «mail send failed» record when LOGTAIL is configured', async () => {
    process.env.LOGTAIL_TOKEN = 'source-token'
    process.env.LOGTAIL_INGESTING_HOST = 's123.eu-nbg-2.betterstackdata.com'
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: RECIPIENT, kind: 'order-paid', data: {} })
    await flush()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)
    expect(body).toMatchObject({ message: 'mail send failed', level: 'error', scope: 'mail', kind: 'order-paid' })
    expect(JSON.stringify(body)).not.toContain(RECIPIENT)
  })

  it('without LOGTAIL nothing is POSTed but the console still gets the record', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { deliverMail } = await loadMail()
    await deliverMail({ to: RECIPIENT, kind: 'order-paid', data: {} })
    await flush()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(mailRecords('mail send failed')).toHaveLength(1)
  })
})

describe('a failing error-alert does not recurse (SC-15)', () => {
  it('logs once, returns false and calls the provider exactly once', async () => {
    sesClientSendSpy.mockRejectedValue(sesRejection('Throttling'))
    const { deliverMail } = await loadMail()
    await expect(deliverMail({
      to: ['dev@example.com'],
      kind: 'error-alert',
      data: { scope: 'payments', msg: 'boom', environment: 'staging', time: '2026-12-11T10:00:00.000Z', details: '{}' },
    })).resolves.toBe(false)
    await flush()

    expect(sesClientSendSpy).toHaveBeenCalledTimes(1)
    expect(mailRecords('mail send failed')).toHaveLength(1)
  })
})

describe('a template failure is handled the same way (SC-16)', () => {
  it('returns false and logs «mail send failed» for an unknown kind', async () => {
    const { deliverMail } = await loadMail()
    await expect(deliverMail({ to: RECIPIENT, kind: 'no-such-kind' as MailKind, data: {} })).resolves.toBe(false)
    expect(sesClientSendSpy).not.toHaveBeenCalled()
    expect(mailRecords('mail send failed')).toHaveLength(1)
  })
})

describe('mail not configured (SC-17)', () => {
  it('returns false without calling the provider and warns once per process', async () => {
    delete process.env.POSTBOX_KEY_ID
    const { deliverMail } = await loadMail()

    for (let i = 0; i < 3; i++) {
      await expect(deliverMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })).resolves.toBe(false)
    }

    expect(sesClientSendSpy).not.toHaveBeenCalled()
    const warnings = mailRecords('mail not configured')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toMatchObject({ level: 'warn', scope: 'mail' })
    expect(alertSinkSpy).not.toHaveBeenCalled()
  })

  it('a fresh module import warns again', async () => {
    delete process.env.POSTBOX_KEY_ID
    const first = await loadMail()
    await first.deliverMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })
    const second = await loadMail()
    await second.deliverMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })
    expect(mailRecords('mail not configured')).toHaveLength(2)
  })
})

describe('successful send logs nothing (SC-18)', () => {
  it('returns true with no mail records', async () => {
    const { deliverMail } = await loadMail()
    await expect(deliverMail({ to: RECIPIENT, kind: 'welcome', data: { name: NAME } })).resolves.toBe(true)
    expect(records().filter(r => r.scope === 'mail')).toHaveLength(0)
    expect(consoleOutput()).toBe('')
  })
})
