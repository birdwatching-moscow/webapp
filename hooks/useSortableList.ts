'use client'

import { useRef, useState, useTransition, type DragEvent } from 'react'

/** Spread onto each row: `<li {...getItemProps(item.id)}>`. */
export type SortableItemProps = {
  draggable: true
  onDragStart: (e: DragEvent) => void
  onDragOver: (e: DragEvent) => void
  onDragLeave: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragEnd: () => void
}

type Options<T> = {
  items: T[]
  /** Persists the new order; a rejection rolls the list back and sets `saveError`. */
  onReorder: (orderedIds: number[]) => Promise<void>
  saveErrorMessage: string
}

/**
 * Native HTML5 drag-and-drop reordering for admin lists (Team, FAQ): drop a row
 * onto another to move it there. The new order shows at once and is saved in the
 * background; if saving fails, the order from before the drag comes back.
 */
export const useSortableList = <T extends { id: number }>({ items: initialItems, onReorder, saveErrorMessage }: Options<T>) => {
  const [items, setItems] = useState(initialItems)
  const [draggingId, setDraggingId] = useState<number | null>(null)
  const [dropTargetId, setDropTargetId] = useState<number | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isSaving, startSaving] = useTransition()

  // Refs, not state: drop handlers must see the dragged id even before a re-render.
  const draggingIdRef = useRef<number | null>(null)
  const snapshotRef = useRef<T[]>(initialItems)

  const clearDrag = () => {
    draggingIdRef.current = null
    setDraggingId(null)
    setDropTargetId(null)
  }

  const handleDragStart = (id: number) => {
    draggingIdRef.current = id
    setDraggingId(id)
    snapshotRef.current = [...items]
  }

  const handleDragOver = (e: DragEvent, id: number) => {
    e.preventDefault()
    if (draggingIdRef.current !== null && draggingIdRef.current !== id) setDropTargetId(id)
  }

  const handleDragLeave = (e: DragEvent) => {
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget as Node)) return
    setDropTargetId(null)
  }

  const handleDrop = (e: DragEvent, targetId: number) => {
    e.preventDefault()
    const sourceId = draggingIdRef.current
    clearDrag()
    if (sourceId === null || sourceId === targetId) return

    // Indexes from before the move: a row dragged down lands after the target, dragged up — before it.
    const next = [...items]
    const sourceIdx = next.findIndex(item => item.id === sourceId)
    const targetIdx = next.findIndex(item => item.id === targetId)
    const [moved] = next.splice(sourceIdx, 1)
    next.splice(targetIdx, 0, moved)

    setItems(next)
    setSaveError(null)
    startSaving(async () => {
      try {
        await onReorder(next.map(item => item.id))
      } catch {
        setSaveError(saveErrorMessage)
        setItems(snapshotRef.current)
      }
    })
  }

  const getItemProps = (id: number): SortableItemProps => ({
    draggable: true,
    onDragStart: () => handleDragStart(id),
    onDragOver: (e: DragEvent) => handleDragOver(e, id),
    onDragLeave: handleDragLeave,
    onDrop: (e: DragEvent) => handleDrop(e, id),
    onDragEnd: clearDrag,
  })

  return { items, draggingId, dropTargetId, saveError, isSaving, getItemProps }
}
