// The judge of preview videos: a good one, and one bad one for every rule. The videos are made here by
// Chrome's encoders; the bad ones are made that way, or are the good one with one thing changed.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { closeBrowser, holdings, launchBrowser } from '../src/core/check.js'
import { CODES } from '../src/core/findings.js'
import { checkVideo, fetchBytes, fileFindings, lookFindings, openVideoPage, worstFlashing } from '../src/core/video-check.js'
import { framesShown, toI420 } from '../src/core/video-encode.js'
import { readMp4, VIDEO_RULES, writeMp4 } from '../src/core/video-mp4.js'
import { videoPlan } from '../src/core/video-project.js'
import { stretchesOf } from '../src/core/video-tap.js'
import { chrome } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const codes = ({ findings }) => findings.map(f => f.code)

let browser
let held
let page
before(async () => {
  if (skip) return
  const { chromium } = await import('playwright-core')
  browser = await launchBrowser(chromium, { args: ['--mute-audio'] })
  held = await holdings(browser)
  page = await openVideoPage(browser)
})
after(async () => { if (browser) await closeBrowser(browser, held) })

/**
 * A video of moving squares with a tone in its second half. how: 'play', 'black', 'still', 'flash' (almost four
 * flashes a second), 'clouds', which take as many bits as they get, or 'noise', which no encoder makes small.
 */
async function make({ how = 'play', seconds = 6, tone = true, ...options } = {}) {
  const made = await page.evaluate(async ({ how, seconds, tone, options }) => {
    const { width = 1280, height = 720 } = options
    const frames = []
    for (let k = 0; k < seconds * 30; k++) {
      const canvas = new OffscreenCanvas(width, height)
      // Not in the graphics memory: right after its start Chrome on Windows can lose what is drawn there.
      const g = canvas.getContext('2d', { willReadFrequently: true })
      g.fillStyle = how === 'black' ? '#000' : how === 'flash' && k % 8 < 4 ? '#eee' : '#123'
      g.fillRect(0, 0, width, height)
      if (how === 'play') for (let i = 0; i < 9; i++) { g.fillStyle = `hsl(${i * 40},70%,60%)`; g.fillRect((i * 150 + k * 6) % width, (i * 90) % height, 100, 80) }
      if (how === 'noise') { const image = g.getImageData(0, 0, width, height); const all = new Uint32Array(image.data.buffer); let s = k * 7919 + 1; for (let i = 0; i < all.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; all[i] = s | 0xff000000 } g.putImageData(image, 0, 0) }
      if (how === 'clouds') {
        const cloud = new OffscreenCanvas(80, 45).getContext('2d', { willReadFrequently: true })
        const image = cloud.createImageData(80, 45)
        const all = new Uint32Array(image.data.buffer)
        for (let i = 0, s = k * 7919 + 1; i < all.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; all[i] = 0xff000000 | ((100 + ((s >>> 16) % 24)) * 0x010101) }
        cloud.putImageData(image, 0, 0)
        g.drawImage(cloud.canvas, 0, 0, width, height)
      }
      frames.push({ at: k / 30, picture: await createImageBitmap(canvas) })
      if (how === 'black' || how === 'still') break
    }
    const sound = Float32Array.from({ length: seconds * 48000 }, (_, i) => (i > seconds * 24000 ? 0.4 * Math.sin((2 * Math.PI * 500 * i) / 48000) : 0))
    const { mp4, ...rest } = await window.video.encodeVideo({ frames, seconds, sounds: tone ? [{ at: 0, rate: 48000, channels: [sound] }] : [], ...options })
    window.made = mp4
    return rest
  }, { how, seconds, tone, options })
  return { ...made, bytes: made.tooBig ? null : await fetchBytes(page, 'made') }
}

let good
const goodOne = async () => (good ??= await make())
/** The good one with one place changed: `find` is what stands there, as text or bytes. */
async function changed(find, to, { offset = 0 } = {}) {
  const bytes = Buffer.from((await goodOne()).bytes)
  const at = bytes.indexOf(find)
  assert.ok(at > 0, `the good video holds ${find}`)
  Buffer.from(to).copy(bytes, at + offset)
  return bytes
}

