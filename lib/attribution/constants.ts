/** First-party cookie holding the buyer's first recorded source. */
export const ATTRIBUTION_COOKIE_NAME = 'bw_src'

const SECONDS_PER_DAY = 24 * 60 * 60
/** How long the first source is remembered: walks are often booked weeks after the first visit. */
export const ATTRIBUTION_COOKIE_DAYS = 90
export const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = ATTRIBUTION_COOKIE_DAYS * SECONDS_PER_DAY

/** Upper bound for the serialised (unencoded) cookie value; anything longer is treated as absent. */
export const ATTRIBUTION_COOKIE_MAX_LENGTH = 300

/** Column caps, mirrored by `@db.VarChar(n)` on `Order`. */
export const FIELD_MAX_LENGTH = {
  source: 40,
  medium: 40,
  campaign: 60,
  referrerHost: 100,
} as const

/** Allowed characters after lower-casing; anything else discards the whole value. */
export const UTM_VALUE_PATTERN = /^[a-z0-9_.-]+$/
export const HOST_PATTERN = /^[a-z0-9.-]+$/

/** Payment provider hosts: a buyer coming back from payment must never record them as the source. */
export const PAYMENT_PROVIDER_HOSTS = ['yookassa.ru', 'yoomoney.ru'] as const

/**
 * Case-insensitive user-agent substrings of bots and link-preview fetchers.
 * No bare "yandex": Yandex Browser and the Yandex app are real buyers.
 */
export const BOT_USER_AGENT_MARKERS = [
  'bot',
  'crawler',
  'spider',
  'slurp',
  'facebookexternalhit',
  'whatsapp',
  'skypeuripreview',
  'yandexmetrika',
  'yandexwebmaster',
] as const

export const UNKNOWN_CHANNEL_LABEL = 'Прямой заход / неизвестно'

/** `utm_source` names admins are asked to use (admin manual «Как ставить UTM-метки»). */
export const UTM_SOURCE_NAMES = ['telegram', 'vk', 'podcast', 'email', 'yandex-ads', 'partner-…', 'offline'] as const

/** Known channels: matched by `utm_source` alias, or by referrer host (the host itself or a subdomain). */
export const CHANNELS: { label: string; aliases: readonly string[]; hosts: readonly string[]; hostLabels?: readonly string[] }[] = [
  {
    label: 'Telegram',
    aliases: ['telegram', 'tg', 't.me'],
    hosts: ['t.me', 'telegram.org', 'telegram.me'],
  },
  {
    label: 'ВКонтакте',
    aliases: ['vk', 'vkontakte', 'vk.com'],
    hosts: ['vk.com', 'vk.ru', 'vkontakte.ru'],
  },
  {
    label: 'Поиск',
    aliases: ['yandex', 'google', 'search'],
    hosts: ['ya.ru', 'bing.com', 'duckduckgo.com'],
    /** `yandex.<any tld>`, `google.<any tld>` (e.g. yandex.com.tr, google.de). */
    hostLabels: ['yandex', 'google'],
  },
]

const MS_PER_HOUR = 60 * 60 * 1000

/** Counted first visits per client IP per hour (visitor-conversion D-1); over it the cookie is still set. */
export const VISIT_RATE_LIMIT = { maxRequests: 30, windowMs: MS_PER_HOUR } as const

/** Distinct (source, medium, campaign, referrerHost) keys per Moscow day before new keys overflow (D-2). */
export const MAX_VISIT_ROWS_PER_DAY = 500

/** Overflow bucket: "(" is outside UTM_VALUE_PATTERN, so no real mark can equal it. */
export const OVERFLOW_SOURCE = '(other)'
export const OVERFLOW_CHANNEL_LABEL = 'Прочие метки'
