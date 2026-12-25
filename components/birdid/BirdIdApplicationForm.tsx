'use client'

import { useState } from 'react'
import axios from 'axios'
import { z } from 'zod'
import { Button } from '@/components/ui/buttons/Button'
import { ConsentCheckbox } from '@/components/ui/consent-checkbox/ConsentCheckbox'
import { submitContactRequest } from '@/lib/api/requests'
import { birdIdApplicationSchema } from '@/lib/validation/requests'
import { CONTACT_FORM_LABELS } from '@/lib/contact-form-labels'
import {
  BIRDID_FORM_LABELS,
  BIRDID_QUESTIONS,
  type BirdIdField,
  type BirdIdQuestion,
} from '@/lib/birdid-application'
import { pluralRu } from '@/utils/pluralRu'
import { BirdIdTextQuestion } from './BirdIdTextQuestion'
import { BirdIdChoiceQuestion } from './BirdIdChoiceQuestion'
import styles from './BirdIdApplicationForm.module.css'

const MINUTE_FORMS: [string, string, string] = ['минуту', 'минуты', 'минут']
const SECONDS_PER_MINUTE = 60
const DEFAULT_RETRY_MINUTES = 10
const HTTP_TOO_MANY_REQUESTS = 429

/** What the form holds: every answer as typed, choices as the picked option values. */
type FormValues = Record<BirdIdField, string | string[]>
type FieldErrors = Partial<Record<BirdIdField, string>>

const fieldId = (field: BirdIdField) => `birdid-${field}`

const isChoice = (q: BirdIdQuestion) => q.control === 'radio' || q.control === 'checkboxes'

const emptyValues = (initialName: string, initialEmail: string): FormValues => {
  const values = {} as FormValues
  for (const q of BIRDID_QUESTIONS) values[q.field] = q.control === 'checkboxes' ? [] : ''
  values.name = initialName
  values.email = initialEmail
  return values
}

/** The id to focus for a question: the input itself, or a choice question's first option. */
const focusTarget = (q: BirdIdQuestion) => (isChoice(q) ? `${fieldId(q.field)}-0` : fieldId(q.field))

type Props = {
  title: string
  registrationOpen: boolean
  initialName?: string
  initialEmail?: string
}

export const BirdIdApplicationForm = ({ title, registrationOpen, initialName = '', initialEmail = '' }: Props) => {
  const [values, setValues]           = useState(() => emptyValues(initialName, initialEmail))
  const [errors, setErrors]           = useState<FieldErrors>({})
  const [hp, setHp]                   = useState('')
  const [consent, setConsent]         = useState(false)
  const [consentError, setConsentError] = useState('')
  const [submitting, setSubmitting]   = useState(false)
  const [submitted, setSubmitted]     = useState(false)
  const [retryMinutes, setRetryMinutes] = useState<number | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)

  const setValue = (field: BirdIdField, value: string | string[]) => {
    setValues(prev => ({ ...prev, [field]: value }))
    setErrors(prev => ({ ...prev, [field]: undefined }))
  }

  const toggleOption = (q: BirdIdQuestion, option: string) => {
    if (q.control === 'radio') return setValue(q.field, option)
    const picked = values[q.field] as string[]
    setValue(q.field, picked.includes(option) ? picked.filter(v => v !== option) : [...picked, option])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

    const parsed = birdIdApplicationSchema.safeParse(values)
    const nextErrors: FieldErrors = {}
    if (!parsed.success) {
      const { fieldErrors } = z.flattenError(parsed.error)
      for (const q of BIRDID_QUESTIONS) nextErrors[q.field] = fieldErrors[q.field]?.[0]
    }
    const nextConsentError = consent ? '' : CONTACT_FORM_LABELS.consentRequired
    setErrors(nextErrors)
    setConsentError(nextConsentError)

    if (!parsed.success) {
      const firstInvalid = BIRDID_QUESTIONS.find(q => nextErrors[q.field])
      if (firstInvalid) document.getElementById(focusTarget(firstInvalid))?.focus()
      return
    }
    if (nextConsentError) return

    setSubmitting(true)
    setServerError(null)
    try {
      await submitContactRequest({ type: 'BIRDID', ...parsed.data, _hp: hp })
      setSubmitted(true)
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === HTTP_TOO_MANY_REQUESTS) {
        const retryAfterSec = Number(err.response.headers['retry-after'])
        setRetryMinutes(retryAfterSec > 0 ? Math.ceil(retryAfterSec / SECONDS_PER_MINUTE) : DEFAULT_RETRY_MINUTES)
      } else {
        setServerError(CONTACT_FORM_LABELS.serverError)
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (retryMinutes !== null) {
    return (
      <div className={styles.stateBox}>
        <p className={`text-h3 ${styles.stateTitle}`}>{CONTACT_FORM_LABELS.rateLimitTitle}</p>
        <p className={`text-body ${styles.stateText}`}>
          {CONTACT_FORM_LABELS.rateLimitText(pluralRu(retryMinutes, MINUTE_FORMS))}
        </p>
      </div>
    )
  }

  if (submitted) {
    return (
      <div className={styles.stateBox}>
        <p className={`text-h3 ${styles.stateTitle}`}>{CONTACT_FORM_LABELS.submittedTitle}</p>
        <p className={`text-body ${styles.stateText}`}>
          {registrationOpen ? BIRDID_FORM_LABELS.successOpen : BIRDID_FORM_LABELS.successClosed}
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
      <input
        type="text"
        name="_hp"
        value={hp}
        onChange={e => setHp(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className={styles.honeypot}
      />

      <div className={styles.header}>
        <p className={styles.formTitle}>{title}</p>
        <p className={styles.subtitle}>{BIRDID_FORM_LABELS.subtitle}</p>
      </div>

      <div className={styles.questions}>
        {BIRDID_QUESTIONS.map(q =>
          isChoice(q) ? (
            <BirdIdChoiceQuestion
              key={q.field}
              question={q}
              id={fieldId(q.field)}
              selected={([] as string[]).concat(values[q.field]).filter(Boolean)}
              error={errors[q.field] ?? ''}
              onToggle={option => toggleOption(q, option)}
            />
          ) : (
            <BirdIdTextQuestion
              key={q.field}
              question={q}
              id={fieldId(q.field)}
              value={values[q.field] as string}
              error={errors[q.field] ?? ''}
              onChange={value => setValue(q.field, value)}
            />
          ),
        )}
      </div>

      <ConsentCheckbox
        checked={consent}
        onChange={v => { setConsent(v); setConsentError('') }}
        error={consentError}
      />

      {serverError && <p role="alert" className={`text-body-m ${styles.serverError}`}>{serverError}</p>}

      <Button type="submit" size="lg" fullWidth loading={submitting} className={styles.submitBtn}>
        Отправить
      </Button>
    </form>
  )
}