test('the good one: H.264 and sound, the index in front, and nothing to say about it', { skip }, async () => {
  const { bytes, sound, tries } = await goodOne()
  assert.equal(tries, 1)
  const file = readMp4(bytes)
  assert.deepEqual([file.problem, file.indexFirst, file.fragmented, file.tracks.map(t => t.kind)], [undefined, true, false, ['vide', 'soun']])
  assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'))
  const r = await checkVideo(bytes, { browser })
  assert.deepEqual([codes(r), r.notes], [[], []])
  assert.deepEqual({ ...r.facts, bytes: 0 }, { seconds: 6, width: 1280, height: 720, framesPerSecond: 30, picture: 'H.264 High, 4:2:0, 8 bit', sound: sound === 'aac' ? 'AAC-LC' : 'Opus', bytes: 0 })
  assert.equal(r.stills.length, 9)
  assert.ok(r.stills.every(({ data }) => data.readUInt16BE(0) === 0xffd8))
  // The first half is silent and the second is not, at the very moment: what the encoder puts in front is not heard.
  const { peaks } = r.measures.sound
  const begins = peaks.findIndex(p => p > 0.2) / 100
  assert.ok(Math.abs(begins - 3) <= 0.02, `the tone of 3.00 s begins at ${begins} s`)
  assert.ok(Math.max(...peaks) < 0.5)
})

test('the sound ends with the pictures, whatever the encoder puts before it and after it', { skip }, async () => {
  const { bytes, sound: codec } = await goodOne()
  const [picture, sound] = readMp4(bytes).tracks
  const config = sound.config ?? Buffer.from([...Buffer.from('OpusHead'), 1, 2, 56, 1, 128, 187, 0, 0, 0, 0, 0])
  const samples = (track) => track.samples.map(({ at, size, key, units }) => ({ data: bytes.subarray(at, at + size), key, frames: units }))
  // Windows puts nothing before the sound, macOS 2112 samples.
  for (const delay of [0, 312, 2112]) assert.equal(readMp4(writeMp4({ picture: { width: 1280, height: 720, framesPerSecond: 30, config: picture.config, samples: samples(picture) }, sound: { codec, config, delay, samples: samples(sound) }, seconds: 6 })).seconds, 6, `${delay}`)
})

test('a player that is not Studio plays the good one from beginning to end', { skip }, async () => {
  await goodOne()
  await page.evaluate(() => { window.whole = window.made })
  const played = await page.evaluate(async (bytes) => {
    const video = document.createElement('video')
    video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'video/mp4' }))
    video.muted = true
    video.playbackRate = 4
    document.body.append(video)
    await video.play()
    await new Promise((ok, no) => { video.onended = ok; video.onerror = () => no(new Error(video.error.message)) })
    return { duration: video.duration, at: video.currentTime, width: video.videoWidth, height: video.videoHeight }
  }, good.bytes.toString('base64'))
  assert.deepEqual([played.width, played.height], [1280, 720])
  assert.ok(Math.abs(played.duration - 6) < 0.05 && Math.abs(played.at - 6) < 0.05, JSON.stringify(played))
})

test('colours come out as they went in: a dark blue and white', { skip }, async () => {
  const { bytes } = await make({ how: 'flash', tone: false })
  const { measures: { look } } = await checkVideo(bytes, { browser, stills: 0 })
  const seen = look.luma.map(squares => squares.reduce((a, b) => a + b, 0) / squares.length)
  // #123 and #eee, as brightness of 255.
  assert.ok(Math.abs(Math.min(...seen) - 31.6) < 4 && Math.abs(Math.max(...seen) - 238) < 4, `${Math.min(...seen)} ${Math.max(...seen)}`)
})

test('Opus, for a browser that makes no AAC, and no sound at all, are fine too', { skip }, async () => {
  const opus = await make({ soundCodecs: ['opus'] })
  const r = await checkVideo(opus.bytes, { browser, stills: 0 })
  assert.deepEqual([opus.sound, codes(r), r.facts.sound], ['opus', [], 'Opus'])
  assert.ok(Math.abs(r.measures.sound.peaks.findIndex(p => p > 0.2) / 100 - 3) <= 0.02)
  const mute = await make({ tone: false })
  const s = await checkVideo(mute.bytes, { browser, stills: 0 })
  assert.deepEqual([mute.sound, codes(s), s.facts.sound], [null, [], null])
})

