// The MP4 file of a game's preview video: writing one, and reading what any file really holds. Plain
// bytes and nothing of Node or of a browser, so a page and Studio use the same file.
//
// What is written is one H.264 track and at most one sound track (AAC or Opus), not in fragments, with
// the index (moov) before the data, so it starts to play while it is still being downloaded.

/** What a preview video may be. */
export const VIDEO_RULES = Object.freeze({
  seconds: Object.freeze({ min: 5, max: 15, usual: 10, tolerance: 0.3 }),
  width: Object.freeze({ min: 854, max: 1280 }),
  // Two pixels of the width and of the height: an encoder makes both even, so 854x480 is as near as it gets.
  shape: Object.freeze({ across: 16, down: 9, tolerance: 2 }),
  framesPerSecond: 30,
  bytes: 4 * 1024 * 1024,
  // How far apart the places may be in which a file says how long it is: encoders start late and fill up the end by less than this.
  timesApart: 0.25,
})

// --- writing ---------------------------------------------------------------------------------------

const MOVIE_SCALE = 1000
const CHUNK_SECONDS = 0.5

const joined = (parts) => {
  const all = new Uint8Array(parts.reduce((n, part) => n + part.length, 0))
  let at = 0
  for (const part of parts) { all.set(part, at); at += part.length }
  return all
}
const letters = (text) => Uint8Array.from(text, c => c.charCodeAt(0))
const u8 = (...values) => Uint8Array.from(values)
const u16 = (...values) => joined(values.map(v => u8((v >> 8) & 255, v & 255)))
const u32 = (...values) => joined(values.map(v => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255)))
const zeros = (n) => new Uint8Array(n)
const box = (name, ...parts) => { const body = joined(parts); return joined([u32(body.length + 8), letters(name), body]) }
const full = (name, version, flags, ...parts) => box(name, u8(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts)
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)

/** Equal neighbours as [count, value] pairs, which is how stts keeps durations. */
function runs(values) {
  const out = []
  for (const value of values) { const last = out.at(-1); if (last?.[1] === value) last[0]++; else out.push([1, value]) }
  return out
}

// A length in MPEG-4 descriptors: one byte is enough for everything written here.
const descriptor = (tag, ...parts) => { const body = joined(parts); return joined([u8(tag, body.length), body]) }

function soundEntry({ codec, config, delay, samples, seconds }) {
  const entry = (name, extra) => box(name, zeros(6), u16(1), zeros(8), u16(2, 16), zeros(4), u32(48000 * 65536), extra)
  if (codec === 'opus') {
    // The encoder describes itself in OpusHead, whose numbers are little-endian; dOps wants them the other way round.
    const head = new DataView(config.buffer, config.byteOffset, config.byteLength)
    return entry('Opus', box('dOps', u8(0, config[9]), u16(delay), u32(head.getUint32(12, true)), u16(head.getUint16(16, true)), u8(config[18])))
  }
  const rate = Math.round((samples.reduce((n, s) => n + s.data.length, 0) * 8) / seconds)
  const decoder = descriptor(4, u8(0x40, 0x15, 0, 0, 0), u32(rate, rate), descriptor(5, config))
  return entry('mp4a', full('esds', 0, 0, descriptor(3, u16(2), u8(0), decoder, descriptor(6, u8(2)))))
}

const pictureEntry = ({ width, height, config }) => box('avc1', zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000), zeros(4), u16(1), zeros(32), u16(24, 0xffff),
  box('avcC', config),
  // BT.709, limited range: what the encoder is given (video-encode.js).
  box('colr', letters('nclx'), u16(1, 1, 1), u8(0)))

