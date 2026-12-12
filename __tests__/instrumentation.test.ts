import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Instrumentation } from 'next'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const { createAppLoggerMock, errorMock } = vi.hoisted(() => ({
  createAppLoggerMock: vi.fn(),
  errorMock: vi.fn(),
}))

vi.mock('@/lib/appLogger', () => ({ createAppLogger: createAppLoggerMock }))

// closeFinishedEvents is started by register(); keep it out of these tests.
vi.mock('@/lib/jobs/closeFinishedEvents', () => ({ closeFinishedEvents: vi.fn() }))

import { onRequestError } from '@/instrumentation'

type ErrorRequest = Parameters<Instrumentation.onRequestError>[1]
type ErrorContext = Parameters<Instrumentation.onRequestError>[2]

const request = (overrides: Partial<ErrorRequest> = {}): ErrorRequest => ({
  path: '/api/auth/verify-login-code',
  method: 'POST',
  headers: {},
  ...overrides,
})

const context = (overrides: Partial<ErrorContext> = {}): ErrorContext => ({
  routerKind: 'App Router',
  routePath: '/api/auth/verify-login-code',
  routeType: 'route',
  revalidateReason: undefined,
  ...overrides,
})

const withDigest = (digest: string, message = 'boom'): Error =>
  Object.assign(new Error(message), { digest })

const ORIGINAL_RUNTIME = process.env.NEXT_RUNTIME

beforeEach(() => {
  vi.clearAllMocks()
  createAppLoggerMock.mockReturnValue({ error: errorMock })
  process.env.NEXT_RUNTIME = 'nodejs'
})

afterEach(() => {
  if (ORIGINAL_RUNTIME === undefined) delete process.env.NEXT_RUNTIME
  else process.env.NEXT_RUNTIME = ORIGINAL_RUNTIME
})

describe('onRequestError — contract (SC-1)', () => {
  it('is exported with the Instrumentation.onRequestError type', () => {
    const handler: Instrumentation.onRequestError = onRequestError
    expect(typeof handler).toBe('function')
  })
})

describe('instrumentation.ts — Node-only imports stay out of other bundles', () => {
  // Next bundles instrumentation.ts for non-Node runtimes too. The bundler drops a Node-only
  // import (appLogger → Prisma → node:os/node:crypto) only when it sits inside a direct
  // `if (process.env.NEXT_RUNTIME === 'nodejs') { … }` block — an early `!== 'nodejs') return`
  // leaves the import in and `pnpm dev` fails with «Can't resolve 'os'».
  const source = readFileSync(join(process.cwd(), 'instrumentation.ts'), 'utf8')

  it('has no early return on a non-Node runtime', () => {
    expect(source).not.toMatch(/NEXT_RUNTIME\s*!==\s*'nodejs'/)
  })

  it.each([['@/lib/appLogger'], ['@/lib/jobs/closeFinishedEvents']])('imports %s only inside a nodejs block', (mod) => {
    const importAt = source.indexOf(`import('${mod}')`)
    expect(importAt).toBeGreaterThan(-1)
    const guardAt = source.lastIndexOf("if (process.env.NEXT_RUNTIME === 'nodejs'", importAt)
    expect(guardAt).toBeGreaterThan(-1)
    // No closing function body between the guard and the import
    expect(source.slice(guardAt, importAt)).not.toMatch(/\r?\n}\r?\n/)
  })
})

describe('onRequestError — runtime guard (SC-2)', () => {
  it.each([['edge'], [undefined]])('does nothing when NEXT_RUNTIME is %s', async (runtime) => {
    if (runtime === undefined) delete process.env.NEXT_RUNTIME
    else process.env.NEXT_RUNTIME = runtime
    await onRequestError(new Error('boom'), request(), context())
    expect(createAppLoggerMock).not.toHaveBeenCalled()
    expect(errorMock).not.toHaveBeenCalled()
  })
})

