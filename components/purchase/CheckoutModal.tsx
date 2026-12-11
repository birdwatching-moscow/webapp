'use client'

import { useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { CloseIcon } from '@/components/icons/CloseIcon'
import { Button } from '@/components/ui/buttons/Button'
import { AuthFlow, type AuthFlowStep } from '@/components/auth/AuthFlow'
import { YookassaWidget } from './YookassaWidget'
import { formatKopecksShort } from '@/utils/formatMoney'
import { API_ROUTES, ROUTES } from '@/utils/routes'
import { reportClientError } from '@/lib/api/reportClientError'
import { useClientErrorReporter } from '@/hooks/useClientErrorReporter'
import styles from './CheckoutModal.module.css'

const PAYMENT_HOLD_SECONDS = 15 * 60
const POLL_INTERVAL_MS = 3000
const MAX_POLL_ATTEMPTS = 20
const SUPPORT_EMAIL = 'birdwatching@mail.ru'

function makeSupportReference(orderId: string): string {
  return 'BW-' + orderId.replace(/-/g, '').slice(-4).toUpperCase()
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0')
  const s = (seconds % 60).toString().padStart(2, '0')
  return `${m}:${s}`
}

export type TicketLine = { label: string; quantity: number }

type PaymentCheck = 'idle' | 'checking' | 'paid' | 'failed' | 'stopped'

type Props = {
  open: boolean
  onClose: () => void
  onProceed: () => Promise<{ confirmationToken: string; orderId: string } | null>
  walkSlug: string
  walkTitle: string
  walkDate: string
  tickets: TicketLine[]
  totalKopecks: number
}

export const CheckoutModal = ({ open, onClose, onProceed, walkSlug, walkTitle, walkDate, tickets, totalKopecks }: Props) => {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pollAttemptsRef = useRef(0)

  const { status } = useSession()
  const isLoggedIn = status === 'authenticated'
  useClientErrorReporter('checkout', open)

  const [flow, setFlow] = useState<AuthFlowStep>('sign-in')
  const [authEmail, setAuthEmail] = useState('')
  const [proceedLoading, setProceedLoading] = useState(false)
  const [confirmationToken, setConfirmationToken] = useState<string | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [paymentCheck, setPaymentCheck] = useState<PaymentCheck>('idle')
  const [widgetError, setWidgetError] = useState<string | null>(null)
  const [widgetFailCount, setWidgetFailCount] = useState(0)
  const [errorRef, setErrorRef] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState(PAYMENT_HOLD_SECONDS)
  const [isExpired, setIsExpired] = useState(false)
  const [isCanceled, setIsCanceled] = useState(false)

  // Reset all state when the modal closes (adjusting state on a prop change during render,
  // as recommended over an effect: https://react.dev/learn/you-might-not-need-an-effect).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (!open) {
      setFlow('sign-in')
      setAuthEmail('')
      setConfirmationToken(null)
      setOrderId(null)
      setPaymentCheck('idle')
      setWidgetError(null)
      setWidgetFailCount(0)
      setErrorRef(null)
      setTimeLeft(PAYMENT_HOLD_SECONDS)
      setIsExpired(false)
      setIsCanceled(false)
    }
  }

  // Refs are not render state — clear pending polling after the modal closes.
  useEffect(() => {
    if (open) return
    pollAttemptsRef.current = 0
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current)
      pollTimeoutRef.current = null
    }
  }, [open])

  // Restart the countdown each time the widget becomes visible.
  const timerToken = confirmationToken && paymentCheck === 'idle' ? confirmationToken : null
  const [prevTimerToken, setPrevTimerToken] = useState(timerToken)
  if (timerToken !== prevTimerToken) {
    setPrevTimerToken(timerToken)
    if (timerToken) setTimeLeft(PAYMENT_HOLD_SECONDS)
  }

  // Timer — only while widget is visible
  useEffect(() => {
    if (!confirmationToken || paymentCheck !== 'idle') return
    let remaining = PAYMENT_HOLD_SECONDS
    const id = setInterval(() => {
      remaining -= 1
      setTimeLeft(remaining)
      if (remaining <= 0) {
        clearInterval(id)
        setIsExpired(true)
      }
    }, 1000)
    return () => clearInterval(id)
  }, [confirmationToken, paymentCheck])

  // Poll order status while checking
  useEffect(() => {
    if (paymentCheck !== 'checking' || !orderId) return

    pollAttemptsRef.current = 0

    const poll = async () => {
      if (pollAttemptsRef.current >= MAX_POLL_ATTEMPTS) {
        setPaymentCheck('stopped')
        return
      }
      pollAttemptsRef.current += 1

      try {
        const res = await fetch(API_ROUTES.orders(orderId))
        if (res.ok) {
          const data = await res.json() as { status: string }
          if (data.status === 'PAID') { setPaymentCheck('paid'); return }
          if (data.status === 'FAILED') { setPaymentCheck('failed'); return }
          if (data.status === 'EXPIRED') { setIsExpired(true); return }
        }
      } catch {
        // network error — keep polling
      }

      pollTimeoutRef.current = setTimeout(poll, POLL_INTERVAL_MS)
    }

    pollTimeoutRef.current = setTimeout(poll, POLL_INTERVAL_MS)
    return () => {
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current)
        pollTimeoutRef.current = null
      }
    }
  }, [paymentCheck, orderId])

  // Return focus to close button after resolution
  useEffect(() => {
    if (paymentCheck === 'paid' || paymentCheck === 'failed' || paymentCheck === 'stopped') {
      closeBtnRef.current?.focus()
    }
  }, [paymentCheck])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  // Escape — disabled during payment checking
  useEffect(() => {
    if (!open || paymentCheck === 'checking') return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose, paymentCheck])

  // Focus trap — excludes disabled buttons
  useEffect(() => {
    if (!open) return
    const el = dialogRef.current
    if (!el) return
    const focusable = el.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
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
    // When no focusable elements (checking state), focus the dialog itself
    ;(first ?? el).focus()
    return () => document.removeEventListener('keydown', trap)
  }, [open, flow, isLoggedIn, paymentCheck])

  const resetForRetry = () => {
    setPaymentCheck('idle')
    setConfirmationToken(null)
    setOrderId(null)
    setWidgetError(null)
    setWidgetFailCount(0)
    setErrorRef(null)
    setTimeLeft(PAYMENT_HOLD_SECONDS)
    setIsExpired(false)
    setIsCanceled(false)
  }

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
        setConfirmationToken(result.confirmationToken)
        setOrderId(result.orderId)
      } else {
        triggerWidgetError('load_error', orderId)
      }
    } finally {
      setProceedLoading(false)
    }
  }

  const ticketSummary = tickets
    .filter(t => t.quantity > 0)
    .map(t => `${t.label} — ${t.quantity}`)
    .join(', ')

  if (!open) return null

  const isChecking = paymentCheck === 'checking'
  const isPaid = paymentCheck === 'paid'
  const titleId = (isChecking || isPaid) ? 'checkout-checking-title' : 'checkout-title'
  const modalTitle = (isChecking || isPaid) ? 'Билет куплен' : 'Оплата билетов'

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
            onClick={isChecking ? undefined : onClose}
            aria-label="Закрыть"
            disabled={isChecking}
            aria-disabled={isChecking}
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
              <dd className={styles.totalValue}>{formatKopecksShort(totalKopecks)}</dd>
            </div>
          </dl>
        </div>

        {isChecking ? (
          <div className={styles.checkingCard} role="status" aria-live="polite" aria-atomic="true">
            <p className={styles.checkingTitle}>Проверяем оплату</p>
            <p className={styles.checkingSubtitle}>
              Не закрывайте страницу и не повторяйте платёж. Это может занять некоторое время.
            </p>
          </div>
        ) : isPaid ? (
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
        ) : paymentCheck === 'failed' ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Оплата не прошла</p>
              <p className={styles.checkingSubtitle}>
                Банк отклонил оплату. Выберите другой способ или уточните причину в банке.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={resetForRetry}>
                Повторить оплату
              </Button>
              <Button size="lg" fullWidth variant="outline" onClick={resetForRetry}>
                Выбрать другой способ
              </Button>
            </div>
          </>
        ) : paymentCheck === 'stopped' ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Не удалось проверить оплату</p>
              <p className={styles.checkingSubtitle}>
                Проверьте статус ещё раз. Если ожидание затянулось, напишите в поддержку.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={() => setPaymentCheck('checking')}>
                Проверить ещё раз
              </Button>
              <Button
                as="a"
                size="lg"
                fullWidth
                variant="outline"
                href={`mailto:${SUPPORT_EMAIL}${orderId ? `?subject=${encodeURIComponent(`Обращение ${makeSupportReference(orderId)}`)}` : ''}`}
              >
                Написать в поддержку
              </Button>
            </div>
          </>
        ) : isExpired ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Время оплаты истекло</p>
              <p className={styles.checkingSubtitle}>
                Билеты не были оплачены. Мы заново проверим наличие перед новой попыткой.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={resetForRetry}>
                Попробовать снова
              </Button>
              <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                Вернуться к прогулке
              </Button>
            </div>
          </>
        ) : isCanceled ? (
          <>
            <div className={styles.checkingCard}>
              <p className={styles.checkingTitle}>Оплата отменена</p>
              <p className={styles.checkingSubtitle}>
                Вы отменили оплату. Деньги не списаны. Можно начать заново.
              </p>
            </div>
            <div className={styles.widgetErrorButtons}>
              <Button size="lg" fullWidth onClick={resetForRetry}>
                Повторить оплату
              </Button>
              <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                Вернуться к прогулке
              </Button>
            </div>
          </>
        ) : widgetError ? (
          widgetFailCount === 0 ? (
              <>
                <div className={styles.checkingCard}>
                  <p className={styles.checkingTitle}>Не удалось загрузить оплату</p>
                  <p className={styles.checkingSubtitle}>
                    Не удалось загрузить форму оплаты. Проверьте соединение и попробуйте ещё раз.
                  </p>
                </div>
                <div className={styles.widgetErrorButtons}>
                  <Button size="lg" fullWidth onClick={() => { setWidgetError(null); setWidgetFailCount(c => c + 1) }}>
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
                    href={`mailto:${SUPPORT_EMAIL}${errorRef ? `?subject=${encodeURIComponent(`Обращение ${errorRef}`)}` : ''}`}
                  >
                    Написать в поддержку
                  </Button>
                  <Button as="a" size="lg" fullWidth variant="outline" href={ROUTES.walk(walkSlug)}>
                    Вернуться к прогулке
                  </Button>
                </div>
              </>
            )
        ) : confirmationToken ? (
            <>
              <p className={`${styles.timer} ${timeLeft <= 120 ? styles.timerUrgent : ''}`}>
                Оплатите в течение {formatTimer(timeLeft)}
              </p>
              <YookassaWidget
                confirmationToken={confirmationToken}
                onSuccess={() => setPaymentCheck('checking')}
                onFail={(err) => triggerWidgetError(err, orderId)}
                onDecline={() => setPaymentCheck('failed')}
                onCancel={() => setIsCanceled(true)}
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
