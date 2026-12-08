import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('@/hooks/useBrowserTimeZone', () => ({ useBrowserTimeZone: () => 'Asia/Tokyo' }))

import { ExportButton } from '@/app/admin/walks/ExportButton'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({ json: async () => ({ b64: btoa('xlsx'), filename: 'users.xlsx' }) })
  vi.stubGlobal('fetch', fetchMock)
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
})

describe('ExportButton', () => {
  it('sends the browser time zone alongside the existing filters', async () => {
    render(<ExportButton href="/api/admin/users/export?tab=blocked&q=anna" className="btn" />)
    fireEvent.click(screen.getByRole('button', { name: 'Скачать Excel' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://localhost')
    expect(url.pathname).toBe('/api/admin/users/export')
    expect(url.searchParams.get('tab')).toBe('blocked')
    expect(url.searchParams.get('q')).toBe('anna')
    expect(url.searchParams.get('tz')).toBe('Asia/Tokyo')
  })

  it('works for an href without a query string', async () => {
    render(<ExportButton href="/api/admin/users/export" className="btn" />)
    fireEvent.click(screen.getByRole('button', { name: 'Скачать Excel' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/users/export?tz=Asia%2FTokyo')
  })
})