test('too many bytes: the video is made again with fewer bits, and never kept over the limit', { skip }, async () => {
  const maxBytes = 900 * 1024
  // An encoder that spends more than it is told, as each does now and then: here it always does.
  await page.evaluate(() => { const { configure } = VideoEncoder.prototype; window.honest = configure; VideoEncoder.prototype.configure = function (settings) { return configure.call(this, { ...settings, bitrate: settings.bitrate * 1.6 }) } })
  const small = await make({ how: 'clouds', seconds: 5, maxBytes }).finally(() => page.evaluate(() => { VideoEncoder.prototype.configure = window.honest }))
  assert.ok(small.tries > 1, `${small.tries} tries`)
  assert.ok(small.bytes.length <= maxBytes && small.bytes.length > maxBytes / 3, `${small.bytes.length} bytes`)
  // What does not get as small as is aimed for is still taken under the limit, and refused over it.
  const large = await make({ how: 'noise', seconds: 5, aimBytes: 90 * 1024, maxBytes: 64 * 1024 * 1024 })
  assert.ok(large.bytes.length > 90 * 1024)
  const never = await make({ how: 'noise', seconds: 5, maxBytes: 90 * 1024 })
  assert.ok(never.tooBig > 90 * 1024)
  // A box that players skip: nothing but the size is wrong.
  const padded = Buffer.concat([(await goodOne()).bytes, Buffer.alloc(VIDEO_RULES.bytes)])
  padded.writeUInt32BE(VIDEO_RULES.bytes, good.bytes.length)
  padded.write('free', good.bytes.length + 4)
  assert.deepEqual(codes(await checkVideo(padded, { browser, stills: 0 })), ['E_VIDEO_TOO_BIG'])
})

test('what is no MP4, or not a whole one', { skip }, async () => {
  const { bytes } = await goodOne()
  const lied = Buffer.from(bytes)
  lied.writeUInt32BE(0x7fffffff, bytes.indexOf('trak') - 4)
  const many = Buffer.from(bytes)
  many.writeUInt32BE(0x0fffffff, bytes.indexOf('stsz') + 12)
  for (const [name, file] of Object.entries({ text: Buffer.from('this is a text and no video at all'), nothing: Buffer.alloc(0), png: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), half: bytes.subarray(0, bytes.length >> 1), head: bytes.subarray(0, 300), 'a box longer than the file': lied, 'a table longer than its box': many })) {
    const r = await checkVideo(file, { browser })
    assert.deepEqual([codes(r), r.facts], [['E_VIDEO_FILE'], null], name)
  }
})

test('the index behind the pictures, and fragments as a browser records them, are errors with a way out', { skip }, async () => {
  const { bytes } = await goodOne()
  const [moov, mdat] = ['moov', 'mdat'].map(name => bytes.indexOf(name) - 4)
  const index = Buffer.from(bytes.subarray(moov, mdat))
  for (let at = index.indexOf('stco'); at > 0; at = index.indexOf('stco', at + 4)) {
    for (let i = 0; i < index.readUInt32BE(at + 8); i++) index.writeUInt32BE(index.readUInt32BE(at + 12 + i * 4) - index.length, at + 12 + i * 4)
  }
  const behind = Buffer.concat([bytes.subarray(0, moov), bytes.subarray(mdat), index])
  const r = await checkVideo(behind, { browser, stills: 0 })
  assert.deepEqual([codes(r), r.notes], [['E_VIDEO_INDEX'], []], 'the pictures are still looked at')
  assert.match(r.findings[0].next, /fast start/)
  const recorded = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    const g = canvas.getContext('2d')
    const timer = setInterval(() => { g.fillStyle = `hsl(${Date.now() % 360},70%,50%)`; g.fillRect(0, 0, 300, 150) }, 30)
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/mp4;codecs=avc1.42001f' })
    const parts = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    recorder.start(500)
    await new Promise(ok => setTimeout(ok, 1500))
    await new Promise(ok => { recorder.onstop = ok; recorder.stop() })
    clearInterval(timer)
    window.made = new Uint8Array(await new Blob(parts).arrayBuffer())
  }).then(() => fetchBytes(page, 'made'))
  assert.ok(recorded.includes('moof'), 'Chrome records fragments')
  assert.ok(codes(await checkVideo(recorded, { browser })).includes('E_VIDEO_INDEX'))
})

