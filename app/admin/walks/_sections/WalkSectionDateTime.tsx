import { useEffect, useId } from 'react'
import styles from '../[id]/walk-edit.module.css'

interface Props {
  startsAt: string
  endsAt: string
  location?: string
  onStartsAt: (v: string) => void
  onEndsAt: (v: string) => void
  onLocation?: (v: string) => void
  disabled?: boolean
  requireAll?: boolean
  requireStartsAt?: boolean
  durationDays?: string
  onDurationDays?: (v: string) => void
  dateOnly?: boolean
  /** Show an auto-computed, read-only duration field (endsAt − startsAt + 1). */
  readOnlyDuration?: boolean
}

/** Calendar days from start to end inclusive, or null if either date is missing/invalid or end is before start. */
function inclusiveDays(startsAt: string, endsAt: string): number | null {
  if (!startsAt || !endsAt) return null
  const start = new Date(startsAt)
  const end   = new Date(endsAt)
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return null
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
}

export function WalkSectionDateTime({
  startsAt, endsAt, location,
  onStartsAt, onEndsAt, onLocation,
  disabled, requireAll, requireStartsAt,
  durationDays, onDurationDays,
  dateOnly, readOnlyDuration,
}: Props) {
  const startRequired = requireAll || requireStartsAt
  const startsId = useId()
  const endsId = useId()
  const durationId = useId()
  const computedId = useId()
  const locationId = useId()
  const timezoneHintId = useId()
  /** Date+time values are Moscow wall-clock time (see lib/moscowTime); date-only fields have no time. */
  const timezoneHint = dateOnly ? undefined : timezoneHintId
  const inputType = dateOnly ? 'date' : 'datetime-local'
  const dateOrderError = startsAt && endsAt && endsAt <= startsAt


  useEffect(() => {
    if (!dateOnly || !onDurationDays || !startsAt || !endsAt) return
    const start = new Date(startsAt)
    const end   = new Date(endsAt)
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return
    const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
    onDurationDays(String(days))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startsAt, endsAt])

  const computedDays = readOnlyDuration ? inclusiveDays(startsAt, endsAt) : null

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{dateOnly ? 'Даты' : 'Дата и место'}</h2>
      <div className={`${styles.fieldRow} ${styles.fieldRow2}`}>
        <div className={styles.field}>
          <label className={`${styles.label} ${startRequired ? styles.required : ''}`} htmlFor={startsId}>Начало</label>
          <input
            id={startsId}
            className={styles.input}
            type={inputType}
            value={startsAt}
            onChange={e => onStartsAt(e.target.value)}
            disabled={disabled}
            aria-describedby={timezoneHint}
          />
        </div>
        <div className={styles.field}>
          <label className={`${styles.label} ${requireAll ? styles.required : ''}`} htmlFor={endsId}>Окончание</label>
          <input
            id={endsId}
            className={`${styles.input}${dateOrderError ? ` ${styles.inputError}` : ''}`}
            type={inputType}
            value={endsAt}
            onChange={e => onEndsAt(e.target.value)}
            disabled={disabled}
            aria-describedby={timezoneHint}
          />
          {dateOrderError && (
            <span className={styles.fieldError}>Дата окончания не может быть раньше даты начала</span>
          )}
        </div>
        {!dateOnly && (
          <p id={timezoneHintId} className={`${styles.timezoneHint} ${styles.fieldFullWidth}`}>Время указывается по Москве</p>
        )}
        {onDurationDays !== undefined && (
          <div className={styles.field}>
            <label className={`${styles.label} ${requireAll ? styles.required : ''}`} htmlFor={durationId}>Длительность (дней)</label>
            <input
              id={durationId}
              className={styles.input}
              type="number"
              min="1"
              value={durationDays ?? ''}
              onChange={e => onDurationDays(e.target.value)}
              disabled={disabled}
              placeholder="Например: 10"
            />
          </div>
        )}
        {readOnlyDuration && (
          <div className={styles.field}>
            <label className={styles.label} htmlFor={computedId}>Длительность (дней)</label>
            <input
              id={computedId}
              className={styles.input}
              type="number"
              value={computedDays ?? ''}
              disabled
              placeholder="—"
            />
          </div>
        )}
        {onLocation !== undefined && (
          <div className={`${styles.field} ${styles.fieldFullWidth}`}>
            <label className={`${styles.label} ${requireAll ? styles.required : ''}`} htmlFor={locationId}>Локация</label>
            <input
              id={locationId}
              className={styles.input}
              value={location ?? ''}
              onChange={e => onLocation(e.target.value)}
              disabled={disabled}
            />
          </div>
        )}
      </div>
    </section>
  )
}
