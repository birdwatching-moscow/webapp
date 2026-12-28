import { resolveChannel } from '@/lib/attribution/channels'
import { UNKNOWN_CHANNEL_LABEL } from '@/lib/attribution/constants'
import type { SourcesResult, VisitorFigures } from '@/types/analytics'

/** Campaign sub-table cap (decision O-5). */
export const CAMPAIGN_ROW_LIMIT = 20

export interface SourceOrder {
  source: string | null
  medium: string | null
  campaign: string | null
  referrerHost: string | null
  totalKopecks: number
}

/** Counted visitors for one stored key (`''` already read back as null). */
export interface SourceVisitRow {
  source: string | null
  medium: string | null
  campaign: string | null
  referrerHost: string | null
  visitors: number
}

interface Tally { orders: number; kopecks: number; visitors: number }

/** Part of the period's revenue; null when there is no revenue (shown as «—»). */
export const revenueShare = (kopecks: number, totalKopecks: number): number | null =>
  totalKopecks > 0 ? kopecks / totalKopecks : null

/** Visitors and paid orders ÷ visitors; the unknown channel is never counted, so both are null there. */
const visitorFigures = (label: string, t: Tally): VisitorFigures =>
  label === UNKNOWN_CHANNEL_LABEL
    ? { visitors: null, conversion: null }
    : { visitors: t.visitors, conversion: t.visitors > 0 ? t.orders / t.visitors : null }

type Ranked = { orders: number; kopecks: number; visitors: number | null }

const byRevenueThenVisitors = <T extends Ranked>(key: (row: T) => string) => (a: T, b: T) =>
  b.kopecks - a.kopecks ||
  (b.visitors ?? 0) - (a.visitors ?? 0) ||
  b.orders - a.orders ||
  key(a).localeCompare(key(b), 'ru')

const EMPTY_TALLY: Tally = { orders: 0, kopecks: 0, visitors: 0 }

const bump = <K>(map: Map<K, Tally>, k: K, add: Partial<Tally>) => {
  const t = map.get(k) ?? EMPTY_TALLY
  map.set(k, {
    orders: t.orders + (add.orders ?? 0),
    kopecks: t.kopecks + (add.kopecks ?? 0),
    visitors: t.visitors + (add.visitors ?? 0),
  })
}

const campaignKey = (campaign: string, channel: string) => `${campaign}\u0000${channel}`

/**
 * Paid orders and counted visitors grouped by channel (share of revenue, conversion) and by
 * campaign + channel (top 20). Rows with visitors but no orders are included.
 */
export const computeSources = (orders: SourceOrder[], visits: SourceVisitRow[] = []): Omit<SourcesResult, 'countingStartedOn'> => {
  const channels = new Map<string, Tally>()
  const campaigns = new Map<string, Tally>()
  const campaignNames = new Map<string, { campaign: string; channel: string }>()
  let totalKopecks = 0

  const addCampaign = (campaign: string | null, channel: string, add: Partial<Tally>) => {
    if (!campaign) return
    const key = campaignKey(campaign, channel)
    campaignNames.set(key, { campaign, channel })
    bump(campaigns, key, add)
  }

  for (const o of orders) {
    const channel = resolveChannel(o)
    totalKopecks += o.totalKopecks
    const add = { orders: 1, kopecks: o.totalKopecks }
    bump(channels, channel, add)
    addCampaign(o.campaign, channel, add)
  }
  for (const v of visits) {
    const channel = resolveChannel(v)
    bump(channels, channel, { visitors: v.visitors })
    addCampaign(v.campaign, channel, { visitors: v.visitors })
  }

  const channelRows = [...channels].map(([label, t]) => ({
    label,
    orders: t.orders,
    kopecks: t.kopecks,
    share: revenueShare(t.kopecks, totalKopecks),
    ...visitorFigures(label, t),
  })).sort(byRevenueThenVisitors(r => r.label))

  const campaignRows = [...campaigns].map(([key, t]) => {
    const { campaign, channel } = campaignNames.get(key)!
    return { campaign, channel, orders: t.orders, kopecks: t.kopecks, ...visitorFigures(channel, t) }
  }).sort(byRevenueThenVisitors(r => `${r.campaign} ${r.channel}`))

  return {
    channels: channelRows,
    campaigns: campaignRows.slice(0, CAMPAIGN_ROW_LIMIT),
    campaignsTotal: campaignRows.length,
    totalKopecks,
    unknownOrders: channels.get(UNKNOWN_CHANNEL_LABEL)?.orders ?? 0,
    orders: orders.length,
  }
}
