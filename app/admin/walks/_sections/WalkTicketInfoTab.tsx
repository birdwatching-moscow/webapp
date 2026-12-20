'use client'

import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import styles from '../[id]/walk-edit.module.css'
import tabStyles from './walk-ticket-info-tab.module.css'
import { WalkReminderDays } from './WalkReminderDays'

type Sel = { start: number; end: number; text: string }

function TextareaWithMarkup({
  label, value, onChange, disabled, required, rows = 3, placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  required?: boolean
  rows?: number
  placeholder?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const textareaId = useId()
  const [sel, setSel] = useState<Sel | null>(null)
  const [showUrl, setShowUrl] = useState(false)
  const [url, setUrl] = useState('')

  function checkSel() {
    const el = ref.current
    if (!el) return
    const { selectionStart: s, selectionEnd: e } = el
    if (s !== e) {
      setSel({ start: s, end: e, text: value.slice(s, e) })
    } else {
      setSel(null)
      setShowUrl(false)
    }
  }

  function applyLink() {
    if (!sel || !url.trim()) return
    const href = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`
    const insertion = `[${sel.text}](${href})`
    onChange(value.slice(0, sel.start) + insertion + value.slice(sel.end))
    setSel(null)
    setShowUrl(false)
    setUrl('')
  }

  function cancel() {
    setShowUrl(false)
    setSel(null)
  }

  const labelCls = [styles.label, required ? styles.required : ''].filter(Boolean).join(' ')

  return (
    <div className={styles.field}>
      <label className={labelCls} htmlFor={textareaId}>{label}</label>
      <textarea
        id={textareaId}
        ref={ref}
        className={styles.textarea}
        value={value}
        onChange={e => onChange(e.target.value)}
        onSelect={checkSel}
        onMouseUp={checkSel}
        onKeyUp={checkSel}
        disabled={disabled}
        rows={rows}
        placeholder={placeholder}
      />
      {sel && !showUrl && (
        <div className={tabStyles.selToolbar}>
          <span className={tabStyles.selLabel}>«{sel.text}»</span>
          <div className={tabStyles.selActions}>
            <Button size="sm" onClick={() => setShowUrl(true)}>Вставить ссылку</Button>
          </div>
        </div>
      )}
      {showUrl && sel && (
        <div className={tabStyles.selToolbar}>
          <span className={tabStyles.selLabel}>«{sel.text}»</span>
          <input
            className={[styles.input, tabStyles.selInput].join(' ')}
            placeholder="https://…"
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') applyLink(); if (e.key === 'Escape') cancel() }}
            autoFocus
          />
          <div className={tabStyles.selActions}>
            <Button size="sm" onClick={applyLink} disabled={!url.trim()}>Применить</Button>
            <Button size="sm" variant="secondary" onClick={cancel}>Отмена</Button>
          </div>
        </div>
      )}
    </div>
  )
}

interface Props {
  ticketDateTime: string
  meetingPoint: string
  directions: string
  accompaniment: string
  importantInfo: string
  reminderDaysBefore: number
  onTicketDateTime: (v: string) => void
  onMeetingPoint: (v: string) => void
  onDirections: (v: string) => void
  onAccompaniment: (v: string) => void
  onImportantInfo: (v: string) => void
  onReminderDaysBefore: (v: number) => void
  disabled?: boolean
  requireAll?: boolean
}

export function WalkTicketInfoTab({
  ticketDateTime, meetingPoint, directions, accompaniment, importantInfo, reminderDaysBefore,
  onTicketDateTime, onMeetingPoint, onDirections, onAccompaniment, onImportantInfo, onReminderDaysBefore,
  disabled, requireAll,
}: Props) {
  const dateTimeId = useId()
  return (
    <div className={styles.sections}>
      <section className={styles.section}>
        <p className={styles.leaveModalText}>
          Эта информация будет показана участнику в письме и на странице билета. Выделите текст, чтобы сделать его ссылкой.
        </p>

        <div className={styles.field}>
          <label className={[styles.label, requireAll ? styles.required : ''].filter(Boolean).join(' ')} htmlFor={dateTimeId}>Дата и время</label>
          <input
            id={dateTimeId}
            className={styles.input}
            value={ticketDateTime}
            onChange={e => onTicketDateTime(e.target.value)}
            disabled={disabled}
            placeholder="Например: 24 августа · 09:00–13:00"
          />
        </div>

        <TextareaWithMarkup
          label="Место встречи"
          value={meetingPoint}
          onChange={onMeetingPoint}
          disabled={disabled}
          required={requireAll}
          rows={3}
          placeholder="Например: У главного входа в парк, рядом с кассами"
        />
        <TextareaWithMarkup
          label="Как добраться"
          value={directions}
          onChange={onDirections}
          disabled={disabled}
          required={requireAll}
          rows={3}
          placeholder="Например: Метро Измайловская, выход №2, далее пешком 10 минут"
        />
        <TextareaWithMarkup
          label="Сопровождение"
          value={accompaniment}
          onChange={onAccompaniment}
          disabled={disabled}
          required={requireAll}
          rows={3}
          placeholder="Например: Гид — Алексей Петров, орнитолог"
        />
        <TextareaWithMarkup
          label="Важная информация"
          value={importantInfo}
          onChange={onImportantInfo}
          disabled={disabled}
          required={requireAll}
          rows={4}
          placeholder="Например: Возьмите резиновые сапоги и тёплую одежду"
        />
      </section>

      <WalkReminderDays value={reminderDaysBefore} onChange={onReminderDaysBefore} disabled={disabled} />
    </div>
  )
}
