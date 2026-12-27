// Guards the original images in public/: a heavy file bloats the repo and deploys,
// and makes the first uncached next/image request re-encode it. Runs in CI via
// `pnpm test:run`. Fix a failure with: node scripts/compress-public-images.mjs
//
// Every path comes from walking the fixed public/ folder, never from user input.
/* eslint-disable security/detect-non-literal-fs-filename */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const PUBLIC_DIR = join(process.cwd(), 'public')
const BYTES_PER_KB = 1024
const MAX_IMAGE_KB = 1024
const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif|avif)$/i

/**
 * Files allowed above the limit, each capped at its own size so it cannot grow.
 * Keep this list short and give a reason for every entry.
 */
const EXCEPTIONS_KB: Record<string, number> = {
  // Transparent desktop hero cutout, exported at 2× on purpose; PNG is only compressed losslessly
  'hero-footer-birds/kingfisher.png': 1040,
}

const listImages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return listImages(path)
    return IMAGE_EXTENSION.test(name) ? [path] : []
  })

describe('public/ images', () => {
  it(`are at most ${MAX_IMAGE_KB} KB each (run scripts/compress-public-images.mjs)`, () => {
    const tooLarge = listImages(PUBLIC_DIR)
      .map((path) => ({
        file: relative(PUBLIC_DIR, path).split(sep).join('/'),
        kb: Math.ceil(statSync(path).size / BYTES_PER_KB),
      }))
      .filter(({ file, kb }) => kb > (EXCEPTIONS_KB[file] ?? MAX_IMAGE_KB))
      .map(({ file, kb }) => `${file}: ${kb} KB`)

    expect(tooLarge).toEqual([])
  })
})
