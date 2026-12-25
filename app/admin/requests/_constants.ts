import { RequestStatus, RequestType } from '@/lib/enums'

export const STATUS_DISPLAY: Record<RequestStatus, { label: string; cls: string }> = {
  NEW:         { label: 'Новая',         cls: 'badgeNEW' },
  WAITLIST:    { label: 'Лист ожидания', cls: 'badgeWAITLIST' },
  OPEN:        { label: 'Открыта',       cls: 'badgeOPEN' },
  IN_PROGRESS: { label: 'В работе',      cls: 'badgeIN_PROGRESS' },
  CLOSED:      { label: 'Закрыта',       cls: 'badgeCLOSED' },
}

/** Selectable options in the status picker for non-expedition requests */
export const STATUS_PICKER_BASE: { value: RequestStatus; label: string; cls: string }[] = [
  { value: 'OPEN',        label: 'Открыта',  cls: 'badgeOPEN' },
  { value: 'IN_PROGRESS', label: 'В работе', cls: 'badgeIN_PROGRESS' },
  { value: 'CLOSED',      label: 'Закрыта',  cls: 'badgeCLOSED' },
]

/** Extra option prepended for request types that have a waitlist */
export const STATUS_PICKER_WAITLIST: { value: RequestStatus; label: string; cls: string } =
  { value: 'WAITLIST', label: 'Лист ожидания', cls: 'badgeWAITLIST' }

/** Types whose requests can sit on a waitlist: expeditions, and BirdID while registration is closed. */
export const WAITLIST_TYPES: readonly RequestType[] = ['EXPEDITION', 'BIRDID']

/** Options shown in the filter dropdown (excludes NEW which is set automatically) */
export const STATUS_FILTER_OPTIONS: { value: RequestStatus; label: string }[] = [
  { value: 'WAITLIST',    label: 'Лист ожидания' },
  { value: 'OPEN',        label: 'Открыта' },
  { value: 'IN_PROGRESS', label: 'В работе' },
  { value: 'CLOSED',      label: 'Закрыта' },
]

/** Private request kinds, shown together as the «Частные» group. */
export const PRIVATE_TYPES = ['PRIVATE_WALK', 'PRIVATE_CONSULTATION', 'PRIVATE_LECTURE'] as const satisfies readonly RequestType[]
export type PrivateRequestType = typeof PRIVATE_TYPES[number]

/** Types listed on their own in the filter, above the «Частные» group. */
export const STANDALONE_TYPES = ['EXPEDITION', 'BIRDID', 'CERTIFICATE', 'QUESTION'] as const satisfies readonly RequestType[]

/** Every type, in filter order. */
export const ALL_TYPES: readonly RequestType[] = [...STANDALONE_TYPES, ...PRIVATE_TYPES]

export const isPrivateType = (type: RequestType): type is PrivateRequestType =>
  (PRIVATE_TYPES as readonly RequestType[]).includes(type)

/** Full label: modal title, filter trigger, Excel export. */
export const TYPE_LABELS: Record<RequestType, string> = {
  EXPEDITION:           'Экспедиция',
  CERTIFICATE:          'Сертификат',
  QUESTION:             'Вопрос',
  PRIVATE_WALK:         'Частная прогулка',
  PRIVATE_CONSULTATION: 'Частная консультация',
  PRIVATE_LECTURE:      'Частная лекция',
  BIRDID:               'BirdID',
}

/** Short label inside the private group: filter children and the table's main line. */
export const PRIVATE_SHORT_LABELS: Record<PrivateRequestType, string> = {
  PRIVATE_WALK:         'Прогулка',
  PRIVATE_CONSULTATION: 'Консультация',
  PRIVATE_LECTURE:      'Лекция',
}

export const PRIVATE_GROUP_LABEL = 'Частные'
/** Muted line under a private request's kind in the table. */
export const PRIVATE_ROW_HINT = 'Частная заявка'
