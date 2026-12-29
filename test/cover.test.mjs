// Advice about the cover: none, not 16:9, or large. It never fails a check and never stops an export.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { COVER_BYTES, coverAdvice, imageSize, PLAZA_COVER_BYTES } from '../src/core/cover.js'
import { CODES } from '../src/core/findings.js'
import { collectPackage, coverFinding, readProjectConfig } from '../src/core/package.js'

const EXAMPLES = new URL('../examples/', import.meta.url)

// Only the headers: what gives a picture its size is in the first bytes of all three types.
function png(w, h, bytes = 64) {
  const b = Buffer.alloc(Math.max(bytes, 33))
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}
function jpeg(w, h, { sof = 0xc0 } = {}) {
  const app = Buffer.alloc(20)
  app.writeUInt16BE(0xffe0, 0)
  app.writeUInt16BE(18, 2)
  const table = Buffer.from([0xff, 0xff, 0xc4, 0x00, 0x04, 0x99, 0x99])
  const frame = Buffer.alloc(19)
  frame.writeUInt16BE(0xff00 | sof, 0)
  frame.writeUInt16BE(17, 2)
  frame[4] = 8
  frame.writeUInt16BE(h, 5)
  frame.writeUInt16BE(w, 7)
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app, table, frame, Buffer.from([0xff, 0xd9])])
}
function webp(kind, w, h) {
  const b = Buffer.alloc(40)
  b.write('RIFF', 0, 'latin1')
  b.writeUInt32LE(32, 4)
  b.write(`WEBP${kind}`, 8, 'latin1')
  b.writeUInt32LE(20, 16)
  if (kind === 'VP8 ') {
    Buffer.from([0x9d, 0x01, 0x2a]).copy(b, 23)
    b.writeUInt16LE(w, 26)
    b.writeUInt16LE(h, 28)
  } else if (kind === 'VP8L') {
    b[20] = 0x2f
    b.writeUInt32LE(((w - 1) | ((h - 1) << 14)) >>> 0, 21)
  } else {
    b.writeUIntLE(w - 1, 24, 3)
    b.writeUIntLE(h - 1, 27, 3)
  }
  return b
}
const advice = (name, bytes) => coverAdvice(name, new Map([[name, bytes]]))
const codes = (name, bytes) => advice(name, bytes).map(f => f.code)

test('the size of a PNG, a JPEG and the three kinds of WebP is read from their headers', () => {
  assert.deepEqual(imageSize(png(1920, 1080)), { width: 1920, height: 1080 })
  for (const sof of [0xc0, 0xc2]) assert.deepEqual(imageSize(jpeg(1366, 768, { sof })), { width: 1366, height: 768 })
  for (const kind of ['VP8 ', 'VP8L', 'VP8X']) assert.deepEqual(imageSize(webp(kind, 1920, 1080)), { width: 1920, height: 1080 }, kind)
})

test('bytes that are not a picture, or are cut short anywhere, give no size and never throw', () => {
  for (const whole of [png(16, 9), jpeg(16, 9), webp('VP8 ', 16, 9), webp('VP8L', 16, 9), webp('VP8X', 16, 9)]) {
    for (let n = 0; n < whole.length; n++) assert.doesNotThrow(() => imageSize(whole.subarray(0, n)))
  }
  const endless = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe0, 0x00, 0x00])])
  for (const bytes of [Buffer.alloc(0), Buffer.from('<svg/>'), endless, Buffer.alloc(100, 0xff), png(0, 9)]) assert.equal(imageSize(bytes), null)
})

