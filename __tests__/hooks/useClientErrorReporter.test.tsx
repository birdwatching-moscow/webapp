import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderHook, act } from '@testing-library/react'

const { reportMock } = vi.hoisted(() => ({ reportMock: vi.fn() }))
vi.mock('@/lib/api/reportClientError', () => ({ reportClientError: reportMock }))

import { useClientErrorReporter } from '@/hooks/useClientErrorReporter'
import { useAuthForm } from '@/hooks/useAuthForm'

// Vitest's jsdom setup reports a window ErrorEvent with no user listener as an uncaught
// exception; a no-op listener marks the synthetic event as handled.
const handled = () => {}

const fireWindowError = (message: string) => {
  window.addEventListener('error', handled)
  try {
    act(() => {
      window.dispatchEvent(new ErrorEvent('error', { message, error: new Error(message) }))
    })
  } finally {
    window.removeEventListener('error', handled)
  }
}

const fireRejection = (reason: unknown) => {
  act(() => {
    window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useClientErrorReporter (SC-A14)', () => {
  it('reports a window error with the given page', () => {
    renderHook(() => useClientErrorReporter('login', true))
    fireWindowError('boom')
    expect(reportMock).toHaveBeenCalledTimes(1)
    expect(reportMock.mock.calls[0][0]).toMatchObject({ page: 'login', source: 'window-error', message: 'boom' })
  })

  it('reports an unhandled rejection', () => {
    renderHook(() => useClientErrorReporter('checkout', true))
    fireRejection(new Error('promise failed'))
    expect(reportMock.mock.calls[0][0]).toMatchObject({ page: 'checkout', source: 'unhandled-rejection', message: 'promise failed' })
  })

  it('sends nothing when disabled', () => {
    renderHook(() => useClientErrorReporter('checkout', false))
    fireWindowError('boom')
    expect(reportMock).not.toHaveBeenCalled()
  })

  it('removes its listeners on unmount', () => {
    const { unmount } = renderHook(() => useClientErrorReporter('login', true))
    unmount()
    fireWindowError('boom')
    expect(reportMock).not.toHaveBeenCalled()
  })

  it('never sends the page URL or its query', () => {
    window.history.pushState({}, '', '/login?email=a@b.ru&token=SECRET')
    renderHook(() => useClientErrorReporter('login', true))
    fireWindowError('boom')
    const payload = JSON.stringify(reportMock.mock.calls)
    expect(payload).not.toContain('a@b.ru')
    expect(payload).not.toContain('SECRET')
    expect(payload).not.toContain('/login?')
    window.history.pushState({}, '', '/')
  })
})

describe('useAuthForm — login-flow report (A-3)', () => {
  it('reports a swallowed exception when a page is given', async () => {
    const { result } = renderHook(() => useAuthForm({ page: 'login' }))
    await act(async () => { await result.current.run(async () => { throw new Error('fetch failed') }) })
    expect(reportMock).toHaveBeenCalledWith(expect.objectContaining({ page: 'login', source: 'login-flow', message: 'fetch failed' }))
  })

  it('reports nothing without a page (other forms unchanged)', async () => {
    const { result } = renderHook(() => useAuthForm())
    await act(async () => { await result.current.run(async () => { throw new Error('fetch failed') }) })
    expect(reportMock).not.toHaveBeenCalled()
  })
})

describe('login page wiring (SC-A14, A-3)', () => {
  it('mounts the reporter and passes its page to useAuthForm', () => {
    const source = readFileSync(join(process.cwd(), 'app', '(site)', '(auth)', 'login', 'page.tsx'), 'utf8')
    expect(source).toMatch(/useClientErrorReporter\(\s*'login'/)
    expect(source).toMatch(/useAuthForm\(\s*\{\s*page:\s*'login'\s*\}\s*\)/)
  })
})
