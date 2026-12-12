'use client' // Error boundaries must be Client Components

import { Button } from '@/components/ui/buttons/Button'
import styles from './error.module.css'

interface Props {
  // Never rendered: server error details stay in the logs (onRequestError), not on screen.
  error: unknown
  /** Re-fetches and re-renders the segment — recovers from failed Server Component queries. */
  retry: () => void
  /** Clears the error state without re-fetching; not used here (does not recover server errors). */
  reset: () => void
}

export default function AdminError({ retry }: Props) {
  return (
    <div className={styles.box} role="alert">
      <h1 className={styles.title}>Не удалось загрузить страницу</h1>
      <p className={styles.text}>Попробуйте ещё раз. Если ошибка повторяется, обновите страницу позже.</p>
      <Button fullWidth className={styles.retry} onClick={() => retry()}>
        Попробовать снова
      </Button>
    </div>
  )
}
