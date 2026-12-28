'use client'

import { useState } from 'react'
import axios from 'axios'
import { Input } from '@/components/ui/input/Input'
import { Button } from '@/components/ui/buttons/Button'
import { ConsentCheckbox } from '@/components/ui/consent-checkbox/ConsentCheckbox'
import { submitContactRequest } from '@/lib/api/requests'
import { MAX_REQUEST_NAME, MAX_REQUEST_MESSAGE } from '@/lib/validation/requests'
import { MAX_EMAIL } from '@/lib/constants'
import { pluralRu } from '@/utils/pluralRu'
import { validateEmail, validateName } from '@/utils/validateAuthFields'
import { CONTACT_FORM_LABELS, REQUEST_TOPIC_LABELS } from '@/lib/contact-form-labels'
import type { RequestType } from '@/lib/enums'
import styles from './ContactForm.module.css'

/** BirdID applications have their own form (`components/birdid/BirdIdApplicationForm`). */
export type ContactRequestType = Exclude<RequestType, 'BIRDID'>
/** Each form is stored as the request type of the same name. */
export type ContactFormType = ContactRequestType

export type TypeConfig = {
  label: string
  subtitle: React.ReactNode
  successText: string
  formNote?: string
}

/** A private form's subtitle: a lead-in, then the details to put in the message. */
const detailsList = (items: readonly string[]): React.ReactNode => (
  <>
    <p>{CONTACT_FORM_LABELS.privateDetailsLead}</p>
    <ul>
      {items.map(item => <li key={item}>{item}</li>)}
    </ul>
  </>
)

export const TYPE_CONFIG: Record<ContactFormType, TypeConfig> = {
  EXPEDITION: {
    label: REQUEST_TOPIC_LABELS.EXPEDITION,
    subtitle: 'Оставьте контакты — координатор уточнит детали.',
    successText: 'Спасибо, что написали. Мы свяжемся с вами в течение 24 часов, чтобы уточнить детали участия.',
  },
  CERTIFICATE: {
    label: REQUEST_TOPIC_LABELS.CERTIFICATE,
    subtitle: 'Оставьте контакты — мы свяжемся в течение 24 часов.',
    successText: 'Спасибо! Мы свяжемся с вами в течение 24 часов.',
  },
  PRIVATE_WALK: {
    label: REQUEST_TOPIC_LABELS.PRIVATE_WALK,
    subtitle: detailsList([
      'желаемый диапазон дат для прогулки,',
      'желаемое время начала,',
      'локацию,',
      'количество участников,',
      'какой вид прогулки нужен: наблюдение за птицами или натуралистика.',
    ]),
    successText: 'Спасибо, что написали. Мы ответим в течение 24 часов: проверим, есть ли свободный гид на ваши даты и место, а если нет — предложим другие варианты.',
    formNote: 'Желательно дать нам вводные данные для вашей прогулки за неделю до нужной даты, а в апреле–июне — за 2–3 недели, так как график у гидов плотный.',
  },
  PRIVATE_LECTURE: {
    label: REQUEST_TOPIC_LABELS.PRIVATE_LECTURE,
    subtitle: detailsList([
      'желаемую дату или диапазон дат,',
      'место проведения или онлайн-формат,',
      'аудиторию и примерное количество слушателей,',
      'тему лекции или задачу, которую она должна решить.',
    ]),
    successText: 'Спасибо, что написали. Мы ответим в течение 24 часов, чтобы обсудить тему, формат и дату лекции.',
  },
  PRIVATE_CONSULTATION: {
    label: REQUEST_TOPIC_LABELS.PRIVATE_CONSULTATION,
    subtitle: detailsList([
      'тему или задачу, с которой нужна помощь,',
      'сроки, к которым нужен результат,',
      'удобный формат: онлайн или встреча.',
    ]),
    successText: 'Спасибо, что написали. Мы ответим в течение 24 часов, чтобы обсудить задачу и формат консультации.',
  },
}

const MINUTE_FORMS: [string, string, string] = ['минуту', 'минуты', 'минут']
const SECONDS_PER_MINUTE = 60
const DEFAULT_RETRY_MINUTES = 10
const SYMBOL_FORMS: [string, string, string] = ['символ', 'символа', 'символов']

// No maxLength on name/email/message: the browser would silently cut pasted text.
// Over-limit text stays in the field and this error explains what to fix.
const tooLongError = (value: string, max: number): string =>
  value.length > max ? CONTACT_FORM_LABELS.tooLong(pluralRu(max, SYMBOL_FORMS)) : ''

type Props = {
  type: ContactFormType
  initialName?: string
  initialEmail?: string
  expeditionId?: string
  /** Rendered above the fields when the form is open — use for label/subtitle */
  header?: React.ReactNode
  messagePlaceholder?: string
  successText?: string
  hideFallbackEmail?: boolean
  isWaitlist?: boolean
}

