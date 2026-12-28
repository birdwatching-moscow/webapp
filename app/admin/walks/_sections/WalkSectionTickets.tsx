import { useId } from 'react'
import type { TicketTypeRow } from './types'
import { makeKey, MAX_TICKETS } from './types'
import styles from '../[id]/walk-edit.module.css'
import { TICKET_ZERO_ERROR, TICKET_ZERO_PRICE_ERROR, ticketFieldIsZero } from '@/lib/admin/ticketValues'

interface Props {
  tickets: TicketTypeRow[]
  onChange: (tickets: TicketTypeRow[]) => void
  disabled?: boolean
  requireAll?: boolean
  requirePriceCapacity?: boolean
  hideCapacity?: boolean
  /** Shown under the list when > 0, so the admin knows the lower limit for the total */
  soldTickets?: number
  /** Total «Количество» is below the sold tickets: marks every capacity input and shows the message */
  capacityError?: string | null
}

export function WalkSectionTickets({
  tickets, onChange, disabled, requireAll, requirePriceCapacity, hideCapacity, soldTickets = 0, capacityError,
}: Props) {
  const capacityErrorId = useId()
  const zeroErrorId = useId()
  // Without the «Количество» column (Bird ID) only the price is checked, and the message says so
  const capacityIsZero = (t: TicketTypeRow) => !hideCapacity && ticketFieldIsZero(t.capacity)
  const hasZero = tickets.some(t => ticketFieldIsZero(t.priceRub) || capacityIsZero(t))
  const zeroMessage = hideCapacity ? TICKET_ZERO_PRICE_ERROR : TICKET_ZERO_ERROR
  /** aria props for an input: invalid when this value is 0, or (capacity only) when the total is below sold. */
  function invalidProps(isZero: boolean, belowSold = false) {
    const ids = [isZero ? zeroErrorId : '', belowSold ? capacityErrorId : ''].filter(Boolean)
    return {
      'aria-invalid': isZero || belowSold ? ('true' as const) : undefined,
      'aria-describedby': ids.length > 0 ? ids.join(' ') : undefined,
    }
  }
  function update(key: string, patch: Partial<TicketTypeRow>) {
    onChange(tickets.map(t => t.key === key ? { ...t, ...patch } : t))
  }
  function add() {
    if (tickets.length >= MAX_TICKETS) return
    onChange([...tickets, { key: makeKey(), name: '', priceRub: '', capacity: '', description: '' }])
  }
  function remove(key: string) {
    if (tickets.length <= 1) return
    onChange(tickets.filter(t => t.key !== key))
  }

  const hasValidTicket = tickets.some(t => t.name.trim() !== '' && t.priceRub !== '' && t.capacity !== '')

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>
        Билеты
        {requireAll && !hasValidTicket && (
          <span className={styles.sectionHint}> — хотя бы один с названием, ценой и количеством *</span>
        )}
      </h2>

      <div className={styles.ticketList}>
        <div
          className={styles.ticketColLabels}
          style={hideCapacity ? { gridTemplateColumns: '1fr 120px auto' } : undefined}
        >
          <span className={`${styles.ticketColLabel}${requirePriceCapacity ? ` ${styles.required}` : ''}`}>Тип</span>
          <span className={`${styles.ticketColLabel}${requirePriceCapacity ? ` ${styles.required}` : ''}`}>Цена (₽)</span>
          {!hideCapacity && <span className={`${styles.ticketColLabel}${requirePriceCapacity ? ` ${styles.required}` : ''}`}>Количество</span>}
          <span />
        </div>

        {tickets.map(t => (
          <div key={t.key} className={styles.ticketCard}>
            <div
              className={styles.ticketRow}
              style={hideCapacity ? { gridTemplateColumns: '1fr 120px auto' } : undefined}
            >
              <input
                className={`${styles.input} ${styles.ticketName}${requirePriceCapacity && !t.name.trim() ? ` ${styles.inputError}` : ''}`}
                value={t.name}
                onChange={e => update(t.key, { name: e.target.value })}
                disabled={disabled}
                placeholder="Название типа"
              />
              <input
                className={ticketFieldIsZero(t.priceRub) ? `${styles.input} ${styles.inputError}` : styles.input}
                type="number"
                min="1"
                step="1"
                value={t.priceRub}
                onChange={e => update(t.key, { priceRub: e.target.value })}
                disabled={disabled}
                placeholder="Не указана"
                {...invalidProps(ticketFieldIsZero(t.priceRub))}
              />
              {!hideCapacity && (
                <input
                  className={capacityError || capacityIsZero(t) ? `${styles.input} ${styles.inputError}` : styles.input}
                  type="number"
                  min="1"
                  step="1"
                  value={t.capacity}
                  onChange={e => update(t.key, { capacity: e.target.value })}
                  disabled={disabled}
                  placeholder="0"
                  {...invalidProps(capacityIsZero(t), Boolean(capacityError))}
                />
              )}
              <button
                type="button"
                className={styles.removeTicketBtn}
                onClick={() => remove(t.key)}
                disabled={disabled || tickets.length <= 1}
                aria-label="Удалить тип билета"
              >
                ×
              </button>
            </div>
            <input
              className={styles.input}
              value={t.description}
              onChange={e => update(t.key, { description: e.target.value })}
              disabled={disabled}
              placeholder="Описание (необязательно)"
            />
          </div>
        ))}
      </div>

      {!disabled && (
        <button
          type="button"
          className={styles.addTicketBtn}
          onClick={add}
          disabled={tickets.length >= MAX_TICKETS}
        >
          + Добавить тип{tickets.length >= MAX_TICKETS ? ' (максимум 5)' : ''}
        </button>
      )}

      {soldTickets > 0 && <p className={styles.photoNote}>Продано билетов: {soldTickets}</p>}
      {hasZero && (
        <p id={zeroErrorId} role="alert" className={styles.fieldError}>{zeroMessage}</p>
      )}
      {capacityError && (
        <p id={capacityErrorId} role="alert" className={styles.fieldError}>{capacityError}</p>
      )}
    </section>
  )
}