describe('onRequestError — logging (SC-3, SC-4)', () => {
  it('logs at error level in the request-error scope with a stable per-route message', async () => {
    await onRequestError(new Error('db down'), request(), context())
    expect(createAppLoggerMock).toHaveBeenCalledWith('request-error')
    expect(errorMock).toHaveBeenCalledTimes(1)
    expect(errorMock.mock.calls[0][0]).toBe('unhandled server error in /api/auth/verify-login-code')
  })

  it('uses routePath (no ids, no query) even when the request path has them', async () => {
    await onRequestError(
      new Error('db down'),
      request({ path: '/api/orders/ord_123?x=1' }),
      context({ routePath: '/api/orders/[id]' }),
    )
    expect(errorMock.mock.calls[0][0]).toBe('unhandled server error in /api/orders/[id]')
  })

  it('falls back to «unknown route» when routePath is empty', async () => {
    await onRequestError(new Error('db down'), request(), context({ routePath: '' }))
    expect(errorMock.mock.calls[0][0]).toBe('unhandled server error in unknown route')
  })

  it('puts method, routeType, routerKind, digest and the error in the context', async () => {
    const err = withDigest('1234567', 'db down')
    await onRequestError(err, request({ method: 'GET' }), context({ routeType: 'render' }))
    const ctx = errorMock.mock.calls[0][1] as Record<string, unknown>
    expect(ctx).toMatchObject({ method: 'GET', routeType: 'render', routerKind: 'App Router', digest: '1234567' })
    expect(ctx.err).toBe(err)
  })

  it('omits digest when the error has none', async () => {
    await onRequestError(new Error('db down'), request(), context())
    const ctx = errorMock.mock.calls[0][1] as Record<string, unknown>
    expect(ctx).not.toHaveProperty('digest')
  })
})

describe('onRequestError — non-Error thrown values (SC-5)', () => {
  it.each([['a string'], [42], [null], [undefined], [{ reason: 'plain object' }]])(
    'logs %j wrapped in an Error',
    async (value) => {
      await expect(onRequestError(value, request(), context())).resolves.toBeUndefined()
      expect(errorMock).toHaveBeenCalledTimes(1)
      const ctx = errorMock.mock.calls[0][1] as Record<string, unknown>
      expect(ctx.err).toBeInstanceOf(Error)
    },
  )
})

describe('onRequestError — Next control-flow errors are ignored (SC-6)', () => {
  it.each([
    ['NEXT_NOT_FOUND'],
    ['NEXT_HTTP_ERROR_FALLBACK;404'],
    ['NEXT_REDIRECT;replace;/login;307;'],
    ['DYNAMIC_SERVER_USAGE'],
    ['BAILOUT_TO_CLIENT_SIDE_RENDERING'],
  ])('ignores digest %s', async (digest) => {
    await onRequestError(withDigest(digest), request(), context({ routeType: 'render' }))
    expect(errorMock).not.toHaveBeenCalled()
  })

  it('still logs an error with an ordinary hash digest', async () => {
    await onRequestError(withDigest('1234567'), request(), context({ routeType: 'render' }))
    expect(errorMock).toHaveBeenCalledTimes(1)
  })
})

describe('onRequestError — privacy (SC-7)', () => {
  it('never logs the request path, query string or headers', async () => {
    await onRequestError(
      new Error('something failed'),
      request({
        path: '/reset-password?token=SECRET123&email=a@b.ru',
        method: 'GET',
        headers: { cookie: 'session=COOKIE123', authorization: 'Bearer BEARER123' },
      }),
      context({ routePath: '/reset-password', routeType: 'render' }),
    )
    expect(errorMock).toHaveBeenCalledTimes(1)
    const logged = JSON.stringify(errorMock.mock.calls, (_key, value: unknown) =>
      value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value,
    )
    for (const secret of ['SECRET123', 'a@b.ru', 'COOKIE123', 'BEARER123', '?token']) {
      expect(logged).not.toContain(secret)
    }
  })
})

describe('onRequestError — never throws (SC-8)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('resolves when createAppLogger throws', async () => {
    createAppLoggerMock.mockImplementation(() => { throw new Error('logger broken') })
    await expect(onRequestError(new Error('boom'), request(), context())).resolves.toBeUndefined()
  })

  it('resolves when log.error throws', async () => {
    errorMock.mockImplementation(() => { throw new Error('sink broken') })
    await expect(onRequestError(new Error('boom'), request(), context())).resolves.toBeUndefined()
  })

  it('resolves when importing the logger fails', async () => {
    vi.resetModules()
    vi.doMock('@/lib/appLogger', () => { throw new Error('import failed') })
    try {
      const fresh = await import('@/instrumentation')
      await expect(fresh.onRequestError(new Error('boom'), request(), context())).resolves.toBeUndefined()
    } finally {
      // Restore the file-level mock (vi.doUnmock would drop it for later tests).
      vi.doMock('@/lib/appLogger', () => ({ createAppLogger: createAppLoggerMock }))
    }
  })
})
