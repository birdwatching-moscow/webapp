import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AdminPagination } from '@/components/admin/AdminPagination'
import { getPageSlots } from '@/app/admin/_shared/listUtils'

const PREV = 'Предыдущая страница'
const NEXT = 'Следующая страница'
const buildHref = (p: number) => `/admin/list?page=${p}`

describe('AdminPagination (C5)', () => {
  it('renders nothing for a single page', () => {
    const { container } = render(
      <AdminPagination page={1} totalPages={1} total={5} from={1} to={5} buildHref={buildHref} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when there are no pages', () => {
    const { container } = render(
      <AdminPagination page={1} totalPages={0} total={0} from={0} to={0} buildHref={buildHref} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders info, prev/next and every slot from getPageSlots with hrefs from buildHref', () => {
    render(<AdminPagination page={5} totalPages={10} total={200} from={81} to={100} buildHref={buildHref} />)

    expect(screen.getByText('81–100 из 200')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: PREV })).toHaveAttribute('href', buildHref(4))
    expect(screen.getByRole('link', { name: NEXT })).toHaveAttribute('href', buildHref(6))

    const slots = getPageSlots(5, 10)
    for (const slot of slots) {
      if (slot === null) continue
      expect(screen.getByRole('link', { name: `Страница ${slot}` })).toHaveAttribute('href', buildHref(slot))
    }
    expect(screen.getAllByText('…')).toHaveLength(slots.filter(s => s === null).length)
  })

  it('marks only the current page with aria-current="page"', () => {
    render(<AdminPagination page={5} totalPages={10} total={200} from={81} to={100} buildHref={buildHref} />)
    expect(screen.getByRole('link', { name: 'Страница 5' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Страница 4' })).not.toHaveAttribute('aria-current')
  })
})

describe('AdminPagination — edges are not links (C6)', () => {
  it('on the first page «prev» is a disabled non-link and «next» is a link', () => {
    render(<AdminPagination page={1} totalPages={3} total={50} from={1} to={20} buildHref={buildHref} />)
    expect(screen.queryByRole('link', { name: PREV })).toBeNull()
    expect(screen.getByLabelText(PREV)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('link', { name: NEXT })).toHaveAttribute('href', buildHref(2))
  })

  it('on the last page «next» is a disabled non-link and «prev» is a link', () => {
    render(<AdminPagination page={3} totalPages={3} total={50} from={41} to={50} buildHref={buildHref} />)
    expect(screen.queryByRole('link', { name: NEXT })).toBeNull()
    expect(screen.getByLabelText(NEXT)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('link', { name: PREV })).toHaveAttribute('href', buildHref(2))
  })
})
