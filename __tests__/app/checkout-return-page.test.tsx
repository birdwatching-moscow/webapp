import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

const { search, hookMock } = vi.hoisted(() => ({
  search: { current: new URLSearchParams() },
  hookMock: vi.fn(() => ({ status: null, error: false, timedOut: false, retry: () => {} })),
}))

vi.mock('next/navigation', () => ({ useSearchParams: () => search.current }))
vi.mock('@/hooks/useOrderStatus', () => ({ useOrderStatus: hookMock }))

import CheckoutReturnPage from '@/app/(site)/checkout/return/page'

const renderWith = (query: string) => {
  search.current = new URLSearchParams(query)
  return render(<CheckoutReturnPage />)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('/checkout/return (SC39)', () => {
  it('polls the order named by Shp_orderId (Robokassa SuccessURL/FailURL)', () => {
    renderWith('OutSum=1500.00&InvId=101&Shp_orderId=order-1&SignatureValue=x')
    expect(hookMock).toHaveBeenCalledWith('order-1')
  })

  it('prefers orderId when both are present', () => {
    renderWith('orderId=order-2&Shp_orderId=order-1')
    expect(hookMock).toHaveBeenCalledWith('order-2')
  })

  it('shows the missing-order message without either', () => {
    const { getByRole } = renderWith('InvId=101')
    expect(hookMock).toHaveBeenCalledWith(null)
    expect(getByRole('alert')).toBeInTheDocument()
  })
})
