import { Button } from '@/components/ui/buttons/Button'
import { PhotoWithTextCredit } from '@/components/PhotoWithTextCredit/PhotoWithTextCredit'
import { formatExpeditionDate } from '@/utils/formatExpeditionDate'
import { coverAlt } from '@/utils/coverAlt'
import styles from './ExpeditionHero.module.css'

type Props = {
  title: string
  description: string
  startsAt: Date
  endsAt: Date | null
  durationDays: number | null
  totalSpots: number
  spotsLeft: number
  difficulty: number | null
  coverPhotoUrl: string
  coverPhotoCredit?: string | null
  /** «Что на фото»; the title stands in when it is empty */
  coverPhotoAlt?: string | null
  isSoldOut: boolean
  /** Where «Записаться» scrolls to: the section holding the request button or the request form. */
  signUpHref: string
}

export const ExpeditionHero = ({
  title,
  description,
  startsAt,
  endsAt,
  durationDays,
  totalSpots,
  spotsLeft,
  difficulty,
  coverPhotoUrl,
  coverPhotoCredit,
  coverPhotoAlt,
  isSoldOut,
  signUpHref,
}: Props) => {
  const dateRange = formatExpeditionDate(startsAt, endsAt)

  return (
    <section className={styles.hero}>
      <div className={styles.photo}>
        <PhotoWithTextCredit
          src={coverPhotoUrl}
          alt={coverAlt({ coverPhotoAlt, title })}
          credit={coverPhotoCredit ?? ''}
          sizes="100vw"
          priority
        />
      </div>

      <div className={styles.content}>
        <div className={styles.text}>
          <h1 className={`text-display ${styles.title}`}>{title}</h1>
          <p className={`text-body-l ${styles.description}`}>{description}</p>
        </div>

        <div className={styles.stats}>
          {durationDays != null && (
            <div className={styles.stat}>
              <span className={`${styles.statValue} ${styles.statNum}`}>{durationDays} дней</span>
              <span className={`text-body-l ${styles.statLabel}`}>{dateRange}</span>
            </div>
          )}

          <div className={styles.stat}>
            <span className={`${styles.statValue} ${styles.statNum}`}>
              {spotsLeft}/{totalSpots}
            </span>
            <span className={`text-body-l ${styles.statLabel}`}>мест осталось</span>
          </div>

          {difficulty != null && (
            <div className={styles.stat}>
              <span className={`${styles.statValue} ${styles.statNum}`}>{difficulty}</span>
              <span className={`text-body-l ${styles.statLabel}`}>сложность</span>
            </div>
          )}
        </div>

        {!isSoldOut && (
          <Button as="a" href={signUpHref} size="lg" fullWidth className={styles.cta}>
            Записаться
          </Button>
        )}
      </div>
    </section>
  )
}
