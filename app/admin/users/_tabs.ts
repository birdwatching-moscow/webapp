import { ROUTES, API_ROUTES } from '@/utils/routes'
import { isSearchable, type UsersTab } from '@/lib/admin/usersWhere'

export const USERS_TABS: { id: UsersTab; label: string }[] = [
  { id: 'all',        label: 'Все' },
  { id: 'USER',       label: 'USER' },
  { id: 'ADMIN',      label: 'ADMIN' },
  { id: 'SUPERADMIN', label: 'SUPERADMIN' },
  { id: 'blocked',    label: 'Заблокированные' },
]

const FIRST_PAGE = 1

function withFilters(path: string, tab: UsersTab, q: string, page?: number): string {
  const params = new URLSearchParams()
  if (tab !== 'all') params.set('tab', tab)
  if (q && isSearchable(tab)) params.set('q', q)
  if (page && page > FIRST_PAGE) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

/** Users list link; tab/search changes omit `page`, so they reset to page 1. */
export const usersHref = (tab: UsersTab, q = '', page?: number): string =>
  withFilters(ROUTES.admin.users, tab, q, page)

export const usersExportHref = (tab: UsersTab, q = ''): string =>
  withFilters(API_ROUTES.admin.usersExport, tab, q)
