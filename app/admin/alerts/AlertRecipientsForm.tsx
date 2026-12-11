'use client'

import { useId, useState, useTransition } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { MAX_ALERT_RECIPIENTS, isValidRecipient } from '@/lib/alerts/recipientsSchema'
import { saveAlertRecipients } from './_actions'
import styles from './page.module.css'

interface Props {
  /** Current recipients, in display order. */
  recipients: string[]
}

const MSG = {
  invalid: 'Похоже, в адресе ошибка — проверьте, что он выглядит как name@example.ru',
  duplicate: 'Этот адрес уже в списке',
  limit: `Можно добавить не больше ${MAX_ALERT_RECIPIENTS} адресов`,
  lastOne: 'Должен остаться хотя бы один адрес',
  added: 'Адрес добавлен',
  removed: 'Адрес удалён',
  confirm: 'Удалить этот адрес?',
}

/**
 * Add/remove alert recipients one by one. Every change saves immediately (full list → server action),
 * so there is no separate «Сохранить» step to forget.
 */
export const AlertRecipientsForm = ({ recipients }: Props) => {
  const [list, setList] = useState(recipients)
  const [draft, setDraft] = useState('')
  const [confirming, setConfirming] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const inputId = useId()

  const atLimit = list.length >= MAX_ALERT_RECIPIENTS
  const isLastOne = list.length <= 1

  const save = (next: string[], successMessage: string, onSuccess?: () => void) => {
    setError(null)
    setStatus(null)
    const formData = new FormData()
    formData.set('recipients', next.join('\n'))
    startTransition(async () => {
      const result = await saveAlertRecipients(null, formData)
      if (result?.ok) {
        setList(next)
        setStatus(successMessage)
        onSuccess?.()
      } else if (result) {
        setError(result.error)
      }
    })
  }

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const email = draft.trim().toLowerCase()
    setHint(null)
    if (!email || atLimit) return
    if (!isValidRecipient(email)) { setHint(MSG.invalid); return }
    if (list.includes(email)) { setHint(MSG.duplicate); return }
    save([...list, email], MSG.added, () => setDraft(''))
  }

  const remove = (email: string) => {
    setConfirming(null)
    save(list.filter(x => x !== email), MSG.removed)
  }

  return (
    <div className={styles.recipientsForm}>
      <ul className={styles.recipientRows}>
        {list.map(email => (
          <li key={email} className={styles.recipientRow}>
            {confirming === email ? (
              <>
                <span className={styles.confirmText}>{MSG.confirm}</span>
                <span className={styles.recipientEmail}>{email}</span>
                <span className={styles.rowActions}>
                  <Button size="sm" variant="destructive" onClick={() => remove(email)} disabled={pending}>Да</Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>Отмена</Button>
                </span>
              </>
            ) : (
              <>
                <span className={styles.recipientEmail}>{email}</span>
                <span className={styles.rowActions}>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Удалить ${email}`}
                    onClick={() => setConfirming(email)}
                    disabled={pending || isLastOne}
                  >
                    Удалить
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {isLastOne && <p className={styles.note}>{MSG.lastOne}</p>}

      <form onSubmit={add} className={styles.addForm} noValidate>
        <label htmlFor={inputId} className={styles.label}>Добавить адрес</label>
        <div className={styles.addRow}>
          <input
            id={inputId}
            type="text"
            inputMode="email"
            autoComplete="off"
            spellCheck={false}
            className={styles.textInput}
            placeholder="name@example.ru"
            value={draft}
            onChange={e => { setDraft(e.target.value); setHint(null) }}
            aria-describedby={hint ? `${inputId}-hint` : undefined}
          />
          <Button type="submit" className={styles.addButton} disabled={pending || !draft.trim() || atLimit}>
            Добавить
          </Button>
        </div>
        {atLimit && <p className={styles.note}>{MSG.limit}</p>}
        {hint && <p id={`${inputId}-hint`} className={styles.formError}>{hint}</p>}
      </form>

      {error && <p role="alert" className={styles.formError}>{error}</p>}
      {status && <p role="status" className={styles.formSuccess}>{status}</p>}
    </div>
  )
}
