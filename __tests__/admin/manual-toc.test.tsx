import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ManualToc } from '@/components/admin/manual/ManualToc'

const ITEMS = [
  { id: 'one', title: 'Первый' },
  { id: 'two', title: 'Второй' },
  { id: 'three', title: 'Третий' },
]

const VIEWPORT_HEIGHT = 800

/** Renders the TOC next to real section elements whose positions we control. */
const setup = () => {
  const utils = render(
    <>
      <ManualToc items={ITEMS} />
      {ITEMS.map(({ id }) => <section key={id} id={id} />)}
    </>,
  )
  const placeSections = (...tops: number[]) => {
    ITEMS.forEach(({ id }, i) => {
      const el = document.getElementById(id) as HTMLElement
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: tops[i] } as DOMRect)
    })
  }
  return { ...utils, placeSections }
}

const setScroll = (scrollY: number, scrollHeight: number) => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: VIEWPORT_HEIGHT })
  Object.defineProperty(window, 'scrollY', { configurable: true, value: scrollY })
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: scrollHeight })
}

const current = () => screen.getAllByRole('link').filter(a => a.getAttribute('aria-current') === 'location')

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ManualToc — shows where the reader is', () => {
  it('marks the first link on load', async () => {
    setScroll(0, 5000)
    setup()
    await waitFor(() => expect(current().map(a => a.textContent)).toEqual(['Первый']))
  })

  it('moves the mark to the section scrolled into view', async () => {
    setScroll(0, 5000)
    const { placeSections } = setup()
    placeSections(-900, 40, 1200)
    setScroll(1000, 5000)
    fireEvent.scroll(window)
    await waitFor(() => expect(current().map(a => a.textContent)).toEqual(['Второй']))
  })

  it('marks the last link at the bottom of the page', async () => {
    setScroll(0, 5000)
    const { placeSections } = setup()
    placeSections(-2000, -900, 500)
    setScroll(5000 - VIEWPORT_HEIGHT, 5000)
    fireEvent.scroll(window)
    await waitFor(() => expect(current().map(a => a.textContent)).toEqual(['Третий']))
  })
})
