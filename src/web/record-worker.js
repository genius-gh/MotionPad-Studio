// Remembers the last seconds of the game's picture and sound beside the page that plays it, so that the
// game does not wait for any of this. The page hands over the two streams of its own tab (record-page.js)
// and says where in it the game stands. The game is cut out here: Chrome 159's own way, cropTo, often
// gave no picture at all afterwards (4 times in 10 on a Mac).
import { createRing, cut, WAIT_FOR_LAST_MS } from './record-ring.js'
import { stretchesOf } from './video-tap.js'

const SIZE = { width: 1280, height: 720 }
const JPEG_QUALITY = 0.9
// A little more than the longest video, for what is still on its way when the button is pressed.
const MOST_MS = 11000
// 300 pictures of a game that moves everywhere take about 60 MB.
const MOST_PICTURE_BYTES = 96 * 1024 * 1024
const MOST_SOUND_BYTES = 8 * 1024 * 1024
const PIECE_S = 0.05
const TELL_MS = 250
// The tab gives a sound this much later than the picture of the same moment: 0 to 40 ms were measured
// on macOS, Windows and Linux.
const SOUND_LATE_MS = 30

const now = () => performance.timeOrigin + performance.now()
const pictures = createRing({ ms: MOST_MS, bytes: MOST_PICTURE_BYTES })
const sound = createRing({ ms: MOST_MS, bytes: MOST_SOUND_BYTES })
let keeps = false
let hasSound = false
// How much later than its own stamp a picture arrives. One that waited here for the one before it
// arrives later still, so the quickest one says it.
let lag = Infinity
let screen = null
let place = null

async function keepPictures(readable) {
  const g = new OffscreenCanvas(SIZE.width, SIZE.height).getContext('2d', { alpha: false, willReadFrequently: true })
  g.imageSmoothingQuality = 'high'
  const picture = () => g.canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY })
  const reader = readable.getReader()
  for (;;) {
    const { value: frame, done } = await reader.read()
    if (done) return
    const stamp = frame.timestamp / 1000
    lag = Math.min(lag, now() - stamp)
    const [wide, high] = [frame.displayWidth, frame.displayHeight]
    g.drawImage(frame, place.x * wide, place.y * high, place.width * wide, place.height * high, 0, 0, SIZE.width, SIZE.height)
    screen = picture
    // Before anything else: the browser has only a few of them to give.
    frame.close()
    if (!keeps) continue
    const blob = await picture()
    if (keeps) pictures.add({ at: stamp, size: blob.size, blob })
  }
}

async function keepSound(readable) {
  hasSound = true
  const reader = readable.getReader()
  let next = null
  let piece = null
  for (;;) {
    const { value: data, done } = await reader.read()
    if (done) return
    const { sampleRate: rate, numberOfFrames: length, numberOfChannels: channels } = data
    // Counted, since the stamps of pieces that follow each other are rounded; one that is far off means that some were lost.
    const due = Math.round((data.timestamp * rate) / 1e6)
    if (next === null || Math.abs(due - next) > rate / 50) { next = due; piece = null }
    if (!piece) piece = { rate, frame: next, at: now() - (length / rate) * 1000, length: 0, parts: [] }
    const part = [0, 1].map((c) => { const samples = new Float32Array(length); data.copyTo(samples, { planeIndex: Math.min(c, channels - 1), format: 'f32-planar' }); return samples })
    data.close()
    piece.parts.push(part)
    piece.length += length
    next += length
    if (piece.length < rate * PIECE_S) continue
    if (keeps) sound.add({ ...piece, size: piece.length * 8 })
    piece = null
  }
}

/** The kept pieces as stretches without a gap: [{ at, rate, channels }]. */
function stretches() {
  const { items } = sound
  if (!items.length) return []
  const { rate } = items[0]
  return stretchesOf(items.map(({ frame, at, length }) => [frame, at, length]), rate).map(({ from, to, at }) => {
    const parts = items.slice(from, to).flatMap(p => p.parts)
    const channels = [0, 1].map((c) => {
      const all = new Float32Array(parts.reduce((n, p) => n + p[c].length, 0))
      let k = 0
      for (const p of parts) { all.set(p[c], k); k += p[c].length }
      return all
    })
    return { at: at - SOUND_LATE_MS, rate, channels }
  })
}

/** The seconds that a video could have that ends at `until`. */
const covered = (until) => (pictures.from === null ? 0 : Math.max(0, (until - pictures.from - lag) / 1000))

async function start() {
  pictures.clear()
  sound.clear()
  // A screen that stands still gives no picture until it changes, so what it shows now is the first one.
  if (screen) { const at = now() - lag; const blob = await screen(); pictures.add({ at, size: blob.size, blob }) }
  keeps = true
}

self.onmessage = async ({ data: { ask, ...given } }) => {
  if (given.place) place = given.place
  if (ask === 'begin') {
    keepPictures(given.picture).catch(error => postMessage({ failed: String(error?.message ?? error) }))
    if (given.sound) keepSound(given.sound).catch(() => {})
    setInterval(() => { if (keeps) postMessage({ covered: covered(now()), bytes: pictures.bytes + sound.bytes }) }, TELL_MS)
  }
  if (ask === 'start') await start()
  if (ask === 'take') {
    const until = now()
    await new Promise(ok => setTimeout(ok, WAIT_FOR_LAST_MS))
    keeps = false
    const seconds = Math.min(given.seconds, Math.floor(covered(until) + 0.05))
    const taken = cut({ pictures: pictures.items.map(p => ({ ...p, at: p.at + lag })), sounds: hasSound ? stretches() : [], until, seconds })
    postMessage({ taken, hasSound }, taken.sounds.flatMap(s => s.channels.map(c => c.buffer)))
    pictures.clear()
    sound.clear()
  }
}
