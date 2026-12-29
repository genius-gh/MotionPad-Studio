// Runs in a page, never in Node: draws a preview video picture by picture as a script of the project says
// (video-cut.js), out of recorded clips, and mixes its sound. A picture depends on its time alone, so the
// same script always gives the same video, however slow the computer is.
import { drawing, encodeVideo } from './video-encode.js'
import { readMp4, VIDEO_RULES } from './video-mp4.js'

const { framesPerSecond: RATE, seconds: LENGTH, width: { max: WIDTH } } = VIDEO_RULES
const HEIGHT = 720
const SOUND_RATE = 48000
// A clip that is asked for this much after its end shows its last picture: a time that was added up is seldom exact.
const PAST_END = 0.05
const USUAL_FADE = 0.03
// The loudest a mix may be: 1 dB under full scale, which an encoder may overshoot a little.
const LOUDEST = 0.89

const clamp = (x, least = 0, most = 1) => Math.min(most, Math.max(least, x))

/** How a movement begins and ends: each gives 0 at 0 and 1 at 1. */
const ease = Object.freeze({
  linear: (k) => k,
  in: (k) => k ** 3,
  out: (k) => 1 - (1 - k) ** 3,
  inOut: (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2),
  // Goes a little too far and comes back.
  back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2,
})
/** How far `t` is on its way from a to b: 0 before, 1 after. */
const span = (t, a, b, how = ease.inOut) => how(clamp((t - a) / (b - a)))
const mix = (a, b, k) => a + (b - a) * k

const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const number = (value, what, least, most = Infinity) => {
  if (!(typeof value === 'number' && value >= least && value <= most)) throw new Error(`${what} has to be a number ${most === Infinity ? `of at least ${least}` : `from ${least} to ${most}`}, not ${JSON.stringify(value)}`)
  return value
}
/** An object of names and files, as addresses. */
const filesOf = (value, what, base) => {
  if (value === undefined) return {}
  if (!plain(value) || Object.values(value).some(path => typeof path !== 'string')) throw new Error(`${what} has to be an object of names and files, such as { ${what === 'clips' ? "run: 'run-1.mp4'" : what === 'fonts' ? "title: '../public/title.woff2'" : "star: '../public/star.png'"} }`)
  return Object.fromEntries(Object.entries(value).map(([name, path]) => [name, new URL(path, base).href]))
}

/** The bytes of a file of the project. Everything else is refused by the browser's side in Node. */
async function bytesOf(address, what) {
  const answer = await fetch(address).catch(() => null)
  if (!answer?.ok) throw new Error(`${what} cannot be read: ${decodeURIComponent(address.replace(/^https?:\/\/[^/]*\/(project\/)?/, ''))} is no file in this project`)
  return answer.arrayBuffer()
}

/**
 * The pictures of one clip by their time. A video can only be read forwards from one of its whole
 * pictures, so what comes after the one asked for is kept, for the next one is most often that.
 */
async function openClip(name, address) {
  const bytes = new Uint8Array(await bytesOf(address, `the clip "${name}"`))
  const file = readMp4(bytes)
  const track = file.tracks?.find(t => t.kind === 'vide' && t.decoder && t.samples.length)
  if (!track) throw new Error(`the clip "${name}" cannot be used: ${file.problem ?? 'it has no H.264 picture'}`)
  const { samples } = track
  const stamps = samples.map(s => Math.round(s.seconds * 1e6))
  const times = [...stamps].sort((a, b) => a - b)
  const [begins, ends] = [times[0], times.at(-1) + (times.at(-1) - times[0]) / Math.max(1, times.length - 1)]
  const place = new Map(times.map((stamp, i) => [stamp, i]))
  const kept = new Map()
  const spare = []
  let wanted = 0
  let next = 0
  let flushed = false
  let failed = null
  let wake = () => {}
  const decoder = new VideoDecoder({
    output(frame) {
      const i = place.get(frame.timestamp)
      if (i >= wanted) {
        const g = spare.pop() ?? drawing(track.width, track.height)
        g.drawImage(frame, 0, 0, track.width, track.height)
        kept.set(i, g)
      }
      frame.close()
      wake()
    },
    error(error) { failed = error; wake() },
  })
  decoder.addEventListener('dequeue', () => wake())
  const begin = (at) => {
    if (decoder.state !== 'unconfigured') decoder.reset()
    decoder.configure({ codec: track.decoder, description: track.config, codedWidth: track.width, codedHeight: track.height })
    next = at
    flushed = false
  }
  /** The whole picture from which the i-th one can be reached. */
  const keyFor = (i) => samples.findLastIndex((s, k) => s.key && stamps[k] <= times[i])

  return {
    bytes,
    seconds: (ends - begins) / 1e6,
    async at(seconds) {
      const stamp = begins + seconds * 1e6 + (ends - begins) / times.length / 4
      const i = Math.max(0, times.findLastIndex(time => time <= stamp))
      const back = i < wanted
      wanted = i
      for (const [k, g] of kept) if (k < i) { kept.delete(k); spare.push(g) }
      if (!kept.has(i)) {
        const key = Math.max(0, keyFor(i))
        if (back || decoder.state === 'unconfigured' || flushed || key > next) { for (const g of kept.values()) spare.push(g); kept.clear(); begin(key) }
      }
      while (!kept.has(i)) {
        if (failed) throw new Error(`the clip "${name}" could not be played: ${failed.message}`)
        const woken = new Promise(ok => { wake = ok })
        if (next === samples.length) {
          if (flushed) throw new Error(`the clip "${name}" has no picture at ${seconds.toFixed(2)} s`)
          flushed = true
          await decoder.flush().catch(error => { failed ??= error })
        } else if (decoder.decodeQueueSize < 4) {
          const { at, size, key } = samples[next]
          decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: stamps[next], data: bytes.subarray(at, at + size) }))
          next++
        } else await woken
      }
      return kept.get(i).canvas
    },
  }
}

