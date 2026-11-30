import { EditorialCard } from '@/components/cards/EditorialCard'
import { MEDIA_PUBLICATIONS, type MediaPublication } from '@/lib/mediaPublications'
import styles from './MediaPublicationsList.module.css'

type Props = {
  publications?: readonly MediaPublication[]
  title?: string
}

export const MediaPublicationsList = ({
  publications = MEDIA_PUBLICATIONS,
  title = 'СМИ',
}: Props) => (
  <section className={styles.section}>
    <h2 className="text-h1">{title}</h2>
    <div className={styles.grid}>
      {publications.map((pub, i) => (
        <EditorialCard
          key={`${pub.logoSrc}-${i}`}
          imageUrl={pub.logoSrc}
          imageAlt={pub.logoAlt}
          title={pub.title}
          subtitle={pub.subtitle}
          href={pub.href}
        />
      ))}
    </div>
  </section>
)
