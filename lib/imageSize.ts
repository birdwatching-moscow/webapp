import { closeSync, openSync, readSync } from 'fs'

export type PixelSize = { width: number; height: number }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** Signature (8) + IHDR length (4) + type (4) + width (4) + height (4). */
const PNG_HEADER_BYTES = 24
const WIDTH_OFFSET = 16
const HEIGHT_OFFSET = 20

/** Width and height from the first bytes of a PNG, or null if it isn't one. */
export const parsePngSize = (header: Uint8Array): PixelSize | null => {
  if (header.length < PNG_HEADER_BYTES) return null
  if (!PNG_SIGNATURE.every((byte, i) => header[i] === byte)) return null
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength)
  return { width: view.getUint32(WIDTH_OFFSET), height: view.getUint32(HEIGHT_OFFSET) }
}

/** Reads only the PNG header from disk — no image decoding. */
export const readPngSize = (filePath: string): PixelSize | null => {
  let fd: number | null = null
  try {
    fd = openSync(filePath, 'r')
    const header = new Uint8Array(PNG_HEADER_BYTES)
    const read = readSync(fd, header, 0, PNG_HEADER_BYTES, 0)
    return parsePngSize(header.subarray(0, read))
  } catch {
    return null
  } finally {
    if (fd !== null) closeSync(fd)
  }
}
