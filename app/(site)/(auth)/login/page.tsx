'use client'

import { Suspense, useState, useEffect } from 'react'
import Link from 'next/link'
import { signIn } from 'next-auth/react'
import { ROUTES, API_ROUTES } from '@/utils/routes'
import { useRouter, useSearchParams } from 'next/navigation'
import { safeRedirect } from '@/utils/safeRedirect'
import {
  RETURN_URL_PARAM,
  CALLBACK_URL_PARAM,
  REGISTERED_PARAM,
  HTTP_METHOD,
  JSON_HEADERS,
  LOGIN_CODE_PROVIDER_ID,
  ADMIN_2FA_PROVIDER_ID,
  HTTP_STATUS_TOO_MANY_REQUESTS,
  LOGIN_CODE_TTL_MS,
} from '@/lib/constants'
import { AUTH_ERROR_ACCOUNT_BLOCKED, AUTH_ERROR_PASSWORD_RESET_REQUIRED } from '@/lib/auth/errors'
import { useAuthForm } from '@/hooks/useAuthForm'
import { useClientErrorReporter } from '@/hooks/useClientErrorReporter'
import { useOtpInput } from '@/hooks/useOtpInput'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { Button } from '@/components/ui/buttons/Button'
import { Input } from '@/components/ui/input/Input'
import { FormError } from '@/components/ui/form-error/FormError'
import { OtpStep } from '@/components/auth/OtpStep'
import { HiddenUsernameField } from '@/components/auth/HiddenUsernameField'
import { NewPasswordFields } from '@/components/auth/NewPasswordFields'
import { useNewPasswordFields } from '@/hooks/useNewPasswordFields'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { otpVerifyErrorMessage } from '@/lib/auth/mapOtpVerifyError'
import {
  resendErrorMessage,
  retryAfterSeconds,
  signInRateLimitMessage,
  tooManyAttemptsMessage,
} from '@/lib/auth/rateLimitMessage'
import { validateEmail, validateName } from '@/utils/validateAuthFields'
import styles from '../auth-page.module.css'

const LA = AUTH_LABELS.adminPassword
const ASP = AUTH_LABELS.adminSetPassword
const C = AUTH_LABELS.common

type LoginStep = 'email' | 'name' | 'code' | 'password' | 'set-password'

function LoginCodeForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const callbackUrl = safeRedirect(
    searchParams.get(RETURN_URL_PARAM) ?? searchParams.get(CALLBACK_URL_PARAM),
    ROUTES.profile,
  )
  const { error, setError, loading, run } = useAuthForm({ page: 'login' })
  useClientErrorReporter('login', true)
  const [step, setStep] = useState<LoginStep>('email')
  const [email, setEmail] = useState('')
  const [emailInput, setEmailInput] = useState('')
  const [emailError, setEmailError] = useState('')
  const [csrfToken, setCsrfToken] = useState('')
  const [challengeToken, setChallengeToken] = useState('')
  const [isNewUser, setIsNewUser] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const [nameError, setNameError] = useState('')
  const [name, setName] = useState('')
  const newPassword = useNewPasswordFields()
  const [passwordInput, setPasswordInput] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [canResend, setCanResend] = useState(false)
  const [codeSentAt, setCodeSentAt] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const otp = useOtpInput(submitCode)

  const isRegistered = searchParams.get(REGISTERED_PARAM) === '1'

  useEffect(() => {
    if (step === 'code') otp.digitRefs.current[0]?.focus()
  }, [step, otp.digitRefs])

  useEffect(() => {
    if (step === 'password') document.getElementById('password')?.focus()
  }, [step])

  useEffect(() => {
    if (step === 'set-password') document.getElementById('newPassword')?.focus()
  }, [step])

  useEffect(() => {
    if (!codeSentAt) return
    const remaining = Math.max(0, LOGIN_CODE_TTL_MS - (Date.now() - codeSentAt))
    const timer = setTimeout(() => setCanResend(true), remaining)
    return () => clearTimeout(timer)
  }, [codeSentAt])

  /** A fresh code was sent: hide «resend» until it expires (the effect above re-enables it). */
  function markCodeSent() {
    setCanResend(false)
    setCodeSentAt(Date.now())
  }

  async function handleEmailSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const validationError = validateEmail(emailInput)
    if (validationError) {
      setEmailError(validationError)
      return
    }
    setEmailError('')

    await run(async () => {
      const checkRes = await fetch(API_ROUTES.auth.checkEmail, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: emailInput.trim() }),
      })
      if (!checkRes.ok) {
        if (checkRes.status === HTTP_STATUS_TOO_MANY_REQUESTS) {
          setEmailError(tooManyAttemptsMessage(retryAfterSeconds(checkRes)))
        } else {
          setError(AUTH_ERRORS.generic)
        }
        return
      }
      const checkData = await checkRes.json() as { registered: boolean }

      if (!checkData.registered) {
        setIsNewUser(true)
        setEmail(emailInput.trim())
        setStep('name')
        return
      }

      setIsNewUser(false)
      const res = await fetch(API_ROUTES.auth.requestLoginCode, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email: emailInput.trim() }),
      })
      let resData: { csrfToken?: string; error?: string; retryAfterSeconds?: number } = {}
      try { resData = await res.json() } catch { /* no body */ }
      if (!res.ok) {
        if (res.status === HTTP_STATUS_TOO_MANY_REQUESTS) {
          setEmailError(tooManyAttemptsMessage(retryAfterSeconds(res, resData)))
        } else {
          setError(AUTH_ERRORS.generic)
        }
        return
      }
      setCsrfToken(resData.csrfToken ?? '')
      setEmail(emailInput.trim())
      markCodeSent()
      otp.reset()
      setStep('code')
    })
  }

  async function handleNameSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const validationError = validateName(nameInput)
    if (validationError) {
      setNameError(validationError)
      return
    }
    setNameError('')

    await run(async () => {
      const res = await fetch(API_ROUTES.auth.register, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email, name: nameInput.trim() }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => null) as { error?: string; retryAfterSeconds?: number } | null
        if (res.status === HTTP_STATUS_TOO_MANY_REQUESTS) {
          setEmailError(tooManyAttemptsMessage(retryAfterSeconds(res, data)))
          setStep('email')
        } else {
          setError(AUTH_ERRORS.generic)
        }
        return
      }
      const data = await res.json() as { csrfToken?: string }
      setCsrfToken(data.csrfToken ?? '')
      setName(nameInput.trim())
      markCodeSent()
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

  /** Sign-in rate limited: the code isn't wrong, so no resend — just say when to retry. */
  function deferCode(message: string) {
    setError(message)
    otp.reset({ focus: true })
  }

  async function submitCode(code: string) {
    setNotice(null)
    await run(async () => {
      if (isNewUser) {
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
          deferCode(rateLimitMessage)
        } else if (result?.error) {
          rejectCode(AUTH_ERRORS.invalidCode)
        } else {
          router.push(callbackUrl)
          router.refresh()
        }
        return
      }

      const verifyRes = await fetch(API_ROUTES.auth.verifyLoginCode, {
        method: HTTP_METHOD.POST,
        headers: { ...JSON_HEADERS, 'x-csrf-token': csrfToken },
        body: JSON.stringify({ email, code }),
      })
      const verifyData = await verifyRes.json()

      if (!verifyRes.ok) {
        rejectCode(otpVerifyErrorMessage(verifyRes, verifyData))
        return
      }

      if (verifyData.next === 'password') {
        setChallengeToken(verifyData.challengeToken)
        setStep('password')
        return
      }

      if (verifyData.next === 'set-password') {
        setChallengeToken(verifyData.challengeToken)
        setStep('set-password')
        return
      }

      const result = await signIn(LOGIN_CODE_PROVIDER_ID, { email, code, redirect: false })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        deferCode(rateLimitMessage)
      } else if (result?.code === AUTH_ERROR_ACCOUNT_BLOCKED) {
        setError(AUTH_ERRORS.accountBlocked)
      } else if (result?.error) {
        rejectCode(AUTH_ERRORS.invalidCode)
      } else {
        router.push(callbackUrl)
        router.refresh()
      }
    })
  }

  async function resendCode() {
    setNotice(null)
    await run(async () => {
      const res = isNewUser
        ? await fetch(API_ROUTES.auth.register, {
            method: HTTP_METHOD.POST,
            headers: JSON_HEADERS,
            body: JSON.stringify({ email, name }),
          })
        : await fetch(API_ROUTES.auth.requestLoginCode, {
            method: HTTP_METHOD.POST,
            headers: JSON_HEADERS,
            body: JSON.stringify({ email }),
          })
      const data = await res.json().catch(() => ({})) as { csrfToken?: string; error?: string; retryAfterSeconds?: number }
      if (!res.ok) {
        setError(resendErrorMessage(res, data))
        return
      }
      setCsrfToken(data.csrfToken ?? '')
      markCodeSent()
      setNotice(AUTH_LABELS.loginCode.codeResent)
      otp.reset({ focus: true })
    })
  }

  function goBackToEmail() {
    setStep('email')
    otp.reset()
    setError(null)
    setCanResend(false)
    setNotice(null)
  }

  function goBackToName() {
    setStep('name')
    otp.reset()
    setError(null)
    setCanResend(false)
    setNotice(null)
  }

  async function handlePasswordSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = passwordInput
    if (!password) {
      setPasswordError(AUTH_ERRORS.passwordRequired)
      return
    }
    setPasswordError('')

    await run(async () => {
      const result = await signIn(ADMIN_2FA_PROVIDER_ID, {
        email,
        challengeToken,
        password,
        redirect: false,
      })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        setError(rateLimitMessage)
      } else if (result?.code === AUTH_ERROR_ACCOUNT_BLOCKED) {
        setError(AUTH_ERRORS.accountBlocked)
      } else if (result?.code === AUTH_ERROR_PASSWORD_RESET_REQUIRED) {
        setError(AUTH_ERRORS.passwordResetRequired)
      } else if (result?.error) {
        setError(AUTH_ERRORS.wrongCredentials)
      } else {
        router.push(callbackUrl)
        router.refresh()
      }
    })
  }

  async function handleSetPasswordSubmit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!newPassword.validate()) return
    const password = newPassword.password

    await run(async () => {
      const setRes = await fetch(API_ROUTES.auth.setInitialPassword, {
        method: HTTP_METHOD.POST,
        headers: JSON_HEADERS,
        body: JSON.stringify({ email, challengeToken, password }),
      })
      if (!setRes.ok) {
        setError(AUTH_ERRORS.network)
        return
      }
      const setData = await setRes.json()

      const result = await signIn(ADMIN_2FA_PROVIDER_ID, {
        email,
        challengeToken: setData.challengeToken,
        password,
        redirect: false,
      })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        setError(rateLimitMessage)
      } else if (result?.code === AUTH_ERROR_ACCOUNT_BLOCKED) {
        setError(AUTH_ERRORS.accountBlocked)
      } else if (result?.code === AUTH_ERROR_PASSWORD_RESET_REQUIRED) {
        setError(AUTH_ERRORS.passwordResetRequired)
      } else if (result?.error) {
        setError(AUTH_ERRORS.wrongCredentials)
      } else {
        router.push(callbackUrl)
        router.refresh()
      }
    })
  }

  return (
    <main className={styles.wrap}>

      {step === 'email' && (
        <>
          <div className={styles.header}>
            <h1 className={styles.title}>Войти</h1>
            <p className={styles.subtitle}>
              {isRegistered
                ? 'Регистрация прошла успешно. Войдите в аккаунт.'
                : 'Введите почту, чтобы войти или создать аккаунт.'}
            </p>
          </div>

          <FormError message={error} />

          <form onSubmit={handleEmailSubmit} className={styles.form} noValidate>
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
                {AUTH_LABELS.loginCode.requestCode}
              </Button>
              <Button as="a" href={ROUTES.register} variant="secondary" size="lg" fullWidth>
                Зарегистрироваться
              </Button>
            </div>
          </form>
        </>
      )}

      {step === 'name' && (
        <>
          <div className={styles.header}>
            <h1 className={styles.title}>Регистрация</h1>
            <p className={styles.subtitle}>Введите имя, чтобы создать аккаунт</p>
          </div>

          <FormError message={error} />

          <form onSubmit={handleNameSubmit} className={styles.form} noValidate>
            <Input
              id="name"
              name="name"
              type="text"
              placeholder="Имя"
              aria-label="Имя"
              value={nameInput}
              onChange={e => { setNameInput(e.target.value); setNameError('') }}
              autoComplete="name"
              required
              error={nameError}
              className={styles.fieldInput}
            />
            <div className={styles.actions}>
              <Button type="submit" size="lg" fullWidth loading={loading} disabled={loading}>
                Получить код
              </Button>
              <Button type="button" variant="secondary" size="lg" fullWidth onClick={goBackToEmail} disabled={loading}>
                Назад
              </Button>
            </div>
          </form>
        </>
      )}

      {step === 'code' && (
        <OtpStep
          title="Введите код"
          subtitle={isNewUser
            ? `Код подтверждения отправлен на ${email}`
            : `Если вы зарегистрированы, на ${email} придёт код`}
          otp={otp}
          error={error}
          loading={loading}
          onBack={isNewUser ? goBackToName : goBackToEmail}
          onResend={canResend ? resendCode : undefined}
          notice={notice}
        />
      )}

      {step === 'password' && (
        <>
          <div className={styles.header}>
            <h1 className={styles.title}>{LA.title}</h1>
          </div>

          <FormError message={error} />

          <form onSubmit={handlePasswordSubmit} className={styles.form} noValidate>
            <HiddenUsernameField email={email} />
            <Input
              id="password"
              name="password"
              type="password"
              label={C.passwordField}
              value={passwordInput}
              onChange={e => { setPasswordInput(e.target.value); setPasswordError('') }}
              autoComplete="current-password"
              required
              error={passwordError}
              className={styles.fieldInput}
            />
            <div className={styles.actions}>
              <Button type="submit" size="lg" fullWidth loading={loading} disabled={loading}>
                {loading ? LA.submitting : LA.submit}
              </Button>
            </div>
          </form>
          <Link href={ROUTES.resetPassword}>Забыли пароль?</Link>
        </>
      )}

      {step === 'set-password' && (
        <>
          <div className={styles.header}>
            <h1 className={styles.title}>{ASP.title}</h1>
          </div>

          <FormError message={error} />

          <form onSubmit={handleSetPasswordSubmit} className={styles.form} noValidate>
            <HiddenUsernameField email={email} />
            <NewPasswordFields fields={newPassword} disabled={loading} inputClassName={styles.fieldInput} />
            <div className={styles.actions}>
              <Button type="submit" size="lg" fullWidth loading={loading} disabled={loading}>
                {loading ? ASP.submitting : ASP.submit}
              </Button>
            </div>
          </form>
        </>
      )}

    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginCodeForm />
    </Suspense>
  )
}