/** One track. chunks: how many samples stand together in the file, in order; offsets: where each begins. */
function trackBox({ id, kind, scale, seconds, samples, entry, delay = 0, width = 0, height = 0 }, chunks, offsets) {
  const units = samples.reduce((n, s) => n + s.units, 0)
  const sound = kind === 'soun'
  const perChunk = chunks.flatMap((count, i) => (chunks[i - 1] === count ? [] : [[i + 1, count, 1]]))
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []))
  const durations = runs(samples.map(s => s.units))
  return box('trak',
    full('tkhd', 0, 3, u32(0, 0, id, 0, Math.round(seconds * MOVIE_SCALE)), zeros(8), u16(0, 0, sound ? 0x100 : 0, 0), MATRIX, u32(width * 65536, height * 65536)),
    // What an encoder puts before the sound, and after it to fill its last packet, is not to be heard:
    // every player has to know how much that is, also where nothing stands before it.
    ...(sound ? [box('edts', full('elst', 0, 0, u32(1, Math.round(seconds * MOVIE_SCALE), delay), u16(1, 0)))] : []),
    box('mdia',
      full('mdhd', 0, 0, u32(0, 0, scale, units), u16(0x55c4, 0)),
      full('hdlr', 0, 0, u32(0), letters(kind), zeros(12), letters(sound ? 'Sound\0' : 'Picture\0')),
      box('minf',
        sound ? full('smhd', 0, 0, zeros(4)) : full('vmhd', 0, 1, zeros(8)),
        box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box('stbl',
          full('stsd', 0, 0, u32(1), entry),
          full('stts', 0, 0, u32(durations.length, ...durations.flat())),
          ...(sound ? [] : [full('stss', 0, 0, u32(keys.length, ...keys))]),
          full('stsc', 0, 0, u32(perChunk.length, ...perChunk.flat())),
          full('stsz', 0, 0, u32(0, samples.length, ...samples.map(s => s.data.length))),
          full('stco', 0, 0, u32(offsets.length, ...offsets))))))
}

/**
 * The file. picture: { width, height, framesPerSecond, config (avcC), samples: [{ data, key }] } in the order they are shown.
 * sound: null or { codec: 'aac' | 'opus', config (AudioSpecificConfig or OpusHead), delay, samples: [{ data, frames }] },
 * stereo at 48000; delay: how many samples a decoder gives before the first one of the sound. seconds: how long it plays.
 */
export function writeMp4({ picture, sound = null, seconds }) {
  const tracks = [{ id: 1, kind: 'vide', scale: picture.framesPerSecond * 512, seconds, width: picture.width, height: picture.height, entry: pictureEntry(picture), samples: picture.samples.map(({ data, key }) => ({ data, key, units: 512 })) }]
  if (sound) tracks.push({ id: 2, kind: 'soun', scale: 48000, seconds, delay: sound.delay, entry: soundEntry({ ...sound, seconds }), samples: sound.samples.map(({ data, frames }) => ({ data, units: frames })) })
  // Picture and sound of the same half second stand next to each other.
  const chunks = tracks.map(() => [])
  const order = []
  const next = tracks.map(() => 0)
  const reached = tracks.map(() => 0)
  for (let until = CHUNK_SECONDS; next.some((at, t) => at < tracks[t].samples.length); until += CHUNK_SECONDS) {
    tracks.forEach(({ samples, scale }, t) => {
      const from = next[t]
      while (next[t] < samples.length && reached[t] / scale < until) reached[t] += samples[next[t]++].units
      if (next[t] > from) { chunks[t].push(next[t] - from); order.push({ t, data: samples.slice(from, next[t]).map(s => s.data) }) }
    })
  }
  const head = box('ftyp', letters('isom'), u32(512), letters('isomiso2avc1mp41'))
  const movie = (offsets) => box('moov',
    full('mvhd', 0, 0, u32(0, 0, MOVIE_SCALE, Math.round(seconds * MOVIE_SCALE), 0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
    ...tracks.map((track, t) => trackBox(track, chunks[t], offsets[t])))
  let at = head.length + movie(chunks.map(list => list.map(() => 0))).length + 8
  const offsets = tracks.map(() => [])
  for (const { t, data } of order) { offsets[t].push(at); at += data.reduce((n, d) => n + d.length, 0) }
  const media = order.flatMap(({ data }) => data)
  return joined([head, movie(offsets), u32(8 + media.reduce((n, d) => n + d.length, 0)), letters('mdat'), ...media])
}

// --- reading ---------------------------------------------------------------------------------------
//
// The file may come from anywhere, so every number in it may be wrong, or stand there to keep its reader busy.
// Of its structure is asked what a publishing service asks before it takes a video: a box that has to be there
// is there once, a table is no longer than its box, and every sample lies in the data of the file, which holds
// all of them together. A box is { name, view }, the view being what is in it, so nothing is read past its end.

// An ordinary file has less than a hundred boxes and some thousand samples. One that has more than this, in all its tracks together, is not read on.
const MOST = Object.freeze({ boxes: 10000, deep: 12, data: 16, samples: 100000, sets: 1000, setBytes: 1024, soundConfig: 64 })

class Broken extends Error {}
class Endless extends Broken {}
const broken = (why) => new Broken(why)

const nameAt = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))
const long = (view, at) => view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4)
const bytesOf = (view) => new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
const within = (view, from, to) => { if (to > view.byteLength) throw broken('a part of it is cut off'); return new DataView(view.buffer, view.byteOffset + from, to - from) }

