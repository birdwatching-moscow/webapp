'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { ContactModal, type ContactFormType } from '@/components/ContactModal/ContactModal'

type PrivateRequestButtonProps = {
  className?: string
  /** Which private form to open; required so a new page cannot fall back to the walk form unnoticed */
  formType: Extract<ContactFormType, 'PRIVATE_WALK' | 'PRIVATE_CONSULTATION' | 'PRIVATE_LECTURE'>
}

/** «Оставить заявку» — opens the contact form for one kind of private request. */
export const PrivateRequestButton = ({ className, formType }: PrivateRequestButtonProps) => {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button size="lg" fullWidth className={className} onClick={() => setOpen(true)}>
        Оставить заявку
      </Button>
      <ContactModal open={open} onClose={() => setOpen(false)} defaultType={formType} />
    </>
  )
}
