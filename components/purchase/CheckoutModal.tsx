'use client'

import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { CloseIcon } from '@/components/icons/CloseIcon'
import { Button } from '@/components/ui/buttons/Button'
import { AuthFlow, type AuthFlowStep } from '@/components/auth/AuthFlow'
import { RobokassaWidget } from './RobokassaWidget'
import { formatKopecksShort } from '@/utils/formatMoney'
import { ROUTES } from '@/utils/routes'
import { reportClientError } from '@/lib/api/reportClientError'
import { makeSupportReference } from '@/utils/supportReference'
import { useClientErrorReporter } from '@/hooks/useClientErrorReporter'
import { useOrderStatus } from '@/hooks/useOrderStatus'
import { PAYMENT_HOLD_MINUTES, PAYMENT_POLL_GRACE_SECONDS } from '@/lib/constants'
import type { CheckoutSuccessResponse } from '@/types/checkout'
import styles from './CheckoutModal.module.css'

const SECONDS_PER_MINUTE = 60
const MS_PER_SECOND = 1000
const PAYMENT_HOLD_SECONDS = PAYMENT_HOLD_MINUTES * SECONDS_PER_MINUTE
// Polling outlives the countdown by the grace period: a last-second payment still shows as paid.
const MAX_POLL_MS = (PAYMENT_HOLD_SECONDS + PAYMENT_POLL_GRACE_SECONDS) * MS_PER_SECOND
const TIMER_URGENT_SECONDS = 120
const SUPPORT_EMAIL = 'birdwatching@mail.ru'

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / SECONDS_PER_MINUTE).toString().padStart(2, '0')
  const s = (seconds % SECONDS_PER_MINUTE).toString().padStart(2, '0')
  return `${m}:${s}`
}

export type TicketLine = { label: string; quantity: number }

type View = 'start' | 'awaiting' | 'widget-error' | 'paid' | 'failed' | 'expired' | 'stopped'

type Props = {
  open: boolean
  onClose: () => void
  onProceed: () => Promise<CheckoutSuccessResponse | null>
  walkSlug: string
  walkTitle: string
  walkDate: string
  tickets: TicketLine[]
  totalKopecks: number
}

