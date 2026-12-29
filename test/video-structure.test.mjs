// What of the structure of an MP4 the judge of preview videos asks: as much as a publishing service does,
// and never more. Each file here is an accepted one with one thing changed, and nothing of it is played.
// A file that is made to keep its reader busy is refused in little memory and time.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkVideo, fileFindings, MOST_LOOKED } from '../src/core/video-check.js'
import { readMp4 } from '../src/core/video-mp4.js'
import { box, busyFiles, change, endlessVideo, inside, manyPictures, words } from './video-boxes.mjs'

const file = (name) => readFileSync(new URL(`./vectors/preview-video/ok-${name}.mp4`, import.meta.url))
const [SILENT, AAC, OPUS] = ['720p-silent', '720p-aac', '720p-opus'].map(file)
const found = (bytes) => fileFindings(readMp4(bytes), bytes.length).map(f => f.code)

const TABLES = 'moov/trak/mdia/minf/stbl'
const SOUND = 'moov/trak:1/mdia/minf/stbl/stsd'
/** Adds `boxes` at the end of the box at `path`. */
const add = (path, ...boxes) => (all) => inside(all, path).boxes.push(...boxes)
const drop = (path, name) => (all) => { const at = inside(all, path); at.boxes = at.boxes.filter(b => b.name !== name) }
const twice = (path) => (all) => { const [, over, name] = /^(?:(.*)\/)?([^/]+)$/.exec(path); const list = over ? inside(all, over).boxes : all; list.push(list.find(b => b.name === name)) }
/** Writes a number of 32 bits, or of 8, into the box at `path`. */
const put = (path, at, value) => (all) => inside(all, path).data.writeUInt32BE(value >>> 0, at)
const byte = (path, at, value) => (all) => { const b = inside(all, path); (b.data ?? b.front)[at] = value }
const raise = (path, at, by) => (all) => { const { data } = inside(all, path); data.writeUInt32BE(data.readUInt32BE(at) + by, at) }
const behind = (bytes) => (all) => Buffer.concat([all, Buffer.from(bytes)])
const FREE = box('free', words(1, 2))

const REFUSED = {
  'one byte behind the last box': [SILENT, null, behind([0])],
  'four zeros behind the last box': [SILENT, null, behind([0, 0, 0, 0])],
  'eight zeros behind the last box': [SILENT, null, behind(new Uint8Array(8))],
  'a last box that goes on to the end, however long that is': [SILENT, null, (all) => Buffer.concat([all, words(0), Buffer.from('free'), words(0)])],
  'a box that nobody knows beside the index': [SILENT, (all) => { all.push(box('abcd', words(0, 0))) }],
  'a part of a file in pieces beside a whole index': [SILENT, (all) => { all.splice(1, 0, box('sidx', words(0, 0, 0, 0, 0, 0))) }],
  'two boxes that say what kind of file it is': [SILENT, twice('ftyp')],
  'a kind of file that is cut off': [SILENT, (all) => { all[0].data = Buffer.concat([all[0].data, Buffer.alloc(2)]) }],
  'two indexes': [SILENT, twice('moov')],
  'no data': [SILENT, (all) => { all.splice(all.findIndex(b => b.name === 'mdat'), 1) }],
  'two heads of the movie': [SILENT, twice('moov/mvhd')],
  'a head of the movie of version 2': [SILENT, byte('moov/mvhd', 0, 2)],
  'a head of the movie that is cut off': [SILENT, (all) => { const at = inside(all, 'moov/mvhd'); at.data = at.data.subarray(0, 60) }],
  'two heads of the track': [SILENT, twice('moov/trak/tkhd')],
  'a head of the track of version 2': [SILENT, byte('moov/trak/tkhd', 0, 2)],
  'two kinds of one track': [SILENT, twice('moov/trak/mdia/hdlr')],
  'two heads of the media': [SILENT, twice('moov/trak/mdia/mdhd')],
  'no word of where the data is': [SILENT, drop('moov/trak/mdia/minf', 'dinf')],
  'data in another file': [SILENT, (all) => { inside(all, 'moov/trak/mdia/minf/dinf/dref').boxes[0].data[3] = 0 }],
  'more descriptions announced than there are': [SILENT, (all) => { inside(all, `${TABLES}/stsd`).front.writeUInt32BE(2, 4) }],
  'two tables of sizes': [SILENT, twice(`${TABLES}/stsz`)],
  'the sizes in the compact table that phones do not know': [SILENT, (all) => { inside(all, `${TABLES}/stsz`).name = 'stz2' }],
  'two tables of times': [SILENT, twice(`${TABLES}/stts`)],
  'a time too many': [SILENT, raise(`${TABLES}/stts`, 8, 1)],
  'a time too few': [SILENT, raise(`${TABLES}/stts`, 8, -1)],
  'chunks that begin with the second one': [SILENT, put(`${TABLES}/stsc`, 8, 2)],
  'chunks of a description that is not there': [SILENT, put(`${TABLES}/stsc`, 16, 2)],
  'the data in two tables': [SILENT, (all) => { const { data } = inside(all, `${TABLES}/stco`); inside(all, TABLES).boxes.push(box('co64', words(0, 1, 0, data.readUInt32BE(8)))) }],
  'pictures that begin before the data': [SILENT, raise(`${TABLES}/stco`, 8, -40)],
  'two edit lists': [SILENT, twice('moov/trak/edts')],
  'two descriptions of the pixels': [SILENT, (all) => { const entry = inside(all, `${TABLES}/stsd/avc1`); entry.boxes = [...entry.boxes.filter(b => b.name !== 'pasp'), box('pasp', words(1, 1)), box('pasp', words(1, 1))] }],
  'notes that end in the middle': [SILENT, add('moov', box('meta', words(0), box('keys', words(0, 3), words(12), Buffer.from('mdtaname'))))],
}
for (const [name, [good, edit, last]] of Object.entries(REFUSED)) test(`refused: ${name}`, () => {
  const bytes = change(good, edit)
  assert.deepEqual(found(last ? last(bytes) : bytes), ['E_VIDEO_FILE'])
})

