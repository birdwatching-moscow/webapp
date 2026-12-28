import { describe, it, expect } from 'vitest'
import { coverCrop } from '@/utils/coverCrop'

// The admin upload crops a photo to the target aspect ratio around its centre (like CSS
// object-fit: cover) and scales it down to the target size, but never scales it up.

describe('coverCrop', () => {
  it('scales a large photo of the same ratio down to the target', () => {
    expect(coverCrop(4000, 3000, 1600, 1200)).toEqual({ sx: 0, sy: 0, sw: 4000, sh: 3000, width: 1600, height: 1200 })
  })

  it('crops the sides of a wide photo, keeping the centre', () => {
    expect(coverCrop(6000, 3000, 1600, 1200)).toEqual({ sx: 1000, sy: 0, sw: 4000, sh: 3000, width: 1600, height: 1200 })
  })

  it('crops the top and bottom of a tall photo, keeping the centre', () => {
    expect(coverCrop(3000, 4000, 1600, 1200)).toEqual({ sx: 0, sy: 875, sw: 3000, sh: 2250, width: 1600, height: 1200 })
  })

  it('does not upscale a photo smaller than the target', () => {
    expect(coverCrop(800, 600, 1600, 1200)).toEqual({ sx: 0, sy: 0, sw: 800, sh: 600, width: 800, height: 600 })
  })

  it('crops a small photo to the ratio at its own resolution', () => {
    expect(coverCrop(1000, 500, 1600, 1200)).toEqual({ sx: 167, sy: 0, sw: 667, sh: 500, width: 667, height: 500 })
  })

  it('returns the target exactly when the photo is the target size', () => {
    expect(coverCrop(1600, 1200, 1600, 1200)).toEqual({ sx: 0, sy: 0, sw: 1600, sh: 1200, width: 1600, height: 1200 })
  })

  it('works for square targets', () => {
    expect(coverCrop(1200, 800, 200, 200)).toEqual({ sx: 200, sy: 0, sw: 800, sh: 800, width: 200, height: 200 })
  })
})
