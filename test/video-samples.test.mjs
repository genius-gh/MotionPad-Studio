// The judge of preview videos on files that others made: what a publishing service accepts is never
// refused, and what it refuses is refused for the same reason (test/vectors/preview-video/index.json).
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { closeBrowser, holdings, launchBrowser } from '../src/core/check.js'
import { checkVideo, fileFindings, videoFacts } from '../src/core/video-check.js'
import { readMp4 } from '../src/core/video-mp4.js'
import { chrome } from './helpers.mjs'

const HERE = new URL('./vectors/preview-video/', import.meta.url)
const INDEX = JSON.parse(readFileSync(new URL('index.json', HERE), 'utf8'))
const bytesOf = (file) => readFileSync(new URL(file, HERE))
const found = (bytes) => fileFindings(readMp4(bytes), bytes.length).map(f => f.code)

test('the samples are the ones that were copied, all of them', () => {
  assert.deepEqual(INDEX.files.map(f => f.file).sort(), readdirSync(HERE).filter(n => n.endsWith('.mp4')).sort())
  for (const { file, sha256 } of INDEX.files) assert.equal(createHash('sha256').update(bytesOf(file)).digest('hex'), sha256, file)
  assert.ok(INDEX.files.filter(f => f.code === null).length >= 14)
})

for (const { file, code } of INDEX.files) test(`${file}: ${code ?? 'accepted'}`, () => { assert.deepEqual(found(bytesOf(file)), code ? [code] : []) })

test('an ordinary x264 file, whose pictures are shown in another order than they are stored, is as long as it plays', () => {
  for (const [file, seconds] of [['ok-720p-silent.mp4', 5], ['ok-854x480.mp4', 5], ['ok-64bit-fields.mp4', 5], ['ok-15s-30fps.mp4', 15], ['ok-studio-layout-aac.mp4', 10], ['ok-studio-layout-opus.mp4', 10]]) assert.equal(videoFacts(readMp4(bytesOf(file))).seconds, seconds, file)
})

/** `file` with the 32-bit number at `offset` from the name of its box set. nth: which box of that name. */
const with32 = (file, name, offset, value, { nth = 0 } = {}) => {
  const bytes = bytesOf(file)
  let at = -1
  for (let i = 0; i <= nth; i++) at = bytes.indexOf(name, at + 1)
  assert.ok(at > 0, name)
  bytes.writeUInt32BE(value >>> 0, at + 4 + offset)
  return bytes
}
const PLAIN = 'ok-720p-silent.mp4'

test('rules the samples do not touch, one number changed in an accepted file', () => {
  assert.deepEqual(found(with32(PLAIN, 'stts', 0, 0)), [], 'the change of nothing changes nothing')
  // The matrix of the track: scaled, and moved to the side.
  assert.deepEqual(found(with32(PLAIN, 'tkhd', 40, 0x8000)), ['E_VIDEO_SHAPE'])
  assert.deepEqual(found(with32(PLAIN, 'tkhd', 64, 0x10000)), ['E_VIDEO_SHAPE'])
  // The size of the track is another than that of its pictures.
  assert.deepEqual(found(with32(PLAIN, 'tkhd', 76, 640 * 65536)), ['E_VIDEO_SHAPE'])
  assert.deepEqual(found(with32(PLAIN, 'pasp', 0, 2)), ['E_VIDEO_SHAPE'])
  // The edit list plays a part of what is there, or plays it at half the speed.
  const cut = bytesOf(PLAIN)
  const start = cut.readUInt32BE(cut.indexOf('elst') + 4 + 12)
  const scale = cut.readUInt32BE(cut.indexOf('mdhd') + 4 + 12)
  assert.deepEqual(found(with32(PLAIN, 'elst', 12, start + scale)), ['E_VIDEO_LENGTH'])
  assert.deepEqual(found(with32(PLAIN, 'elst', 16, 0x8000)), ['E_VIDEO_LENGTH'])
  // avc3 keeps its description among the pictures, where not every phone looks for it.
  const avc3 = bytesOf(PLAIN)
  avc3.write('avc3', avc3.indexOf('avc1', avc3.indexOf('stsd')))
  assert.deepEqual(found(avc3), ['E_VIDEO_PICTURE_CODEC'])
})

test('the length is said in every place within a quarter of a second, and no nearer', () => {
  const scale = bytesOf(PLAIN).readUInt32BE(bytesOf(PLAIN).indexOf('mvhd') + 4 + 12)
  for (const [seconds, wanted] of [[5.2, []], [4.8, []], [5.3, ['E_VIDEO_LENGTH']], [4.7, ['E_VIDEO_LENGTH']]]) assert.deepEqual(found(with32(PLAIN, 'mvhd', 16, Math.round(seconds * scale))), wanted, `${seconds} s in the head of the movie`)
})

test('what is accepted is played by the browser too, and nothing but its pictures can be wrong', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const { chromium } = await import('playwright-core')
  const browser = await launchBrowser(chromium, { args: ['--mute-audio'] })
  const held = await holdings(browser)
  try {
    for (const { file } of INDEX.files.filter(f => f.code === null)) {
      const r = await checkVideo(bytesOf(file), { browser, stills: 0 })
      assert.deepEqual(r.notes, [], file)
      // The samples are pictures that stand still, which Studio refuses on purpose and the service does not look at.
      assert.deepEqual(r.findings.map(f => f.code), ['E_VIDEO_STILL'], file)
    }
  } finally { await closeBrowser(browser, held) }
})
