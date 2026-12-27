// Recompress the original images in public/ so the repo, deploys and the first
// (uncached) next/image request stay light. Visitors are always served resized
// WebP by next/image; this only shrinks the source files it encodes from.
//
//   node scripts/compress-public-images.mjs            # rewrite files in place
//   node scripts/compress-public-images.mjs --dry-run  # only report savings
//
// JPEG: capped at MAX_SIDE px on the long side, mozjpeg quality JPEG_QUALITY.
// PNG: lossless recompression only, same dimensions — the transparent bird cutouts
// are exported at 2× on purpose and their sizes are read from the files.
// A file is rewritten only when the result is smaller; git keeps the originals.
//
// Every path comes from walking the fixed ROOT folder, never from user input.
/* eslint-disable security/detect-non-literal-fs-filename */
import sharp from 'sharp'
import { readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'public'
const MAX_SIDE = 2560
const JPEG_QUALITY = 80
const PNG_COMPRESSION_LEVEL = 9
/** Files below this are already small; re-encoding them gains nothing. */
const MIN_BYTES = 150 * 1024
const BYTES_PER_MB = 1024 * 1024

const dryRun = process.argv.includes('--dry-run')

const listFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? listFiles(path) : [path]
  })

const encode = (input, isJpeg) =>
  isJpeg
    ? sharp(input)
        .rotate() // apply EXIF orientation before metadata is stripped
        .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
        .toBuffer()
    : sharp(input).png({ compressionLevel: PNG_COMPRESSION_LEVEL, effort: 10, adaptiveFiltering: true }).toBuffer()

let before = 0
let after = 0

for (const path of listFiles(ROOT).filter((p) => /\.(jpe?g|png)$/i.test(p))) {
  const input = readFileSync(path)
  if (input.length < MIN_BYTES) continue

  const output = await encode(input, /\.jpe?g$/i.test(path))
  const kept = output.length < input.length ? output : input
  before += input.length
  after += kept.length

  if (kept === output) {
    if (!dryRun) writeFileSync(path, output)
    console.log(`${(input.length / 1024).toFixed(0)} KB → ${(output.length / 1024).toFixed(0)} KB  ${path}`)
  }
}

console.log(`\n${dryRun ? '[dry run] ' : ''}${(before / BYTES_PER_MB).toFixed(1)} MB → ${(after / BYTES_PER_MB).toFixed(1)} MB`)
