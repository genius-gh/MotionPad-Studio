// Checks a PNG file's structure without decoding any pixels: the signature, the header with
// its sizes, every chunk's length and checksum up to IEND, and nothing after IEND. The limits
// are for game screenshots; a larger picture is refused, not shrunk.
import { crc32 } from 'node:zlib'

export const MAX_WIDTH = 8192
export const MAX_HEIGHT = 8192
export const MAX_PIXELS = 16_000_000

const MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
const isLetters = (b) => b.every(c => (c >= 65 && c <= 90) || (c >= 97 && c <= 122))

/** { width, height } for a well-formed PNG within the limits, otherwise null. */
export function validatePng(data) {
  if (!Buffer.isBuffer(data) || data.length < 57 || !data.subarray(0, 8).equals(MAGIC)) return null
  let at = 8
  let width = 0
  let height = 0
  let colour = -1
  let first = true
  let idat = false
  let plte = false
  while (at + 12 <= data.length) {
    const length = data.readUInt32BE(at)
    const type = data.subarray(at + 4, at + 8)
    if (length > 0x7fffffff || !isLetters(type) || at + 12 + length > data.length) return null
    const name = type.toString('latin1')
    const body = data.subarray(at + 8, at + 8 + length)
    if (crc32(data.subarray(at + 4, at + 8 + length)) !== data.readUInt32BE(at + 8 + length)) return null
    if (first) {
      if (name !== 'IHDR' || length !== 13) return null
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      colour = body[9]
      if (width < 1 || height < 1 || width > MAX_WIDTH || height > MAX_HEIGHT || width * height > MAX_PIXELS) return null
      if (!DEPTHS[colour]?.includes(body[8]) || body[10] !== 0 || body[11] !== 0 || body[12] > 1) return null
      first = false
    } else if (name === 'IHDR') return null
    else if (name === 'PLTE') plte = true
    else if (name === 'IDAT') idat = true
    else if (name === 'IEND') {
      if (length !== 0 || !idat || (colour === 3 && !plte)) return null
      return at + 12 === data.length ? { width, height } : null
    }
    at += 12 + length
  }
  return null
}
