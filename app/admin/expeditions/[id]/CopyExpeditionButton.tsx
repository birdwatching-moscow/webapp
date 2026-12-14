'use client'

import { useTransition } from 'react'
import { Button } from '@/components/ui/buttons/Button'
import { copyExpedition } from '@/app/admin/expeditions/_actions'

interface Props {
  expeditionId: string
  disabled?: boolean
  onError: (msg: string) => void
  onSuccess: () => void
}

export function CopyExpeditionButton({ expeditionId, disabled, onError, onSuccess }: Props) {
  const [pending, start] = useTransition()

  function handleCopy() {
    start(async () => {
      try {
        const result = await copyExpedition(expeditionId)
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
