import { CHANNELS, OVERFLOW_CHANNEL_LABEL, OVERFLOW_SOURCE, UNKNOWN_CHANNEL_LABEL } from './constants'

/** Leading labels that don't change which site it is (`www.google.com`, `m.vk.com`). */
const NEUTRAL_HOST_PREFIXES = ['www.', 'm.'] as const

const stripPrefix = (host: string) => {
  const prefix = NEUTRAL_HOST_PREFIXES.find(p => host.startsWith(p))
  return prefix ? host.slice(prefix.length) : host
}

const channelForHost = (host: string): string | null => {
  const bare = stripPrefix(host)
  const firstLabel = bare.split('.')[0]
  const channel = CHANNELS.find(c =>
    c.hosts.some(h => bare === h || bare.endsWith(`.${h}`)) ||
    (bare.includes('.') && (c.hostLabels ?? []).includes(firstLabel)))
  return channel?.label ?? null
}

/**
 * Human channel for a stored source: a known UTM alias wins, then a known referrer host;
 * anything else is shown as it was recorded; nothing recorded → «Прямой заход / неизвестно».
 */
export const resolveChannel = ({ source, referrerHost }: { source: string | null; referrerHost: string | null }): string => {
  if (source === OVERFLOW_SOURCE) return OVERFLOW_CHANNEL_LABEL
  if (source) return CHANNELS.find(c => c.aliases.includes(source))?.label ?? source
  if (referrerHost) return channelForHost(referrerHost) ?? referrerHost
  return UNKNOWN_CHANNEL_LABEL
}
