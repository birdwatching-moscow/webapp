'use client'

import { useState, useEffect } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import {
  HTTP_METHOD,
  JSON_HEADERS,
  LOGIN_CODE_PROVIDER_ID,
  HTTP_STATUS_TOO_MANY_REQUESTS,
} from '@/lib/constants'
import { useAuthForm } from '@/hooks/useAuthForm'
import { useOtpInput } from '@/hooks/useOtpInput'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { ROUTES, API_ROUTES } from '@/utils/routes'
import { Button } from '@/components/ui/buttons/Button'
import { Input } from '@/components/ui/input/Input'
import { OtpStep } from '@/components/auth/OtpStep'
import { FormError } from '@/components/ui/form-error/FormError'
import { otpVerifyErrorMessage } from '@/lib/auth/mapOtpVerifyError'
import {
  resendErrorMessage,
  retryAfterSeconds,
  signInRateLimitMessage,
  tooManyAttemptsMessage,
} from '@/lib/auth/rateLimitMessage'
import { validateEmail, validateName } from '@/utils/validateAuthFields'
import styles from '../auth-page.module.css'

const L = AUTH_LABELS.register
const C = AUTH_LABELS.common

type RegisterStep = 'form' | 'code'

export default function RegisterPage() {
  const router = useRouter()
  const { error, setError, loading, run } = useAuthForm()
  const [nameError, setNameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [step, setStep] = useState<RegisterStep>('form')
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [csrfToken, setCsrfToken] = useState('')
  const [canResend, setCanResend] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const otp = useOtpInput(submitCode)

  useEffect(() => {
    if (step === 'code') otp.digitRefs.current[0]?.focus()
  }, [step, otp.digitRefs])

  async function handleFormSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const nextNameError = validateName(nameInput)
    const nextEmailError = validateEmail(emailInput)
    setNameError(nextNameError ?? '')
    setEmailError(nextEmailError ?? '')
    if (nextNameError || nextEmailError) return

    const trimmedName = nameInput.trim()
    const trimmedEmail = emailInput.trim()

    await run(async () => {
      const res = await fetch(API_ROUTES.auth.register, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: trimmedEmail, name: trimmedName }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => null) as
          { error?: string; retryAfterSeconds?: number; issues?: Partial<Record<'name' | 'email', string[]>> } | null
        if (res.status === HTTP_STATUS_TOO_MANY_REQUESTS) {
          setEmailError(tooManyAttemptsMessage(retryAfterSeconds(res, data)))
        } else if (data?.error === 'registration_blocked') {
          setError(AUTH_ERRORS.registrationBlocked)
        } else if (data?.issues) {
          setNameError(data.issues.name?.join(', ') ?? '')
          setEmailError(data.issues.email?.join(', ') ?? '')
        } else {
          setError(AUTH_ERRORS.generic)
        }
        return
      }

      const data = await res.json()
      setCsrfToken(data.csrfToken ?? '')
      setEmail(trimmedEmail)
      setName(trimmedName)
      otp.reset()
      setStep('code')
    })
  }

  /** Wrong/expired code: show the error, clear the boxes and offer a resend. */
  function rejectCode(message: string) {
    setError(message)
    setCanResend(true)
    otp.reset({ focus: true })
  }

  async function submitCode(code: string) {
    setNotice(null)
    await run(async () => {
      const verifyRes = await fetch(API_ROUTES.auth.verifyRegistrationCode, {
        method: HTTP_METHOD.POST,
        headers: { ...JSON_HEADERS, 'x-csrf-token': csrfToken },
        body: JSON.stringify({ email, code, name }),
      })

      const verifyData = await verifyRes.json().catch(() => ({})) as { error?: string }

      if (!verifyRes.ok) {
        rejectCode(otpVerifyErrorMessage(verifyRes, verifyData))
        return
      }

      const result = await signIn(LOGIN_CODE_PROVIDER_ID, { email, code, redirect: false })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        // Not a wrong code — no resend, just when to retry.
        setError(rateLimitMessage)
        otp.reset({ focus: true })
      } else if (result?.error) {
        rejectCode(AUTH_ERRORS.invalidCode)
      } else {
        router.push(ROUTES.profile)
        router.refresh()
      }
    })
  }

  async function resendCode() {
    setNotice(null)
    await run(async () => {
      const res = await fetch(API_ROUTES.auth.register, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email, name }),
      })
      const data = await res.json().catch(() => ({})) as { csrfToken?: string; error?: string; retryAfterSeconds?: number }
      if (!res.ok) {
        setError(resendErrorMessage(res, data))
        return
      }
      setCsrfToken(data.csrfToken ?? '')
      setCanResend(false)
      setNotice(AUTH_LABELS.loginCode.codeResent)
      otp.reset({ focus: true })
    })
  }

  function goBackToForm() {
    setStep('form')
    otp.reset()
    setError(null)
    setCanResend(false)
    setNotice(null)
  }

  return (
    <main className={styles.wrap}>

      {step === 'form' && (
        <>
          <div className={styles.header}>
            <h1 className={styles.title}>Регистрация</h1>
            <p className={styles.subtitle}>
              Создайте аккаунт, чтобы иметь доступ к купленным прогулкам
            </p>
          </div>

          <FormError message={error} />

          <form onSubmit={handleFormSubmit} className={styles.form} noValidate>
            <Input
              id="name"
              name="name"
              type="text"
              placeholder="Имя"
              aria-label={L.nameField}
              value={nameInput}
              onChange={e => { setNameInput(e.target.value); setNameError('') }}
              autoComplete="name"
              required
              error={nameError}
              className={styles.fieldInput}
            />
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="Ваш email"
              aria-label={C.emailField}
              value={emailInput}
              onChange={e => { setEmailInput(e.target.value); setEmailError('') }}
              autoComplete="email"
              required
              error={emailError}
              className={styles.fieldInput}
            />
            <div className={styles.actions}>
              <Button type="submit" size="lg" fullWidth loading={loading} disabled={loading}>
                Получить код
              </Button>
            </div>
          </form>
        </>
      )}

      {step === 'code' && (
        <OtpStep
          title={L.confirmTitle}
          subtitle={`Код подтверждения отправлен на ${email}`}
          otp={otp}
          error={error}
          loading={loading}
          onBack={goBackToForm}
          onResend={canResend ? resendCode : undefined}
          notice={notice}
        />
      )}

    </main>
  )
}