async function openImage(name, address) {
  const image = new Image()
  image.src = URL.createObjectURL(new Blob([await bytesOf(address, `the picture "${name}"`)], { type: /\.svg$/i.test(address) ? 'image/svg+xml' : '' }))
  await image.decode().catch(() => { throw new Error(`the picture "${name}" is no picture that this browser can show`) })
  return image
}

async function openFont(name, address) {
  const bytes = await bytesOf(address, `the font "${name}"`)
  // For every weight, or the browser would draw a bold of its own over the one in the file.
  const font = await new FontFace(name, bytes, { weight: '1 1000' }).load().catch(() => { throw new Error(`the font "${name}" is no font that this browser can use`) })
  document.fonts.add(font)
}

/** The script's own line in an error, when the error is of the script. */
const lineOf = (error) => /\/project\/([^\s?)]+?):(\d+):\d+/.exec(error?.stack ?? '')
const told = (error, when = '') => { const line = lineOf(error); return Object.assign(new Error(`${when}${error?.message ?? error}${line ? ` (${decodeURIComponent(line[1])}, line ${line[2]})` : ''}`), { told: true }) }

/** Loads the script. A mistake in its grammar is told with its line by the page's error event alone. */
async function openScript(address) {
  try { return await import(address) } catch (error) {
    if (!(error instanceof SyntaxError)) throw told(error, 'the script cannot be loaded: ')
    const line = await new Promise((ok) => {
      const tell = (event) => ok(event.lineno ? ` (line ${event.lineno})` : '')
      window.addEventListener('error', tell, { once: true, capture: true })
      document.head.append(Object.assign(document.createElement('script'), { type: 'module', src: address, onerror: () => ok(''), onload: () => ok('') }))
    })
    throw new Error(`the script cannot be loaded: ${error.message}${line}`)
  }
}

/**
 * The mix of the pieces `sound` lists: { channels: two of `seconds` at 48000, each piece faded in and out, and all of it turned down when
 * together they are too loud, or null when nothing is heard; quiet: the names of the clips and files without a sound track, whose pieces are
 * left out: a clip of a moment in which the game made no sound has none }.
 */
async function mixCut(sound, { seconds, clips, base }) {
  if (sound === undefined) return { channels: null, quiet: [] }
  if (!Array.isArray(sound) || sound.some(piece => !plain(piece))) throw new Error('sound has to be a list of pieces, such as [{ clip: \'run\', from: 1, at: 0, seconds: 4 }]')
  const all = new OfflineAudioContext(2, Math.round(seconds * SOUND_RATE), SOUND_RATE)
  const heard = new Map()
  const quiet = new Set()
  for (const [i, { clip, file, at = 0, from = 0, seconds: long, volume = 1, fade = USUAL_FADE }] of sound.entries()) {
    const what = `sound[${i}]`
    if ((clip === undefined) === (file === undefined)) throw new Error(`${what} has to name a clip or a file of the project`)
    if (clip !== undefined && !Object.hasOwn(clips, clip)) throw new Error(`${what}: there is no clip "${clip}"; clips has ${Object.keys(clips).join(', ') || 'none'}`)
    const address = clip ?? new URL(file, base).href
    if (!heard.has(address)) {
      const bytes = clip === undefined ? await bytesOf(address, what) : clips[clip].bytes.slice().buffer
      const { tracks } = readMp4(new Uint8Array(bytes))
      const isQuiet = tracks && !tracks.some(t => t.kind === 'soun')
      heard.set(address, isQuiet ? null : await all.decodeAudioData(bytes).catch(() => { throw new Error(`${what}: ${clip === undefined ? file : `the clip "${clip}"`} has no sound that this browser can play`) }))
    }
    const buffer = heard.get(address)
    number(at, `${what}.at`, 0, seconds)
    if (!buffer) { quiet.add(clip ?? file); continue }
    number(from, `${what}.from`, 0, buffer.duration)
    number(volume, `${what}.volume`, 0, 4)
    number(fade, `${what}.fade`, 0)
    const length = Math.min(long === undefined ? Infinity : number(long, `${what}.seconds`, 0.01), buffer.duration - from, seconds - at)
    if (length <= 0) continue
    // A step in the sound is a click, so even a piece without a fade gets a hundredth of a second.
    const slope = Math.min(Math.max(fade, 0.01), length / 2)
    const level = new GainNode(all, { gain: 0 })
    level.gain.setValueAtTime(0, at)
    level.gain.linearRampToValueAtTime(volume, at + slope)
    level.gain.setValueAtTime(volume, at + length - slope)
    level.gain.linearRampToValueAtTime(0, at + length)
    const source = new AudioBufferSourceNode(all, { buffer })
    source.connect(level).connect(all.destination)
    source.start(at, from, length)
  }
  const mixed = await all.startRendering()
  const channels = [0, 1].map(c => mixed.getChannelData(c))
  const peak = channels.reduce((most, c) => c.reduce((m, x) => Math.max(m, Math.abs(x)), most), 0)
  return { channels: [...heard.values()].some(Boolean) ? channels.map(c => (peak > LOUDEST ? c.map(x => (x * LOUDEST) / peak) : c)) : null, quiet: [...quiet] }
}

