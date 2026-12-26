import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PartnerLogo } from '@/components/PartnerLogo/PartnerLogo'
import { PARTNERS } from '@/lib/partners'
import styles from './partners.module.css'

const TITLE = 'Друзья и партнёры проекта'

/** Cells are capped at 306px wide on every breakpoint (see partners.module.css). */
const LOGO_SIZES = '306px'

export const metadata: Metadata = {
  title: PAGE_TITLES.partners,
}

export default function PartnersPage() {
  return (
    <main className="container">
      <section className={styles.hero}>
        <h1 className={styles.heading}>{TITLE}</h1>
        <p className={styles.subtitle}>Проекты с которыми мы</p>
      </section>

      <ul className={styles.grid} aria-label="Партнёры проекта">
        {PARTNERS.map((p) => (
          <li key={p.src} className={styles.cell}>
            <PartnerLogo partner={p} sizes={LOGO_SIZES} />
          </li>
        ))}
      </ul>
    </main>
  )
}
