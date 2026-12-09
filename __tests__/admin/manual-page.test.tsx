import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { PASSWORD_MIN_LENGTH, PASSWORD_RESET_TOKEN_TTL_MS } from '@/lib/constants'
import { MANUAL_SECTIONS, PERMISSION_MATRIX } from '@/lib/admin/manualContent'

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }))
vi.mock('@/lib/auth', () => ({ auth: authMock }))

import AdminHelpPage from '@/app/admin/help/page'

const MS_PER_HOUR = 60 * 60 * 1000
const UNAVAILABLE = 'Недоступно для вашей роли'
const SUPERADMIN_BADGE = 'Только SUPERADMIN'

const renderAs = async (role: string | null) => {
  authMock.mockResolvedValue(role ? { user: { id: 'me', role } } : null)
  return render(await AdminHelpPage())
}

const superOnlyCount = PERMISSION_MATRIX.filter(r => r.superadmin && !r.admin).length

beforeEach(() => {
  vi.clearAllMocks()
})

describe('/admin/help — headings', () => {
  it('renders exactly one h1', async () => {
    await renderAs('ADMIN')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('never skips a heading level', async () => {
    const { container } = await renderAs('ADMIN')
    const levels = [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map(h => Number(h.tagName[1]))
    expect(levels[0]).toBe(1)
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i], `heading #${i}`).toBeLessThanOrEqual(levels[i - 1] + 1)
    }
  })
})

describe('/admin/help — role card', () => {
  it.each(['ADMIN', 'SUPERADMIN'])('shows «Ваша роль: %s»', async (role) => {
    await renderAs(role)
    expect(screen.getByTestId('manual-role-card')).toHaveTextContent(`Ваша роль: ${role}`)
  })

  it('falls back to «не определена» without a session and does not crash', async () => {
    await renderAs(null)
    expect(screen.getByTestId('manual-role-card')).toHaveTextContent('Ваша роль: не определена')
    expect(screen.queryAllByText(UNAVAILABLE)).toHaveLength(0)
  })

  it('treats an unknown role as «не определена», never as SUPERADMIN', async () => {
    await renderAs('USER')
    const card = screen.getByTestId('manual-role-card')
    expect(card).toHaveTextContent('Ваша роль: не определена')
    expect(card).not.toHaveTextContent('SUPERADMIN')
  })
})

describe('/admin/help — permission table', () => {
  it('is a captioned table with column and row headers', async () => {
    await renderAs('ADMIN')
    const table = screen.getByRole('table')
    expect(table.querySelector('caption')).not.toBeNull()

    const cols = within(table).getAllByRole('columnheader')
    for (const name of ['ADMIN', 'SUPERADMIN']) {
      const th = cols.find(c => c.textContent?.trim() === name)
      expect(th, name).toBeDefined()
      expect(th).toHaveAttribute('scope', 'col')
    }

    const rows = within(table).getAllByRole('rowheader')
    expect(rows).toHaveLength(PERMISSION_MATRIX.length)
    for (const th of rows) expect(th).toHaveAttribute('scope', 'row')
  })

  it('every permission cell says «Можно» or «Нельзя» in words', async () => {
    await renderAs('ADMIN')
    const cells = within(screen.getByRole('table')).getAllByRole('cell')
    expect(cells).toHaveLength(PERMISSION_MATRIX.length * 2)
    for (const td of cells) expect(td.textContent).toMatch(/Можно|Нельзя/)
  })

  it('shows no «Только SUPERADMIN» badge — the ✓/✗ cells are enough', async () => {
    for (const role of ['ADMIN', 'SUPERADMIN']) {
      const { unmount } = await renderAs(role)
      expect(within(screen.getByRole('table')).queryAllByText(SUPERADMIN_BADGE)).toHaveLength(0)
      unmount()
    }
  })

  it('tells an ADMIN which rows are unavailable to them', async () => {
    await renderAs('ADMIN')
    expect(within(screen.getByRole('table')).getAllByText(UNAVAILABLE)).toHaveLength(superOnlyCount)
  })

  it('shows no «unavailable» markers to a SUPERADMIN', async () => {
    await renderAs('SUPERADMIN')
    expect(screen.queryAllByText(UNAVAILABLE)).toHaveLength(0)
  })
})

describe('/admin/help — sections and table of contents', () => {
  it('links every section from the table of contents and the target exists', async () => {
    const { container } = await renderAs('ADMIN')
    const toc = screen.getByRole('navigation', { name: 'Содержание' })
    for (const { id, title } of MANUAL_SECTIONS) {
      expect(within(toc).getByRole('link', { name: title })).toHaveAttribute('href', `#${id}`)
      expect(container.querySelector(`#${id}`), id).not.toBeNull()
    }
  })

  it('marks exactly one contents link as the current position', async () => {
    await renderAs('ADMIN')
    const toc = screen.getByRole('navigation', { name: 'Содержание' })
    const currentLinks = within(toc).getAllByRole('link').filter(a => a.getAttribute('aria-current') === 'location')
    expect(currentLinks).toHaveLength(1)
  })

  it('quotes the exact blocked-action messages admins will see', async () => {
    const { container } = await renderAs('ADMIN')
    const text = container.textContent ?? ''
    expect(text).toContain('Нельзя удалить прогулку с проданными билетами.')
    expect(text).toContain('Нельзя удалить экспедицию с заявками.')
    expect(text).toContain('Сначала снимите его с событий.')
  })

  it('states the password length and reset-link lifetime from the code settings', async () => {
    const { container } = await renderAs('ADMIN')
    const text = container.textContent ?? ''
    expect(text).toContain(`${PASSWORD_MIN_LENGTH} символов`)
    const hours = PASSWORD_RESET_TOKEN_TTL_MS / MS_PER_HOUR
    expect(text).toMatch(new RegExp(`${hours} час`))
  })
})

describe('/admin/help — FAQ', () => {
  const REQUIRED = [
    /Не могу удалить прогулку/,
    /Кнопка .Опубликовать. неактивна/,
    /Участники не узнали об отмене/,
    /Нужно дать человеку права админа/,
  ]

  it.each(REQUIRED.map(r => [r]))('has a collapsible entry matching %s', async (re) => {
    const { container } = await renderAs('ADMIN')
    const summaries = [...container.querySelectorAll('details > summary')]
    const match = summaries.find(s => re.test(s.textContent ?? ''))
    expect(match).toBeDefined()
  })

  it('sends people to a SUPERADMIN to grant admin rights', async () => {
    const { container } = await renderAs('ADMIN')
    const details = [...container.querySelectorAll('details')]
      .find(d => /Нужно дать человеку права админа/.test(d.querySelector('summary')?.textContent ?? ''))
    expect(details?.textContent).toContain('SUPERADMIN')
  })
})

describe('/admin/help — plain language and markup hygiene', () => {
  const FORBIDDEN = [/JWT/i, /session/i, /сесси/i, /slug/i, /server action/i, /database/i, /баз[аеуыо]\s+данных/i, /токен/i, /\bAPI\b/, /Prisma/i]

  it.each(['ADMIN', 'SUPERADMIN'])('rendered text for %s contains no technical jargon', async (role) => {
    const { container } = await renderAs(role)
    const text = container.textContent ?? ''
    for (const re of FORBIDDEN) expect(text, String(re)).not.toMatch(re)
  })

  it('renders no inline styles', async () => {
    const { container } = await renderAs('SUPERADMIN')
    expect(container.querySelectorAll('[style]')).toHaveLength(0)
  })
})
