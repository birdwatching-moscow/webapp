import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRecipientCache } from '@/lib/alertRecipients'

const TTL = 60_000
const FALLBACK = ['env@x.ru']
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

let clock = 0
const now = () => clock

beforeEach(() => {
  clock = 1_000_000
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const make = (load: () => Promise<string[]>, fallback = () => FALLBACK) =>
  createRecipientCache({ load, now, ttlMs: TTL, fallback })

describe('recipient cache — resolution (SC1–SC3)', () => {
  it('SC1: never loaded → returns the fallback synchronously and starts exactly one load', () => {
    const load = vi.fn(() => new Promise<string[]>(() => {}))
    const cache = make(load)
    expect(cache.getRecipients()).toEqual(FALLBACK)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('SC2: after the load resolves, the DB list is used instead of the fallback', async () => {
    const cache = make(async () => ['a@x.ru'])
    cache.getRecipients()
    await flush()
    expect(cache.getRecipients()).toEqual(['a@x.ru'])
  })

  it('SC3: an empty DB list falls back again', async () => {
    const cache = make(async () => [])
    cache.getRecipients()
    await flush()
    expect(cache.getRecipients()).toEqual(FALLBACK)
  })
})

describe('recipient cache — refresh (SC4, SC6)', () => {
  it('SC4: no reload within the TTL; one background refresh after it, old value returned meanwhile', async () => {
    let value = ['a@x.ru']
    const load = vi.fn(async () => value)
    const cache = make(load)
    cache.getRecipients()
    await flush()

    clock += TTL - 1
    cache.getRecipients()
    expect(load).toHaveBeenCalledTimes(1)

    clock += 1
    value = ['b@x.ru']
    expect(cache.getRecipients()).toEqual(['a@x.ru'])
    expect(load).toHaveBeenCalledTimes(2)
    await flush()
    expect(cache.getRecipients()).toEqual(['b@x.ru'])
  })

  it('SC6: two calls while a load is pending → load called once', () => {
    const load = vi.fn(() => new Promise<string[]>(() => {}))
    const cache = make(load)
    cache.getRecipients()
    clock += TTL * 2
    cache.getRecipients()
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('recipient cache — failures (SC5)', () => {
  it('SC5: a rejected load keeps the previous list, does not throw, logs a warning (never an error)', async () => {
    let fail = false
    const cache = make(async () => {
      if (fail) throw new Error('db down')
      return ['a@x.ru']
    })
    cache.getRecipients()
    await flush()

    fail = true
    clock += TTL
    expect(() => cache.getRecipients()).not.toThrow()
    await flush()
    expect(cache.getRecipients()).toEqual(['a@x.ru'])
    expect(console.warn).toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('SC5: a loader that throws synchronously is handled the same way', async () => {
    const cache = make(() => { throw new Error('boom') })
    expect(cache.getRecipients()).toEqual(FALLBACK)
    await flush()
    expect(cache.getRecipients()).toEqual(FALLBACK)
    expect(console.error).not.toHaveBeenCalled()
  })

  it('SC5: a failing DB is retried at most once per TTL', async () => {
    const load = vi.fn(async (): Promise<string[]> => { throw new Error('db down') })
    const cache = make(load)
    cache.getRecipients()
    await flush()
    cache.getRecipients()
    cache.getRecipients()
    expect(load).toHaveBeenCalledTimes(1)
  })
})

describe('recipient cache — setRecipients (SC7)', () => {
  it('SC7: setRecipients is returned at once; an older in-flight load does not overwrite it', async () => {
    const pending = deferred<string[]>()
    const cache = make(() => pending.promise)
    cache.getRecipients()
    cache.setRecipients(['n@x.ru'])
    expect(cache.getRecipients()).toEqual(['n@x.ru'])
    pending.resolve(['old@x.ru'])
    await flush()
    expect(cache.getRecipients()).toEqual(['n@x.ru'])
  })
})
