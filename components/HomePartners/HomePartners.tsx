import { Button } from '@/components/ui/buttons/Button'
import { PartnerLogo } from '@/components/PartnerLogo/PartnerLogo'
import { HOME_PARTNERS } from '@/lib/partners'
import { ROUTES } from '@/utils/routes'
import styles from './HomePartners.module.css'

const TITLE = 'Друзья и партнёры проекта'

/** 228px cells in the mobile scroller; 306px cells in the desktop grid. */
const LOGO_SIZES = '(min-width: 1248px) 306px, 228px'

export const HomePartners = () => (
  <section data-testid="home-partners" className={styles.section}>
    <h2 className={`text-h1 ${styles.title}`}>{TITLE}</h2>

    <ul className={styles.grid}>
      {HOME_PARTNERS.map((p) => (
        <li key={p.src} className={styles.cell}>
          <PartnerLogo partner={p} sizes={LOGO_SIZES} />
        </li>
      ))}
    </ul>

    <Button as="a" variant="secondary" size="lg" fullWidth href={ROUTES.partners} className={styles.moreButton}>
      Посмотреть все
    </Button>
  </section>
)
