import { BlockList, isIP } from 'node:net'

const IPV4 = 4
const IPV4_BITS = 32
const IPV6_BITS = 128

type Family = 'ipv4' | 'ipv6'

const familyOf = (address: string): Family | null => {
  const version = isIP(address)
  if (version === 0) return null
  return version === IPV4 ? 'ipv4' : 'ipv6'
}

const buildList = (entries: readonly string[]): BlockList => {
  const list = new BlockList()
  for (const entry of entries) {
    const [address, prefixText] = entry.split('/')
    const family = familyOf(address)
    if (!family) throw new Error(`Invalid IP range entry: ${entry}`)
    const prefix = prefixText === undefined ? (family === 'ipv4' ? IPV4_BITS : IPV6_BITS) : Number(prefixText)
    list.addSubnet(address, prefix, family)
  }
  return list
}

const cache = new WeakMap<readonly string[], BlockList>()

/**
 * True when `ip` is inside one of `entries` — CIDR ranges (`185.71.76.0/27`, `2a02:5180::/32`)
 * or single addresses. IPv4-mapped IPv6 (`::ffff:185.71.76.1`) matches IPv4 ranges.
 * Anything that is not an IP address (empty, `unknown`, a range) is never in range.
 */
export const isIpInRanges = (ip: string, entries: readonly string[]): boolean => {
  const family = familyOf(ip)
  if (!family) return false
  let list = cache.get(entries)
  if (!list) {
    list = buildList(entries)
    cache.set(entries, list)
  }
  return list.check(ip, family)
}
