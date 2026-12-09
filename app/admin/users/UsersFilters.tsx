'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { usersHref } from './_tabs'
import type { UsersTab } from '@/lib/admin/usersWhere'
import styles from '../walks/walks.module.css'

const SEARCH_DEBOUNCE_MS = 500

interface Props {
  initialQ: string
  tab: UsersTab
}

export function UsersFilters({ initialQ, tab }: Props) {
  const router = useRouter()
  const [q, setQ] = useState(initialQ)
  const isFirst = useRef(true)

  useEffect(() => {
    if (isFirst.current) { isFirst.current = false; return }
    const timer = setTimeout(() => router.push(usersHref(tab, q)), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [q, tab, router])

  return (
    <div className={styles.filters}>
      <div className={styles.filterRow}>
        <div className={styles.filterField}>
          <label className={styles.filterLabel} htmlFor="users-q">Поиск</label>
          <input
            id="users-q"
            className={styles.filterInput}
            type="text"
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Email или имя"
          />
        </div>
      </div>
      {q && (
        <div className={styles.filterActions}>
          <button type="button" className={styles.filterReset} onClick={() => setQ('')}>
            Сбросить
          </button>
        </div>
      )}
    </div>
  )
}
