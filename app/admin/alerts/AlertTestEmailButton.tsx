'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { sendAlertTestEmail, type AlertTestState } from './_actions'
import styles from './page.module.css'

const LABEL = 'Отправить тестовое письмо'
const PENDING_LABEL = 'Отправляем…'

const successText = (count: number) =>
  `Тестовое письмо принято почтовым сервисом. Адресов: ${count}. Проверьте почту в течение минуты.`

/** SUPERADMIN-only. The result stays until the next press: it is diagnostic text, not a toast. */
export const AlertTestEmailButton = () => {
  const [result, setResult] = useState<AlertTestState | null>(null)
  const [pending, startTransition] = useTransition()

  const send = () => {
    setResult(null)
    startTransition(async () => {
      setResult(await sendAlertTestEmail())
    })
  }

  return (
    <div className={styles.testEmail}>
      <Button type="button" variant="secondary" fullWidth className={styles.testEmailButton} onClick={send} disabled={pending}>
        {pending ? PENDING_LABEL : LABEL}
      </Button>
      <p className={styles.note}>Отправит тестовое письмо всем адресам из списка выше</p>
      {result?.ok === true && <p role="status" className={styles.formSuccess}>{successText(result.count)}</p>}
      {result?.ok === false && <p role="alert" className={styles.formError}>{result.error}</p>}
    </div>
  )
}
