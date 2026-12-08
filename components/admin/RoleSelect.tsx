'use client'
import { useState, useRef } from 'react'
import { Modal } from '@/components/ui/modal/Modal'
import { Button } from '@/components/ui/buttons/Button'
import styles from './confirm.module.css'

interface Props {
  action: (formData: FormData) => Promise<void>
  currentRole: string
  className?: string
}

export const RoleSelect = ({ action, currentRole, className }: Props) => {
  const formRef = useRef<HTMLFormElement>(null)
  const selectRef = useRef<HTMLSelectElement>(null)
  const [pendingRole, setPendingRole] = useState<string | null>(null)

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPendingRole(e.currentTarget.value)
  }

  const handleConfirm = () => {
    setPendingRole(null)
    formRef.current?.requestSubmit()
  }

  const handleCancel = () => {
    if (selectRef.current) selectRef.current.value = currentRole
    setPendingRole(null)
  }

  return (
    <>
      <form ref={formRef} action={action}>
        <select
          ref={selectRef}
          name="newRole"
          defaultValue={currentRole}
          className={className}
          onChange={handleChange}
        >
          <option value="USER">USER</option>
          <option value="ADMIN">ADMIN</option>
          <option value="SUPERADMIN">SUPERADMIN</option>
        </select>
      </form>

      <Modal
        open={pendingRole !== null}
        onClose={handleCancel}
        title="Изменить роль?"
        footer={
          <div className={styles.footer}>
            <Button fullWidth variant="secondary" onClick={handleCancel}>Назад</Button>
            <Button fullWidth variant="default" onClick={handleConfirm}>Изменить</Button>
          </div>
        }
      >
        <p className={styles.text}>Изменить роль на {pendingRole}?</p>
      </Modal>
    </>
  )
}
