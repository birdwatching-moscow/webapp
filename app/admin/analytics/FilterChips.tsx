import Link from 'next/link'
import type { FilterLink } from '@/lib/admin/analytics/filterLinks'
import styles from './analytics.module.css'

interface Props {
  id: string
  label: string
  links: FilterLink[]
}

/** A labelled row of one-click options; the current one carries `aria-current` and is highlighted by CSS. */
export const FilterChips = ({ id, label, links }: Props) => (
  <div role="group" aria-labelledby={id} className={styles.chipRow}>
    <span id={id} className={styles.label}>{label}</span>
    <div className={styles.chips}>
      {links.map(l => (
        <Link key={l.label} href={l.href} aria-current={l.current ? 'true' : undefined} className={styles.chip}>
          {l.label}
        </Link>
      ))}
    </div>
  </div>
)
