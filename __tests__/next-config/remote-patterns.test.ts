import { describe, it, expect } from 'vitest'
import nextConfig from '@/next.config'

// Object storage for uploads, plus the reserved example.com host used by seed data
const ALLOWED_HOSTS = ['storage.yandexcloud.net', 'placeholder.example.com']

const patterns = () => {
  const list = nextConfig.images?.remotePatterns ?? []
  return list.filter((p): p is Exclude<typeof p, URL> => !(p instanceof URL))
}

describe('nextConfig.images.remotePatterns', () => {
  it('defines remotePatterns', () => {
    expect(nextConfig.images?.remotePatterns).toBeDefined()
  })

  it('allows only the known hosts', () => {
    expect(patterns().map(p => p.hostname).sort()).toEqual([...ALLOWED_HOSTS].sort())
  })

  it('includes storage.yandexcloud.net', () => {
    expect(patterns().map(p => p.hostname)).toContain('storage.yandexcloud.net')
  })

  it('no pattern uses a wildcard hostname', () => {
    patterns().forEach(p => expect(p.hostname).not.toContain('*'))
  })

  it('every pattern uses https', () => {
    patterns().forEach(p => expect(p.protocol).toBe('https'))
  })
})