/** The boxes that stand side by side in `view` from `from` on. zeros: four zero bytes may stand behind the last one, as QuickTime ends such a list. */
function boxesIn(file, view, from = 0, { zeros = false } = {}) {
  const list = []
  if (from > view.byteLength) throw broken('a part of it is cut off')
  for (let at = from; at < view.byteLength;) {
    const left = view.byteLength - at
    if (zeros && left === 4 && view.getUint32(at) === 0) break
    if (left < 8) throw broken(`${left} byte(s) too many stand behind a box`)
    if (++file.boxes > MOST.boxes) throw broken(`it has more than ${MOST.boxes} boxes`)
    const name = nameAt(view, at + 4)
    let size = view.getUint32(at)
    let head = 8
    if (size === 1) { size = long(view, at + 8); head = 16 }
    if (size === 0) throw broken(`the box ${JSON.stringify(name)} does not say how long it is, so nobody can tell whether all of it is there`)
    if (size < head || size > left) throw broken(`the box ${JSON.stringify(name)} is longer than what is left of the file; the file may be cut off`)
    list.push({ name, view: within(view, at + head, at + size) })
    at += size
  }
  return list
}

/** What is in the box called `name`. Of two, one player believes the first and another the last. */
function one(boxes, name) {
  const found = boxes.filter(b => b.name === name)
  if (found.length !== 1) throw broken(found.length ? `it has the box "${name}" ${found.length} times where it belongs once` : `the box "${name}" is missing`)
  return found[0].view
}
const maybe = (boxes, name) => (boxes.some(b => b.name === name) ? one(boxes, name) : null)

/** The count that stands at `at` before a table with rows of `width` bytes. */
function rowsAt(view, at, width) {
  const rows = view.getUint32(at)
  if (rows * width > view.byteLength - at - 4) throw broken('a table is longer than its box')
  return rows
}

/** Whether the numbers of a box have 64 bits, as its version 1 says. */
function isWide(view) {
  const version = view.getUint8(0)
  if (version > 1) throw broken(`a box is of version ${version}, which no player knows`)
  return version === 1
}

/** The bits of a parameter set, without the bytes that only keep a start code from showing up; plain: there are none of those. */
function bitsOf(bytes, { plain: asIs = false } = {}) {
  const plain = asIs ? bytes : []
  if (!asIs) for (let i = 0; i < bytes.length; i++) if (!(bytes[i] === 3 && i >= 2 && bytes[i - 1] === 0 && bytes[i - 2] === 0)) plain.push(bytes[i])
  let at = 0
  const bit = () => { if (at >= plain.length * 8) throw broken('a description is cut off'); const value = (plain[at >> 3] >> (7 - (at & 7))) & 1; at++; return value }
  const bits = (n) => { let value = 0; for (let i = 0; i < n; i++) value = value * 2 + bit(); return value }
  return { bits, left: () => plain.length * 8 - at, golomb: () => { let n = 0; while (!bit()) if (++n > 32) throw broken('the H.264 description cannot be read'); return 2 ** n - 1 + bits(n) } }
}

const PROFILES = { 66: 'Baseline', 77: 'Main', 88: 'Extended', 100: 'High', 110: 'High 10', 122: 'High 4:2:2', 244: 'High 4:4:4' }
// The profiles whose parameter set says which colours and how many bits; the others have 4:2:0 and 8 bits.
const SAYS_CHROMA = new Set([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135])
const CHROMA = ['4:0:0', '4:2:0', '4:2:2', '4:4:4']

