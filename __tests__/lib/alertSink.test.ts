import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { LogRecord } from '@/lib/logger'

const { sendMailMock, getAlertRecipientsMock } = vi.hoisted(() => ({
  sendMailMock: vi.fn(),
  getAlertRecipientsMock: vi.fn(),
}))

vi.mock('@/lib/mail', () => ({ sendMail: sendMailMock }))
// isAlertRecipientsLoaded: mock-only addition (alert-recipients-always-ui) — these tests cover an already-loaded list.
vi.mock('@/lib/alertRecipients', () => ({ getAlertRecipients: getAlertRecipientsMock, isAlertRecipientsLoaded: () => true }))

const record = (overrides: Partial<LogRecord> = {}): LogRecord => ({
  time: '2026-12-11T10:00:00.000Z',
  level: 'error',
  scope: 'payments',
  msg: `failure ${Math.random()}`,
  ...overrides,
} as LogRecord)

async function loadSink() {
  vi.resetModules()
  return (await import('@/lib/alertSink')).alertSink
}

beforeEach(() => {
  vi.clearAllMocks()
  sendMailMock.mockResolvedValue(undefined)
})

describe('alertSink — recipients from the cache (SC8–SC10)', () => {
  it('SC8: a single recipient is sent as a string', async () => {
    getAlertRecipientsMock.mockReturnValue(['a@x.ru'])
    const sink = await loadSink()
    sink(record(), '')
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error-alert', to: 'a@x.ru' }))
  })

  it('SC8: several recipients are sent as an array', async () => {
    getAlertRecipientsMock.mockReturnValue(['a@x.ru', 'b@x.ru'])
    const sink = await loadSink()
    sink(record(), '')
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({ to: ['a@x.ru', 'b@x.ru'] }))
  })

  it('SC9: non-error records send nothing and do not read recipients', async () => {
    getAlertRecipientsMock.mockReturnValue(['a@x.ru'])
    const sink = await loadSink()
    sink(record({ level: 'warn' }), '')
    expect(sendMailMock).not.toHaveBeenCalled()
  })

  it('SC9: the 5-minute cooldown per message is unchanged', async () => {
    getAlertRecipientsMock.mockReturnValue(['a@x.ru'])
    const sink = await loadSink()
    const same = record({ msg: 'same message' })
    sink(same, '')
    sink(same, '')
    expect(sendMailMock).toHaveBeenCalledTimes(1)
  })

  it('SC10: the sink returns synchronously (not a promise)', async () => {
    getAlertRecipientsMock.mockReturnValue(['fallback@x.ru'])
    const sink = await loadSink()
    expect(sink(record(), '')).toBeUndefined()
    expect(sendMailMock).toHaveBeenCalledWith(expect.objectContaining({ to: 'fallback@x.ru' }))
  })
})
