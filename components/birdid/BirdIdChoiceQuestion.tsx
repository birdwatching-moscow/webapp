'use client'

import { BIRDID_FORM_LABELS, type BirdIdQuestion } from '@/lib/birdid-application'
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
  const isCheckboxes = question.control === 'checkboxes'
  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  // `required` on a checkbox would make that one box mandatory, so the group says it in a hint instead.
  const describedBy = [isCheckboxes ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ')

  return (
    <fieldset
      className={styles.choice}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy || undefined}
    >
      <legend className={styles.questionLabel}>{question.label}</legend>
      {isCheckboxes && <p id={hintId} className={styles.hint}>{BIRDID_FORM_LABELS.pickAtLeastOne}</p>}
      <div className={styles.options}>
        {(question.options ?? []).map((option, index) => (
          <label key={option.value} className={styles.option}>
            <input
              id={`${id}-${index}`}
              type={isCheckboxes ? 'checkbox' : 'radio'}
              name={question.field}
              value={option.value}
              checked={selected.includes(option.value)}
              onChange={() => onToggle(option.value)}
              required={!isCheckboxes}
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
