import { resolveChannel } from '@/lib/attribution/channels'
import { UNKNOWN_CHANNEL_LABEL } from '@/lib/attribution/constants'
import type { SourcesResult } from '@/types/analytics'

/** Campaign sub-table cap (decision O-5). */
export const CAMPAIGN_ROW_LIMIT = 20

export interface SourceOrder {
  source: string | null
  medium: string | null
  campaign: string | null
  referrerHost: string | null
  totalKopecks: number
}

interface Tally { orders: number; kopecks: number }

/** Part of the period's revenue; null when there is no revenue (shown as «—»). */
export const revenueShare = (kopecks: number, totalKopecks: number): number | null =>
  totalKopecks > 0 ? kopecks / totalKopecks : null

const byRevenueThenOrders = <T extends Tally>(key: (row: T) => string) => (a: T, b: T) =>
  b.kopecks - a.kopecks || b.orders - a.orders || key(a).localeCompare(key(b), 'ru')

const add = <K>(map: Map<K, Tally>, k: K, kopecks: number) => {
  const t = map.get(k) ?? { orders: 0, kopecks: 0 }
  map.set(k, { orders: t.orders + 1, kopecks: t.kopecks + kopecks })
}

/** Paid orders grouped by channel (share of revenue) and by campaign + channel (top 20). */
export const computeSources = (orders: SourceOrder[]): SourcesResult => {
  const channels = new Map<string, Tally>()
  const campaigns = new Map<string, Tally & { campaign: string; channel: string }>()
  let totalKopecks = 0

  for (const o of orders) {
    const channel = resolveChannel(o)
    totalKopecks += o.totalKopecks
    add(channels, channel, o.totalKopecks)
    if (o.campaign) {
      const key = `${o.campaign}\u0000${channel}`
      const t = campaigns.get(key) ?? { campaign: o.campaign, channel, orders: 0, kopecks: 0 }
      campaigns.set(key, { ...t, orders: t.orders + 1, kopecks: t.kopecks + o.totalKopecks })
    }
  }

  const channelRows = [...channels].map(([label, t]) => ({
    label,
    ...t,
    share: revenueShare(t.kopecks, totalKopecks),
  })).sort(byRevenueThenOrders(r => r.label))

  const campaignRows = [...campaigns.values()]
    .sort(byRevenueThenOrders(r => `${r.campaign} ${r.channel}`))
    .map(({ campaign, channel, orders: n, kopecks }) => ({ campaign, channel, orders: n, kopecks }))

  return {
    channels: channelRows,
    campaigns: campaignRows.slice(0, CAMPAIGN_ROW_LIMIT),
    campaignsTotal: campaignRows.length,
    totalKopecks,
    unknownOrders: channels.get(UNKNOWN_CHANNEL_LABEL)?.orders ?? 0,
    orders: orders.length,
  }
}
