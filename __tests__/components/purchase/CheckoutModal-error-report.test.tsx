import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const { reportMock, reporterHookMock } = vi.hoisted(() => ({
  reportMock: vi.fn(),
  reporterHookMock: vi.fn(),
}))

vi.mock('next-auth/react', () => ({ useSession: () => ({ status: 'authenticated', data: { user: { id: 'u1' } } }) }))
vi.mock('@/lib/api/reportClientError', () => ({ reportClientError: reportMock }))
vi.mock('@/hooks/useClientErrorReporter', () => ({ useClientErrorReporter: reporterHookMock }))
vi.mock('@/components/auth/AuthFlow', () => ({ AuthFlow: () => null }))
vi.mock('@/hooks/useOrderStatus', () => ({
  useOrderStatus: () => ({ status: null, error: false, timedOut: false, retry: vi.fn() }),
}))
vi.mock('@/components/purchase/RobokassaWidget', () => ({
  RobokassaWidget: ({ onFail }: { onFail: (error: string) => void }) => (
    <button type="button" onClick={() => onFail('script_load_error')}>fail widget</button>
  ),
}))

import { CheckoutModal } from '@/components/purchase/CheckoutModal'

const ORDER_ID = '3f2b8c1e-aaaa-bbbb-cccc-1234567890ab'
const EXPECTED_REF = 'BW-90AB'

const PAYMENT = { mode: 'live', params: { InvId: '101', Shp_orderId: ORDER_ID } }

const renderModal = (onProceed = vi.fn().mockResolvedValue({ orderId: ORDER_ID, payment: PAYMENT })) =>
  render(
    <CheckoutModal
      open
      onClose={vi.fn()}
      onProceed={onProceed}
      walkSlug="walk"
      walkTitle="Прогулка"
      walkDate="1 января"
      tickets={[{ label: 'Взрослый', quantity: 1 }]}
      totalKopecks={150000}
    />,
  )

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CheckoutModal — widget failure is reported (SC-A13)', () => {
  it('reports a widget error once with the support reference and the widget error code', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('button', { name: 'Оплатить' }))
    fireEvent.click(await screen.findByRole('button', { name: 'fail widget' }))

    await waitFor(() => expect(reportMock).toHaveBeenCalledTimes(1))
    expect(reportMock).toHaveBeenCalledWith(expect.objectContaining({
      page: 'checkout',
      source: 'checkout-widget',
      errorRef: EXPECTED_REF,
      detail: 'script_load_error',
    }))
    expect(screen.getByText('Не удалось загрузить оплату')).toBeInTheDocument()
  })

  it('reports a failed order creation as load_error', async () => {
    renderModal(vi.fn().mockResolvedValue(null))
    fireEvent.click(screen.getByRole('button', { name: 'Оплатить' }))
    await waitFor(() => expect(reportMock).toHaveBeenCalledTimes(1))
    expect(reportMock.mock.calls[0][0]).toMatchObject({ page: 'checkout', source: 'checkout-widget', detail: 'load_error' })
    expect(reportMock.mock.calls[0][0].errorRef).toMatch(/^BW-[A-Z0-9]{4}$/)
  })

  it('shows the same «Номер обращения» it reported after the second failure', async () => {
    renderModal()
    fireEvent.click(screen.getByRole('button', { name: 'Оплатить' }))
    fireEvent.click(await screen.findByRole('button', { name: 'fail widget' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Попробовать ещё раз' }))
    fireEvent.click(await screen.findByRole('button', { name: 'fail widget' }))
    expect(await screen.findByText(`Номер обращения: ${EXPECTED_REF}`)).toBeInTheDocument()
  })

  it('retrying after the first failure remounts the widget for the same order (SC35)', async () => {
    const onProceed = vi.fn().mockResolvedValue({ orderId: ORDER_ID, payment: PAYMENT })
    renderModal(onProceed)
    fireEvent.click(screen.getByRole('button', { name: 'Оплатить' }))
    fireEvent.click(await screen.findByRole('button', { name: 'fail widget' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Попробовать ещё раз' }))
    expect(await screen.findByRole('button', { name: 'fail widget' })).toBeInTheDocument()
    expect(onProceed).toHaveBeenCalledTimes(1)
  })

  it('mounts the window error reporter for the checkout page while open', () => {
    renderModal()
    expect(reporterHookMock).toHaveBeenCalledWith('checkout', true)
  })
})
