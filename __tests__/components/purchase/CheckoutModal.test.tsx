import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import type { CheckoutPayment } from '@/types/checkout'

type HookState = { status: string | null; error: boolean; timedOut: boolean; retry: () => void }

const { hookMock, hookState, widgetProps } = vi.hoisted(() => ({
  hookMock: vi.fn(),
  hookState: { current: { status: null, error: false, timedOut: false, retry: () => {} } as HookState },
  widgetProps: { current: null as null | { payment: unknown } },
}))

vi.mock('next-auth/react', () => ({ useSession: () => ({ status: 'authenticated', data: { user: { id: 'u1' } } }) }))
vi.mock('@/lib/api/reportClientError', () => ({ reportClientError: vi.fn() }))
vi.mock('@/hooks/useClientErrorReporter', () => ({ useClientErrorReporter: vi.fn() }))
vi.mock('@/components/auth/AuthFlow', () => ({ AuthFlow: () => null }))
vi.mock('@/hooks/useOrderStatus', () => ({
  useOrderStatus: (...args: unknown[]) => { hookMock(...args); return hookState.current },
}))
vi.mock('@/components/purchase/RobokassaWidget', () => ({
  RobokassaWidget: (props: { payment: unknown }) => {
    widgetProps.current = props
    return <div data-testid="robokassa-widget" />
  },
}))

import { CheckoutModal } from '@/components/purchase/CheckoutModal'

const ORDER_ID = '3f2b8c1e-aaaa-bbbb-cccc-1234567890ab'
const SUPPORT_REF = 'BW-90AB'
const MAX_POLL_MS = (15 * 60 + 120) * 1000 // hold + PAYMENT_POLL_GRACE_SECONDS
const HOLD_MS = 15 * 60 * 1000

const PAYMENT: CheckoutPayment = {
  mode: 'live',
  params: {
    MerchantLogin: 'shop-login', OutSum: '1500.00', InvId: '101', Description: 'Заказ', Culture: 'ru',
    Encoding: 'utf-8', ExpirationDate: '2027-01-10T10:15', Shp_orderId: ORDER_ID, SignatureValue: 'abc',
  },
}

const setHook = (patch: Partial<HookState>) => { hookState.current = { ...hookState.current, ...patch } }

const modal = (props: { open?: boolean; onClose?: () => void; onProceed?: () => Promise<unknown> } = {}) => (
  <CheckoutModal
    open={props.open ?? true}
    onClose={props.onClose ?? vi.fn()}
    onProceed={(props.onProceed ?? vi.fn().mockResolvedValue({ orderId: ORDER_ID, payment: PAYMENT })) as never}
    walkSlug="walk"
    walkTitle="Прогулка"
    walkDate="1 января"
    tickets={[{ label: 'Взрослый', quantity: 1 }]}
    totalKopecks={150000}
  />
)

const startPayment = async () => {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Оплатить' })) })
}

beforeEach(() => {
  vi.clearAllMocks()
  hookState.current = { status: null, error: false, timedOut: false, retry: vi.fn() }
  widgetProps.current = null
})

afterEach(() => {
  vi.useRealTimers()
})

