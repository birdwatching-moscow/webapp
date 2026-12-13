import { useId } from 'react'
import type { TicketTypeRow } from './types'
import { makeKey, MAX_TICKETS } from './types'
import styles from '../[id]/walk-edit.module.css'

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
                className={styles.input}
                type="number"
                min="0"
                step="1"
                value={t.priceRub}
                onChange={e => update(t.key, { priceRub: e.target.value })}
                disabled={disabled}
                placeholder="Не указана"
              />
              {!hideCapacity && (
                <input
                  className={capacityError ? `${styles.input} ${styles.inputError}` : styles.input}
                  type="number"
                  min="0"
                  step="1"
                  value={t.capacity}
                  onChange={e => update(t.key, { capacity: e.target.value })}
                  disabled={disabled}
                  placeholder="0"
                  aria-invalid={capacityError ? 'true' : undefined}
                  aria-describedby={capacityError ? capacityErrorId : undefined}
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
      {capacityError && (
        <p id={capacityErrorId} role="alert" className={styles.fieldError}>{capacityError}</p>
      )}
    </section>
  )
}
