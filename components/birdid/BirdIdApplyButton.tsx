'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Button } from '@/components/ui/buttons/Button'

// The 17-question form is downloaded on first open, not with the page.
const BirdIdApplicationModal = dynamic(
  () => import('./BirdIdApplicationModal').then(m => m.BirdIdApplicationModal),
  { ssr: false },
)

type Props = {
  courseTitle: string
  registrationOpen: boolean
  className?: string
}

/** «Заполнить форму» on /birdid: opens the on-site BirdID application. */
export const BirdIdApplyButton = ({ courseTitle, registrationOpen, className }: Props) => {
  const [open, setOpen] = useState(false)
  const [everOpened, setEverOpened] = useState(false)

  const handleOpen = () => {
    setEverOpened(true)
    setOpen(true)
  }

  return (
    <>
      <Button size="lg" fullWidth className={className} onClick={handleOpen}>
        Заполнить форму
      </Button>
      {everOpened && (
        <BirdIdApplicationModal
          open={open}
          onClose={() => setOpen(false)}
          courseTitle={courseTitle}
          registrationOpen={registrationOpen}
        />
      )}
    </>
  )
}
