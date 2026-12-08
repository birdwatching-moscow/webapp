'use client'
import { useState, useRef } from 'react'
import { Modal } from '@/components/ui/modal/Modal'
import { Button } from '@/components/ui/buttons/Button'
import styles from './confirm.module.css'

interface Props {
  action: () => Promise<void>
  label: string
  title: string
  message: string
  secondTitle?: string
  secondMessage?: string
  buttonClassName?: string
}

export const ConfirmActionButton = ({
  action,
  label,
  title,
  message,
  secondTitle,
  secondMessage,
  buttonClassName,
}: Props) => {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const formRef = useRef<HTMLFormElement>(null)

  const submit = () => {
    setStep(0)
    formRef.current?.requestSubmit()
  }

  const handleFirstConfirm = () => {
    if (secondMessage) setStep(2)
    else submit()
  }

  return (
    <>
      <form ref={formRef} action={action} />
      <button type="button" className={buttonClassName} onClick={() => setStep(1)}>
        {label}
      </button>

      <Modal
        open={step === 1}
        onClose={() => setStep(0)}
        title={title}
        footer={
          <div className={styles.footer}>
            <Button fullWidth variant="secondary" onClick={() => setStep(0)}>Назад</Button>
            <Button fullWidth variant={secondMessage ? 'default' : 'destructive'} onClick={handleFirstConfirm}>
              {label}
            </Button>
          </div>
        }
      >
        <p className={styles.text}>{message}</p>
      </Modal>

      {secondMessage && (
        <Modal
          open={step === 2}
          onClose={() => setStep(0)}
          title={secondTitle ?? title}
          footer={
            <div className={styles.footer}>
              <Button fullWidth variant="secondary" onClick={() => setStep(0)}>Нет, отмена</Button>
              <Button fullWidth variant="destructive" onClick={submit}>Да, {label.toLowerCase()}</Button>
            </div>
          }
        >
          <p className={styles.dangerText}>{secondMessage}</p>
        </Modal>
      )}
    </>
  )
}