test('other tracks and codecs than a phone plays', { skip }, async () => {
  const [only] = [codes(await checkVideo(await changed('soun', 'text'), { browser, stills: 0 }))]
  assert.deepEqual(only, ['E_VIDEO_TRACKS'])
  assert.deepEqual(codes(await checkVideo(await changed('avc1mp4', 'avc1mp4'), { browser, stills: 0 })), [], 'the change of nothing changes nothing')
  // The one in the description of the track, not the one among the brands.
  const hevc = Buffer.from(good.bytes)
  hevc.write('hvc1', hevc.indexOf('avc1', hevc.indexOf('stsd')))
  const r = await checkVideo(hevc, { browser })
  assert.deepEqual(codes(r), ['E_VIDEO_PICTURE_CODEC'])
  assert.match(r.findings[0].message, /hvc1/)
  const tenBit = Buffer.from(good.bytes)
  tenBit[tenBit.indexOf('avcC') + 4 + 9] = 110
  assert.deepEqual(codes(await checkVideo(tenBit, { browser, stills: 0 })).slice(0, 1), ['E_VIDEO_PICTURE_CODEC'])
  if (good.sound !== 'aac') return
  const esds = good.bytes.indexOf('esds')
  const mp3 = Buffer.from(good.bytes)
  mp3[mp3.indexOf(Buffer.from([0x40, 0x15]), esds)] = 0x6b
  const he = Buffer.from(good.bytes)
  he[he.indexOf(Buffer.from([0x11, 0x90]), esds)] = 0x29
  for (const file of [mp3, he]) assert.equal(codes(await checkVideo(file, { browser, stills: 0 }))[0], 'E_VIDEO_SOUND_CODEC')
})

test('length, shape and pictures a second', { skip }, async () => {
  // What the file itself says is enough here: its pictures stand still, and nobody looks at them.
  const of = async (options) => { const { bytes } = await make({ how: 'still', tone: false, ...options }); return fileFindings(readMp4(bytes), bytes.length).map(f => f.code) }
  for (const [seconds, wanted] of [[4, ['E_VIDEO_LENGTH']], [5, []], [15, []], [16, ['E_VIDEO_LENGTH']]]) assert.deepEqual(await of({ seconds }), wanted, `${seconds} s`)
  for (const [width, height, wanted] of [[960, 720, ['E_VIDEO_SHAPE']], [720, 1280, ['E_VIDEO_SHAPE']], [640, 360, ['E_VIDEO_SHAPE']], [854, 480, []], [1024, 576, []]]) assert.deepEqual(await of({ seconds: 5, width, height }), wanted, `${width}x${height}`)
  // Two pixels of the width and two of the height, and no more. What was read is changed here, since not every one of these can be encoded.
  for (const [width, height, wanted] of [[1280, 722, []], [1280, 723, []], [1280, 717, []], [1278, 721, []], [1280, 716, ['E_VIDEO_SHAPE']], [1280, 724, ['E_VIDEO_SHAPE']], [1280, 726, ['E_VIDEO_SHAPE']], [854, 482, []], [854, 476, ['E_VIDEO_SHAPE']], [852, 480, ['E_VIDEO_SHAPE']]]) {
    const file = readMp4((await goodOne()).bytes)
    Object.assign(file.tracks[0], { width, height })
    assert.deepEqual(fileFindings(file, 1).map(f => f.code), wanted, `${width}x${height}`)
  }
  assert.deepEqual(await of({ seconds: 5, framesPerSecond: 60 }), ['E_VIDEO_FRAME_RATE'])
  // A quarter turn in the matrix of the picture's track, as a phone writes it.
  const turned = Buffer.from((await goodOne()).bytes)
  const matrix = turned.indexOf('tkhd') + 4 + 40
  for (const [i, value] of [0, 0x10000, 0, -0x10000, 0].entries()) turned.writeInt32BE(value, matrix + i * 4)
  assert.deepEqual(codes(await checkVideo(turned, { browser, stills: 0 })), ['E_VIDEO_SHAPE'])
})

