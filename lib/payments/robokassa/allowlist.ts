import { isIpInRanges } from '@/lib/ipRanges'

/**
 * Addresses Robokassa sends ResultURL notifications from.
 * Source: https://docs.robokassa.ru/ru/notifications-and-redirects (checked 2026-12-24).
 */
export const ROBOKASSA_IP_ALLOWLIST: readonly string[] = ['185.59.216.65/32', '185.59.217.65/32']

export const isRobokassaIp = (ip: string): boolean => isIpInRanges(ip, ROBOKASSA_IP_ALLOWLIST)
