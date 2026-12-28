'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useSortableList } from '@/hooks/useSortableList'
import { ConfirmActionButton } from '@/components/admin/ConfirmActionButton'
import { DragHandleIcon } from '@/components/admin/DragHandleIcon'
import { deleteFaq, reorderFaq } from '@/lib/api/faq'
import { idsToOrder } from '@/utils/rowOrder'
import type { FaqEntry } from '@/types/faq'
import styles from './faq.module.css'

const saveOrder = (orderedIds: number[]) => reorderFaq(idsToOrder(orderedIds))

export const FaqList = ({ initialItems }: { initialItems: FaqEntry[] }) => {
  const router = useRouter()
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { items, draggingId, dropTargetId, saveError, isSaving, getItemProps } = useSortableList({
    items: initialItems,
    onReorder: saveOrder,
    saveErrorMessage: 'Не удалось сохранить порядок',
  })

  const remove = async (id: number) => {
    setDeleteError(null)
    try {
      await deleteFaq(id)
      router.refresh()
    } catch {
      setDeleteError('Не удалось удалить вопрос')
    }
  }

  if (items.length === 0) {
    return <p className={styles.empty}>Пока нет вопросов</p>
  }

  return (
    <div>
      {saveError && <p className={styles.error} role="alert">{saveError}</p>}
      {deleteError && <p className={styles.error} role="alert">{deleteError}</p>}
      {isSaving && <p className={styles.saving}>Сохранение порядка…</p>}

      <ul className={styles.list} role="list">
        {items.map((item, idx) => (
          <li
            key={item.id}
            {...getItemProps(item.id)}
            className={[
              styles.item,
              draggingId === item.id ? styles.itemDragging : '',
              dropTargetId === item.id ? styles.itemDropTarget : '',
            ].filter(Boolean).join(' ')}
          >
            <span className={styles.handle} aria-hidden="true">
              <DragHandleIcon />
            </span>
            <span className={styles.order}>{idx + 1}</span>
            <span className={styles.question} data-testid="faq-question">{item.question}</span>

            <span className={styles.meta}>
              <span className={`${styles.badge} ${item.published ? styles.badgePublished : styles.badgeHidden}`}>
                {item.published ? 'Опубликовано' : 'Скрыт'}
              </span>
              <Link href={`/admin/faq/${item.id}`} className={styles.link}>Изменить</Link>
              <ConfirmActionButton
                action={() => remove(item.id)}
                label="Удалить"
                title="Удалить вопрос?"
                message={`«${item.question}» исчезнет со страницы FAQ. Отменить удаление нельзя.`}
                buttonClassName={styles.dangerBtn}
              />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