test('a 16:9 cover is quiet, with the sizes image tools give for 16:9; one that loses a visible strip is not', () => {
  for (const [w, h] of [[1920, 1080], [960, 540], [1366, 768], [854, 480], [1920, 1088], [1792, 1024], [1344, 768], [1456, 816]]) assert.deepEqual(codes('c.png', png(w, h)), [], `${w}x${h}`)
  for (const [w, h] of [[1280, 800], [1024, 768], [1200, 630], [1536, 1024], [1200, 1200], [1080, 1920], [1920, 1040]]) assert.deepEqual(codes('c.png', png(w, h)), ['W_COVER_RATIO'], `${w}x${h}`)
  assert.match(advice('c.png', png(1200, 1200))[0].message, /c\.png is 1200x1200: .*16:9.* 44% /)
  assert.match(advice('c.png', Buffer.from('not a picture'))[0].message, /cannot be read/)
})

test('a cover up to 300 KB is quiet, one byte more is not', () => {
  assert.equal(COVER_BYTES, 300 * 1024)
  assert.deepEqual(codes('c.png', png(1920, 1080, COVER_BYTES)), [])
  const [f] = advice('c.png', png(1920, 1080, COVER_BYTES + 1))
  assert.equal(f.code, 'W_COVER_LARGE')
  assert.match(f.message, /c\.png is 301 KB; .*under 300 KB/)
  assert.deepEqual(codes('c.png', png(1200, 1200, COVER_BYTES + 1)), ['W_COVER_RATIO', 'W_COVER_LARGE'])
})

test('a cover over 5 MB is the same warning and also says that MotionPad Plaza refuses it; exactly 5 MB is only large', () => {
  assert.equal(PLAZA_COVER_BYTES, 5 * 1024 * 1024)
  const [most] = advice('c.png', png(1920, 1080, PLAZA_COVER_BYTES))
  assert.equal(most.code, 'W_COVER_LARGE')
  assert.doesNotMatch(most.message + most.next, /Plaza/)
  const over = advice('c.png', png(1920, 1080, PLAZA_COVER_BYTES + 1))
  assert.deepEqual(over.map(f => [f.code, f.severity]), [['W_COVER_LARGE', 'warning']])
  assert.match(over[0].message, /c\.png is 5121 KB; .*MotionPad Plaza refuses a package whose cover is over 5 MB \(5242880 bytes\)/)
  assert.match(over[0].next, /^Make it smaller before you upload the game to MotionPad Plaza\. Save it as WebP .* The game exports as it is\.$/)
})

test('no cover is one warning; a cover the errors already speak about gets no advice on top', () => {
  assert.deepEqual(coverAdvice(undefined, new Map()).map(f => [f.code, f.severity]), [['W_NO_COVER', 'warning']])
  assert.deepEqual(coverAdvice('gone.png', new Map()), [])
  assert.deepEqual(codes('c.svg', Buffer.from('<svg/>')), [])
  assert.equal(coverFinding('gone.png', []).code, 'E_COVER_MISSING')
  for (const code of ['W_NO_COVER', 'W_COVER_RATIO', 'W_COVER_LARGE']) assert.equal(CODES[code].severity, 'warning')
})

test('the covers of the five examples get no advice', () => {
  const names = readdirSync(EXAMPLES).filter(name => existsSync(new URL(`${name}/game.json`, EXAMPLES)))
  assert.equal(names.length, 5)
  for (const name of names) {
    const { cover, build } = JSON.parse(readFileSync(new URL(`${name}/game.json`, EXAMPLES), 'utf8'))
    const bytes = readFileSync(new URL(`${name}/${build.static}/${cover}`, EXAMPLES))
    assert.deepEqual(imageSize(bytes), { width: 1920, height: 1080 }, name)
    assert.deepEqual(coverAdvice(cover, new Map([[cover, bytes]])), [], name)
  }
})

test('a project with any of the three still collects into a package', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-cover-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  writeFileSync(join(dir, 'dist', 'c.png'), png(1200, 1200, COVER_BYTES * 2))
  for (const cover of [undefined, 'c.png']) {
    writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'c', title: 'C', version: '1.0.0', entry: 'index.html', tags: ['arcade'], cover }))
    assert.equal((await collectPackage(await readProjectConfig(dir))).manifest.cover, cover)
  }
})
