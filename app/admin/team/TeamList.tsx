'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSortableList } from '@/hooks/useSortableList'
import { DragHandleIcon } from '@/components/admin/DragHandleIcon'
import { reorderTeamMembers } from './_actions'
import styles from './team.module.css'

type Member = {
  id: number
  name: string
  photoUrl: string
  sortOrder: number
}

export function TeamList({ initialMembers }: { initialMembers: Member[] }) {
  const router = useRouter()
  const { items: members, draggingId, dropTargetId, saveError, isSaving, getItemProps } = useSortableList({
    items: initialMembers,
    onReorder: reorderTeamMembers,
    saveErrorMessage: 'Не удалось сохранить порядок',
  })

  if (members.length === 0) {
    return <p className={styles.empty}>Нет участников команды</p>
  }

  return (
    <div>
      {saveError && <p className={styles.error}>{saveError}</p>}
      {isSaving && <p className={styles.saving}>Сохранение порядка…</p>}

      <ul className={styles.list} role="list">
        {members.map((m, idx) => (
          <li
            key={m.id}
            {...getItemProps(m.id)}
            onClick={e => {
              if ((e.target as HTMLElement).closest('button,a')) return
              router.push(`/admin/team/${m.id}`)
            }}
            className={[
              styles.item,
              styles.itemClickable,
              draggingId === m.id ? styles.itemDragging : '',
              dropTargetId === m.id ? styles.itemDropTarget : '',
            ].filter(Boolean).join(' ')}
          >
            <span className={styles.handle} aria-hidden="true">
              <DragHandleIcon />
            </span>

            <span className={styles.order}>{idx + 1}</span>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.photoUrl} alt="" className={styles.photo} width={32} height={32} />

            <Link href={`/admin/team/${m.id}`} className={styles.name}>
              {m.name}
            </Link>

          </li>
        ))}
      </ul>

    </div>
  )
}
