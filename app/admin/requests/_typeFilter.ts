import type { RequestType } from '@/lib/enums'
import { isPrivateType, PRIVATE_GROUP_LABEL, PRIVATE_TYPES, TYPE_LABELS } from './_constants'

export type PrivateGroupState = 'all' | 'some' | 'none'

const NO_TYPE_LABEL = 'Все типы'

/** How many of the three private kinds are selected, as the group checkbox shows it. */
export const privateGroupState = (types: readonly RequestType[]): PrivateGroupState => {
  const selected = PRIVATE_TYPES.filter(t => types.includes(t)).length
  if (selected === 0) return 'none'
  return selected === PRIVATE_TYPES.length ? 'all' : 'some'
}

/** Group checkbox click: select the missing private kinds, or clear all three. Other types stay. */
export const togglePrivateGroup = (types: readonly RequestType[]): RequestType[] =>
  privateGroupState(types) === 'all'
    ? types.filter(t => !isPrivateType(t))
    : [...types, ...PRIVATE_TYPES.filter(t => !types.includes(t))]

/** Text on the closed type filter. */
export const typeFilterLabel = (types: readonly RequestType[]): string => {
  if (types.length === 0) return NO_TYPE_LABEL
  if (types.length === 1) return TYPE_LABELS[types[0]]
  if (types.length === PRIVATE_TYPES.length && privateGroupState(types) === 'all') return PRIVATE_GROUP_LABEL
  return `${types.length} выбрано`
}
