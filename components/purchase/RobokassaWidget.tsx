'use client'

import { useEffect, useEffectEvent } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'
import { ROBOKASSA_IFRAME_SCRIPT_URL } from '@/lib/constants'
import type { CheckoutPayment } from '@/types/checkout'
import type { StartPaymentParams } from '@/types/robokassa'
import styles from './RobokassaWidget.module.css'

declare global {
  interface Window {
    /** Added by Robokassa's robokassa_iframe.js; opens the payment form in an overlay iframe. */
    Robokassa?: { StartPayment: (params: StartPaymentParams) => void }
  }
}

const L = CHECKOUT_LABELS.widget

export const ROBOKASSA_SCRIPT_LOAD_ERROR = 'script_load_error'

const SCRIPT_SELECTOR = `script[src="${ROBOKASSA_IFRAME_SCRIPT_URL}"]`
const LOADED = 'loaded'

/** One script element per page: reused across mounts; removed if it failed, so a retry adds it again. */
const ensureScript = (): HTMLScriptElement => {
  const existing = document.querySelector<HTMLScriptElement>(SCRIPT_SELECTOR)
  if (existing) return existing

  const script = document.createElement('script')
  script.src = ROBOKASSA_IFRAME_SCRIPT_URL
  script.async = true
  script.addEventListener('load', () => { script.dataset.state = LOADED }, { once: true })
  script.addEventListener('error', () => { script.remove() }, { once: true })
  document.head.appendChild(script)
  return script
}

type Props = {
  payment: CheckoutPayment
  onFail: (error: string) => void
}

/**
 * Test/live: loads Robokassa's iframe script and calls `Robokassa.StartPayment` once per mount; the form
 * reports nothing back, so the modal learns the outcome by polling the order.
 * Stub: shows the same-origin dev payment page in an iframe instead.
 */
export const RobokassaWidget = ({ payment, onFail }: Props) => {
  const fail = useEffectEvent(() => onFail(ROBOKASSA_SCRIPT_LOAD_ERROR))

  useEffect(() => {
    if (payment.mode === 'stub') return

    let active = true
    const start = () => {
      if (!active) return
      if (window.Robokassa) window.Robokassa.StartPayment(payment.params)
      else fail()
    }

    if (window.Robokassa) {
      start()
      return () => { active = false }
    }

    const script = ensureScript()
    if (script.dataset.state === LOADED) {
      start() // loaded earlier but defined no Robokassa: fails
      return () => { active = false }
    }

    const onError = () => { if (active) fail() }
    script.addEventListener('load', start, { once: true })
    script.addEventListener('error', onError, { once: true })
    return () => {
      active = false
      script.removeEventListener('load', start)
      script.removeEventListener('error', onError)
    }
  }, [payment])

  if (payment.mode === 'stub') {
    return <iframe className={styles.stubFrame} src={payment.stubUrl} title={L.stubFrameTitle} />
  }

  return (
    <div className={styles.wrapper}>
      <p className={styles.hint}>{L.hint}</p>
      <Button size="lg" fullWidth variant="outline" onClick={() => window.Robokassa?.StartPayment(payment.params)}>
        {L.reopen}
      </Button>
    </div>
  )
}
