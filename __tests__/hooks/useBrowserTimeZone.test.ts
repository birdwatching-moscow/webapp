import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useBrowserTimeZone } from '@/hooks/useBrowserTimeZone'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useBrowserTimeZone', () => {
  it('returns the browser time zone', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...new Intl.DateTimeFormat().resolvedOptions(),
      timeZone: 'Asia/Yekaterinburg',
    })
    const { result } = renderHook(() => useBrowserTimeZone())
    expect(result.current).toBe('Asia/Yekaterinburg')
  })

  it('returns null when the browser cannot report a time zone', () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => {
      throw new Error('unsupported')
    })
    const { result } = renderHook(() => useBrowserTimeZone())
    expect(result.current).toBeNull()
  })
})