const OTHER_REASONS = {
  'pictures without their second kind of description': [SILENT, (all) => { const { data } = inside(all, `${TABLES}/stsd/avc1/avcC`); data[8 + data.readUInt16BE(6)] = 0 }, 'E_VIDEO_PICTURE_CODEC'],
  'pictures whose lengths take three bytes': [SILENT, (all) => { inside(all, `${TABLES}/stsd/avc1/avcC`).data[4] = 0xfe }, 'E_VIDEO_PICTURE_CODEC'],
  'pictures without a description': [SILENT, drop(`${TABLES}/stsd/avc1`, 'avcC'), 'E_VIDEO_PICTURE_CODEC'],
  'a frame around all but half a pixel': [SILENT, add(`${TABLES}/stsd/avc1`, box('clap', words(2559, 2, 720, 1, 0, 1, 0, 1))), 'E_VIDEO_SHAPE'],
  'a frame that is moved': [SILENT, add(`${TABLES}/stsd/avc1`, box('clap', words(1280, 1, 720, 1, 1, 1, 0, 1))), 'E_VIDEO_SHAPE'],
  'Opus of another version': [OPUS, byte(`${SOUND}/Opus/dOps`, 0, 1), 'E_VIDEO_SOUND_CODEC'],
  'Opus without a channel': [OPUS, byte(`${SOUND}/Opus/dOps`, 1, 0), 'E_VIDEO_SOUND_CODEC'],
  'Opus without a description': [OPUS, drop(`${SOUND}/Opus`, 'dOps'), 'E_VIDEO_SOUND_CODEC'],
  'Opus as QuickTime writes sound': [OPUS, byte(`${SOUND}/Opus`, 9, 1), 'E_VIDEO_SOUND_CODEC'],
  'AAC as QuickTime writes sound': [AAC, byte(`${SOUND}/mp4a`, 9, 1), 'E_VIDEO_SOUND_CODEC'],
  'AAC whose description begins with something else': [AAC, byte(`${SOUND}/mp4a/esds`, 4, 6), 'E_VIDEO_SOUND_CODEC'],
}
for (const [name, [good, edit, code]] of Object.entries(OTHER_REASONS)) test(`refused: ${name}`, () => { assert.deepEqual(found(change(good, edit)), [code]) })

