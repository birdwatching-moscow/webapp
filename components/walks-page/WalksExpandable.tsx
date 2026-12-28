'use client'

import { useState } from 'react'
import { NearestSection } from '@/components/NearestSection/NearestSection'
import { Button } from '@/components/ui/buttons/Button'
import { WalkRow } from '@/components/WalksTable/WalkRow'
import { WalksTableHeader } from '@/components/WalksTable/WalksTableHeader'
import type { WalkTableRow } from '@/lib/walks'
import tableStyles from '@/components/WalksTable/WalksTable.module.css'
import styles from './WalksExpandable.module.css'

export interface WalksExpandableProps {
  walks: WalkTableRow[]
}

export const WalksExpandable = ({ walks }: WalksExpandableProps) => {
  const [expanded, setExpanded] = useState(false)

  if (walks.length === 0) {
    return (
      <section data-testid="walks-table" className={tableStyles.section}>
        <NearestSection showMoreButton={false}>
          <p className={`text-body ${styles.empty}`}>Здесь появятся предстоящие прогулки</p>
        </NearestSection>
      </section>
    )
  }

  const hasExtra = walks.length > 3

  return (
    <section data-testid="walks-table" className={tableStyles.section}>
      <NearestSection showMoreButton={false}>
        <div
          data-testid="walks-expandable-wrapper"
          className={expanded ? styles.expanded : ''}
        >
          <div className={tableStyles.table}>
            <WalksTableHeader />
            {walks.map((walk, index) => (
              <WalkRow
                key={walk.id}
                walk={walk}
                className={index >= 3 ? styles.extraRow : undefined}
              />
            ))}
          </div>

          {hasExtra && !expanded && (
            <div className={styles.expandButton}>
              <Button variant="default" fullWidth onClick={() => setExpanded(true)}>
                Посмотреть все
              </Button>
            </div>
          )}
        </div>
      </NearestSection>
    </section>
  )
}