export const ContactForm = ({ type, initialName = '', initialEmail = '', expeditionId, header, messagePlaceholder = 'Комментарий', successText, hideFallbackEmail, isWaitlist }: Props) => {
  const config = TYPE_CONFIG[type]

  const [name, setName]       = useState(initialName)
  const [email, setEmail]     = useState(initialEmail)
  const [message, setMessage] = useState('')
  const [hp, setHp]           = useState('')
  const [consent, setConsent] = useState(false)
  const [submitting, setSubmitting]     = useState(false)
  const [submitted, setSubmitted]       = useState(false)
  const [rateLimited, setRateLimited]   = useState(false)
  const [retryMinutes, setRetryMinutes] = useState(DEFAULT_RETRY_MINUTES)
  const [serverError, setServerError]   = useState<string | null>(null)
  const [fieldErrors, setFieldErrors]   = useState({ name: '', email: '', message: '', consent: '' })

  const validate = () => {
    const errors = {
      name:    validateName(name) ?? tooLongError(name, MAX_REQUEST_NAME),
      email:   validateEmail(email) ?? tooLongError(email, MAX_EMAIL),
      message: message.trim() ? tooLongError(message, MAX_REQUEST_MESSAGE) : CONTACT_FORM_LABELS.messageRequired,
      consent: consent ? '' : CONTACT_FORM_LABELS.consentRequired,
    }
    setFieldErrors(errors)
    return !errors.name && !errors.email && !errors.message && !errors.consent
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    if (!validate()) return
    setSubmitting(true)
    setServerError(null)
    try {
      await submitContactRequest({ type, expeditionId, name, email, message, isWaitlist, _hp: hp })
      setSubmitted(true)
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 429) {
        const retryAfterSec = Number(err.response.headers['retry-after'])
        setRetryMinutes(retryAfterSec > 0 ? Math.ceil(retryAfterSec / SECONDS_PER_MINUTE) : DEFAULT_RETRY_MINUTES)
        setRateLimited(true)
      } else {
        setServerError(CONTACT_FORM_LABELS.serverError)
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (rateLimited) {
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
        <p className={`text-body ${styles.stateText}`}>{successText ?? config.successText}</p>
        {!hideFallbackEmail && (
          <p className={`text-body ${styles.stateText}`}>
            Если мы не связались — напишите нам на{' '}
            <a href={`mailto:${CONTACT_FORM_LABELS.fallbackEmail}`} className={styles.fallbackLink}>
              {CONTACT_FORM_LABELS.fallbackEmail}
            </a>
          </p>
        )}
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

      {header}

      <div className={styles.fields}>
        <Input
          id="contact-name"
          name="name"
          value={name}
          onChange={e => {
            const value = e.target.value
            setName(value)
            setFieldErrors(prev => ({ ...prev, name: tooLongError(value, MAX_REQUEST_NAME) }))
          }}
          placeholder="Имя"
          autoComplete="name"
          error={fieldErrors.name}
        />
        <Input
          id="contact-email"
          name="email"
          type="email"
          value={email}
          onChange={e => {
            const value = e.target.value
            setEmail(value)
            setFieldErrors(prev => ({ ...prev, email: tooLongError(value, MAX_EMAIL) }))
          }}
          placeholder="Email"
          autoComplete="email"
          error={fieldErrors.email}
        />
        <div className={styles.textareaWrap}>
          <textarea
            id="contact-message"
            name="message"
            value={message}
            onChange={e => {
              const value = e.target.value
              setMessage(value)
              setFieldErrors(prev => ({ ...prev, message: tooLongError(value, MAX_REQUEST_MESSAGE) }))
            }}
            placeholder={messagePlaceholder}
            rows={4}
            aria-invalid={fieldErrors.message ? 'true' : undefined}
            aria-describedby={fieldErrors.message ? 'contact-message-error' : undefined}
            className={[styles.textarea, fieldErrors.message ? styles.textareaInvalid : ''].filter(Boolean).join(' ')}
          />
          {fieldErrors.message && (
            <p id="contact-message-error" role="alert" className={styles.textareaError}>
              {fieldErrors.message}
            </p>
          )}
        </div>
      </div>

      <ConsentCheckbox
        checked={consent}
        onChange={v => { setConsent(v); setFieldErrors(prev => ({ ...prev, consent: '' })) }}
        error={fieldErrors.consent}
      />

      {serverError && (
        <p role="alert" className={`text-body-m ${styles.error}`}>{serverError}</p>
      )}

      <Button type="submit" size="lg" fullWidth loading={submitting} className={styles.submitBtn}>
        Отправить
      </Button>
    </form>
  )
}
