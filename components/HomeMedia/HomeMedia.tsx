import { Button } from '@/components/ui/buttons/Button'
import { EditorialCard } from '@/components/cards/EditorialCard'
import { MEDIA_PUBLICATIONS } from '@/lib/mediaPublications'
import { ROUTES } from '@/utils/routes'
import styles from './HomeMedia.module.css'

const TITLE = 'СМИ, научные и научно-популярные журналы о нас'

export const HomeMedia = () => (
  <section data-testid="home-media" className={styles.section}>
    <h2 className={`text-h1 ${styles.title}`}>{TITLE}</h2>

    <div className={`${styles.cards} scroll-x`}>
      {MEDIA_PUBLICATIONS.slice(0, 2).map((pub) => (
        <EditorialCard
          key={pub.logoSrc}
          href={pub.href}
          imageUrl={pub.logoSrc}
          imageAlt={pub.logoAlt}
          title={pub.title}
          subtitle={pub.subtitle}
        />
      ))}
    </div>

    <Button as="a" variant="secondary" size="lg" fullWidth href={ROUTES.media} className={styles.moreButton}>
      Посмотреть все
    </Button>
  </section>
)
