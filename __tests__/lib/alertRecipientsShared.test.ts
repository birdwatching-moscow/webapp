import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Alert emails must go to the list set on /admin/alerts («Кому приходят письма об ошибках»),
// not to ALERT_EMAIL/ADMIN_EMAIL, also right after a deploy and from any route bundle.

const { findManyMock } = vi.hoisted(() => ({ findManyMock: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { alertRecipient: { findMany: findManyMock } } }))

const UI_LIST = ['sp0lin4@yandex.ru', 'smekhova.p@gmail.com']
const CACHE_KEY = '__bmAlertRecipientCache'

/** A fresh module instance — like a separate Next.js route bundle in the same process. */
async function freshModule() {
  vi.resetModules()
  return import('@/lib/alertRecipients')
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
  vi.clearAllMocks()
  delete (globalThis as Record<string, unknown>)[CACHE_KEY]
  process.env.ALERT_EMAIL = 'fallback@x.ru'
  findManyMock.mockResolvedValue(UI_LIST.map(email => ({ email })))
})

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[CACHE_KEY]
  delete process.env.ALERT_EMAIL
  vi.useRealTimers()
})

describe('one recipient list per process', () => {
  it('a save in one module instance is seen by another (e.g. server action vs API route)', async () => {
    const actionBundle = await freshModule()
    actionBundle.setAlertRecipients(UI_LIST)
    const routeBundle = await freshModule()
    expect(routeBundle.isAlertRecipientsLoaded()).toBe(true)
    expect(routeBundle.getAlertRecipients()).toEqual(UI_LIST)
  })

  it('a load started by one instance fills the list for the others', async () => {
    const first = await freshModule()
    await first.warmAlertRecipients()
    const second = await freshModule()
    expect(second.getAlertRecipients()).toEqual(UI_LIST)
    expect(findManyMock).toHaveBeenCalledTimes(1)
  })
})

describe('warmAlertRecipients (called at startup)', () => {
  it('loads the saved list, so the first alert after a deploy uses it', async () => {
    const mod = await freshModule()
    expect(mod.isAlertRecipientsLoaded()).toBe(false)
    await mod.warmAlertRecipients()
    expect(mod.isAlertRecipientsLoaded()).toBe(true)
    expect(mod.getAlertRecipients()).toEqual(UI_LIST)
  })

  it('never throws when the DB is down; the fallback stays available', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    findManyMock.mockRejectedValue(new Error('db down'))
    const mod = await freshModule()
    await expect(mod.warmAlertRecipients()).resolves.toBeUndefined()
    expect(mod.isAlertRecipientsLoaded()).toBe(false)
    expect(mod.getAlertRecipients()).toEqual(['fallback@x.ru'])
  })
})

describe('waitForAlertRecipients', () => {
  it('resolves as soon as the saved list has loaded', async () => {
    let release!: (rows: { email: string }[]) => void
    findManyMock.mockReturnValue(new Promise(resolve => { release = resolve }))
    const mod = await freshModule()
    mod.getAlertRecipients() // starts the load, returns the fallback meanwhile
    const waiting = mod.waitForAlertRecipients(3000)
    release(UI_LIST.map(email => ({ email })))
    await waiting
    expect(mod.getAlertRecipients()).toEqual(UI_LIST)
  })

  it('gives up after the timeout when the DB does not answer', async () => {
    vi.useFakeTimers()
    findManyMock.mockReturnValue(new Promise(() => {}))
    const mod = await freshModule()
    mod.getAlertRecipients()
    const waiting = mod.waitForAlertRecipients(3000)
    await vi.advanceTimersByTimeAsync(3000)
    await expect(waiting).resolves.toBeUndefined()
    expect(mod.getAlertRecipients()).toEqual(['fallback@x.ru'])
  })

  it('resolves at once when the list is already loaded', async () => {
    const mod = await freshModule()
    mod.setAlertRecipients(UI_LIST)
    await expect(mod.waitForAlertRecipients(3000)).resolves.toBeUndefined()
    await flush()
    expect(findManyMock).not.toHaveBeenCalled()
  })
})
