'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import axios from 'axios'
import { Button } from '@/components/ui/buttons/Button'
import { createFaq, updateFaq } from '@/lib/api/faq'
import { faqCreateSchema } from '@/lib/validation/faq'
import { FAQ_QUESTION_MAX, FAQ_ANSWER_MAX } from '@/lib/constants'
import { ROUTES } from '@/utils/routes'
import type { FaqEntry } from '@/types/faq'
import styles from './faq.module.css'

type FieldErrors = { question?: string; answer?: string }

const GENERIC_ERROR = 'Не удалось сохранить вопрос'

/** The server's Russian message when it sent one (400/404), otherwise a generic one. */
const serverMessage = (e: unknown): string => {
  const data: unknown = axios.isAxiosError(e) ? e.response?.data : undefined
  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') return data.error
  return GENERIC_ERROR
}

/** Create (no `item`) or edit form. Both fields are required; checked here and again by the API. */
export const FaqForm = ({ item }: { item?: FaqEntry }) => {
  const router = useRouter()
  const [question, setQuestion] = useState(item?.question ?? '')
  const [answer, setAnswer] = useState(item?.answer ?? '')
  const [published, setPublished] = useState(item?.published ?? true)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)

    // Same schema as the API, so the form shows exactly the server's messages.
    const parsed = faqCreateSchema.safeParse({ question, answer, published })
    if (!parsed.success) {
      const errors: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const field = issue.path[0]
        if ((field === 'question' || field === 'answer') && !errors[field]) errors[field] = issue.message
      }
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})

    setSaving(true)
    try {
      if (item) await updateFaq(item.id, parsed.data)
      else await createFaq(parsed.data)
      router.push(ROUTES.admin.faq)
      router.refresh()
    } catch (err) {
      setFormError(serverMessage(err))
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {formError && <p className={styles.error} role="alert">{formError}</p>}

      <div className={styles.field}>
        <div className={styles.labelRow}>
          <span>
            <label htmlFor="faq-question" className={styles.label}>Вопрос</label>
            {' '}<span className={styles.required} aria-hidden="true">*</span>
          </span>
          <span className={styles.counter}>{question.length} / {FAQ_QUESTION_MAX}</span>
        </div>
        <input
          id="faq-question"
          className={styles.input}
          value={question}
          onChange={e => setQuestion(e.target.value)}
          aria-invalid={fieldErrors.question ? 'true' : 'false'}
          aria-describedby={fieldErrors.question ? 'faq-question-error' : undefined}
          required
        />
        {fieldErrors.question && (
          <p id="faq-question-error" className={styles.fieldError} role="alert">{fieldErrors.question}</p>
        )}
      </div>

      <div className={styles.field}>
        <div className={styles.labelRow}>
          <span>
            <label htmlFor="faq-answer" className={styles.label}>Ответ</label>
            {' '}<span className={styles.required} aria-hidden="true">*</span>
          </span>
          <span className={styles.counter}>{answer.length} / {FAQ_ANSWER_MAX}</span>
        </div>
        <textarea
          id="faq-answer"
          className={styles.textarea}
          value={answer}
          onChange={e => setAnswer(e.target.value)}
          aria-invalid={fieldErrors.answer ? 'true' : 'false'}
          aria-describedby={['faq-answer-hint', fieldErrors.answer ? 'faq-answer-error' : ''].filter(Boolean).join(' ')}
          required
        />
        <p id="faq-answer-hint" className={styles.hint}>
          Можно использовать: **жирный**, *курсив*, [ссылка](https://…), списки с «-» или «1.». Пустая строка — новый абзац.
        </p>
        {fieldErrors.answer && (
          <p id="faq-answer-error" className={styles.fieldError} role="alert">{fieldErrors.answer}</p>
        )}
      </div>

      <label className={styles.checkboxRow}>
        <input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} />
        Опубликован
      </label>

      <Button type="submit" fullWidth className={styles.submit} disabled={saving} aria-busy={saving}>
        Сохранить
      </Button>
    </form>
  )
}
