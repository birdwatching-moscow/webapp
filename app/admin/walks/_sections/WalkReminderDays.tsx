import styles from '../[id]/walk-edit.module.css'
import daysStyles from './walk-reminder-days.module.css'
import { REMINDER_DAYS_OPTIONS } from '@/lib/reminders/reminderDays'

interface Props {
  value: number
  onChange: (v: number) => void
  disabled?: boolean
}

export const WalkReminderDays = ({ value, onChange, disabled }: Props) => (
  <section className={styles.section}>
    <p className={styles.leaveModalText}>
      Напоминание с информацией из билета отправляется за указанное количество дней до начала прогулки.
    </p>
    <div className={daysStyles.reminderDaysRow}>
      <span className={styles.label}>За сколько дней до прогулки</span>
      <div className={daysStyles.reminderDaysOptions}>
        {REMINDER_DAYS_OPTIONS.map(n => (
          <button
            key={n}
            type="button"
            className={[daysStyles.reminderDayBtn, value === n ? daysStyles.reminderDayBtnActive : ''].filter(Boolean).join(' ')}
            onClick={() => onChange(n)}
            disabled={disabled}
            aria-pressed={value === n}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  </section>
)
