import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const { timeZoneMock } = vi.hoisted(() => ({ timeZoneMock: vi.fn<() => string | null>() }))
vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: timeZoneMock }))

import { LocalDateTime } from '@/app/admin/users/LocalDateTime'

const ISO = '2026-12-08T22:30:00.000Z'

beforeEach(() => {
  timeZoneMock.mockReset()
})

describe('LocalDateTime', () => {
  it('shows date and time in the viewer’s time zone', () => {
    timeZoneMock.mockReturnValue('Asia/Tokyo')
    render(<LocalDateTime iso={ISO} />)
    expect(screen.getByText('9 дек. 2026')).toBeInTheDocument()
    expect(screen.getByText('07:30')).toBeInTheDocument()
  })

  it('a western viewer sees the earlier local day and time', () => {
    timeZoneMock.mockReturnValue('America/New_York')
    render(<LocalDateTime iso={ISO} />)
    expect(screen.getByText('8 дек. 2026')).toBeInTheDocument()
    expect(screen.getByText('17:30')).toBeInTheDocument()
  })

  it('falls back to Moscow time before the browser time zone is known', () => {
    timeZoneMock.mockReturnValue(null)
    render(<LocalDateTime iso={ISO} />)
    expect(screen.getByText('9 дек. 2026')).toBeInTheDocument()
    expect(screen.getByText('01:30')).toBeInTheDocument()
  })

  it('exposes the exact instant as a machine-readable <time>', () => {
    timeZoneMock.mockReturnValue('Europe/Moscow')
    const { container } = render(<LocalDateTime iso={ISO} />)
    expect(container.querySelector('time')).toHaveAttribute('dateTime', ISO)
  })
})
