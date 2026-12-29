// Advice about a game's cover, as a catalogue shows it: warnings only, nothing here fails a check or
// stops an export. That the cover exists and is a png, jpg or webp is coverFinding's (package.js).
import { CODES, makeFinding } from './findings.js'
import { extensionOf } from './spec.js'
import { COVER_EXTENSIONS } from './package.js'

/** The size suggested for a cover: a 1920x1080 WebP is usually about half of it. */
export const COVER_BYTES = 300 * 1024
/** MotionPad Plaza refuses a package whose cover is larger than this; the package itself is fine elsewhere. */
export const PLAZA_COVER_BYTES = 5 * 1024 * 1024
const COVER_SHAPE = 16 / 9
// The share of a cover that may fall outside the 16:9 box it is cut to fill. 2% is at most 1% on
// each of two sides (11 of 1080 lines), which nobody misses, and it takes in the sizes picture tools
// give when asked for 16:9, such as 1792x1024 and 1344x768 (1.6%).
const COVER_CUT = 0.02

function pngSize(b) {
  return b.toString('latin1', 12, 16) === 'IHDR' ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null
}

function jpegSize(b) {
  let at = 2
  while (b[at] === 0xff) {
    while (b[at] === 0xff) at++
    const marker = b[at]
    // Start-of-frame markers; 0xc4, 0xc8 and 0xcc in the same range are tables.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: b.readUInt16BE(at + 6), height: b.readUInt16BE(at + 4) }
    const length = b.readUInt16BE(at + 1)
    if (length < 2) return null
    at += 1 + length
  }
  return null
}

function webpSize(b) {
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 }
  if (kind === 'VP8L' && b[20] === 0x2f) {
    const bits = b.readUInt32LE(21)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (kind === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  return null
}

/** { width, height } of a PNG, JPEG or WebP, from its first bytes and not its name; null when they do not say. */
export function imageSize(bytes) {
  let size = null
  try {
    if (bytes.readUInt32BE(0) === 0x89504e47) size = pngSize(bytes)
    else if (bytes.readUInt16BE(0) === 0xffd8) size = jpegSize(bytes)
    else if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') size = webpSize(bytes)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
  return size && size.width > 0 && size.height > 0 ? size : null
}

/**
 * The advice for a cover: `cover` as game.json or the manifest names it, `files` the packed files
 * (Map of path to bytes). A cover the errors already speak about gets none.
 */
export function coverAdvice(cover, files) {
  if (cover === undefined) return [makeFinding('W_NO_COVER', 'the game has no cover: a catalogue shows an empty place where its picture goes')]
  const bytes = files.get(cover)
  if (!bytes || !COVER_EXTENSIONS.includes(extensionOf(cover))) return []
  const found = []
  const size = imageSize(bytes)
  if (!size) {
    found.push(makeFinding('W_COVER_RATIO', `cover ${cover}: its width and height cannot be read, so its shape is not known; is it a whole PNG, JPEG or WebP picture?`, { file: cover }))
  } else {
    const shape = size.width / size.height
    const cut = 1 - Math.min(shape / COVER_SHAPE, COVER_SHAPE / shape)
    if (cut > COVER_CUT) found.push(makeFinding('W_COVER_RATIO', `cover ${cover} is ${size.width}x${size.height}: covers are shown at 16:9 and cut to fill it, so about ${Math.round(cut * 100)}% of the picture is not seen`, { file: cover }))
  }
  if (bytes.length > COVER_BYTES) {
    const refused = bytes.length > PLAZA_COVER_BYTES
    const why = `under 300 KB is suggested, because everyone who browses a catalogue downloads it${refused ? `, and MotionPad Plaza refuses a package whose cover is over 5 MB (${PLAZA_COVER_BYTES} bytes)` : ''}`
    found.push(makeFinding('W_COVER_LARGE', `cover ${cover} is ${Math.ceil(bytes.length / 1024)} KB; ${why}`, { file: cover, ...(refused ? { next: `Make it smaller before you upload the game to MotionPad Plaza. ${CODES.W_COVER_LARGE.next}` } : {}) }))
  }
  return found
}
