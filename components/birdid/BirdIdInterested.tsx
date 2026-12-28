import { PhotoWithTextCredit } from '@/components/PhotoWithTextCredit/PhotoWithTextCredit'
import { IMAGE_SIZES } from '@/utils/imageSizes'
import { BirdIdApplyButton } from './BirdIdApplyButton'
import styles from './BirdIdInterested.module.css'

const HEADING = 'Интересно?'
const PARAGRAPHS = [
  'Курс BirdID — это не просто бёрдвотчинг, это лучший нетворкинг на свете!',
  'Наши выпускники находят на курсе друзей и даже любимых, а также вливаются в команду единомышленников. Кто-то после курса отправляется волонтёрить в удалённые уголки планеты, а кто-то вливается в нашу команду. Некоторые участники проходили курс по два раза просто потому что хочется снова почувствовать эту атмосферу!',
]

type Props = {
  /** BirdId.title */
  title: string
  registrationOpen: boolean
}

export const BirdIdInterested = ({ title, registrationOpen }: Props) => {
  return (
    <section className={styles.section}>
      <div className={styles.content}>
        <h2 className={`text-display ${styles.heading}`}>{HEADING}</h2>

        <div className={styles.body}>
          {PARAGRAPHS.map((p, i) => (
            <p key={i} className={`text-body-l ${styles.paragraph}`}>{p}</p>
          ))}
        </div>

        <BirdIdApplyButton courseTitle={title} registrationOpen={registrationOpen} className={styles.cta} />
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
