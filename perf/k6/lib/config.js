// Shared by the k6 scripts and the Node runner. Plain ESM, no k6 imports, so Vitest can test it.

/** Production is never a load-test target, whatever flags are set. */
const PRODUCTION_HOSTS = ['birdwatching.moscow', 'www.birdwatching.moscow']

/** The app on this machine: directly, or from inside the k6 Docker container. */
const LOCAL_HOSTS = ['localhost', '127.0.0.1', 'host.docker.internal']

export const PROFILES = ['smoke', 'load']

/** 95% of page responses must be faster than this. */
export const PAGE_P95_MS = 500

/** 95% of checkout responses must be faster than this. */
export const CHECKOUT_P95_MS = 1000

export const isLocalHost = (host) => LOCAL_HOSTS.includes(String(host).toLowerCase())

/**
 * Host of a URL, lower-cased, without credentials, port or trailing dot.
 * A regex instead of `new URL()`: the same code runs inside k6.
 */
export const hostOf = (baseUrl) => {
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^/:?#]+)/i.exec(String(baseUrl ?? '').trim())
  return match ? match[1].toLowerCase().replace(/\.$/, '') : null
}

/**
 * Throws when a run would hit production, a blocked host, or would put heavy load on a remote server.
 * @param {{ baseUrl: string, scenario: 'browse' | 'checkout-rush', profile?: string,
 *           allowRemoteLoad?: boolean, blockedHosts?: string[] }} target
 */
export function assertTarget({ baseUrl, scenario, profile = 'smoke', allowRemoteLoad = false, blockedHosts = [] }) {
  if (!baseUrl) throw new Error('BASE_URL is required, e.g. http://host.docker.internal:3000')
  const host = hostOf(baseUrl)
  if (!host) throw new Error(`BASE_URL is not a valid URL: ${baseUrl}`)

  if (PRODUCTION_HOSTS.includes(host)) {
    throw new Error(`Refusing to load-test production (${host}). Use a local app or staging.`)
  }
  if (blockedHosts.map((h) => h.toLowerCase()).includes(host)) {
    throw new Error(`Refusing to load-test ${host}: it is in PERF_BLOCKED_HOSTS (blocked).`)
  }
  if (isLocalHost(host)) return

  if (scenario === 'checkout-rush') {
    throw new Error(`checkout-rush runs only against a local app (localhost / host.docker.internal), not ${host}.`)
  }
  if (profile === 'load' && !allowRemoteLoad) {
    throw new Error(
      `The load profile against ${host} needs PERF_ALLOW_REMOTE_LOAD=1 — staging shares the server with production; ` +
        'use it only before launch.',
    )
  }
}

/** Run settings from k6 `__ENV` or Node `process.env`. */
export function readConfig(env) {
  const profile = env.PROFILE || 'smoke'
  if (!PROFILES.includes(profile)) throw new Error(`PROFILE must be one of ${PROFILES.join(', ')}, got ${profile}`)
  return {
    baseUrl: (env.BASE_URL || '').replace(/\/+$/, ''),
    profile,
    allowRemoteLoad: env.PERF_ALLOW_REMOTE_LOAD === '1',
    blockedHosts: (env.PERF_BLOCKED_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean),
  }
}
