'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { PAYMENT_ISSUE_COMMENT_MAX, PAYMENT_ISSUE_ERRORS } from '@/lib/admin/paymentIssue'
import { resolvePaymentIssue, type ResolvePaymentIssueState } from '../_actions'
import styles from '../orders.module.css'

const COMMENT_ID = 'payment-issue-comment'
const ERROR_ID = 'payment-issue-comment-error'

/** «Отметить решённым» for an open payment issue. On success the page re-renders as resolved. */
export const ResolveIssueForm = ({ orderId }: { orderId: string }) => {
  const [state, setState] = useState<ResolvePaymentIssueState>(null)
  const [pending, startTransition] = useTransition()
  // Controlled, so the typed comment survives a failed save.
  const [comment, setComment] = useState('')

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // Checked here first: an empty or spaces-only comment used to wait for the server's answer
    const trimmed = comment.trim()
    if (!trimmed) {
      setState({ ok: false, error: PAYMENT_ISSUE_ERRORS.emptyComment })
      return
    }
    const formData = new FormData(event.currentTarget)
    formData.set('comment', trimmed)
    setState(null)
    startTransition(async () => {
      setState(await resolvePaymentIssue(null, formData))
    })
  }

  return (
    // noValidate: our red error instead of the browser's own (English) popup
    <form onSubmit={submit} className={styles.resolveForm} noValidate>
      <input type="hidden" name="orderId" value={orderId} />
      <label htmlFor={COMMENT_ID} className={styles.resolveLabel}>Что сделано (комментарий)</label>
      <textarea
        id={COMMENT_ID}
        name="comment"
        aria-required="true"
        aria-invalid={state?.ok === false ? 'true' : undefined}
        aria-describedby={state?.ok === false ? ERROR_ID : undefined}
        maxLength={PAYMENT_ISSUE_COMMENT_MAX}
        rows={3}
        value={comment}
        onChange={e => {
          setComment(e.target.value)
          if (state?.ok === false) setState(null)
        }}
        className={styles.resolveComment}
      />
      <p className={styles.resolveHint}>
        Возврат денег делается в личном кабинете Robokassa, сайт его не выполняет. Кратко запишите, что вы сделали.
      </p>
      <Button type="submit" fullWidth className={styles.resolveButton} disabled={pending}>
        {pending ? 'Сохраняем…' : 'Отметить решённым'}
      </Button>
      {state?.ok === false && <p id={ERROR_ID} role="alert" className={styles.error}>{state.error}</p>}
    </form>
  )
}