/** What a parameter set says of the pictures. unit: with the byte in front that names it. */
function readParameters(unit) {
  if (unit.length < 4 || unit.length > MOST.setBytes || (unit[0] & 0x9f) !== 7) throw broken('the H.264 description cannot be read')
  const { bits, golomb } = bitsOf(unit.subarray(1))
  const number = bits(8)
  bits(16)
  golomb()
  let chroma = 1
  let bitDepth = 8
  let apart = false
  if (SAYS_CHROMA.has(number)) {
    chroma = golomb()
    if (chroma === 3) apart = bits(1) === 1
    bitDepth = Math.max(8 + golomb(), 8 + golomb())
    bits(1)
    // The scaling lists: how many numbers there are depends on the numbers.
    if (bits(1)) for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) if (bits(1)) for (let k = 0, last = 8, next = 8; k < (i < 6 ? 16 : 64); k++) { if (next) { const step = golomb(); next = (last + (step % 2 ? (step + 1) / 2 : -step / 2) + 256) & 255 } last = next || last }
  }
  golomb()
  const order = golomb()
  if (order > 2) throw broken('the H.264 description cannot be read')
  if (order === 0) golomb()
  if (order === 1) { bits(1); golomb(); golomb(); for (let n = golomb(); n > 0; n--) golomb() }
  golomb()
  bits(1)
  const across = golomb() + 1
  const down = golomb() + 1
  const fields = bits(1) ? 1 : 2
  if (fields === 2) bits(1)
  bits(1)
  const cropped = bits(1) ? [golomb() + golomb(), golomb() + golomb()] : [0, 0]
  const halves = apart ? 0 : chroma
  const width = across * 16 - cropped[0] * (halves === 1 || halves === 2 ? 2 : 1)
  const height = fields * (down * 16 - cropped[1] * (halves === 1 ? 2 : 1))
  // Pixels that are not square: 0 says nothing of it, 1 that they are, 255 gives two numbers.
  let square = true
  if (bits(1) && bits(1)) { const ratio = bits(8); square = ratio === 255 ? bits(16) === bits(16) : ratio <= 1 }
  return { number, profile: PROFILES[number] ?? `profile ${number}`, chroma: CHROMA[chroma] ?? `chroma ${chroma}`, bitDepth, width, height, square }
}

const UNREADABLE = Object.freeze({ profile: 'a description that cannot be read' })

/** What avcC says: { config, head (how many bytes the length of a unit takes), units and sets (its parameter sets, as bytes and as read) }. */
function readPictureConfig(view) {
  const config = bytesOf(view).slice()
  const head = (config[4] & 3) + 1
  const units = []
  let at = 6
  for (let i = 0; i < (config[5] & 31); i++) {
    const length = view.getUint16(at)
    units.push(bytesOf(within(view, at + 2, at + 2 + length)))
    at += 2 + length
  }
  // Behind them stand the second kind of parameter sets, without which no picture can be made either.
  if (config[0] !== 1 || head === 3 || !units.length || view.getUint8(at) === 0) throw broken('the H.264 description cannot be read')
  const sets = units.map(readParameters).map(set => (set.number === config[1] ? set : { ...set, profile: `${set.profile} by its pictures and another by its description` }))
  return { config, head, units, sets }
}

/** Walks through the pictures: every unit is as long as it says, and a parameter set among them, which takes the place of the one in the description, is added to the sets. */
function readUnits(file, { head, units, sets }, samples) {
  const { view, bytes } = file
  const [first] = units.map(String)
  const known = new Set(units.map(String))
  let others = 0
  for (const { at, size } of samples) {
    for (let from = at, end = at + size; from < end;) {
      let length = 0
      for (let i = 0; i < head && from + i < end; i++) length = length * 256 + view.getUint8(from + i)
      from += head
      if (length === 0 || from + length > end) throw broken('a picture is not as long as it says')
      if ((view.getUint8(from) & 31) === 7) {
        const unit = bytes.subarray(from, from + length)
        const name = String(unit)
        if (name !== first && ++others > MOST.sets) throw broken(`its pictures are described anew more than ${MOST.sets} times`)
        if (!known.has(name)) { known.add(name); try { sets.push(readParameters(unit)) } catch { sets.push(UNREADABLE) } }
      }
      from += length
    }
  }
}

/** What is in the MPEG-4 descriptor with this tag at `at`; its length has seven bits in each of up to four bytes. */
function descriptorAt(view, at, tag) {
  if (view.getUint8(at) !== tag) throw broken('the sound is not described in the usual order')
  let length = 0
  for (let i = 1; ; i++) {
    const byte = view.getUint8(at + i)
    length = length * 128 + (byte & 127)
    if (byte < 128) return within(view, at + i + 1, at + i + 1 + length)
    if (i === 4) throw broken('the description of the sound is cut off')
  }
}