describe('CheckoutModal — awaiting (SC36)', () => {
  it('does not poll before there is a payment', () => {
    render(modal())
    expect(hookMock).toHaveBeenLastCalledWith(null, { maxPollMs: MAX_POLL_MS })
  })

  it('shows the widget with the payment and polls the order from that moment', async () => {
    render(modal())
    await startPayment()
    expect(screen.getByTestId('robokassa-widget')).toBeInTheDocument()
    expect(widgetProps.current?.payment).toBe(PAYMENT)
    expect(hookMock).toHaveBeenLastCalledWith(ORDER_ID, { maxPollMs: MAX_POLL_MS })
    expect(screen.getByText('Оплатите в течение 15:00')).toBeInTheDocument()
  })

  it('shows the paid view when the order is PAID', async () => {
    const { rerender } = render(modal())
    await startPayment()
    setHook({ status: 'PAID' })
    rerender(modal())
    expect(screen.getByText('Спасибо за покупку билета на прогулку!')).toBeInTheDocument()
    expect(screen.queryByTestId('robokassa-widget')).not.toBeInTheDocument()
  })

  it('shows the failed view when the order is FAILED, and its retry requests a new order', async () => {
    const onProceed = vi.fn().mockResolvedValue({ orderId: ORDER_ID, payment: PAYMENT })
    const { rerender } = render(modal({ onProceed }))
    await startPayment()
    setHook({ status: 'FAILED' })
    rerender(modal({ onProceed }))
    expect(screen.getByText('Оплата не прошла')).toBeInTheDocument()

    setHook({ status: null })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Повторить оплату' })) })
    expect(onProceed).toHaveBeenCalledTimes(2)
    expect(screen.getByTestId('robokassa-widget')).toBeInTheDocument()
  })

  it('shows the expired view when the order is EXPIRED', async () => {
    const { rerender } = render(modal())
    await startPayment()
    setHook({ status: 'EXPIRED' })
    rerender(modal())
    expect(screen.getByText('Время оплаты истекло')).toBeInTheDocument()
  })

  it('shows expired when the countdown reaches 0, keeps polling, and PAID still wins', async () => {
    vi.useFakeTimers()
    const { rerender } = render(modal())
    await startPayment()
    act(() => { vi.advanceTimersByTime(HOLD_MS) })
    expect(screen.getByText('Время оплаты истекло')).toBeInTheDocument()
    expect(hookMock).toHaveBeenLastCalledWith(ORDER_ID, { maxPollMs: MAX_POLL_MS })

    setHook({ status: 'PAID' })
    rerender(modal())
    expect(screen.getByText('Спасибо за покупку билета на прогулку!')).toBeInTheDocument()
  })
})

describe('CheckoutModal — polling stopped (SC37)', () => {
  it('shows the stopped view on timeout; «Проверить ещё раз» calls retry()', async () => {
    const { rerender } = render(modal())
    await startPayment()
    setHook({ timedOut: true })
    rerender(modal())

    expect(screen.getByText('Не удалось проверить оплату')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Проверить ещё раз' }))
    expect(hookState.current.retry).toHaveBeenCalledTimes(1)
  })

  it('puts the support reference in the mailto subject', async () => {
    const { rerender } = render(modal())
    await startPayment()
    setHook({ timedOut: true })
    rerender(modal())
    const link = screen.getByRole('link', { name: 'Написать в поддержку' })
    expect(link.getAttribute('href')).toContain(encodeURIComponent(`Обращение ${SUPPORT_REF}`))
  })

  it('PAID wins over a timeout', async () => {
    const { rerender } = render(modal())
    await startPayment()
    setHook({ timedOut: true, status: 'PAID' })
    rerender(modal())
    expect(screen.getByText('Спасибо за покупку билета на прогулку!')).toBeInTheDocument()
  })
})

describe('CheckoutModal — closing (SC38)', () => {
  it('the close button is enabled during awaiting and closes the modal', async () => {
    const onClose = vi.fn()
    render(modal({ onClose }))
    await startPayment()
    expect(screen.getByTestId('robokassa-widget')).toBeInTheDocument()
    const close = screen.getByRole('button', { name: 'Закрыть' })
    expect(close).toBeEnabled()
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape closes the modal during awaiting', async () => {
    const onClose = vi.fn()
    render(modal({ onClose }))
    await startPayment()
    expect(screen.getByTestId('robokassa-widget')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closing stops polling and resets the modal', async () => {
    const { rerender } = render(modal())
    await startPayment()
    rerender(modal({ open: false }))
    expect(hookMock).toHaveBeenLastCalledWith(null, { maxPollMs: MAX_POLL_MS })

    rerender(modal({ open: true }))
    expect(screen.getByRole('button', { name: 'Оплатить' })).toBeInTheDocument()
    expect(screen.queryByTestId('robokassa-widget')).not.toBeInTheDocument()
  })
})
