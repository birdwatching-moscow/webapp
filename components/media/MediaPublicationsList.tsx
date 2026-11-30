import { EditorialCard } from '@/components/cards/EditorialCard'
import { MEDIA_PUBLICATIONS } from '@/lib/mediaPublications'
import styles from './MediaPublicationsList.module.css'

export const MediaPublicationsList = () => (
  <section className={styles.section}>
    <h2 className="text-h1">СМИ</h2>
    <div className={styles.grid}>
      {MEDIA_PUBLICATIONS.map((pub, i) => (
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