/** What an esds says: whether it is MPEG-4 sound (MP3 stands in the same box), and of that the object type, 2 being AAC-LC. */
function readEsds(view) {
  const stream = descriptorAt(view, 4, 3)
  const flags = stream.getUint8(2)
  let at = 3 + (flags & 128 ? 2 : 0)
  if (flags & 64) at += 1 + stream.getUint8(at)
  const decoder = descriptorAt(stream, at + (flags & 32 ? 2 : 0), 4)
  if (decoder.getUint8(0) !== 0x40) return { mpeg4: false }
  const config = bytesOf(descriptorAt(decoder, 13, 5)).slice()
  if (config.length > MOST.soundConfig) throw broken('the description of the sound is too long')
  return { mpeg4: true, config, ...readAacConfig(config) }
}

/** Whether a dOps is one that every player reads: more than two channels need a table of which is which. */
function isOpusConfig(view) {
  const channels = view.getUint8(1)
  return view.getUint8(0) === 0 && channels > 0 && (view.getUint8(10) === 0 ? channels <= 2 : view.byteLength >= 13 + channels)
}

/**
 * { objectType, doubled, channels }: doubled for HE-AAC, which says so with its own object type or, for old players, calls
 * itself AAC-LC and adds a mark at the end. ffmpeg writes the mark for plain AAC-LC too, with a 0 in it.
 */
function readAacConfig(config) {
  const { bits, left } = bitsOf(config, { plain: true })
  const objectType = bits(5)
  if (objectType !== 2) return { objectType }
  if (bits(4) === 15) bits(24)
  const channels = bits(4)
  bits(1)
  if (bits(1)) bits(14)
  bits(1)
  return { objectType, channels, doubled: left() >= 17 && bits(11) === 0x2b7 && [5, 22].includes(bits(5)) && bits(1) === 1 }
}

/**
 * Where each sample stands in the file and when it is due, in the order it is decoded: { samples: [{ at, size, seconds,
 * units, key }], first and last (when the first one begins and the last one ends, as shown), decoded (how long all of them are) }.
 * kinds: how many descriptions the track has, one of which every chunk names.
 */
function readSamples(file, stbl, scale, kinds) {
  const sizes = one(stbl, 'stsz')
  const same = sizes.getUint32(4)
  const count = same ? sizes.getUint32(8) : rowsAt(sizes, 8, 4)
  file.samples += count
  if (file.samples > MOST.samples) throw new Endless(`its tables name more than ${MOST.samples} pictures and pieces of sound, far more than a preview has`)

  const groups = one(stbl, 'stsc')
  const wide = stbl.some(b => b.name === 'co64')
  if (wide && stbl.some(b => b.name === 'stco')) throw broken('it says in two places where its data is')
  const starts = one(stbl, wide ? 'co64' : 'stco')
  const [groupCount, chunks] = [rowsAt(groups, 4, 12), rowsAt(starts, 4, wide ? 8 : 4)]
  const group = (g, field) => groups.getUint32(8 + g * 12 + field * 4)
  if (!count || !chunks || !groupCount) throw broken('a track has nothing in it')
  for (let g = 0; g < groupCount; g++) {
    const [begins, holds, kind] = [0, 1, 2].map(field => group(g, field))
    if ((g ? begins <= group(g - 1, 0) : begins !== 1) || begins > chunks || !holds || kind < 1 || kind > kinds) throw broken('the table of its chunks (stsc) cannot be true')
  }

  const times = one(stbl, 'stts')
  const shifts = maybe(stbl, 'ctts')
  const timeRows = rowsAt(times, 4, 8)
  const shiftRows = shifts ? rowsAt(shifts, 4, 8) : 0
  let timed = 0
  for (let row = 0; row < timeRows; row++) timed += times.getUint32(8 + row * 8)
  if (timed !== count) throw broken('it has another number of times than of pictures or pieces of sound')
  // Only whoever takes the pictures apart needs it (video-encode.js), so a damaged one is no reason to refuse the file.
  const sync = stbl.find(b => b.name === 'stss')?.view
  const marked = sync?.byteLength >= 8 ? sync.getUint32(4) : Infinity
  const keys = sync && marked <= count && marked * 4 <= sync.byteLength - 8 ? new Set(Array.from({ length: marked }, (_, i) => sync.getUint32(8 + i * 4))) : null

  const samples = []
  let [due, first, last] = [0, Infinity, -Infinity]
  let [time, left] = [-1, 0]
  let [shift, moves] = [-1, 0]
  for (let c = 1, g = 0; c <= chunks; c++) {
    if (g + 1 < groupCount && group(g + 1, 0) === c) g++
    const start = wide ? long(starts, c * 8) : starts.getUint32(4 + c * 4)
    let at = start
    if (group(g, 1) > count - samples.length) throw broken('its chunks hold more than its tables name')
    for (let i = 0; i < group(g, 1); i++) {
      const size = same || sizes.getUint32(12 + samples.length * 4)
      while (!left) left = times.getUint32(8 + ++time * 8)
      while (shifts && !moves) { if (++shift === shiftRows) throw broken('not every picture says when it is shown'); moves = shifts.getUint32(8 + shift * 8) }
      const units = times.getUint32(12 + time * 8)
      // Signed in both versions: some encoders write a negative one into the first, which has none.
      const shown = due + (shifts ? shifts.getInt32(12 + shift * 8) : 0)
      samples.push({ at, size, seconds: shown / scale, units, key: keys ? keys.has(samples.length + 1) : true })
      first = Math.min(first, shown)
      last = Math.max(last, shown + units)
      due += units
      left--
      moves--
      at += size
    }
    if (!file.data.some(({ from, to }) => start >= from && at <= to)) throw broken('a picture or a sound does not stand in the data of the file; the file may be cut off')
    file.used += at - start
    if (file.used > file.room) throw broken('its pictures and sounds together are longer than the data they stand in')
  }
  if (samples.length !== count) throw broken('the index names more samples than it has places for')
  return { samples, first: first / scale, last: last / scale, decoded: due / scale }
}