/**
 * Opens the script at `address`. Returns { seconds, count (of pictures), picture(k): the k-th one as a
 * canvas, the same one for every k, sound: two channels at 48000 or null, quiet: see mixCut }. Whatever is wrong is an Error that says it to the
 * person who wrote the script.
 */
export async function openCut(address) {
  const script = await openScript(address)
  if (typeof script.draw !== 'function') throw new Error('the script has no draw: it needs `export async function draw(c, t, tools)`')
  const count = Math.round(number(script.seconds, 'seconds', LENGTH.min, LENGTH.max) * RATE)
  const seconds = count / RATE
  const addresses = filesOf(script.clips, 'clips', address)
  const own = new URL('/project/preview-video.mp4', address).href
  for (const [name, of] of Object.entries(addresses)) if (of === own) throw new Error(`the clip "${name}" is preview-video.mp4 itself, which the cut takes the place of: copy it into preview-video/ under another name and use the copy`)
  const clips = Object.fromEntries(await Promise.all(Object.entries(addresses).map(async ([name, of]) => [name, await openClip(name, of)])))
  const images = Object.fromEntries(await Promise.all(Object.entries(filesOf(script.images, 'images', address)).map(async ([name, of]) => [name, await openImage(name, of)])))
  await Promise.all(Object.entries(filesOf(script.fonts, 'fonts', address)).map(([name, of]) => openFont(name, of)))

  const c = drawing(WIDTH, HEIGHT)
  let drawn = 0
  /** Fills the picture with the clip at `second` of it; zoom 2 shows half of its width, around the point x, y (0 to 1). */
  const shot = async (name, second, { zoom = 1, x = 0.5, y = 0.5 } = {}) => {
    drawn++
    if (!Object.hasOwn(clips, name)) throw new Error(`there is no clip "${name}"; clips has ${Object.keys(clips).join(', ') || 'none'}`)
    const clip = clips[name]
    number(zoom, 'zoom', 1)
    if (!(second >= -PAST_END && second <= clip.seconds + PAST_END)) throw new Error(`the clip "${name}" is ${clip.seconds.toFixed(2)} s long and was asked for ${typeof second === 'number' ? `its second ${second.toFixed(2)}` : JSON.stringify(second)}`)
    const picture = await clip.at(clamp(second, 0, clip.seconds))
    const scale = Math.max(WIDTH / picture.width, HEIGHT / picture.height) * zoom
    const [w, h] = [WIDTH / scale, HEIGHT / scale]
    c.drawImage(picture, clamp(x * picture.width - w / 2, 0, picture.width - w), clamp(y * picture.height - h / 2, 0, picture.height - h), w, h, 0, 0, WIDTH, HEIGHT)
    drawn--
  }
  const tools = Object.freeze({ shot, images: Object.freeze(images), ease, span, mix, width: WIDTH, height: HEIGHT, seconds })
  const picture = async (k) => {
    const t = k / RATE
    c.reset()
    // Reading makes the browser really clear it: it leaves that out when the next thing drawn covers
    // everything, and an enlarged clip lets a trace of what is under it through.
    c.getImageData(0, 0, 1, 1)
    c.imageSmoothingQuality = 'high'
    drawn = 0
    try {
      await script.draw(c, t, tools)
      if (drawn) throw new Error('draw was over before a shot was drawn: write `await shot(...)`')
    } catch (error) { throw told(error, `at ${t.toFixed(2)} s: `) }
    return c.canvas
  }
  const { channels, quiet } = await mixCut(script.sound, { seconds, clips, base: address })
  return { seconds, count, picture, sound: channels, quiet }
}

/** Makes the video of the script at `address`: encodeVideo's answer, and `quiet` (mixCut). */
export async function makeCut(address, encoding = {}) {
  const { seconds, count, picture, sound, quiet } = await openCut(address)
  const frames = Array.from({ length: count }, (_, k) => ({ at: k / RATE, picture: () => picture(k) }))
  return { ...await encodeVideo({ frames, sounds: sound ? [{ at: 0, rate: SOUND_RATE, channels: sound }] : [], seconds, ...encoding }), quiet }
}
