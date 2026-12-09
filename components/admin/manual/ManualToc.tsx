'use client'

import { useActiveSection } from '@/hooks/useActiveSection'
import styles from './Manual.module.css'

type TocItem = { id: string; title: string }

type Props = { items: TocItem[] }

/** Client component only to highlight the section being read (CSS scroll-spy lacks Safari support). */
export const ManualToc = ({ items }: Props) => {
  const active = useActiveSection(items.map(item => item.id))

  return (
    <nav className={styles.toc} aria-label="Содержание">
      <h2 className={styles.tocTitle}>Содержание</h2>
      <ol className={styles.tocList}>
        {items.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className={styles.tocLink}
              aria-current={id === active ? 'location' : undefined}
            >
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