/** What stands at the front of mvhd and mdhd alike: how many units a second has, and how many seconds there are. */
function readTimes(view) {
  const wide = isWide(view)
  const scale = view.getUint32(wide ? 20 : 12)
  if (!scale) throw broken('it has no time scale')
  return { scale, seconds: (wide ? long(view, 24) : view.getUint32(16)) / scale, end: wide ? 32 : 20 }
}

const UPRIGHT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]
/** Whether the matrix at `at` leaves the picture as it is. All of it has to be there. */
const isUpright = (view, at) => { const matrix = within(view, at, at + 36); return UPRIGHT.every((n, i) => matrix.getUint32(i * 4) === n) }
const near = (a, b) => Math.abs(a - b) <= VIDEO_RULES.timesApart

/**
 * Which part of a track plays and when: { wait, start, length (s), plain }, or null when all of it does. plain: it is one
 * piece at its own speed after a wait, as encoders write it; anything else hides something, or plays it another way.
 */
function readEdits(file, trak, scale, movieScale) {
  const edts = maybe(trak, 'edts')
  const elst = edts && maybe(boxesIn(file, edts), 'elst')
  if (!elst) return null
  const wide = isWide(elst)
  const width = wide ? 20 : 12
  const rows = rowsAt(elst, 4, width)
  if (!rows) return null
  let wait = 0
  for (let row = 0; ; row++) {
    const at = 8 + row * width
    const seconds = (wide ? long(elst, at) : elst.getUint32(at)) / movieScale
    const media = wide ? elst.getInt32(at + 8) * 2 ** 32 + elst.getUint32(at + 12) : elst.getInt32(at + 4)
    if (media === -1 && row < rows - 1) { wait += seconds; continue }
    return { wait, start: media / scale, length: seconds, plain: row === rows - 1 && media >= 0 && elst.getUint32(at + width - 4) === 0x10000 }
  }
}

/** The picture's part of a track: its sizes, its parameter sets and the name a decoder knows it by. shownSize: as the head of the track gives it. */
function readPicture(file, entry, track, shownSize) {
  track.width = entry.view.getUint16(24)
  track.height = entry.view.getUint16(26)
  const sizes = [shownSize]
  track.square = true
  if (track.codec === 'avc1') {
    const parts = boxesIn(file, entry.view, 78, { zeros: true })
    const pasp = maybe(parts, 'pasp')
    const clap = maybe(parts, 'clap')
    const avcC = maybe(parts, 'avcC')
    if (pasp) track.square = pasp.getUint32(0) === pasp.getUint32(4) && pasp.getUint32(0) > 0
    // A frame around a part of the picture: only one around all of it changes nothing.
    if (clap) track.framed = [track.width, track.height, 0, 0].some((whole, i) => clap.getUint32(i * 8) / clap.getUint32(i * 8 + 4) !== whole)
    let described = null
    try { described = avcC && readPictureConfig(avcC) } catch (error) { if (!(error instanceof Broken) && !(error instanceof RangeError)) throw error }
    if (!described) track.codec = 'H.264 with a description that cannot be read'
    else {
      readUnits(file, described, track.samples)
      const { config, sets } = described
      const { profile, chroma, bitDepth } = sets[0]
      Object.assign(track, { config, sets, profile, chroma, bitDepth, decoder: `avc1.${[...config.subarray(1, 4)].map(b => b.toString(16).padStart(2, '0')).join('')}` })
      const read = sets.filter(set => set !== UNREADABLE)
      sizes.push(...read.map(set => [set.width, set.height]))
      track.square &&= read.every(set => set.square)
    }
  }
  // A size that another place of the file gives, or null: players differ in whom they believe.
  track.otherSize = sizes.find(([w, h]) => Math.abs(w - track.width) >= 1 || Math.abs(h - track.height) >= 1) ?? null
}

