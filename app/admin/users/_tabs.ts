import { ROUTES, API_ROUTES } from '@/utils/routes'
import { isSearchable, type UsersTab } from '@/lib/admin/usersWhere'

export const USERS_TABS: { id: UsersTab; label: string }[] = [
  { id: 'all',        label: 'Все' },
  { id: 'USER',       label: 'USER' },
  { id: 'ADMIN',      label: 'ADMIN' },
  { id: 'SUPERADMIN', label: 'SUPERADMIN' },
  { id: 'blocked',    label: 'Заблокированные' },
]

function withFilters(path: string, tab: UsersTab, q: string): string {
  const params = new URLSearchParams()
  if (tab !== 'all') params.set('tab', tab)
  if (q && isSearchable(tab)) params.set('q', q)
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export const usersHref = (tab: UsersTab, q = ''): string => withFilters(ROUTES.admin.users, tab, q)

export const usersExportHref = (tab: UsersTab, q = ''): string =>
  withFilters(API_ROUTES.admin.usersExport, tab, q)
