'use client'

import { Input } from '@/components/ui/input/Input'
import type { BirdIdQuestion } from '@/lib/birdid-application'
import styles from './BirdIdApplicationForm.module.css'

type Props = {
  question: BirdIdQuestion
  id: string
  value: string
  error: string
  onChange: (value: string) => void
}

const INPUT_TYPES = { email: 'email', text: 'text', date: 'date', tel: 'tel' } as const

/** One text-like question: a labelled input, or a labelled textarea for long answers. */
export const BirdIdTextQuestion = ({ question, id, value, error, onChange }: Props) => {
  if (question.control === 'textarea') {
    const errorId = `${id}-error`
    return (
      <div className={styles.question}>
        <label htmlFor={id} className={styles.questionLabel}>{question.label}</label>
        <textarea
          id={id}
          name={question.field}
          value={value}
          onChange={e => onChange(e.target.value)}
          rows={4}
          required
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className={[styles.textarea, error ? styles.textareaInvalid : ''].filter(Boolean).join(' ')}
        />
        {error && <p id={errorId} role="alert" className={styles.fieldError}>{error}</p>}
      </div>
    )
  }

  const type = INPUT_TYPES[question.control as keyof typeof INPUT_TYPES] ?? 'text'
  return (
    <Input
      id={id}
      name={question.field}
      type={type}
      label={question.label}
      value={value}
      onChange={e => onChange(e.target.value)}
      autoComplete={question.autoComplete}
      required
      error={error}
      className={styles.question}
    />
  )
}