/** The sound's part of a track. described: in the one way that every player reads. */
function readSound(file, entry, track) {
  if (track.codec !== 'mp4a' && track.codec !== 'Opus') return
  track.described = false
  // Another version is QuickTime's, with more fields before the boxes.
  if (entry.view.getUint16(8) !== 0) return
  const parts = boxesIn(file, entry.view, 28, { zeros: true })
  try {
    if (track.codec === 'Opus') track.described = isOpusConfig(one(parts, 'dOps'))
    else Object.assign(track, readEsds(one(parts, 'esds')), { described: true })
  } catch (error) { if (!(error instanceof Broken) && !(error instanceof RangeError)) throw error }
}

function readTrack(file, trak, movieScale) {
  const tkhd = one(trak, 'tkhd')
  const mdia = boxesIn(file, one(trak, 'mdia'))
  const kind = nameAt(one(mdia, 'hdlr'), 8)
  // Another kind is refused for being there, whatever it holds.
  if (kind !== 'vide' && kind !== 'soun') return { kind, samples: [], plays: 0, seconds: 0, agrees: true }
  const wide = isWide(tkhd)
  const matrix = wide ? 52 : 40
  const shown = (wide ? long(tkhd, 28) : tkhd.getUint32(20)) / movieScale
  const minf = boxesIn(file, one(mdia, 'minf'))
  const places = boxesIn(file, one(boxesIn(file, one(minf, 'dinf')), 'dref'), 8)
  if (!places.length || !places.every(place => place.view.getUint32(0) & 1)) throw broken('its pictures or its sound stand in another file')
  const stbl = boxesIn(file, one(minf, 'stbl'))
  const stsd = one(stbl, 'stsd')
  const entries = boxesIn(file, stsd, 8)
  if (!entries.length || entries.length !== stsd.getUint32(4)) throw broken('a track does not say what it holds')
  const { scale, seconds: said } = readTimes(one(mdia, 'mdhd'))
  const track = { kind, codec: entries.length > 1 ? 'more than one kind of' : entries[0].name, samples: [], decoded: 0, turned: !isUpright(tkhd, matrix) }
  if (!file.fragmented) {
    const { samples, first, last, decoded } = readSamples(file, stbl, scale, entries.length)
    const edit = readEdits(file, trak, scale, movieScale)
    Object.assign(track, {
      samples, decoded,
      // How long it plays, and when it ends in the movie.
      plays: edit ? edit.length : last - first,
      seconds: edit ? edit.wait + edit.length : last,
    })
    track.agrees = near(said, decoded) && near(shown, track.seconds) && (!edit || (edit.plain && near(edit.start, first) && near(edit.start + edit.length, last)))
  }
  const shownSize = [36, 40].map(at => tkhd.getUint32(matrix + at) / 65536)
  if (kind === 'vide') readPicture(file, entries[0], track, shownSize)
  else readSound(file, entries[0], track)
  return track
}

const NOTES = ['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta', 'meta', 'ilst']
const PLACE_BOXES = ['\u00a9xyz', 'loci']
const PLACE_KEY = 'com.apple.quicktime.location.'

/** The names that a `keys` lists. */
function keysIn(view) {
  const names = []
  for (let i = 0, at = 8, rows = rowsAt(view, 4, 8); i < rows; i++) {
    const size = view.getUint32(at)
    if (size < 8) throw broken('its notes cannot be read')
    names.push(String.fromCharCode(...bytesOf(within(view, at + 8, at + size)).subarray(0, PLACE_KEY.length)))
    at += size
  }
  return names
}

