import { AlertBanner } from '@/components/AlertBanner/AlertBanner'
import { formatKopecksShort } from '@/utils/formatMoney'
import type { BirdIdPublicData } from '@/lib/birdid'
import styles from './BirdIdPricing.module.css'

export const BIRDID_PRICE_SECTION_ID = 'price'

const TITLE = 'Стоимость и условия'
const MOS_TZ = 'Europe/Moscow'

function formatDeadline(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: MOS_TZ })
}

type Props = Pick<
  BirdIdPublicData,
  'ticketTypes' | 'includedInPrice' | 'notIncluded' | 'registrationOpen' | 'registrationDeadline'
>

export const BirdIdPricing = ({
  ticketTypes,
  includedInPrice,
  notIncluded,
  registrationOpen,
  registrationDeadline,
}: Props) => (
  <section id={BIRDID_PRICE_SECTION_ID} className={styles.section} aria-label={TITLE}>
    <h2 className={`text-h1 ${styles.title}`}>{TITLE}</h2>

    {ticketTypes.length > 0 && (
      <div className={styles.tickets}>
        {ticketTypes.map((ticket) => (
          <div key={ticket.name} className={styles.ticketCard}>
            <p className={`text-caption ${styles.ticketLabel}`}>{ticket.name}</p>
            {ticket.priceKopecks != null && (
              <p className={`text-h2 ${styles.ticketPrice}`}>{formatKopecksShort(ticket.priceKopecks)}</p>
            )}
          </div>
        ))}
      </div>
    )}

    {registrationOpen && registrationDeadline && (
      <AlertBanner text={`Регистрация закрывается ${formatDeadline(registrationDeadline)}!`} className={styles.alert} />
    )}

    {includedInPrice.length > 0 && (
      <div className={styles.block}>
        <p className={`text-body-l ${styles.blockLabel}`}>Включено в базовую стоимость:</p>
        <ul className={styles.blockList}>
          {includedInPrice.map((item, i) => (
            <li key={i} className={`text-body-l ${styles.blockListItem}`}>{item}</li>
          ))}
        </ul>
      </div>
    )}

    {notIncluded.length > 0 && (
      <div className={styles.block}>
        <p className={`text-body-l ${styles.blockLabel}`}>Не входит в стоимость:</p>
        <ul className={styles.blockList}>
          {notIncluded.map((item, i) => (
            <li key={i} className={`text-body-l ${styles.blockListItem}`}>{item}</li>
          ))}
        </ul>
      </div>
    )}

    <p className="text-body-l">Максимальный размер группы: 20 человек</p>
  </section>
)
