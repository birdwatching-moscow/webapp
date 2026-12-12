import type { Prisma, RequestStatus, RequestType } from '@/generated/prisma/client'
import { allParams, firstParam, type RawParams } from '../_shared/listUtils'

const VALID_STATUSES = new Set<string>(['NEW', 'WAITLIST', 'OPEN', 'IN_PROGRESS', 'CLOSED'])
const VALID_TYPES    = new Set<string>(['EXPEDITION', 'CERTIFICATE', 'QUESTION', 'PRIVATE_EVENT'])

export type RequestsFilterState = {
  q: string
  statuses: RequestStatus[]
  types: RequestType[]
  hasFilters: boolean
}

/** Filters from the URL; unknown statuses/types are dropped. */
export function parseRequestsParams(params: RawParams): RequestsFilterState {
  const q = (firstParam(params.q) ?? '').trim()
  const statuses = allParams(params.status).filter(s => VALID_STATUSES.has(s)) as RequestStatus[]
  const types = allParams(params.type).filter(t => VALID_TYPES.has(t)) as RequestType[]
  return { q, statuses, types, hasFilters: q !== '' || statuses.length > 0 || types.length > 0 }
}

export function buildRequestsWhere({ q, statuses, types }: RequestsFilterState): Prisma.RequestWhereInput {
  const conditions: Prisma.RequestWhereInput[] = []
  if (q) {
    conditions.push({
      OR: [
        { name:  { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ],
    })
  }
  if (statuses.length > 0) conditions.push({ status: { in: statuses } })
  if (types.length > 0)    conditions.push({ type:   { in: types } })
  return conditions.length > 0 ? { AND: conditions } : {}
}

/** `basePath` with the current filters (and page, when > 1). */
export function requestsHref(basePath: string, { q, statuses, types }: RequestsFilterState, page?: number): string {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  statuses.forEach(s => params.append('status', s))
  types.forEach(t => params.append('type', t))
  if (page && page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}
