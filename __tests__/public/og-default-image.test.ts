// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { statSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

// seo-part-8, SC10: the default share image is 1200×630 and small enough for messengers.

const FILE = path.join(process.cwd(), 'public', 'og', 'default.jpg')
const MAX_BYTES = 300 * 1024

describe('default share image', () => {
  it('is a 1200×630 JPEG', async () => {
    const { width, height, format } = await sharp(FILE).metadata()
    expect({ width, height, format }).toEqual({ width: 1200, height: 630, format: 'jpeg' })
  })

  it('is under 300 KB', () => {
    expect(statSync(FILE).size).toBeLessThan(MAX_BYTES)
  })
})
