import { EventStatus } from '@/generated/prisma/client'

export type StatusKey = typeof EventStatus.ACTIVE | typeof EventStatus.DRAFT | typeof EventStatus.PAST | typeof EventStatus.CANCELLED

export const STATUS_INFO: Record<StatusKey, { label: string; cls: string }> = {
  ACTIVE:    { label: 'Активна',   cls: 'badgeACTIVE' },
  DRAFT:     { label: 'Черновик',  cls: 'badgeDRAFT' },
  PAST:      { label: 'Завершена', cls: 'badgePAST' },
  CANCELLED: { label: 'Отменена',  cls: 'badgeCANCELLED' },
}

export function getStatusInfo(status: string) {
  return STATUS_INFO[status as StatusKey] ?? { label: status, cls: 'badgeACTIVE' }
}

export type AllFilters = { q: string; from: string; to: string; statuses: string[]; guides: string[] }

export function filtersToSearchParams(filters: AllFilters): URLSearchParams {
  const p = new URLSearchParams()
  if (filters.q) p.set('q', filters.q)
  if (filters.from) p.set('from', filters.from)
  if (filters.to) p.set('to', filters.to)
  filters.statuses.forEach(s => p.append('status', s))
  filters.guides.forEach(g => p.append('guide', g))
  return p
}

/** Resolved `searchParams` of an admin list page. */
export type RawParams = Record<string, string | string[] | undefined>

/** Upper bound for any `?page=`: keeps `(page - 1) * PAGE_SIZE` a small safe integer for Prisma `skip`. */
export const MAX_PAGE = 100_000

const FIRST_PAGE = 1
const PAGE_PATTERN = /^\d+$/

export const firstParam = (raw: string | string[] | undefined): string | undefined =>
  Array.isArray(raw) ? raw[0] : raw

export const allParams = (raw: string | string[] | undefined): string[] =>
  Array.isArray(raw) ? raw : raw ? [raw] : []

/**
 * `?page=` -> a page number that is always a valid integer >= 1.
 * Anything but plain digits becomes 1; with `totalPages` known, values past the end clamp to the last page.
 */
export function parsePage(raw: string | string[] | undefined, totalPages?: number): number {
  const value = firstParam(raw)
  const parsed = value !== undefined && PAGE_PATTERN.test(value) ? Number(value) : FIRST_PAGE
  const page = Math.min(Math.max(FIRST_PAGE, parsed), MAX_PAGE)
  if (totalPages === undefined) return page
  return Math.max(FIRST_PAGE, Math.min(page, totalPages))
}

/**
 * Stable Suspense key for a list section: same params in any order give the same key,
 * so React re-shows the skeleton exactly when the list query changes.
 */
export function listKey(params: RawParams): string {
  const entries = Object.keys(params)
    .sort()
    .flatMap(key => [...allParams(params[key])].sort().map(value => [key, value] as const))
  return JSON.stringify(entries)
}

export type PageResult<T> = {
  rows: T[]
  total: number
  page: number
  totalPages: number
  /** 1-based index of the first row on the page; 0 when empty. */
  from: number
  to: number
}

/**
 * Runs the row and count queries in parallel for the requested page. If the page turns out to be
 * past the end, fetches the last page instead (clamp, no redirect — the shell may already be streamed).
 */
export async function fetchClampedPage<T>({ rawPage, pageSize, count, fetchRows }: {
  rawPage: string | string[] | undefined
  pageSize: number
  count: () => Promise<number>
  fetchRows: (skip: number, take: number) => Promise<T[]>
}): Promise<PageResult<T>> {
  const skipOf = (page: number) => (page - 1) * pageSize
  const requested = parsePage(rawPage)
  const [firstRows, total] = await Promise.all([fetchRows(skipOf(requested), pageSize), count()])
  const totalPages = Math.ceil(total / pageSize)
  const page = parsePage(rawPage, totalPages)
  const rows = page === requested || total === 0 ? firstRows : await fetchRows(skipOf(page), pageSize)
  return {
    rows,
    total,
    page,
    totalPages,
    from: total === 0 ? 0 : skipOf(page) + 1,
    to: skipOf(page) + rows.length,
  }
}

// ── Walks / expeditions lists (same tabs and filters) ──

export type EventTab = 'active' | 'draft' | 'all'
export type BadgeTab = Exclude<EventTab, 'all'>

export const EVENT_TABS: { id: EventTab; label: string }[] = [
  { id: 'active', label: 'Активные' },
  { id: 'draft',  label: 'Черновики' },
  { id: 'all',    label: 'Все' },
]

const DEFAULT_TAB: EventTab = 'active'

/** Tab + filters from the URL. Filters only apply on the «all» tab. */
export function parseEventListParams(params: RawParams): { tab: EventTab; filters: AllFilters; hasFilters: boolean } {
  const rawTab = firstParam(params.tab)
  const tab = EVENT_TABS.find(t => t.id === rawTab)?.id ?? DEFAULT_TAB
  const onAll = tab === 'all'
  const filters: AllFilters = {
    q:        onAll ? (firstParam(params.q) ?? '').trim() : '',
    from:     onAll ? (firstParam(params.from) ?? '') : '',
    to:       onAll ? (firstParam(params.to) ?? '') : '',
    statuses: onAll ? allParams(params.status) : [],
    guides:   onAll ? allParams(params.guide) : [],
  }
  const hasFilters = filters.q !== '' || filters.from !== '' || filters.to !== ''
    || filters.statuses.length > 0 || filters.guides.length > 0
  return { tab, filters, hasFilters }
}

/** Link to a tab (and, on «all», its filters) of a walks/expeditions list; page 1 is omitted. */
export function eventListHref(basePath: string, tab: EventTab, filters?: AllFilters, page?: number): string {
  const params = tab === 'all' && filters ? filtersToSearchParams(filters) : new URLSearchParams()
  if (tab !== DEFAULT_TAB) params.set('tab', tab)
  if (page && page > FIRST_PAGE) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

/** `where` for the «active» / «draft» tabs — shared by the list and the tab badge counts. */
export function eventTabWhere(tab: BadgeTab, now: Date) {
  return tab === 'draft'
    ? { status: EventStatus.DRAFT }
    : { status: EventStatus.ACTIVE, startsAt: { gte: now } }
}

export function getPageSlots(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)

  const slots: (number | null)[] = [1]
  if (current > 4) slots.push(null)

  const start = Math.max(2, current - 2)
  const end = Math.min(total - 1, current + 2)
  for (let i = start; i <= end; i++) slots.push(i)

  if (current < total - 3) slots.push(null)
  slots.push(total)

  return slots
}