const ACCEPTED = {
  nothing: [AAC, () => {}],
  'boxes to skip, and one of a program\'s own': [AAC, (all) => { all.splice(1, 0, FREE, box('uuid', Buffer.alloc(24))); all.push(box('skip', words(0))) }],
  'boxes inside the index that no player needs': [AAC, (all) => { add('moov', FREE, box('abcd', words(0)))(all); add(TABLES, box('sgpd', words(0, 0, 0)))(all); add('moov/trak/mdia/minf', FREE)(all) }],
  'four zeros behind the notes and the descriptions, as QuickTime ends a list': [AAC, (all) => { add('moov', box('udta', box('\u00a9too', words(0)), words(0)))(all); for (const path of [`${TABLES}/stsd/avc1`, `${SOUND}/mp4a`]) inside(all, path).tail = words(0) }],
  'a second box of data': [SILENT, (all) => { all.push(box('mdat', Buffer.alloc(9))) }],
  'more shifts than pictures': [SILENT, (all) => { const { data } = inside(all, `${TABLES}/ctts`); const last = data.length - 8; data.writeUInt32BE(data.readUInt32BE(last) + 5, last) }],
  'a frame around the whole picture': [SILENT, add(`${TABLES}/stsd/avc1`, box('clap', words(1280, 1, 720, 1, 0, 1, 0, 1)))],
  'a list of whole pictures that cannot be read': [SILENT, put(`${TABLES}/stss`, 4, 0x0fffffff)],
}
for (const [name, [good, edit]] of Object.entries(ACCEPTED)) test(`accepted: ${name}`, () => { assert.deepEqual(found(change(good, edit)), []) })

test('a little over thirty pictures a second is over it, also where two digits do not show it', () => {
  const at = (rate) => { const read = readMp4(SILENT); const [picture] = read.tracks; picture.decoded = picture.samples.length / rate; return fileFindings(read, 1).map(f => f.code) }
  assert.deepEqual([at(30.5), at(30.504)], [[], ['E_VIDEO_FRAME_RATE']])
})

const dir = mkdtempSync(join(tmpdir(), 'mpstudio-busy-'))
const READER = `import { readFileSync } from 'node:fs'
import { fileFindings } from ${JSON.stringify(new URL('../src/core/video-check.js', import.meta.url).href)}
import { readMp4 } from ${JSON.stringify(new URL('../src/core/video-mp4.js', import.meta.url).href)}
const bytes = readFileSync(process.argv[1])
const began = performance.now()
const codes = fileFindings(readMp4(bytes), bytes.length).map(f => f.code)
console.log(JSON.stringify({ codes, ms: Math.round(performance.now() - began) }))`

for (const [name, bytes] of Object.entries(busyFiles(SILENT))) test(`made to keep its reader busy: ${name}`, () => {
  assert.ok(bytes.length < 4 * 1024 * 1024, `${bytes.length} bytes`)
  const path = join(dir, `${name.replace(/\W+/g, '-')}.mp4`)
  writeFileSync(path, bytes)
  // In a process of its own: a reader that gives way takes the whole process with it.
  const r = spawnSync(process.execPath, ['--max-old-space-size=128', '--input-type=module', '-e', READER, path], { encoding: 'utf8', timeout: 20000, killSignal: 'SIGKILL' })
  assert.equal(r.status, 0, `${r.signal ?? ''} ${r.stderr.slice(0, 300)}`)
  const { codes, ms } = JSON.parse(r.stdout)
  assert.ok(codes.length, 'it is refused')
  assert.ok(ms < 5000, `${ms} ms`)
})

test('a video that is far too long to be read is told to be cut shorter, not to be saved again', () => {
  const bytes = endlessVideo(SILENT)
  const said = fileFindings(readMp4(bytes), bytes.length).find(f => f.code === 'E_VIDEO_FILE')
  assert.match(said.next, /5 to 15 seconds/)
  assert.doesNotMatch(said.next, /ffmpeg/)
})

test('fifteen seconds in the shortest pieces of sound that Opus has are looked at', () => assert.ok(MOST_LOOKED >= 15.3 * 400))

test('a video with far more pictures than a preview is judged by its file alone, and no browser takes it apart', async () => {
  const { findings, notes, stills } = await checkVideo(manyPictures(SILENT), { browser: null })
  assert.deepEqual([findings.map(f => f.code), stills], [['E_VIDEO_FRAME_RATE'], []])
  assert.match(notes.join(), /^the pictures were not looked at.*the file holds 9000 pictures/)
})
