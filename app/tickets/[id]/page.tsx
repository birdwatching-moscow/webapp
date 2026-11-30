import { notFound } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { Button } from '@/components/ui/buttons/Button'
import { Logo } from '@/components/ui/logo/Logo'
import { renderTicketInfoText } from '@/utils/renderTicketInfoText'
import styles from './ticket.module.css'

const CONTACTS = [
  { label: 'birdwatching@mail.ru', href: 'mailto:birdwatching@mail.ru' },
  { label: 'ВКонтакте',           href: 'https://vk.ru/birdwatching_moscow',  external: true },
  { label: 'Телеграм',            href: 'https://t.me/birdwatching_moscow',   external: true },
]

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await auth()

  const ticket = await prisma.ticket.findUnique({
    where: { id },
    select: {
      userId: true,
      walk: {
        select: {
          slug: true,
          title: true,
          ticketDateTime: true,
          meetingPoint: true,
          directions: true,
          accompaniment: true,
          importantInfo: true,
        },
      },
    },
  })

  if (!ticket || ticket.userId !== session?.user?.id) notFound()

  const { walk } = ticket

  return (
    <main className={`container ${styles.page}`}>
        <Logo compact className={styles.brand} />

        <h1 className={styles.heading}>Спасибо за покупку билета на прогулку!</h1>
        <p className={`text-body-l ${styles.subheading}`}>Будем рады вас видеть!</p>

        <div className={styles.sections}>
          {walk.meetingPoint && (
            <section className={styles.section}>
              <h2 className="text-h2">Место встречи</h2>
              <p>{renderTicketInfoText(walk.meetingPoint)}</p>
            </section>
          )}

          {walk.ticketDateTime && (
            <section className={styles.section}>
              <h2 className="text-h2">Время</h2>
              <p>{walk.ticketDateTime}</p>
            </section>
          )}

          {walk.directions && (
            <section className={styles.section}>
              <h2 className="text-h2">Как добраться:</h2>
              <p>{renderTicketInfoText(walk.directions)}</p>
            </section>
          )}

          {walk.accompaniment && (
            <section className={styles.section}>
              <h2 className="text-h2">Сопровождение</h2>
              <p>{renderTicketInfoText(walk.accompaniment)}</p>
            </section>
          )}

          {walk.importantInfo && (
            <section className={styles.section}>
              <h2 className="text-h2">Важная информация</h2>
              <p>{renderTicketInfoText(walk.importantInfo)}</p>
            </section>
          )}
        </div>

        <div className={styles.btnWrapper}>
          <Button as="a" href={`/walks/${walk.slug}`} variant="outline" size="lg" className={styles.walkBtn}>
            Страница прогулки
          </Button>
        </div>

        <div className={styles.contacts}>
          <span className={styles.contactsLabel}>Контакты</span>
          {CONTACTS.map(({ label, href, external }) => (
            <a
              key={label}
              href={href}
              className={styles.contactLink}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              {label}
            </a>
          ))}
        </div>
    </main>
  )
}
