'use client'

import { useSession } from 'next-auth/react'
import { Modal } from '@/components/ui/modal/Modal'
import { Button } from '@/components/ui/buttons/Button'
import { birdIdFormTitle } from '@/lib/birdid-application'
import { BirdIdApplicationForm } from './BirdIdApplicationForm'
import styles from './BirdIdApplicationModal.module.css'

type Props = {
  open: boolean
  onClose: () => void
  /** BirdId.title from /admin/birdid */
  courseTitle: string
  registrationOpen: boolean
}

/** The BirdID application in a modal: «Запись на {title}», or the waitlist while registration is closed. */
export const BirdIdApplicationModal = ({ open, onClose, courseTitle, registrationOpen }: Props) => {
  const { data: session } = useSession()

  const footer = (
    <Button onClick={onClose} variant="outline" size="lg" fullWidth className={styles.closeBtn}>
      Закрыть
    </Button>
  )

  return (
    <Modal open={open} onClose={onClose} title="Оставить заявку" footer={footer}>
      {/* key resets the answers when the modal reopens */}
      <BirdIdApplicationForm
        key={open ? 'open' : 'closed'}
        title={birdIdFormTitle(registrationOpen, courseTitle)}
        registrationOpen={registrationOpen}
        initialName={session?.user?.name ?? ''}
        initialEmail={session?.user?.email ?? ''}
      />
    </Modal>
  )
}
