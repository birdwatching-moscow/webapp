'use client'

import { useActionState, useId } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { saveAlertRecipients, type AlertRecipientsState } from './_actions'
import styles from './page.module.css'

interface Props {
  /** Current list, one address per line. */
  initialValue: string
}

export const AlertRecipientsForm = ({ initialValue }: Props) => {
  const [state, action, pending] = useActionState<AlertRecipientsState, FormData>(saveAlertRecipients, null)
  const textareaId = useId()

  return (
    <form action={action} className={styles.recipientsForm}>
      <label htmlFor={textareaId} className={styles.label}>Адреса, по одному в строке</label>
      <textarea
        id={textareaId}
        name="recipients"
        className={styles.textarea}
        defaultValue={initialValue}
        rows={4}
        spellCheck={false}
        autoComplete="off"
      />
      <Button type="submit" fullWidth className={styles.saveButton} disabled={pending}>
        {pending ? 'Сохранение…' : 'Сохранить'}
      </Button>
      {state?.ok === false && <p role="alert" className={styles.formError}>{state.error}</p>}
      {state?.ok === true && (
        <p role="status" className={styles.formSuccess}>
          {state.changed ? 'Получатели сохранены' : 'Список не изменился'}
        </p>
      )}
    </form>
  )
}