const box = (name, ...parts) => { const body = Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p, 'latin1') : p))); const head = Buffer.alloc(8); head.writeUInt32BE(body.length + 8); head.write(name, 4, 'latin1'); return Buffer.concat([head, body]) }
const words = (...numbers) => { const all = Buffer.alloc(numbers.length * 4); numbers.forEach((n, i) => all.writeUInt32BE(n, i * 4)); return all }
/** The notes of a file as phones write them: named keys, and their values. full: with the version that MP4 has there and QuickTime has not. */
const named = (names, { full = false } = {}) => box('meta', full ? words(0) : '', box('hdlr', words(0, 0), 'mdta', words(0, 0, 0), '\0'), box('keys', words(0, names.length), ...names.map(name => box('mdta', name))), box('ilst', ...names.map((_, i) => { const item = box('data', words(1, 0), 'x'); return Buffer.concat([words(item.length + 8, i + 1), item]) })))

test('a note of where it was recorded is an error, wherever a phone writes it; who made the file is not', { skip }, async () => {
  const { bytes } = await goodOne()
  /** The good one with `extra` at the end of its index, or of its first track. */
  const noted = (extra, { inTrack = false } = {}) => {
    const file = Buffer.from(bytes)
    const holders = ['moov', ...(inTrack ? ['trak'] : [])].map(name => file.indexOf(name) - 4)
    const at = holders.at(-1) + file.readUInt32BE(holders.at(-1))
    for (const holder of holders) file.writeUInt32BE(file.readUInt32BE(holder) + extra.length, holder)
    // The pictures and sounds behind it move by as much.
    for (let table = file.indexOf('stco'); table > 0; table = file.indexOf('stco', table + 4)) for (let i = 0; i < file.readUInt32BE(table + 8); i++) file.writeUInt32BE(file.readUInt32BE(table + 12 + i * 4) + extra.length, table + 12 + i * 4)
    return Buffer.concat([file.subarray(0, at), extra, file.subarray(at)])
  }
  const place = 'com.apple.quicktime.location.ISO6709'
  const maker = ['com.apple.quicktime.make', 'com.apple.quicktime.software', 'com.apple.quicktime.creationdate']
  const wrong = {
    '\u00a9xyz': box('udta', box('\u00a9xyz', words(0x001215c7), '+25.0330+121.5654/')),
    loci: box('udta', box('\u00a9too', words(0), 'Lavf'), box('loci', words(0), 'x')),
    'a key': named([...maker, place]),
    'a key, as MP4 writes it': named([place], { full: true }),
    'another key of the place': named(['com.apple.quicktime.location.accuracy.horizontal']),
    'a key among the notes': box('udta', named([place])),
    'the tag of a music program': box('udta', box('meta', words(0), box('hdlr', words(0, 0), 'mdir', words(0, 0, 0), '\0'), box('ilst', box('\u00a9xyz', box('data', words(1, 0), '+25.0330+121.5654/'))))),
  }
  for (const [name, extra] of Object.entries(wrong)) {
    for (const inTrack of [false, true]) {
      const file = noted(extra, { inTrack })
      const found = fileFindings(readMp4(file), file.length)
      assert.deepEqual(found.map(f => f.code), ['E_VIDEO_LOCATION'], `${name}${inTrack ? ' in a track' : ''}`)
      assert.match(found[0].next, /location/i)
      assert.ok(!JSON.stringify(found).includes('25.0330'), 'the place itself is not said')
    }
  }
  const right = { nothing: box('udta'), 'an encoder': box('udta', box('\u00a9too', words(0), 'Lavf62')), 'four zeros at the end, as QuickTime writes': box('udta', box('\u00a9mak', words(0), 'Apple'), words(0)), keys: named(maker), 'keys as MP4 writes them': box('udta', named(maker, { full: true })), 'tags of a music program': box('udta', box('meta', words(0), box('hdlr', words(0, 0), 'mdir', words(0, 0, 0), '\0'), box('ilst', box('\u00a9too', box('data', words(1, 0), 'Lavf'))))) }
  for (const [name, extra] of Object.entries(right)) for (const inTrack of [false, true]) { const file = noted(extra, { inTrack }); assert.deepEqual(fileFindings(readMp4(file), file.length), [], name) }
})

