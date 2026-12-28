import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AdminError from '@/app/admin/error'

const SECRET_MESSAGE = 'relation "Walk" does not exist at 10.0.0.5'
const DIGEST = 'digest-4815162342'

const renderError = () => {
  const error = Object.assign(new Error(SECRET_MESSAGE), { digest: DIGEST })
  const retry = vi.fn()
  const reset = vi.fn()
  const view = render(<AdminError error={error} retry={retry} reset={reset} />)
  return { ...view, retry, reset }
}

describe('app/admin/error.tsx (C24)', () => {
  it('shows a heading and a «Попробовать снова» button', () => {
    renderError()
    expect(screen.getByRole('heading')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Попробовать снова' })).toBeInTheDocument()
  })

  it('the button calls retry once (re-fetches the segment), not reset', () => {
    const { retry, reset } = renderError()
    fireEvent.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(reset).not.toHaveBeenCalled()
  })

  it('does not show the error message or digest', () => {
    const { container } = renderError()
    expect(container.textContent).not.toContain(SECRET_MESSAGE)
    expect(container.textContent).not.toContain(DIGEST)
  })
})
