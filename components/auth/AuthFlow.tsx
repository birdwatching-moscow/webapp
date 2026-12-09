'use client'

import { useEffect, useRef, useState } from 'react'
import { signIn } from 'next-auth/react'
import { isAxiosError } from 'axios'
import { Input } from '@/components/ui/input/Input'
import { OtpInput } from '@/components/ui/otp/OtpInput'
import { Button } from '@/components/ui/buttons/Button'
import { FormError } from '@/components/ui/form-error/FormError'
import { AUTH_LABELS } from '@/lib/auth-labels'
import { AUTH_ERRORS } from '@/lib/auth-errors'
import { signInRateLimitMessage } from '@/lib/auth/rateLimitMessage'
import { requestLoginCode, register, verifyLoginCode, verifyRegistrationCode } from '@/lib/api/auth'
import { validateName, validateEmail } from '@/utils/validateAuthFields'
import { useOtpInput } from '@/hooks/useOtpInput'
import { ADMIN_2FA_PROVIDER_ID } from '@/lib/constants'
import { AUTH_ERROR_ACCOUNT_BLOCKED, AUTH_ERROR_PASSWORD_RESET_REQUIRED } from '@/lib/auth/errors'
import styles from './AuthFlow.module.css'

export type AuthFlowStep = 'sign-in' | 'sign-up' | 'otp'
export type AuthFlowContext = 'purchase' | 'screen'

export type AuthFlowProps = {
  flow: AuthFlowStep
  context: AuthFlowContext
  email?: string
  onFlowChange: (step: AuthFlowStep, email: string) => void
  onSuccess: () => void
  className?: string
}

type OtpError = 'idle' | 'wrong' | 'limit'

const MAX_OTP_ATTEMPTS = 5

