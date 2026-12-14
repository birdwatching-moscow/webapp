import { useId } from 'react'
import { ImageUpload } from '@/components/admin/ImageUpload'
import styles from '../[id]/walk-edit.module.css'

type Folder = 'walks' | 'expeditions' | 'team'

interface Props {
  coverUrl: string
  onCoverUrl: (v: string) => void
  coverCredit: string
  onCoverCredit: (v: string) => void
  disabled?: boolean
  requireAll?: boolean
  /** Marks «Подпись к фото» required. Walks need it to publish; expeditions don't. */
  requireCredit?: boolean
  folder?: Folder
  showCredit?: boolean
}

export function WalkSectionCover({
  coverUrl, onCoverUrl, coverCredit, onCoverCredit,
  disabled, requireAll, requireCredit = false,
  folder = 'walks',
  showCredit = true,
}: Props) {
  const creditId = useId()

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Обложка</h2>
      <ImageUpload
        folder={folder}
        value={coverUrl}
        onChange={onCoverUrl}
        disabled={disabled}
        required={requireAll}
      />
      {showCredit && (
        <div className={styles.field}>
          <label htmlFor={creditId} className={`${styles.label} ${requireCredit ? styles.required : ''}`}>
            Подпись к фото
          </label>
          <input
            id={creditId}
            className={styles.input}
            value={coverCredit}
            onChange={e => onCoverCredit(e.target.value)}
            disabled={disabled}
            placeholder="Например: Фото: Иван Иванов · Личный архив"
            maxLength={500}
            aria-required={requireCredit || undefined}
          />
        </div>
      )}
    </section>
  )
}