test('black, still, flashing, and a sound track with nothing in it', { skip }, async () => {
  assert.deepEqual(codes(await checkVideo((await make({ how: 'black', tone: false })).bytes, { browser, stills: 0 })), ['E_VIDEO_BLACK'])
  assert.deepEqual(codes(await checkVideo((await make({ how: 'still', tone: false })).bytes, { browser, stills: 0 })), ['E_VIDEO_STILL'])
  const flashing = await checkVideo((await make({ how: 'flash', tone: false })).bytes, { browser, stills: 0 })
  assert.deepEqual(codes(flashing), ['W_VIDEO_FLASHING'])
  assert.match(flashing.findings[0].message, /rough measure/)
  // The good one, every packet of its sound the same silent one from its first half.
  const file = readMp4((await goodOne()).bytes)
  const [picture, sound] = file.tracks
  const of = ({ at, size }) => good.bytes.subarray(at, at + size)
  const config = sound.config ?? Buffer.from([...Buffer.from('OpusHead'), 1, 2, 56, 1, 128, 187, 0, 0, 0, 0, 0])
  const silent = writeMp4({ picture: { width: 1280, height: 720, framesPerSecond: 30, config: picture.config, samples: picture.samples.map(s => ({ data: of(s), key: s.key })) }, sound: { codec: good.sound, config, delay: 312, samples: sound.samples.map(({ units }) => ({ data: of(sound.samples[20]), frames: units })) }, seconds: 6 })
  assert.deepEqual(codes(await checkVideo(silent, { browser, stills: 0 })), ['W_VIDEO_SILENT'])
})

test('a look that is known: nothing about menus for a bare file, and a reminder with a reason for a recording', () => {
  const squares = (n, value) => new Uint8Array(n).fill(value)
  const times = Array.from({ length: 300 }, (_, i) => i / 30)
  const look = { times, luma: times.map((_, i) => squares(64 * 36, i)), light: times.map(() => new Uint16Array(144)) }
  const said = (played) => lookFindings(look, null, { played }).map(f => f.message)
  assert.deepEqual(said(undefined), [])
  assert.deepEqual(said({ steps: 12, changed: true, firstScreen: false }), [])
  assert.match(said({ steps: 0, changed: true, firstScreen: false })[0], /nobody stepped/)
  assert.match(said({ steps: 9, changed: false, firstScreen: false })[0], /nothing that the game reports/)
  assert.match(said({ steps: 9, changed: true, firstScreen: true })[0], /first screen of the game$/)
  for (const played of [{ steps: 0 }]) assert.equal(CODES[lookFindings(look, null, { played })[0].code].severity, 'warning')
})

test('flashing is counted by the second, by region, and not for what is bright all the time', () => {
  const times = Array.from({ length: 90 }, (_, i) => i / 30)
  const of = (value) => worstFlashing({ times, light: times.map((_, k) => Uint16Array.from({ length: 144 }, (_, i) => Math.round(value(k, i % 16, Math.floor(i / 16)) * 65535))) }).flashes
  const every = (n) => (k) => (k % n < n / 2 ? 0.6 : 0.1)
  assert.ok(of(every(10)) <= 3, 'three a second are allowed')
  assert.ok(of(every(6)) > 3)
  assert.equal(of((k, x, y) => (x < 3 && y < 3 ? every(6)(k) : 0.1)), 0, 'a small lamp')
  assert.ok(of((k, x, y) => (x > 7 && x < 13 && y > 2 && y < 7 ? every(6)(k) : 0.1)) > 3, 'a third of the picture')
  assert.equal(of((k) => (k % 6 < 3 ? 1 : 0.85)), 0, 'bright, and a little brighter')
  assert.equal(of((k) => k / 90), 0, 'slowly brighter')
})