export const AuthFlow = ({ flow, context, email, onFlowChange, onSuccess, className }: AuthFlowProps) => {
  const [emailInput, setEmailInput] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [nameError, setNameError] = useState('')
  const [emailError, setEmailError] = useState('')
  const [otpError, setOtpError] = useState<OtpError>('idle')
  const [attempts, setAttempts] = useState(0)
  const [csrfToken, setCsrfToken] = useState('')
  const [challengeToken, setChallengeToken] = useState('')
  const [cameFrom, setCameFrom] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [showPasswordStep, setShowPasswordStep] = useState(false)
  const [passwordInput, setPasswordInput] = useState('')
  const [passwordError, setPasswordError] = useState('')

  // "Latest ref" pattern: useOtpInput is called unconditionally (hook rules),
  // the callback indirects through a ref so the handler can reference `otp`.
  const handleOtpCodeRef = useRef<((code: string) => void) | undefined>(undefined)
  const otp = useOtpInput((code) => handleOtpCodeRef.current?.(code))
  // Prevents double-submit: setLoading(true) is async (batched), so the button
  // could be clicked again before React re-renders with loading=true.
  const isSubmittingRef = useRef(false)

  const handleOtpCode = async (code: string) => {
    setFormError(null)
    setLoading(true)
    try {
      const verifyData = cameFrom === 'sign-up'
        ? await verifyRegistrationCode({ email: email!, code, name: nameInput }, csrfToken)
        : await verifyLoginCode({ email: email!, code }, csrfToken)
      if (verifyData.next === 'password') {
        setChallengeToken(verifyData.challengeToken!)
        setShowPasswordStep(true)
        return
      }
      const result = await signIn('login-code', { email, code, redirect: false })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        // Not a wrong code — doesn't count towards MAX_OTP_ATTEMPTS.
        setOtpError('idle')
        setFormError(rateLimitMessage)
        otp.reset({ focus: true })
      } else if (result?.error) {
        const next = attempts + 1
        setAttempts(next)
        setOtpError(next >= MAX_OTP_ATTEMPTS ? 'limit' : 'wrong')
        otp.reset({ focus: true })
      } else {
        onSuccess()
      }
    } catch (err) {
      if (isAxiosError(err) && err.response) {
        const errorCode = (err.response.data as { error?: string })?.error
        if (err.response.status === 429 || errorCode === 'too_many_attempts') {
          setAttempts(MAX_OTP_ATTEMPTS)
          setOtpError('limit')
        } else {
          const next = attempts + 1
          setAttempts(next)
          setOtpError(next >= MAX_OTP_ATTEMPTS ? 'limit' : 'wrong')
        }
        otp.reset({ focus: true })
      } else {
        setFormError(AUTH_ERRORS.generic)
      }
    } finally {
      setLoading(false)
    }
  }

  const handlePassword = async (e: React.SyntheticEvent) => {
    e.preventDefault()
    if (!passwordInput) {
      setPasswordError(AUTH_ERRORS.passwordRequired)
      return
    }
    setPasswordError('')
    setFormError(null)
    setLoading(true)
    try {
      const result = await signIn(ADMIN_2FA_PROVIDER_ID, {
        email,
        challengeToken,
        password: passwordInput,
        redirect: false,
      })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        setFormError(rateLimitMessage)
      } else if (result?.code === AUTH_ERROR_ACCOUNT_BLOCKED) {
        setFormError(AUTH_ERRORS.accountBlocked)
      } else if (result?.code === AUTH_ERROR_PASSWORD_RESET_REQUIRED) {
        setFormError(AUTH_ERRORS.passwordResetRequired)
      } else if (result?.error) {
        setPasswordError(AUTH_ERRORS.wrongCredentials)
      } else {
        onSuccess()
      }
    } catch {
      setFormError(AUTH_ERRORS.generic)
    } finally {
      setLoading(false)
    }
  }
  // Keep the OTP callback pointing at the latest handler (updated after render, not during it).
  useEffect(() => {
    handleOtpCodeRef.current = handleOtpCode
  })

  useEffect(() => {
    if (flow === 'otp' && context === 'purchase') {
      otp.digitRefs.current[0]?.focus()
    }
  }, [flow, context]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSignIn = async (e: React.SyntheticEvent) => {
    e.preventDefault()
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    setLoading(true)
    setFormError(null)
    setOtpError('idle')
    setAttempts(0)
    try {
      const { csrfToken: token, registered } = await requestLoginCode({ email: emailInput })
      if (registered === false) {
        // User not found — collect name before registering
        onFlowChange('sign-up', emailInput)
        return
      }
      setCsrfToken(token ?? '')
      setCameFrom('sign-in')
      onFlowChange('otp', emailInput)
    } catch {
      setFormError(AUTH_ERRORS.network)
    } finally {
      setLoading(false)
      isSubmittingRef.current = false
    }
  }

  const handleSignUp = async (e: React.SyntheticEvent) => {
    e.preventDefault()
    const nextNameError = validateName(nameInput)
    const nextEmailError = validateEmail(emailInput)
    setNameError(nextNameError ?? '')
    setEmailError(nextEmailError ?? '')
    if (nextNameError || nextEmailError) return
    if (isSubmittingRef.current) return
    isSubmittingRef.current = true
    setLoading(true)
    setFormError(null)
    setOtpError('idle')
    setAttempts(0)
    try {
      const { csrfToken: token } = await register({ name: nameInput, email: emailInput })
      setCsrfToken(token ?? '')
      setCameFrom('sign-up')
      onFlowChange('otp', emailInput)
    } catch {
      setFormError(AUTH_ERRORS.network)
    } finally {
      setLoading(false)
      isSubmittingRef.current = false
    }
  }

  const handleOtp = async (e: React.SyntheticEvent) => {
    e.preventDefault()
    setFormError(null)
    setLoading(true)
    try {
      const result = await signIn('login-code', { email, code: codeInput, redirect: false })
      const rateLimitMessage = signInRateLimitMessage(result)
      if (rateLimitMessage) {
        // Not a wrong code — doesn't count towards MAX_OTP_ATTEMPTS.
        setOtpError('idle')
        setFormError(rateLimitMessage)
      } else if (result?.error) {
        const next = attempts + 1
        setAttempts(next)
        setOtpError(next >= MAX_OTP_ATTEMPTS ? 'limit' : 'wrong')
      } else {
        onSuccess()
      }
    } catch {
      setFormError(AUTH_ERRORS.generic)
    } finally {
      setLoading(false)
    }
  }

  const handleResend = async () => {
    setOtpError('idle')
    setAttempts(0)
    otp.reset({ focus: true })
    const { csrfToken: token } = await requestLoginCode({ email: email! })
    setCsrfToken(token ?? '')
  }

  const handleBack = () => {
    otp.reset()
    setOtpError('idle')
    setAttempts(0)
    setFormError(null)
    setShowPasswordStep(false)
    setChallengeToken('')
    setPasswordInput('')
    setPasswordError('')
    onFlowChange(cameFrom, email ?? '')
  }

  if (flow === 'sign-in') {
    if (context === 'purchase') {
      return (
        <div className={[styles.purchaseSignIn, className].filter(Boolean).join(' ')}>
          <div className={styles.purchaseHeader}>
            <p className={styles.purchaseTitle}>Войти</p>
            <p className={styles.purchaseSubtitle}>Введите почту, чтобы получить код для входа</p>
          </div>
          <form onSubmit={handleSignIn} className={styles.purchaseForm}>
            <Input
              id="sign-in-email"
              placeholder="Ваш email"
              value={emailInput}
              onChange={e => setEmailInput(e.target.value)}
              type="email"
              disabled={loading}
              error={formError ?? undefined}
            />
            <Button type="submit" size="lg" fullWidth loading={loading} className={styles.purchaseSubmitBtn}>
              {AUTH_LABELS.loginCode.requestCode}
            </Button>
          </form>
          <Button
            variant="outline"
            size="sm"
            fullWidth
            type="button"
            onClick={() => onFlowChange('sign-up', emailInput)}
            className={styles.purchaseRegisterBtn}
          >
            Зарегистрироваться
          </Button>
        </div>
      )
    }

    return (
      <div className={[styles.card, className].filter(Boolean).join(' ')}>
        <form onSubmit={handleSignIn}>
          <Input
            id="sign-in-email"
            label={AUTH_LABELS.common.emailField}
            value={emailInput}
            onChange={e => setEmailInput(e.target.value)}
            type="email"
            disabled={loading}
            error={formError ?? undefined}
          />
          <Button type="submit" loading={loading}>
            {AUTH_LABELS.loginCode.requestCode}
          </Button>
        </form>
      </div>
    )
  }

  if (flow === 'sign-up') {
    if (context === 'purchase') {
      return (
        <div className={[styles.purchaseSignIn, className].filter(Boolean).join(' ')}>
          <div className={styles.purchaseHeader}>
            <p className={styles.purchaseTitle}>Регистрация</p>
            <p className={styles.purchaseSubtitle}>Создайте аккаунт, чтобы иметь доступ к купленным прогулкам</p>
          </div>
          <form onSubmit={handleSignUp} className={styles.purchaseForm} noValidate>
            <Input
              id="sign-up-name"
              placeholder="Имя"
              aria-label={AUTH_LABELS.register.nameField}
              value={nameInput}
              onChange={e => { setNameInput(e.target.value); setNameError('') }}
              autoComplete="name"
              disabled={loading}
              error={nameError || undefined}
            />
            <Input
              id="sign-up-email"
              placeholder="Ваш email"
              aria-label={AUTH_LABELS.common.emailField}
              value={emailInput}
              onChange={e => { setEmailInput(e.target.value); setEmailError('') }}
              type="email"
              autoComplete="email"
              disabled={loading}
              error={emailError || formError || undefined}
            />
            <Button type="submit" size="lg" fullWidth loading={loading} className={styles.purchaseSubmitBtn}>
              {AUTH_LABELS.loginCode.requestCode}
            </Button>
          </form>
          <Button
            variant="outline"
            size="sm"
            fullWidth
            type="button"
            onClick={() => onFlowChange('sign-in', emailInput)}
            className={styles.purchaseRegisterBtn}
          >
            Уже есть аккаунт? Войти
          </Button>
        </div>
      )
    }

    return (
      <div className={[styles.card, className].filter(Boolean).join(' ')}>
        <form onSubmit={handleSignUp}>
          <Input
            id="sign-up-name"
            label={AUTH_LABELS.register.nameField}
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            disabled={loading}
            error={nameError || undefined}
          />
          <Input
            id="sign-up-email"
            label={AUTH_LABELS.common.emailField}
            value={emailInput}
            onChange={e => setEmailInput(e.target.value)}
            type="email"
            disabled={loading}
            error={emailError || formError || undefined}
          />
          <Button type="submit" loading={loading}>
            {AUTH_LABELS.register.submit}
          </Button>
        </form>
      </div>
    )
  }

  const isLimitReached = otpError === 'limit'

  if (context === 'purchase') {
    if (showPasswordStep) {
      return (
        <div className={[styles.purchaseSignIn, className].filter(Boolean).join(' ')}>
          <div className={styles.purchaseHeader}>
            <p className={styles.purchaseTitle}>Введите пароль</p>
          </div>
          <form onSubmit={handlePassword} className={styles.purchaseForm}>
            <Input
              id="admin-password"
              type="password"
              placeholder="Пароль"
              value={passwordInput}
              onChange={e => { setPasswordInput(e.target.value); setPasswordError('') }}
              autoComplete="current-password"
              disabled={loading}
              error={passwordError || formError || undefined}
            />
            <Button type="submit" size="lg" fullWidth loading={loading} className={styles.purchaseSubmitBtn}>
              Войти
            </Button>
          </form>
          <Button
            variant="outline"
            size="lg"
            fullWidth
            type="button"
            onClick={handleBack}
            disabled={loading}
            className={styles.purchaseSubmitBtn}
          >
            Назад
          </Button>
        </div>
      )
    }

    const otpFormError = otpError === 'wrong'
      ? AUTH_ERRORS.invalidCode
      : otpError === 'limit'
        ? 'Превышено количество попыток. Запросите новый код.'
        : formError

    return (
      <div className={[styles.purchaseSignIn, className].filter(Boolean).join(' ')}>
        <div className={styles.purchaseHeader}>
          <p className={styles.purchaseTitle}>Введите код</p>
          <p className={styles.purchaseSubtitle}>Код отправлен на {email}</p>
        </div>
        <OtpInput
          digits={otp.digits}
          digitRefs={otp.digitRefs}
          hasError={otpError !== 'idle'}
          disabled={loading || isLimitReached}
          onChange={otp.handleChange}
          onKeyDown={otp.handleKeyDown}
          onPaste={otp.handlePaste}
        />
        <FormError message={otpFormError} />
        <Button
          variant="outline"
          size="lg"
          fullWidth
          type="button"
          onClick={handleBack}
          disabled={loading}
          className={styles.purchaseSubmitBtn}
        >
          Назад
        </Button>
      </div>
    )
  }

  return (
    <div className={[styles.card, className].filter(Boolean).join(' ')}>
      <p>{email}</p>
      <form onSubmit={handleOtp}>
        <Input
          id="otp-code"
          label={AUTH_LABELS.loginCode.codeField}
          value={codeInput}
          onChange={e => setCodeInput(e.target.value)}
          maxLength={6}
          inputMode="text"
          autoComplete="one-time-code"
          disabled={loading || isLimitReached}
          error={otpError === 'wrong' ? AUTH_ERRORS.invalidCode : formError ?? undefined}
        />
        {isLimitReached && (
          <p>Превышено количество попыток. Запросите новый код.</p>
        )}
        <Button type="submit" loading={loading} disabled={isLimitReached}>
          {AUTH_LABELS.loginCode.verify}
        </Button>
      </form>
      {!isLimitReached && (
        <button type="button" onClick={handleResend} disabled={loading}>
          {AUTH_LABELS.loginCode.resendCode}
        </button>
      )}
      <button type="button" onClick={handleBack}>
        {AUTH_LABELS.loginCode.changeEmail}
      </button>
    </div>
  )
}
