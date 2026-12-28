import { describe, it, expect } from 'vitest'
import nextConfig from '@/next.config'

// next/image serves the first format in this list that the browser's Accept header allows:
// AVIF (about 20% smaller) for browsers that support it, WebP for the rest.

describe('nextConfig.images.formats', () => {
  it('prefers AVIF and falls back to WebP', () => {
    expect(nextConfig.images?.formats).toEqual(['image/avif', 'image/webp'])
  })
})
