import { describe, it, expect, vi, afterEach } from 'vitest'

// seo-part-8, SC9: metadataBase comes from APP_URL; the root layout has a default share preview.

vi.mock('@/lib/auth', () => ({ auth: vi.fn() }))
vi.mock('@/components/Providers', () => ({ Providers: () => null }))

type OgImage = { url: string }

const loadMetadata = async () => {
  vi.resetModules()
  const { metadata } = await import('@/app/layout')
  return metadata
}

afterEach(() => vi.unstubAllEnvs())

describe('root layout metadata', () => {
  it('builds metadataBase from APP_URL', async () => {
    vi.stubEnv('APP_URL', 'https://birdwatching.moscow')
    const metadata = await loadMetadata()
    expect(metadata.metadataBase).toBeInstanceOf(URL)
    expect(metadata.metadataBase?.href).toBe('https://birdwatching.moscow/')
  })

  it('follows APP_URL on staging', async () => {
    vi.stubEnv('APP_URL', 'https://staging.birdwatching.moscow/')
    const metadata = await loadMetadata()
    expect(metadata.metadataBase?.origin).toBe('https://staging.birdwatching.moscow')
  })

  it('has a default Open Graph preview with the default image', async () => {
    vi.stubEnv('APP_URL', 'https://birdwatching.moscow')
    const metadata = await loadMetadata()
    expect(metadata.openGraph).toMatchObject({ siteName: 'Birdwatching Moscow', locale: 'ru_RU', type: 'website' })
    const images = metadata.openGraph?.images
    const first = (Array.isArray(images) ? images[0] : images) as OgImage
    expect(first.url).toBe('/og/default.jpg')
  })
})
