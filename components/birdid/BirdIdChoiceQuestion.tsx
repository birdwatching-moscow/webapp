'use client'

import type { BirdIdQuestion } from '@/lib/birdid-application'
import styles from './BirdIdApplicationForm.module.css'

type Props = {
  question: BirdIdQuestion
  id: string
  /** Picked values: one for a radio question, any number for checkboxes */
  selected: readonly string[]
  error: string
  onToggle: (value: string) => void
}

/** A radio or checkbox question: a fieldset named by its legend, so screen readers read the question. */
export const BirdIdChoiceQuestion = ({ question, id, selected, error, onToggle }: Props) => {
  const errorId = `${id}-error`
  const inputType = question.control === 'checkboxes' ? 'checkbox' : 'radio'

  return (
    <fieldset
      className={styles.choice}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? errorId : undefined}
    >
      <legend className={styles.questionLabel}>{question.label}</legend>
      <div className={styles.options}>
        {(question.options ?? []).map((option, index) => (
          <label key={option.value} className={styles.option}>
            <input
              id={`${id}-${index}`}
              type={inputType}
              name={question.field}
              value={option.value}
              checked={selected.includes(option.value)}
              onChange={() => onToggle(option.value)}
              className={styles.optionInput}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
      {error && <p id={errorId} role="alert" className={styles.fieldError}>{error}</p>}
    </fieldset>
  )
}