test('a screen that stands still keeps its last picture, and a game at 60 gives every second one', () => {
  assert.deepEqual(framesShown([{ at: -0.5 }, { at: 0.1 }, { at: 0.9 }], 30, 30).filter((x, i, all) => x !== all[i - 1]), [0, 1, 2])
  assert.equal(framesShown([{ at: 0 }, { at: 1 }], 31, 30).indexOf(1), 30, 'not a moment before it')
  const sixty = framesShown(Array.from({ length: 120 }, (_, i) => ({ at: i / 60 + 0.004 })), 50, 30)
  assert.deepEqual(new Set(sixty.slice(1).map((x, i) => x - sixty[i])), new Set([2]))
})

test('the pieces of a sound: one stretch while they go on, another after the context stood still', () => {
  const pieces = Array.from({ length: 100 }, (_, i) => [i * 1024, 5000 + Math.floor((i * 1024) / 48 / 10) * 10, 1024])
  const one = stretchesOf(pieces, 48000)
  assert.equal(one.length, 1)
  assert.ok(Math.abs(one[0].at - 5000) <= 10)
  const stood = stretchesOf(pieces.map(([frame, wall, n], i) => [frame, wall + (i >= 40 ? 700 : 0), n]), 48000)
  assert.deepEqual(stood.map(s => [s.from, s.to]), [[0, 40], [40, 100]])
  assert.ok(Math.abs(stood[1].at - stood[0].at - (40 * 1024) / 48 - 700) <= 10)
})

test('grey stays grey in the pictures the encoder gets', () => {
  const [w, h] = [4, 2]
  const of = (r, g, b) => toI420(Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => [r, g, b, 255][i % 4]), w, h)
  assert.deepEqual([...of(0, 0, 0)], [...Array(8).fill(16), 128, 128, 128, 128])
  assert.deepEqual([...of(255, 255, 255)], [...Array(8).fill(235), 128, 128, 128, 128])
  assert.ok(of(255, 0, 0)[10] === 240)
})

test('what is asked for is read before anything starts', () => {
  const ask = (asked) => videoPlan(undefined, asked)
  assert.deepEqual([ask({}).who, ask({}).seconds, ask({}).sound], ['sharp', 10, true])
  const steps = [{ open: { language: 'ja' } }, { cell: 4 }, { shot: 'video' }, { cell: 6 }]
  assert.deepEqual([ask({ shots: steps }).who, ask({ shots: steps }).language, ask({ shots: steps, who: 'masher' }).who], [null, 'ja', 'masher'])
  // A game that can show itself does, unless a player, a player's seed, the steps of a file or clips are asked for.
  const pad = { layouts: ['pairs4', 'cross2'], players: { min: 2, max: 4 } }
  const shown = (asked) => videoPlan(pad, { attract: true, ...asked })
  for (const asked of [{}, { from: 'play', after: 2 }, { seconds: 5, sound: false }, { layoutId: 'cross2' }]) assert.deepEqual([shown(asked).attract, shown(asked).who, shown(asked).players, shown(asked).seats.length], [true, null, 2, 2], JSON.stringify(asked))
  assert.equal(shown({ players: 3 }).players, 3)
  for (const asked of [{ who: 'typical' }, { shots: steps }, { clip: 'run' }, { seed: 7 }]) assert.deepEqual([shown(asked).attract, shown(asked).players], [undefined, 4], JSON.stringify(asked))
  assert.equal(ask({}).attract, undefined)
  for (const [asked, why] of [
    [{ who: 'idle' }, /who is one of/], [{ seconds: 4 }, /5 to 15/], [{ seconds: 16 }, /5 to 15/], [{ after: -1 }, /after/], [{ from: '' }, /from is a state/],
    [{ shots: [{ cell: 4 }] }, /nobody would play/], [{ shots: steps, from: 'play' }, /leave out from and after/],
    [{ shots: [{ shot: 'video' }, { reload: true }] }, /step 2.*one page/], [{ layoutId: 'nope' }, /not declared/],
  ]) assert.throws(() => ask(asked), (e) => why.test(e.message) && e.studioCode === 'E_ARGS', JSON.stringify(asked))
})
