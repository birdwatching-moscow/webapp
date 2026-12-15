import { isIpInRanges } from '@/lib/ipRanges'

// Source: https://yookassa.ru/developers/using-api/webhooks [checked 2026-12-15 — verify against
// the current page before going live; a stale list rejects real payment notifications].
export const YOOKASSA_IP_ALLOWLIST: readonly string[] = [
  '185.71.76.0/27',
  '185.71.77.0/27',
  '77.75.153.0/25',
  '77.75.156.11/32',
  '77.75.156.35/32',
  '77.75.154.128/25',
  '2a02:5180::/32',
]

/** True when `ip` belongs to one of ЮKassa's notification ranges. */
export const isYooKassaIp = (ip: string): boolean => isIpInRanges(ip, YOOKASSA_IP_ALLOWLIST)
