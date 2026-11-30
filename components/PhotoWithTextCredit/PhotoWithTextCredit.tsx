import { ImageWithFallback } from '@/components/ui/image-with-fallback/ImageWithFallback'
import { InfoIcon } from '@/components/icons/InfoIcon'
import { IMAGE_PLACEHOLDER } from '@/utils/placeholders'
import styles from './PhotoWithTextCredit.module.css'

type Props = {
  src: string
  alt: string
  credit: string
  sizes?: string
  priority?: boolean
  fallbackSrc?: string
}

export const PhotoWithTextCredit = ({ src, alt, credit, sizes, priority, fallbackSrc = IMAGE_PLACEHOLDER['4-3'] }: Props) => (
  <div className={styles.wrapper}>
    <ImageWithFallback src={src} fallbackSrc={fallbackSrc} alt={alt} fill className={styles.image} sizes={sizes} priority={priority} />
    <details className={styles.credit}>
      <summary className={styles.icon} aria-label="Автор фото">
        <InfoIcon />
      </summary>
      <p className={styles.caption}>{credit}</p>
    </details>
  </div>
)
