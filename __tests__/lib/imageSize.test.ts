import { describe, it, expect } from 'vitest'
import path from 'path'
import { parsePngSize, readPngSize } from '@/lib/imageSize'

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** Minimal PNG header: signature + IHDR length/type + width + height. */
const pngHeader = (width: number, height: number) => {
  const buf = new Uint8Array(24)
  buf.set(PNG_SIGNATURE, 0)
  buf.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8) // IHDR chunk
  new DataView(buf.buffer).setUint32(16, width)
  new DataView(buf.buffer).setUint32(20, height)
  return buf
}

describe('parsePngSize', () => {
  it('reads width and height from a PNG header', () => {
    expect(parsePngSize(pngHeader(1466, 818))).toEqual({ width: 1466, height: 818 })
  })

  it('returns null for a file that is not a PNG', () => {
    const jpeg = new Uint8Array(24)
    jpeg.set([0xff, 0xd8, 0xff, 0xe0], 0)
    expect(parsePngSize(jpeg)).toBeNull()
  })

  it('returns null for a truncated header', () => {
    expect(parsePngSize(pngHeader(10, 10).slice(0, 20))).toBeNull()
  })
})

describe('readPngSize', () => {
  it('reads the size of a real PNG on disk', () => {
    const file = path.join(process.cwd(), 'public', 'hero-footer-birds', 'hero-robin.png')
    expect(readPngSize(file)).toEqual({ width: 1466, height: 818 })
  })

  it('returns null when the file does not exist', () => {
    expect(readPngSize(path.join(process.cwd(), 'public', 'no-such-bird.png'))).toBeNull()
  })
})
