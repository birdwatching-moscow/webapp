import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { PAGE_H1 } from '@/lib/seo/pageHeadings'
import { PartnerLogo } from '@/components/PartnerLogo/PartnerLogo'
import { PARTNERS } from '@/lib/partners'
import styles from './partners.module.css'


/** Cells are capped at 306px wide on every breakpoint (see partners.module.css). */
const LOGO_SIZES = '306px'

export const metadata: Metadata = {
  title: PAGE_TITLES.partners,
  description: PAGE_DESCRIPTIONS.partners,
}

export default function PartnersPage() {
  return (
    <main className="container">
      <section className={styles.hero}>
        <h1 className={styles.heading}>{PAGE_H1.partners}</h1>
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
