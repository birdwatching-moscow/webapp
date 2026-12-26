import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { getActiveWalks } from '@/lib/walks'
import { WalksPageHero } from '@/components/walks-page/WalksPageHero'
import { WalksExpandable } from '@/components/walks-page/WalksExpandable'
import { WalksReviews } from '@/components/walks-page/WalksReviews'
import styles from './walks.module.css'

export const metadata: Metadata = {
  title: PAGE_TITLES.walks,
  description: PAGE_DESCRIPTIONS.walks,
}

export default async function WalksPage() {
  const walks = await getActiveWalks()

  return (
    <main className={styles.page}>
      <WalksPageHero />
      <WalksExpandable walks={walks} />
      <WalksReviews />
    </main>
  )
}
