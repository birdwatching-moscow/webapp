import { Button } from '@/components/ui/buttons/Button'
import { pluralRu } from '@/utils/pluralRu'
import { formatDayMonth } from '@/utils/formatWalkDate'
import { MOS_TZ } from '@/lib/constants'
import type { BirdIdPublicData } from '@/lib/birdid'
import styles from './BirdIdHeroInfo.module.css'

function formatDateRange(startsAt: Date | null, endsAt: Date | null): string | null {
  if (!startsAt) return null
  const start = formatDayMonth(startsAt)
  const ref = endsAt ?? startsAt
  const year = ref.toLocaleDateString('ru-RU', { year: 'numeric', timeZone: MOS_TZ })
  if (!endsAt) return `С ${start} ${year}`
  return `С ${start} по ${formatDayMonth(endsAt)} ${year}`
}

type Props = Pick<BirdIdPublicData, 'title' | 'formUrl' | 'startsAt' | 'endsAt' | 'durationDays' | 'durationHours' | 'difficulty'>

export const BirdIdHeroInfo = ({
  title,
  formUrl,
  startsAt,
  endsAt,
  durationDays,
  durationHours,
  difficulty,
}: Props) => {
  const dateRange = formatDateRange(startsAt, endsAt)
  const showCta = formUrl

  return (
    <section className={styles.info}>
      <h1 className={`text-display ${styles.title}`}>{title}</h1>
      <p className={`text-body-l ${styles.subtitle}`}>Углублённый курс полевой идентификации птиц.</p>

      <div className={styles.stats}>
        {durationDays != null && (
          <div className={styles.stat}>
            <span className={`${styles.statValue} ${styles.statNum}`}>
              {pluralRu(durationDays, ['день', 'дня', 'дней'])}
            </span>
            {dateRange && (
              <span className={`text-body-l ${styles.statLabel}`}>{dateRange}</span>
            )}
          </div>
        )}

        {durationHours != null && (
          <div className={styles.stat}>
            <span className={`${styles.statValue} ${styles.statNum}`}>
              {pluralRu(durationHours, ['час', 'часа', 'часов'])}
            </span>
            <span className={`text-body-l ${styles.statLabel}`}>Длительность курса</span>
          </div>
        )}

        {difficulty != null && (
          <div className={styles.stat}>
            <span className={`${styles.statValue} ${styles.statNum}`}>{difficulty}/10</span>
            <span className={`text-body-l ${styles.statLabel}`}>Сложность</span>
          </div>
        )}
      </div>

      {showCta && (
        <Button as="a" href={formUrl} target="_blank" rel="noopener noreferrer" size="lg" fullWidth className={styles.cta}>
          Заполнить форму
        </Button>
      )}
    </section>
  )
}