export const CheckoutModal = ({ open, onClose, onProceed, walkSlug, walkTitle, walkDate, tickets, totalKopecks }: Props) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  const { status } = useSession()
  const isLoggedIn = status === 'authenticated'
  useClientErrorReporter('checkout', open)

  const [flow, setFlow] = useState<AuthFlowStep>('sign-in')
  const [authEmail, setAuthEmail] = useState('')
  const [proceedLoading, setProceedLoading] = useState(false)
  const [checkout, setCheckout] = useState<CheckoutSuccessResponse | null>(null)
  const [widgetError, setWidgetError] = useState<string | null>(null)
  const [widgetFailCount, setWidgetFailCount] = useState(0)
  const [widgetKey, setWidgetKey] = useState(0)
  const [errorRef, setErrorRef] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState(PAYMENT_HOLD_SECONDS)

  const orderId = checkout?.orderId ?? null
  // Robokassa's form reports nothing to the page: the order status is the only source of the outcome.
  const order = useOrderStatus(open ? orderId : null, { maxPollMs: MAX_POLL_MS })

  const resetPayment = () => {
    setCheckout(null)
    setWidgetError(null)
    setWidgetFailCount(0)
    setErrorRef(null)
    setTimeLeft(PAYMENT_HOLD_SECONDS)
  }

  // Reset all state when the modal closes (adjusting state on a prop change during render,
  // as recommended over an effect: https://react.dev/learn/you-might-not-need-an-effect).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setFlow('sign-in')
      setAuthEmail('')
      resetPayment()
    }
  }

  const view: View =
    order.status === 'PAID' ? 'paid'
    : order.status === 'FAILED' ? 'failed'
    : order.status === 'EXPIRED' || (checkout && timeLeft <= 0) ? 'expired'
    : order.timedOut ? 'stopped'
    : widgetError ? 'widget-error'
    : checkout ? 'awaiting'
    : 'start'

  // Countdown for each new payment (resetPayment put timeLeft back to the full hold before it was
  // created); it stops at 0 while polling goes on through the grace period.
  useEffect(() => {
    if (!orderId) return
    let remaining = PAYMENT_HOLD_SECONDS
    const id = setInterval(() => {
      remaining -= 1
      setTimeLeft(remaining)
      if (remaining <= 0) clearInterval(id)
    }, MS_PER_SECOND)
    return () => clearInterval(id)
  }, [orderId])

  // Return focus to close button after resolution
  useEffect(() => {
    if (view === 'paid' || view === 'failed' || view === 'stopped') {
      closeBtnRef.current?.focus()
    }
  }, [view])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  // Focus trap — excludes disabled buttons
  useEffect(() => {
    if (!open) return
    const el = dialogRef.current
    if (!el) return
    const focusable = el.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, iframe, [tabindex]:not([tabindex="-1"])'
    )
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault()
        ;(e.shiftKey ? last : first)?.focus()
      }
    }
    document.addEventListener('keydown', trap)
    ;(first ?? el).focus()
    return () => document.removeEventListener('keydown', trap)
  }, [open, flow, isLoggedIn, view])

  const triggerWidgetError = (error: string, currentOrderId: string | null) => {
    const ref = errorRef ?? (currentOrderId ? makeSupportReference(currentOrderId) : 'BW-' + Math.random().toString(36).slice(2, 6).toUpperCase())
    setWidgetError(error)
    setErrorRef(ref)
    // Same reference the buyer sees as «Номер обращения», so a support email can be matched to the log.
    reportClientError({ page: 'checkout', source: 'checkout-widget', message: error, errorRef: ref, detail: error })
  }

  const handleProceed = async () => {
    setProceedLoading(true)
    try {
      const result = await onProceed()
      if (result) {
        setCheckout(result)
      } else {
        triggerWidgetError('load_error', orderId)
      }
    } finally {
      setProceedLoading(false)
    }
  }

  // A failed payment cannot be retried on the same invoice: start a new order.
  const retryWithNewOrder = () => {
    resetPayment()
    void handleProceed()
  }

  // The first load failure retries the widget for the same order.
  const retryWidget = () => {
    setWidgetError(null)
    setWidgetFailCount(c => c + 1)
    setWidgetKey(k => k + 1)
  }

  const ticketSummary = tickets
    .filter(t => t.quantity > 0)
    .map(t => `${t.label} — ${t.quantity}`)
    .join(', ')

  if (!open) return null

  const isPaid = view === 'paid'
  const titleId = isPaid ? 'checkout-checking-title' : 'checkout-title'
  const modalTitle = isPaid ? 'Билет куплен' : 'Оплата билетов'
  const supportHref = (ref: string | null) =>
    `mailto:${SUPPORT_EMAIL}${ref ? `?subject=${encodeURIComponent(`Обращение ${ref}`)}` : ''}`

  return (
    <div className={styles.overlay}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.dialog}
        tabIndex={-1}
      >
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>{modalTitle}</h2>
          <button
            ref={closeBtnRef}
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Закрыть"
          >
            <CloseIcon />
          </button>
        </div>

        <div className={styles.summary}>
          <p className={styles.walkTitle}>{walkTitle}</p>
          <dl className={styles.details}>
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>Дата и время</dt>
              <dd className={styles.detailValue}>{walkDate}</dd>
            </div>
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>Билеты</dt>
              <dd className={styles.detailValue}>{ticketSummary}</dd>
            </div>
          </dl>
          <hr className={styles.divider} />
          <dl className={styles.details}>
            <div className={styles.detailRow}>
              <dt className={styles.detailLabel}>Итого</dt>
              <dd className={styles.totalValue} data-testid="checkout-modal-total">{formatKopecksShort(totalKopecks)}</dd>
            </div>
          </dl>
        </div>

        {isPaid ? (
          <>
            <div className={styles.successContent}>
              <p className={styles.successTitle}>Спасибо за покупку билета на прогулку!</p>
              <p className={styles.successSubtitle}>Будем рады вас видеть!</p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button as="a" size="lg" fullWidth href={ROUTES.profile}>
                Личный кабинет
              </Button>
              <Button size="lg" fullWidth variant="outline" onClick={onClose}>
                Закрыть
              </Button>
            </div>
          </>
        ) : view === 'failed' ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Оплата не прошла</p>
              <p className={styles.checkingSubtitle}>
                Банк отклонил оплату. Выберите другой способ или уточните причину в банке.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth loading={proceedLoading} onClick={retryWithNewOrder}>
                Повторить оплату
              </Button>
              <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                Вернуться к прогулке
              </Button>
            </div>
          </>
        ) : view === 'expired' ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Время оплаты истекло</p>
              <p className={styles.checkingSubtitle}>
                Билеты не были оплачены. Мы заново проверим наличие перед новой попыткой.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={resetPayment}>
                Попробовать снова
              </Button>
              <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                Вернуться к прогулке
              </Button>
            </div>
          </>
        ) : view === 'stopped' ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Не удалось проверить оплату</p>
              <p className={styles.checkingSubtitle}>
                Проверьте статус ещё раз. Если ожидание затянулось, напишите в поддержку.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={order.retry}>
                Проверить ещё раз
              </Button>
              <Button
                as="a"
                size="lg"
                fullWidth
                variant="outline"
                href={supportHref(orderId ? makeSupportReference(orderId) : null)}
              >
                Написать в поддержку
              </Button>
            </div>
          </>
        ) : view === 'widget-error' ? (
          widgetFailCount === 0 ? (
              <>
                <div className={styles.checkingCard}>
                  <p className={styles.checkingTitle}>Не удалось загрузить оплату</p>
                  <p className={styles.checkingSubtitle}>
                    Не удалось загрузить форму оплаты. Проверьте соединение и попробуйте ещё раз.
                  </p>
                </div>
                <div className={styles.widgetErrorButtons}>
                  <Button size="lg" fullWidth onClick={retryWidget}>
                    Попробовать ещё раз
                  </Button>
                  <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                    Вернуться к прогулке
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className={styles.checkingCard}>
                  <p className={styles.checkingTitle}>Форма оплаты не загрузилась</p>
                  <p className={styles.checkingSubtitle}>
                    Попробуйте ещё раз позже или напишите в поддержку. В сообщении укажите номер обращения.
                  </p>
                </div>
                {errorRef && (
                  <p className={styles.referenceText}>
                    Номер обращения: {errorRef}
                  </p>
                )}
                <div className={styles.widgetErrorButtons}>
                  <Button
                    as="a"
                    size="lg"
                    fullWidth
                    href={supportHref(errorRef)}
                  >
                    Написать в поддержку
                  </Button>
                  <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                    Вернуться к прогулке
                  </Button>
                </div>
              </>
            )
        ) : view === 'awaiting' && checkout ? (
            <>
              <p className={`${styles.timer} ${timeLeft <= TIMER_URGENT_SECONDS ? styles.timerUrgent : ''}`}>
                Оплатите в течение {formatTimer(timeLeft)}
              </p>
              <RobokassaWidget
                key={widgetKey}
                payment={checkout.payment}
                onFail={(err) => triggerWidgetError(err, orderId)}
              />
            </>
        ) : isLoggedIn ? (
          <div className={styles.authCard}>
            <Button fullWidth loading={proceedLoading} onClick={handleProceed}>
              Оплатить
            </Button>
          </div>
        ) : (
          <div className={styles.authCard}>
            <AuthFlow
              flow={flow}
              context="purchase"
              email={authEmail}
              onFlowChange={(step, email) => { setFlow(step); setAuthEmail(email) }}
              onSuccess={handleProceed}
            />
          </div>
        )}
      </div>
    </div>
  )
}
