'use client'

import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    YooMoneyCheckoutWidget: new (params: {
      confirmation_token: string
      error_callback: (error: string) => void
      customization?: Record<string, unknown>
    }) => {
      render: (containerId: string) => Promise<void>
      on: (event: 'success' | 'fail' | 'complete' | 'modal_close', cb: () => void) => void
      destroy: () => void
    }
  }
}

const WIDGET_SCRIPT = 'https://yookassa.ru/checkout-widget/v1/checkout-widget.js'
const CONTAINER_ID = 'yk-widget-container'

type Props = {
  confirmationToken: string
  onSuccess: () => void
  onFail: (error: string) => void
  onDecline: () => void
  onCancel?: () => void
}

export const YookassaWidget = ({ confirmationToken, onSuccess, onFail, onDecline, onCancel }: Props) => {
  const widgetRef = useRef<InstanceType<typeof window.YooMoneyCheckoutWidget> | null>(null)

  useEffect(() => {
    let destroyed = false

    const init = () => {
      if (destroyed) return

      const checkout = new window.YooMoneyCheckoutWidget({
        confirmation_token: confirmationToken,
        error_callback: onFail,
      })

      checkout.on('success', () => {
        checkout.destroy()
        onSuccess()
      })

      checkout.on('fail', () => {
        checkout.destroy()
        onDecline()
      })

      if (onCancel) {
        checkout.on('modal_close', onCancel)
      }

      checkout.render(CONTAINER_ID)
      widgetRef.current = checkout
    }

    if (typeof window !== 'undefined' && window.YooMoneyCheckoutWidget) {
      init()
    } else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${WIDGET_SCRIPT}"]`)
      if (!script) {
        script = document.createElement('script')
        script.src = WIDGET_SCRIPT
        document.head.appendChild(script)
      }
      script.addEventListener('load', init, { once: true })
    }

    return () => {
      destroyed = true
      widgetRef.current?.destroy()
      widgetRef.current = null
    }
  }, [confirmationToken]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div id={CONTAINER_ID} />
}
