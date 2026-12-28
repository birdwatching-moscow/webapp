import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOrderStatus } from '@/hooks/useOrderStatus'

const POLL_INTERVAL_MS = 2000 // ORDER_STATUS_POLL_INTERVAL_MS
const MAX_POLL_MS = 10_000

const fetchMock = vi.fn()

const respond = (status: string) =>
  Promise.resolve(new Response(JSON.stringify({ status }), { status: 200 }))

/** Runs pending timers and the fetch promises they start. */
const tick = async (ms: number) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

beforeEach(() => {
  vi.useFakeTimers()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useOrderStatus — without options (SC39: today\'s behaviour)', () => {
  it('polls until a terminal status and then stops', async () => {
    fetchMock.mockImplementationOnce(() => respond('AWAITING_PAYMENT')).mockImplementation(() => respond('PAID'))
    const { result } = renderHook(() => useOrderStatus('order-1'))

    await tick(0)
    expect(result.current.status).toBe('AWAITING_PAYMENT')
    await tick(POLL_INTERVAL_MS)
    expect(result.current.status).toBe('PAID')

    await tick(POLL_INTERVAL_MS * 5)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.timedOut).toBe(false)
  })

  it('polls GET /api/orders/<id>', async () => {
    fetchMock.mockImplementation(() => respond('PAID'))
    renderHook(() => useOrderStatus('order-1'))
    await tick(0)
    expect(fetchMock).toHaveBeenCalledWith('/api/orders/order-1')
  })

  it('never times out without maxPollMs', async () => {
    fetchMock.mockImplementation(() => respond('AWAITING_PAYMENT'))
    const { result } = renderHook(() => useOrderStatus('order-1'))
    await tick(MAX_POLL_MS * 3)
    expect(result.current.timedOut).toBe(false)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(MAX_POLL_MS / POLL_INTERVAL_MS)
  })

  it('sets error when the request fails', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new Error('offline')))
    const { result } = renderHook(() => useOrderStatus('order-1'))
    await tick(0)
    expect(result.current.error).toBe(true)
  })

  it('does nothing without an order id', async () => {
    const { result } = renderHook(() => useOrderStatus(null))
    await tick(POLL_INTERVAL_MS * 3)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.status).toBeNull()
  })
})

describe('useOrderStatus — maxPollMs (SC39)', () => {
  it('stops polling and sets timedOut once maxPollMs has passed without a terminal status', async () => {
    fetchMock.mockImplementation(() => respond('AWAITING_PAYMENT'))
    const { result } = renderHook(() => useOrderStatus('order-1', { maxPollMs: MAX_POLL_MS }))

    await tick(MAX_POLL_MS - POLL_INTERVAL_MS)
    expect(result.current.timedOut).toBe(false)

    await tick(POLL_INTERVAL_MS * 2)
    expect(result.current.timedOut).toBe(true)

    const calls = fetchMock.mock.calls.length
    await tick(MAX_POLL_MS)
    expect(fetchMock).toHaveBeenCalledTimes(calls)
  })

  it('retry() clears timedOut and polls again', async () => {
    fetchMock.mockImplementation(() => respond('AWAITING_PAYMENT'))
    const { result } = renderHook(() => useOrderStatus('order-1', { maxPollMs: MAX_POLL_MS }))
    await tick(MAX_POLL_MS + POLL_INTERVAL_MS)
    expect(result.current.timedOut).toBe(true)

    fetchMock.mockImplementation(() => respond('PAID'))
    const calls = fetchMock.mock.calls.length
    act(() => result.current.retry())
    expect(result.current.timedOut).toBe(false)

    await tick(0)
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls)
    expect(result.current.status).toBe('PAID')
  })

  it('keeps polling through a network error until the deadline', async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new Error('offline'))).mockImplementation(() => respond('PAID'))
    const { result } = renderHook(() => useOrderStatus('order-1', { maxPollMs: MAX_POLL_MS }))
    await tick(0)
    await tick(POLL_INTERVAL_MS)
    expect(result.current.status).toBe('PAID')
  })

  it('stops polling when the order id goes away and resets the status for a new order', async () => {
    fetchMock.mockImplementation(() => respond('FAILED'))
    const { result, rerender } = renderHook(({ id }) => useOrderStatus(id, { maxPollMs: MAX_POLL_MS }), {
      initialProps: { id: 'order-1' as string | null },
    })
    await tick(0)
    expect(result.current.status).toBe('FAILED')

    rerender({ id: null })
    expect(result.current.status).toBeNull()

    fetchMock.mockClear()
    fetchMock.mockImplementation(() => respond('AWAITING_PAYMENT'))
    await tick(POLL_INTERVAL_MS * 3)
    expect(fetchMock).not.toHaveBeenCalled()

    rerender({ id: 'order-2' })
    expect(result.current.status).toBeNull()
    await tick(0)
    expect(fetchMock).toHaveBeenCalledWith('/api/orders/order-2')
  })
})
