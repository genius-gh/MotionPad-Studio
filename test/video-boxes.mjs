// MP4 files taken apart into their boxes, changed, and put together again, for the tests of the preview
// video. A box that holds others is { name, front (the bytes before them), boxes, tail? }, every other one { name, data }.
import { readFileSync } from 'node:fs'

const HOLDS = { moov: 0, trak: 0, mdia: 0, minf: 0, dinf: 0, stbl: 0, edts: 0, dref: 8, stsd: 8, avc1: 78, mp4a: 28, Opus: 28 }

export const words = (...numbers) => { const all = Buffer.alloc(numbers.length * 4); numbers.forEach((n, i) => all.writeUInt32BE(n >>> 0, i * 4)); return all }
/** A box out of bytes and other boxes. */
export const box = (name, ...parts) => ({ name, data: Buffer.concat(parts.map(part => (Buffer.isBuffer(part) ? part : bytesOf([part])))) })

function bytesOf(boxes) {
  return Buffer.concat(boxes.flatMap(({ name, data, front, boxes: inner, tail }) => {
    const body = data ? [data] : [front, bytesOf(inner), ...(tail ? [tail] : [])]
    return [words(8 + body.reduce((n, part) => n + part.length, 0)), Buffer.from(name, 'latin1'), ...body]
  }))
}

function apart(bytes) {
  const boxes = []
  for (let at = 0; at < bytes.length;) {
    const size = bytes.readUInt32BE(at)
    const name = bytes.toString('latin1', at + 4, at + 8)
    const body = Buffer.from(bytes.subarray(at + 8, at + size))
    boxes.push(name in HOLDS ? { name, front: body.subarray(0, HOLDS[name]), boxes: apart(body.subarray(HOLDS[name])) } : { name, data: body })
    at += size
  }
  return boxes
}

/** The box at a path such as moov/trak:1/mdia, where :1 is the second one of that name. */
export const inside = (boxes, path) => path.split('/').reduce((at, step) => { const [name, n = 0] = step.split(':'); return at.boxes.filter(b => b.name === name)[n] }, { boxes })

/** Where the first data stands in the file. */
const dataAt = (boxes) => { const n = boxes.findIndex(b => b.name === 'mdat'); return n < 0 ? 0 : bytesOf(boxes.slice(0, n)).length }

/** `bytes` with edit(boxes) made to them; the tables that say where the data is move with it. */
export function change(bytes, edit) {
  if (!edit) return Buffer.from(bytes)
  const boxes = apart(bytes)
  const before = dataAt(boxes)
  edit(boxes)
  const by = dataAt(boxes) - before
  if (by && boxes.some(b => b.name === 'mdat')) for (const trak of new Set(boxes.filter(b => b.name === 'moov').flatMap(b => b.boxes.filter(t => t.name === 'trak')))) {
    const table = inside(trak.boxes, 'mdia/minf/stbl').boxes.find(b => b.name === 'stco')?.data
    if (table) for (let at = 8; at < table.length; at += 4) table.writeUInt32BE(table.readUInt32BE(at) + by, at)
  }
  return bytesOf(boxes)
}

const STBL = 'moov/trak/mdia/minf/stbl'

/** Gives the only track `count` samples of `size` bytes and `units`, `each` in a chunk; every chunk begins that many bytes before the end of the data. */
function samples(boxes, { count, size, each, data, units = 1 }) {
  const stbl = inside(boxes, STBL)
  stbl.boxes = stbl.boxes.filter(b => !['ctts', 'stss'].includes(b.name))
  boxes.find(b => b.name === 'mdat').data = data
  const starts = Buffer.concat([words(0, count / each), Buffer.alloc((count / each) * 4)])
  const tables = { stsz: words(0, size, count), stts: words(0, 1, count, units), stsc: words(0, 1, 1, each, 1), stco: starts }
  for (const [name, table] of Object.entries(tables)) inside(stbl.boxes, name).data = table
  for (let at = 8, start = bytesOf(boxes).length - size * each; at < starts.length; at += 4) starts.writeUInt32BE(start, at)
}

/** `good`, which plays for 5 s, with 9000 pictures in that time. They are none that could be played. */
export function manyPictures(good) {
  const boxes = apart(good)
  const mdhd = inside(boxes, 'moov/trak/mdia/mdhd').data
  mdhd.writeUInt32BE(9000 / 5, 12)
  mdhd.writeUInt32BE(9000, 16)
  inside(boxes, 'moov/trak').boxes = inside(boxes, 'moov/trak').boxes.filter(b => b.name !== 'edts')
  samples(boxes, { count: 9000, size: 5, each: 9000, data: Buffer.concat(Array(9000).fill(Buffer.from([0, 0, 0, 1, 6]))) })
  return bytesOf(boxes)
}

/** `good` with one picture more than the reader takes from any file, as a film of an hour has. */
export function endlessVideo(good) {
  const boxes = apart(good)
  samples(boxes, { count: 100001, size: 1, each: 100001, data: Buffer.alloc(100001) })
  return bytesOf(boxes)
}

/** One of busyFiles, for the tests that go through a command, which has to live on after it. */
export const busyFile = () => busyFiles(readFileSync(new URL('./vectors/preview-video/ok-720p-silent.mp4', import.meta.url)))['a thousand tracks of sound that share the same data']

/** Files under 4 MB, each an accepted one made so that whoever believes its numbers has work without end. */
export function busyFiles(good) {
  const made = (edit) => { const boxes = apart(good); edit(boxes); return bytesOf(boxes) }
  const manyTracks = (kind) => made((boxes) => {
    samples(boxes, { count: 100000, size: 1, each: 100000, data: Buffer.alloc(100000) })
    const [moov] = boxes.filter(b => b.name === 'moov')
    const trak = moov.boxes.find(b => b.name === 'trak')
    inside(trak.boxes, 'mdia/hdlr').data.write(kind, 8)
    moov.boxes.push(...Array.from({ length: 1000 }, () => trak))
  })
  const set = (boxes) => { const { data } = inside(boxes, `${STBL}/stsd/avc1/avcC`); return Buffer.from(data.subarray(8, 8 + data.readUInt16BE(6))) }
  return {
    'a thousand tracks of text that name a hundred thousand samples each': manyTracks('text'),
    'a thousand tracks of sound that share the same data': manyTracks('soun'),
    'a hundred thousand pictures on the same three megabytes': made((boxes) => {
      inside(boxes, `${STBL}/stsd/avc1/avcC`).data[4] = 0xfc
      const data = Buffer.alloc(3400000)
      for (let i = 0; i < data.length; i += 2) { data[i] = 1; data[i + 1] = 6 }
      samples(boxes, { count: 100000, size: data.length, each: 1, data })
    }),
    'one picture that describes itself a hundred thousand times': made((boxes) => {
      const unit = set(boxes)
      const one = Buffer.concat([words(unit.length), unit])
      const data = Buffer.concat(Array.from({ length: Math.floor(3400000 / one.length) }, (_, i) => { const b = Buffer.from(one); b.writeUInt32BE(i, b.length - 4); return b }))
      samples(boxes, { count: 1, size: data.length, each: 1, data })
    }),
    'half a million empty boxes': Buffer.concat([good, ...Array(480000).fill(bytesOf([box('free')]))]),
    'boxes in each other without an end': made((boxes) => { let inner = box('udta'); for (let i = 0; i < 3000; i++) inner = box('meta', words(0), inner); inside(boxes, 'moov').boxes.push(inner) }),
  }
}
