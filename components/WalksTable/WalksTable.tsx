import { NearestSection } from '@/components/NearestSection/NearestSection'
import { ROUTES } from '@/utils/routes'
import type { WalkTableRow } from '@/lib/walks'
import { WalkRow } from './WalkRow'
import { WalksTableHeader } from './WalksTableHeader'
import styles from './WalksTable.module.css'

export interface WalksTableProps {
  walks: WalkTableRow[]
  showMoreButton?: boolean
}

export const WalksTable = ({ walks, showMoreButton = false }: WalksTableProps) => {
  if (walks.length === 0) return null
  return (
    <section data-testid="walks-table" className={styles.section}>
      <NearestSection
        moreHref={ROUTES.walks}
        showMoreButton={showMoreButton}
        isEmpty={walks.length === 0}
      >
        <div className={styles.table} role="list">
          <WalksTableHeader />
          {walks.map((walk) => <WalkRow key={walk.id} walk={walk} />)}
        </div>
      </NearestSection>
    </section>
  )
}
