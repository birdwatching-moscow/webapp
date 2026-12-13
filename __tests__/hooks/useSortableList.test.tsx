import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { DragEvent } from 'react'
import { useSortableList } from '@/hooks/useSortableList'

// admin-faq SC18: the drag-and-drop logic shared by the Team and FAQ lists.

type Row = { id: number; label: string }

const ROWS: Row[] = [
  { id: 1, label: 'A' },
  { id: 2, label: 'B' },
  { id: 3, label: 'C' },
]

const fakeEvent = () =>
  ({ preventDefault: vi.fn(), relatedTarget: null, currentTarget: document.createElement('li') }) as unknown as DragEvent

const setup = (onReorder = vi.fn().mockResolvedValue(undefined)) => {
  const hook = renderHook(() =>
    useSortableList({ items: ROWS, onReorder, saveErrorMessage: 'Не удалось сохранить порядок' }),
  )
  return { ...hook, onReorder }
}

const ids = (items: Row[]) => items.map(r => r.id)

const dragOnto = (result: { current: ReturnType<typeof useSortableList<Row>> }, from: number, to: number) => {
  act(() => result.current.getItemProps(from).onDragStart(fakeEvent()))
  act(() => result.current.getItemProps(to).onDragOver(fakeEvent()))
  act(() => result.current.getItemProps(to).onDrop(fakeEvent()))
}

describe('useSortableList (admin-faq SC18)', () => {
  it('returns the items in their initial order with nothing dragged', () => {
    const { result } = setup()
    expect(ids(result.current.items)).toEqual([1, 2, 3])
    expect(result.current.draggingId).toBeNull()
    expect(result.current.dropTargetId).toBeNull()
    expect(result.current.saveError).toBeNull()
    expect(result.current.isSaving).toBe(false)
  })

  it('getItemProps marks rows draggable', () => {
    const { result } = setup()
    expect(result.current.getItemProps(1).draggable).toBe(true)
  })

  it('tracks the dragged row and the drop target', () => {
    const { result } = setup()
    act(() => result.current.getItemProps(1).onDragStart(fakeEvent()))
    expect(result.current.draggingId).toBe(1)
    act(() => result.current.getItemProps(3).onDragOver(fakeEvent()))
    expect(result.current.dropTargetId).toBe(3)
  })

  it('dropping A onto C reorders optimistically and calls onReorder with the new id order', async () => {
    const { result, onReorder } = setup()
    dragOnto(result, 1, 3)
    expect(ids(result.current.items)).toEqual([2, 3, 1])
    await waitFor(() => expect(onReorder).toHaveBeenCalledWith([2, 3, 1]))
    expect(result.current.draggingId).toBeNull()
    expect(result.current.dropTargetId).toBeNull()
  })

  it('isSaving is true while onReorder is pending', async () => {
    let resolve: () => void = () => {}
    const onReorder = vi.fn(() => new Promise<void>(r => { resolve = r }))
    const { result } = setup(onReorder)
    dragOnto(result, 3, 1)
    await waitFor(() => expect(result.current.isSaving).toBe(true))
    await act(async () => resolve())
    await waitFor(() => expect(result.current.isSaving).toBe(false))
    expect(ids(result.current.items)).toEqual([3, 1, 2])
  })

  it('a rejected save restores the pre-drag order and sets saveError', async () => {
    const { result } = setup(vi.fn().mockRejectedValue(new Error('fail')))
    dragOnto(result, 1, 2)
    await waitFor(() => expect(result.current.saveError).toBe('Не удалось сохранить порядок'))
    expect(ids(result.current.items)).toEqual([1, 2, 3])
  })

  it('dropping a row onto itself does not call onReorder', () => {
    const { result, onReorder } = setup()
    dragOnto(result, 2, 2)
    expect(onReorder).not.toHaveBeenCalled()
    expect(ids(result.current.items)).toEqual([1, 2, 3])
  })

  it('a drop without a drag start does not call onReorder', () => {
    const { result, onReorder } = setup()
    act(() => result.current.getItemProps(2).onDrop(fakeEvent()))
    expect(onReorder).not.toHaveBeenCalled()
  })

  it('dragEnd clears the drag state', () => {
    const { result } = setup()
    act(() => result.current.getItemProps(1).onDragStart(fakeEvent()))
    act(() => result.current.getItemProps(2).onDragOver(fakeEvent()))
    act(() => result.current.getItemProps(1).onDragEnd())
    expect(result.current.draggingId).toBeNull()
    expect(result.current.dropTargetId).toBeNull()
  })

  it('a new drag clears a previous save error', async () => {
    const onReorder = vi.fn().mockRejectedValueOnce(new Error('fail')).mockResolvedValue(undefined)
    const { result } = setup(onReorder)
    dragOnto(result, 1, 2)
    await waitFor(() => expect(result.current.saveError).not.toBeNull())
    dragOnto(result, 1, 2)
    await waitFor(() => expect(result.current.saveError).toBeNull())
  })
})
