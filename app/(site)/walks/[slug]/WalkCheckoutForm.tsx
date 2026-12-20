'use client'

import { useEffect, useRef, useState } from 'react'
import { formatKopecksShort } from '@/utils/formatMoney'
import { pluralRu } from '@/utils/pluralRu'
import { FormError } from '@/components/ui/form-error/FormError'
import { Dropdown, type DropdownOption } from '@/components/ui/dropdown/Dropdown'
import { CheckoutModal } from '@/components/purchase/CheckoutModal'
import { CHECKOUT_LABELS } from '@/lib/checkout-labels'
import { CHECKOUT_ERROR_CODE } from '@/types/checkout'
import { HTTP_METHOD, JSON_HEADERS } from '@/lib/constants'
import { formatWalkDateShort } from '@/utils/formatWalkDate'
import { ROUTES, API_ROUTES } from '@/utils/routes'
import styles from './WalkCheckoutForm.module.css'

const L = CHECKOUT_LABELS.form

const MAX_QTY = 10

/** Checkout errors the buyer can act on: the modal closes and the form explains. */
const FORM_ERROR_MESSAGES: Partial<Record<string, string>> = {
  [CHECKOUT_ERROR_CODE.capacityExceeded]: L.capacityExceeded,
  [CHECKOUT_ERROR_CODE.walkNotFound]: L.walkNotFound,
  [CHECKOUT_ERROR_CODE.walkUnavailable]: L.walkUnavailable,
}

type TicketTypeItem = {
  id: number
  name: string
  priceKopecks: number
  soldOut?: boolean
}

interface Props {
  walkId: string
  walkSlug: string
  walkTitle: string
  startsAt: Date
  endsAt: Date | null
  priceKopecks: number
  ticketTypes: TicketTypeItem[]
  isSoldOut?: boolean
}

const QTY_OPTIONS: DropdownOption[] = Array.from({ length: MAX_QTY + 1 }, (_, i) => ({ label: String(i), value: i }))
const QTY_OPTIONS_NO_ZERO: DropdownOption[] = Array.from({ length: MAX_QTY }, (_, i) => ({ label: String(i + 1), value: i + 1 }))

export function WalkCheckoutForm({ walkId, walkSlug, walkTitle, startsAt, endsAt, priceKopecks, ticketTypes, isSoldOut }: Props) {
  const hasTypes = ticketTypes.length > 0
  const canBuy = hasTypes ? ticketTypes.some((t) => !t.soldOut) : !isSoldOut

  const [quantities, setQuantities] = useState<Record<number, number>>(() =>
    hasTypes
      ? Object.fromEntries(ticketTypes.map((t) => [t.id, 0]))
      : {}
  )
  const [simpleQty, setSimpleQty] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submitBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!modalOpen) submitBtnRef.current?.focus()
  }, [modalOpen])

  const totalQty = hasTypes
    ? Object.values(quantities).reduce((s, q) => s + q, 0)
    : simpleQty

  const totalKopecks = hasTypes
    ? ticketTypes.reduce((s, t) => s + t.priceKopecks * (quantities[t.id] ?? 0), 0)
    : priceKopecks * simpleQty

  const ticketLines = hasTypes
    ? ticketTypes.map(t => ({ label: t.name, quantity: quantities[t.id] ?? 0 }))
    : [{ label: 'Стандартный', quantity: simpleQty }]

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (totalQty === 0) {
      setError(L.noTickets)
      return
    }
    setError(null)
    setModalOpen(true)
  }

  async function handleProceed(): Promise<{ confirmationToken: string; orderId: string } | null> {
    const body = hasTypes
      ? {
          walkId,
          lineItems: ticketTypes
            .filter((t) => (quantities[t.id] ?? 0) > 0)
            .map((t) => ({ ticketTypeId: t.id, quantity: quantities[t.id] })),
        }
      : { walkId, quantity: simpleQty }

    const res = await fetch(API_ROUTES.checkout, {
      method: HTTP_METHOD.POST,
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    })
    if (res.status === 401) { window.location.href = ROUTES.login; return null }
    const data = await res.json() as { orderId?: string; confirmationToken?: string; confirmationUrl?: string; code?: string }
    if (!res.ok || (!data.confirmationToken && !data.confirmationUrl)) {
      const message = data.code ? FORM_ERROR_MESSAGES[data.code] : undefined
      if (message) {
        setModalOpen(false)
        setError(message)
      }
      // For other server errors: return null so CheckoutModal shows widget error state
      return null
    }
    if (data.confirmationUrl) {
      window.location.href = data.confirmationUrl
      return null
    }
    return { confirmationToken: data.confirmationToken!, orderId: data.orderId! }
  }

  return (
    <>
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.card}>
          <div className={styles.tableHead}>
            <span className={styles.tableHeadCell}>Тип билета</span>
            <span className={styles.tableHeadCell}>Цена</span>
            <span className={styles.tableHeadCell}>Количество</span>
          </div>

          {hasTypes ? (
            ticketTypes.map((type) => (
              <div key={type.id} className={styles.row} data-testid="ticket-row">
                <span className={styles.mobileLabel}>Тип билета</span>
                <span className={styles.rowName}>{type.name}</span>
                {type.soldOut ? (
                  <span className={styles.soldOutText}>нет билетов</span>
                ) : (
                  <Dropdown
                    value={quantities[type.id] ?? 0}
                    onChange={(v) => setQuantities((prev) => ({ ...prev, [type.id]: v }))}
                    options={QTY_OPTIONS}
                    className={styles.qtyDropdown}
                    triggerClassName={styles.qtyTrigger}
                    listClassName={styles.qtyList}
                  />
                )}
                <span className={styles.rowPrice}>{formatKopecksShort(type.priceKopecks)}</span>
              </div>
            ))
          ) : (
            <div className={styles.row} data-testid="ticket-row">
              <span className={styles.mobileLabel}>Тип билета</span>
              <span className={styles.rowName}>Стандартный</span>
              {isSoldOut ? (
                <span className={styles.soldOutText}>нет билетов</span>
              ) : (
                <Dropdown
                  value={simpleQty}
                  onChange={setSimpleQty}
                  options={QTY_OPTIONS_NO_ZERO}
                  className={styles.qtyDropdown}
                  triggerClassName={styles.qtyTrigger}
                  listClassName={styles.qtyList}
                />
              )}
              <span className={styles.rowPrice}>{formatKopecksShort(priceKopecks)}</span>
            </div>
          )}

          {canBuy && (
            <div className={`${styles.row} ${styles.totalRow}`}>
              <span className={styles.mobileLabel}>Итого</span>
              <span className={styles.rowName}>Итого</span>
              <span className={styles.rowPrice} data-testid="ticket-total">{formatKopecksShort(totalKopecks)}</span>
              <span className={styles.totalQty}>
                {totalQty > 0 ? pluralRu(totalQty, ['билет', 'билета', 'билетов']) : '—'}
              </span>
            </div>
          )}
        </div>

        {canBuy && (
          <>
            <FormError message={error} />
            <button ref={submitBtnRef} type="submit" className={styles.cta}>
              {L.buy}
            </button>
          </>
        )}
      </form>

      <CheckoutModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onProceed={handleProceed}
        walkSlug={walkSlug}
        walkTitle={walkTitle}
        walkDate={formatWalkDateShort(startsAt, endsAt)}
        tickets={ticketLines}
        totalKopecks={totalKopecks}
      />
    </>
  )
}
