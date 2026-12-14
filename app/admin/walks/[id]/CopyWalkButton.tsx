'use client'

import { useTransition } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { copyWalk } from '@/app/admin/walks/_actions'

interface Props {
  walkId: string
  disabled?: boolean
  onError: (msg: string) => void
  onSuccess: () => void
}

export function CopyWalkButton({ walkId, disabled, onError, onSuccess }: Props) {
  const [pending, start] = useTransition()

  function handleCopy() {
    start(async () => {
      try {
        const result = await copyWalk(walkId)
        if (!result.ok) { onError(result.error); return }
        onSuccess()
      } catch {
        onError('Ошибка при копировании')
      }
    })
  }

  return (
    <Button size="sm" variant="outline" onClick={handleCopy} disabled={disabled || pending}>
      {pending ? 'Копирование…' : 'Копировать'}
    </Button>
  )
}