/** Whether `boxes`, or a box in them, say where the video was recorded, in one of the ways in which phones write it. notes: they stand in a udta. */
function tellsPlace(file, boxes, { notes = false, deep = 0 } = {}) {
  if (deep > MOST.deep) throw broken('its boxes stand too deep in each other')
  // All of them are looked through, so that one that is damaged is found wherever it stands.
  return boxes.map(({ name, view }) => {
    if (notes && PLACE_BOXES.includes(name)) return true
    if (name === 'keys') return keysIn(view).includes(PLACE_KEY)
    if (!NOTES.includes(name)) return false
    // MP4 puts a version of four bytes before what is in a meta, and QuickTime does not.
    const from = name === 'meta' && !(view.byteLength >= 8 && nameAt(view, 4) === 'hdlr') ? 4 : 0
    return tellsPlace(file, boxesIn(file, view, from, { zeros: name === 'udta' }), { notes: notes || name === 'udta', deep: deep + 1 })
  }).includes(true)
}

const BRANDS = /^(isom|iso[2-9a-c]|mp4[12]|avc1|M4V[ HP]|MSNV|dash)$/
// What may stand beside each other in a file that is not in fragments.
const TOP = ['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'uuid', 'udta', 'meta']

/**
 * What the bytes hold: { problem } when they are no MP4 that can be read, else { strange (the name of a box that belongs in no
 * such file, or null), indexFirst, fragmented, located (whether it says where it was recorded), turned, seconds, agrees, tracks }.
 * agrees: every place that says how long something is says about the same. A track is { kind: 'vide' | 'soun' | another, codec,
 * seconds (when it ends), plays (how long), decoded (of what is stored), agrees, turned, samples }, and has more to it:
 * a picture track width, height, otherSize, framed and square; an H.264 one also sets ([{ profile, chroma, bitDepth, width,
 * height, square }]), profile, chroma and bitDepth of the first of them, config, and decoder (the name a browser knows it by);
 * a sound track described, and an AAC one mpeg4, objectType, doubled, channels and config. Nothing goes by the name of the file.
 */
export function readMp4(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // used and room: how many bytes the samples take, and how many there are for them.
  const file = { view, bytes, boxes: 0, samples: 0, used: 0, room: 0, data: [], fragmented: false }
  try {
    if (bytes.length < 16 || nameAt(view, 4) !== 'ftyp') return { problem: 'it does not begin as an MP4 does' }
    const top = boxesIn(file, view)
    const ftyp = one(top, 'ftyp')
    if (ftyp.byteLength % 4 || ftyp.byteLength < 8 || ftyp.byteLength > 1024) throw broken('it does not say as it should which kind of file it is')
    const brands = Array.from({ length: ftyp.byteLength / 4 }, (_, i) => (i === 1 ? '' : nameAt(ftyp, i * 4)))
    if (!brands.some(name => BRANDS.test(name))) return { problem: `it is another kind of file by its own word (${JSON.stringify(brands[0])}), such as a QuickTime movie, whatever its name ends with` }
    if (!top.some(b => b.name === 'moov')) return { problem: 'it has no index (moov): it was not finished, or is cut off' }
    const moov = boxesIn(file, one(top, 'moov'))
    file.fragmented = top.some(b => b.name === 'moof') || moov.some(b => b.name === 'mvex')
    file.data = top.filter(b => b.name === 'mdat').map(b => { const from = b.view.byteOffset - bytes.byteOffset; return { from, to: from + b.view.byteLength } })
    file.room = file.data.reduce((n, { from, to }) => n + to - from, 0)
    if (!file.fragmented && (!file.data.length || file.data.length > MOST.data)) throw broken(`its pictures stand in ${file.data.length} boxes of data (mdat); one is usual`)
    const mvhd = one(moov, 'mvhd')
    const movie = readTimes(mvhd)
    const tracks = moov.filter(b => b.name === 'trak').map(b => readTrack(file, boxesIn(file, b.view), movie.scale))
    const seconds = Math.max(0, ...tracks.map(t => t.seconds ?? 0))
    const names = top.map(b => b.name)
    return {
      strange: file.fragmented ? null : names.find(name => !TOP.includes(name)) ?? null,
      indexFirst: !names.includes('mdat') || names.indexOf('moov') < names.indexOf('mdat'),
      fragmented: file.fragmented,
      located: tellsPlace(file, top),
      turned: !isUpright(mvhd, movie.end + 16),
      seconds,
      agrees: near(movie.seconds, seconds) && tracks.every(t => t.agrees),
      tracks,
    }
  } catch (error) {
    if (!(error instanceof Broken) && !(error instanceof RangeError)) throw error
    return { problem: error instanceof Broken ? error.message : 'a part of it is cut off', endless: error instanceof Endless }
  }
}
