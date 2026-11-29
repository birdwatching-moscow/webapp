import { Button } from '@/components/ui/buttons/Button'
import { PhotoWithTextCredit } from '@/components/PhotoWithTextCredit/PhotoWithTextCredit'
import { IMAGE_SIZES } from '@/utils/imageSizes'
import styles from './BirdIdInterested.module.css'

const HEADING = 'Интересно?'
const PARAGRAPHS = [
  'Курс BirdID — это не просто бёрдвотчинг, это лучший нетворкинг на свете!',
  'Наши выпускники находят на курсе друзей и даже любимых, а также вливаются в команду единомышленников. Кто-то после курса отправляется волонтёрить в удалённые уголки планеты, а кто-то вливается в нашу команду. Некоторые участники проходили курс по два раза просто потому что хочется снова почувствовать эту атмосферу!',
]

type Props = {
  formUrl: string | null
  registrationOpen: boolean
}

export const BirdIdInterested = ({ formUrl, registrationOpen }: Props) => {
  const showCta = registrationOpen && formUrl

  return (
    <section className={styles.section}>
      <div className={styles.content}>
        <h2 className={`text-display ${styles.heading}`}>{HEADING}</h2>

        <div className={styles.body}>
          {PARAGRAPHS.map((p, i) => (
            <p key={i} className={`text-body-l ${styles.paragraph}`}>{p}</p>
          ))}
        </div>

        {showCta && (
          <Button
            as="a"
            href={formUrl}
            target="_blank"
            rel="noopener noreferrer"
            size="lg"
            fullWidth
            className={styles.cta}
          >
            Заполнить форму
          </Button>
        )}
      </div>

      <div className={styles.photoCol}>
        <div className={styles.photo}>
          <PhotoWithTextCredit
            src="/images/birdid/birdid-interested.jpg"
            alt="Участники курса BirdID"
            credit="Данила Антипина, BirdID-2021"
            sizes={IMAGE_SIZES.cardHalf}
          />
        </div>
      </div>
    </section>
  )
}
