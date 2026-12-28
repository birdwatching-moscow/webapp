import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { RobokassaWidget } from '@/components/purchase/RobokassaWidget'
import type { CheckoutPayment } from '@/types/checkout'

const SCRIPT_URL = 'https://auth.robokassa.ru/Merchant/bundle/robokassa_iframe.js'

const PARAMS: CheckoutPayment['params'] = {
  MerchantLogin: 'shop-login',
  OutSum: '1500.00',
  InvId: '101',
  Description: 'Заказ order-1 Прогулка',
  Culture: 'ru',
  Encoding: 'utf-8',
  ExpirationDate: '2027-01-10T10:15',
  Shp_orderId: 'order-1',
  SignatureValue: 'abc',
}

const LIVE: CheckoutPayment = { mode: 'live', params: PARAMS }
const STUB: CheckoutPayment = { mode: 'stub', params: PARAMS, stubUrl: '/dev/robokassa/101?orderId=order-1&amount=1500.00' }

type RobokassaGlobal = { Robokassa?: { StartPayment: (params: unknown) => void } }
const win = window as unknown as RobokassaGlobal

const scripts = () => Array.from(document.querySelectorAll<HTMLScriptElement>(`script[src="${SCRIPT_URL}"]`))

/** jsdom does not fetch external scripts: the test plays the browser and fires the script's events. */
const loadScript = (startPayment = vi.fn()) => {
  win.Robokassa = { StartPayment: startPayment }
  act(() => { scripts()[0].dispatchEvent(new Event('load')) })
  return startPayment
}

beforeEach(() => {
  scripts().forEach(script => script.remove())
  delete win.Robokassa
})

afterEach(() => {
  delete win.Robokassa
})

describe('RobokassaWidget — test/live (SC34)', () => {
  it('adds the Robokassa iframe script and starts the payment with exactly the signed params', () => {
    render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    expect(scripts()).toHaveLength(1)

    const startPayment = loadScript()
    expect(startPayment).toHaveBeenCalledTimes(1)
    expect(startPayment.mock.calls[0][0]).toBe(PARAMS)
  })

  it('loads the script once across remounts and starts the payment once per mount', () => {
    const { unmount } = render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    const startPayment = loadScript()
    unmount()

    render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    expect(scripts()).toHaveLength(1)
    expect(startPayment).toHaveBeenCalledTimes(2)
  })

  it('reopens the payment window with the same params', () => {
    render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    const startPayment = loadScript()

    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно оплаты' }))
    expect(startPayment).toHaveBeenCalledTimes(2)
    expect(startPayment.mock.calls[1][0]).toBe(PARAMS)
  })

  it('renders no iframe of its own: Robokassa opens its form over the page', () => {
    render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    expect(document.querySelector('iframe')).toBeNull()
  })
})

describe('RobokassaWidget — stub (SC34)', () => {
  it('adds no script and shows the stub page in a titled iframe', () => {
    render(<RobokassaWidget payment={STUB} onFail={vi.fn()} />)
    expect(scripts()).toHaveLength(0)
    const iframe = document.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('src')).toBe(STUB.stubUrl)
    expect(iframe?.getAttribute('title')).toBeTruthy()
  })
})

describe('RobokassaWidget — load failures (SC35)', () => {
  it('reports script_load_error when the script fails and removes it so a retry can add it again', () => {
    const onFail = vi.fn()
    const { unmount } = render(<RobokassaWidget payment={LIVE} onFail={onFail} />)
    act(() => { scripts()[0].dispatchEvent(new Event('error')) })

    expect(onFail).toHaveBeenCalledWith('script_load_error')
    expect(scripts()).toHaveLength(0)

    unmount()
    render(<RobokassaWidget payment={LIVE} onFail={vi.fn()} />)
    expect(scripts()).toHaveLength(1)
  })

  it('reports script_load_error when the script loads without window.Robokassa', () => {
    const onFail = vi.fn()
    render(<RobokassaWidget payment={LIVE} onFail={onFail} />)
    act(() => { scripts()[0].dispatchEvent(new Event('load')) })
    expect(onFail).toHaveBeenCalledWith('script_load_error')
  })

  it('does not report a failure once the payment started', () => {
    const onFail = vi.fn()
    render(<RobokassaWidget payment={LIVE} onFail={onFail} />)
    loadScript()
    expect(onFail).not.toHaveBeenCalled()
  })
})
