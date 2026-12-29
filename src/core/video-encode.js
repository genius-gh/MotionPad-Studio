// Runs in a page, never in Node: makes a preview video out of pictures and sounds with the browser's own
// encoders, and takes a video apart again so that it can be judged (video-check.js). The page must be
// a secure one (https or this computer): a blank page has no encoders.
import { VIDEO_RULES, writeMp4 } from './video-mp4.js'

const RATE = 48000
// What a second of the video may take, sound and all: 2.5 MB for ten. It plays without being asked, over a
// phone's network too, and 720p of a game that moves everywhere looks the same to the eye with half as much again.
export const BYTES_A_SECOND = 256 * 1024
const SOUND_BITRATE = 128000
const KEY_SECONDS = 2
// What the index and the boxes take, at the most.
const HEAD_BYTES = 32 * 1024
const TRIES = 5
// With less than this no encoder makes anything of a picture this size.
const FEWEST_BITS = 100000
/** A sound whose loudest sample is no further from 0 than this counts as not heard, as in the sound check (session-recorder.js). */
export const HEARD_ABOVE = 0.002

/**
 * A canvas in the computer's own memory. In a Chrome on Windows that has just started, the first canvas
 * in the graphics memory can come out black, or never give its picture back; a video is judged right after the start.
 */
export const drawing = (width, height) => {
  const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true, alpha: false })
  g.imageSmoothingQuality = 'high'
  return g
}

// High, Main and Baseline, for 720p at 30 pictures a second, and for up to 1080p at 60.
const PICTURE_CODECS = ['avc1.64001f', 'avc1.4d001f', 'avc1.42001f']
const LARGE_CODECS = ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']

/** Everything an encoder gives for what `feed(encoder)` puts in: { config, chunks: [{ data, key, duration }] }. */
async function encoded(Encoder, settings, feed) {
  const chunks = []
  let config = null
  let failed = null
  let last = -Infinity
  const encoder = new Encoder({
    output(chunk, { decoderConfig } = {}) {
      if (decoderConfig?.description) config ??= new Uint8Array(ArrayBuffer.isView(decoderConfig.description) ? decoderConfig.description.buffer.slice(decoderConfig.description.byteOffset, decoderConfig.description.byteOffset + decoderConfig.description.byteLength) : decoderConfig.description.slice(0))
      if (chunk.timestamp < last) failed ??= new Error('the encoder gave pictures out of order')
      last = chunk.timestamp
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      chunks.push({ data, key: chunk.type === 'key', duration: chunk.duration })
    },
    error(error) { failed ??= error },
  })
  try {
    encoder.configure(settings)
    await feed(encoder, () => failed)
    if (!failed) await encoder.flush()
  } catch (error) { failed ??= error } finally { if (encoder.state !== 'closed') encoder.close() }
  if (failed) throw failed
  if (!config) throw new Error('the encoder did not describe what it made')
  return { config, chunks }
}

/** `channels` of `rate` 48000 as an encoder takes them, in tenths of a second. */
async function feedSound(encoder, [left, right]) {
  for (let at = 0; at < left.length; at += RATE / 10) {
    const [l, r] = [left, right].map(c => c.subarray(at, at + RATE / 10))
    const data = new Float32Array(l.length * 2)
    data.set(l)
    data.set(r, l.length)
    encoder.encode(new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: 2, numberOfFrames: l.length, timestamp: Math.round((at / RATE) * 1e6), data }))
  }
}

async function decodedSound(config, chunks) {
  const parts = []
  let failed = null
  const decoder = new AudioDecoder({
    output(data) { const part = new Float32Array(data.numberOfFrames); data.copyTo(part, { planeIndex: 0, format: 'f32-planar' }); parts.push(part); data.close() },
    error(error) { failed ??= error },
  })
  decoder.configure(config)
  let at = 0
  for (const { data, duration } of chunks) { decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: at, data })); at += duration ?? 0 }
  await decoder.flush()
  decoder.close()
  if (failed) throw failed
  return parts.flatMap(part => [...part])
}

/**
 * How many samples an AAC encoder puts before the sound: each system's own one another number (2112 on
 * macOS, none on Windows), and the browser does not say. So a short noise goes through it and back.
 */
async function aacDelay(settings) {
  const noise = new Float32Array(RATE / 4)
  let seed = 1
  for (let i = RATE / 20; i < noise.length; i++) { seed = (seed * 16807) % 2147483647; noise[i] = 0.5 * noise[i - 1] + 0.3 * ((seed / 2147483647) * 2 - 1) }
  const { config, chunks } = await encoded(AudioEncoder, settings, (encoder) => feedSound(encoder, [noise, noise]))
  const back = await decodedSound({ codec: settings.codec, sampleRate: RATE, numberOfChannels: 2, description: config }, chunks)
  let best = { fit: 0, delay: 0 }
  for (let delay = 0; delay < 4096; delay++) {
    let fit = 0
    for (let i = RATE / 20; i < RATE / 10; i++) fit += noise[i] * (back[i + delay] ?? 0)
    if (fit > best.fit) best = { fit, delay }
  }
  return best.delay
}

const soundSettings = (codec, bitrate) => ({ codec, sampleRate: RATE, numberOfChannels: 2, bitrate })

/** The sound track of the file, in AAC or, where the browser has no AAC encoder (Linux), in Opus. */
async function encodeSound(channels, codecs, bitrate) {
  let why
  for (const codec of codecs) {
    const settings = soundSettings(codec, bitrate)
    try {
      const aac = codec.startsWith('mp4a')
      const measured = aac ? await aacDelay(settings) : null
      // The delay pushes the end of the sound out, so that much is put after it.
      const long = channels.map(c => { const all = new Float32Array(c.length + (measured ?? 0)); all.set(c); return all })
      const { config, chunks } = await encoded(AudioEncoder, settings, (encoder) => feedSound(encoder, long))
      const frames = aac ? 1024 : RATE / 50
      return { codec: aac ? 'aac' : 'opus', config, delay: measured ?? config[10] + config[11] * 256, samples: chunks.map(({ data }) => ({ data, frames })) }
    } catch (error) { why = error }
  }
  throw why
}

/**
 * Every sound at its moment, as one stereo sound of `seconds` at 48000, cut at full scale as a speaker
 * does. sounds: [{ at (seconds from the start, may be before it), rate, channels: [Float32Array, ...] }].
 */
export async function mixSounds(sounds, seconds) {
  const frames = Math.round(seconds * RATE)
  const mix = new OfflineAudioContext(2, frames, RATE)
  for (const { at, rate, channels } of sounds) {
    if (!channels[0]?.length || at >= seconds || at + channels[0].length / rate <= 0) continue
    const buffer = mix.createBuffer(channels.length, channels[0].length, rate)
    channels.forEach((channel, c) => buffer.copyToChannel(channel, c))
    const source = new AudioBufferSourceNode(mix, { buffer })
    source.connect(mix.destination)
    source.start(Math.max(0, at), Math.max(0, -at))
  }
  const done = await mix.startRendering()
  // The video plays round and round: without these ends the music would click each time.
  const ramp = RATE / 50
  return [0, 1].map((c) => done.getChannelData(c).map((x, i) => Math.max(-1, Math.min(1, x)) * Math.min(1, (i + 1) / ramp, (frames - i) / ramp)))
}

export const isHeard = (channels) => channels.some(c => c.some(x => Math.abs(x) > HEARD_ABOVE))

/**
 * Which of `frames` ([{ at }] in order) is on the screen at each of `count` pictures, as indices: the
 * last one before it, since a screen that stands still gives no new frame. One that comes within a
 * quarter of a picture after it still counts, so that of a game at 60 it is always every second one.
 */
export function framesShown(frames, count, framesPerSecond) {
  let i = 0
  return Array.from({ length: count }, (_, k) => {
    while (i + 1 < frames.length && frames[i + 1].at <= (k + 0.25) / framesPerSecond) i++
    return i
  })
}

/**
 * RGBA pixels as I420, BT.709, limited range. Done here because browsers do not agree: given a canvas,
 * Chrome's encoder on Windows writes full range, and players that take it for limited show it too dark and too bright.
 */
export function toI420(rgba, width, height) {
  const out = new Uint8Array((width * height * 3) / 2)
  const half = width / 2
  const u = width * height
  const v = u + (u >> 2)
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) out[y * width + x] = (11966 * rgba[i] + 40254 * rgba[i + 1] + 4064 * rgba[i + 2] + 1081344) >> 16
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4
      const under = i + width * 4
      const r = rgba[i] + rgba[i + 4] + rgba[under] + rgba[under + 4]
      const g = rgba[i + 1] + rgba[i + 5] + rgba[under + 1] + rgba[under + 5]
      const b = rgba[i + 2] + rgba[i + 6] + rgba[under + 2] + rgba[under + 6]
      const at = (y >> 1) * half + (x >> 1)
      out[u + at] = (-6596 * r - 22189 * g + 28784 * b + 33685504) >> 18
      out[v + at] = (28784 * r - 26145 * g - 2639 * b + 33685504) >> 18
    }
  }
  return out
}

const YUV = { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false }

/** The picture track at `bitrate`. picks: which of `frames` is shown when. */
async function encodePictures({ frames, picks, width, height, framesPerSecond, bitrate, codec, keySeconds = KEY_SECONDS }) {
  const g = drawing(width, height)
  const settings = { codec, width, height, bitrate, framerate: framesPerSecond, latencyMode: 'quality', avc: { format: 'avc' } }
  let shown = -1
  let pixels = null
  return encoded(VideoEncoder, settings, async (encoder, failed) => {
    for (const [k, pick] of picks.entries()) {
      if (failed()) return
      if (pick !== shown) {
        const { picture } = frames[pick]
        const image = picture instanceof Blob ? await createImageBitmap(picture) : typeof picture === 'function' ? await picture() : picture
        const [w, h] = [image.displayWidth ?? image.width, image.displayHeight ?? image.height]
        // All of it is shown; what has another shape gets black at the sides.
        const scale = Math.min(width / w, height / h)
        g.fillStyle = '#000'
        g.fillRect(0, 0, width, height)
        g.drawImage(image, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale)
        if (picture instanceof Blob) image.close()
        pixels = toI420(g.getImageData(0, 0, width, height).data, width, height)
        shown = pick
      }
      const frame = new VideoFrame(pixels, { format: 'I420', codedWidth: width, codedHeight: height, timestamp: Math.round((k * 1e6) / framesPerSecond), duration: Math.round(1e6 / framesPerSecond), colorSpace: YUV })
      encoder.encode(frame, { keyFrame: k % (keySeconds * framesPerSecond) === 0 })
      frame.close()
      while (encoder.encodeQueueSize > 4 && !failed()) await new Promise(ok => encoder.addEventListener('dequeue', ok, { once: true }))
    }
  })
}

// In a Chrome on Windows that has just started, the first encoder often never answers; the next one does.
const TRIAL_MS = 4000

/** The codec of `codecs` this browser really encodes: what it says of itself is not enough on every system. */
async function pictureCodec({ width, height, framesPerSecond }) {
  if (typeof VideoEncoder === 'undefined') return null
  const small = [{ picture: drawing(64, 64).canvas }]
  const codecs = width > VIDEO_RULES.width.max || framesPerSecond > VIDEO_RULES.framesPerSecond ? LARGE_CODECS : PICTURE_CODECS
  for (const codec of codecs.flatMap(name => [name, name])) {
    let timer
    const late = new Promise((_, no) => { timer = setTimeout(no, TRIAL_MS, new Error('no answer')) })
    try {
      await Promise.race([encodePictures({ frames: small, picks: [0, 0], width, height, framesPerSecond, bitrate: BYTES_A_SECOND * 8, codec }), late])
      return codec
    } catch { /* once more, or the next one */ } finally { clearTimeout(timer) }
  }
  return null
}

/**
 * Makes the video. frames: [{ at, picture }] in order, `at` in seconds from the start (the last one
 * before the start counts too) and `picture` a Blob, or anything a canvas draws (Blobs are best: hundreds of
 * pictures in the graphics memory are not safe there), or a function that draws it and gives it back, called
 * once for each time the video is made; sounds: as mixSounds
 * takes them, none for a video without sound. A file over aimBytes is made again with fewer bits; when it
 * does not get that small, the smallest one is taken as long as it is not over maxBytes. bitrate: what the pictures
 * take at the first try, in place of what aimBytes leaves them.
 * Returns { mp4 (Uint8Array), seconds, bitrate, tries, sound: 'aac' | 'opus' | null }, where null also
 * means that nothing was to be heard; { tooBig: bytes } when it did not get small enough; { noEncoder: true }
 * when this browser makes no H.264.
 */
export async function encodeVideo({ frames, sounds = [], seconds, width = 1280, height = 720, framesPerSecond = VIDEO_RULES.framesPerSecond, maxBytes = VIDEO_RULES.bytes, aimBytes = Math.min(maxBytes, seconds * BYTES_A_SECOND), bitrate, soundBitrate = SOUND_BITRATE, keySeconds, soundCodecs = ['mp4a.40.2', 'opus'] }) {
  const codec = await pictureCodec({ width, height, framesPerSecond })
  if (!codec) return { noEncoder: true }
  const mixed = sounds.length ? await mixSounds(sounds, seconds) : null
  const sound = mixed && isHeard(mixed) ? await encodeSound(mixed, soundCodecs, soundBitrate) : null
  const soundBytes = sound?.samples.reduce((n, s) => n + s.data.length, 0) ?? 0
  const picks = framesShown(frames, Math.round(seconds * framesPerSecond), framesPerSecond)
  const room = (aimBytes - soundBytes - HEAD_BYTES) * 8
  let bits = bitrate ?? Math.max(FEWEST_BITS, (room * 0.95) / seconds)
  let best = null
  for (let tries = 1; ; tries++) {
    const { config, chunks } = await encodePictures({ frames, picks, width, height, framesPerSecond, bitrate: Math.round(bits), codec, keySeconds })
    const mp4 = writeMp4({ picture: { width, height, framesPerSecond, config, samples: chunks }, sound, seconds })
    if (!best || mp4.length < best.mp4.length) best = { mp4, seconds, bitrate: Math.round(bits), sound: sound?.codec ?? null }
    if (mp4.length <= aimBytes || tries === TRIES || bits === FEWEST_BITS) return best.mp4.length <= maxBytes ? { ...best, tries } : { tooBig: best.mp4.length }
    bits = Math.max(FEWEST_BITS, bits * Math.min(0.8, (0.9 * room) / ((mp4.length - soundBytes) * 8)))
  }
}

// --- taking one apart ------------------------------------------------------------------------------

/** The squares video-check.js judges: the brightness as the eye sees it, and the light a screen gives. */
export const LUMA = Object.freeze({ width: 64, height: 36 })
export const LIGHT = Object.freeze({ width: 16, height: 9 })
const LOOK = { width: 320, height: 180 }
const LINEAR = Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })

/** The mean of `values` (one a pixel of LOOK) in each square of a grid. */
function squares(values, { width, height }) {
  const [w, h] = [LOOK.width / width, LOOK.height / height]
  const out = new Float32Array(width * height)
  for (let y = 0; y < LOOK.height; y++) for (let x = 0; x < LOOK.width; x++) out[Math.floor(y / h) * width + Math.floor(x / w)] += values[y * LOOK.width + x]
  return out.map(sum => sum / (w * h))
}

const base64 = (bytes) => { let text = ''; for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(text) }

/**
 * Every picture of a video, small, and `stills` of them to look at. mp4: the bytes; picture: the track
 * from readMp4. Returns { times (seconds), luma, light (base64; for each picture the squares of LUMA as
 * bytes, and of LIGHT as 16-bit numbers up to 65535), stills: [{ at, data (base64 JPEG) }] }, or { cannot: why }.
 */
export async function lookAtPictures(mp4, picture, { stills = 0 } = {}) {
  const small = drawing(LOOK.width, LOOK.height)
  const wanted = new Set(Array.from({ length: stills }, (_, i) => Math.round(((i + 0.5) * picture.samples.length) / stills)))
  const out = { times: [], luma: [], light: [], stills: [] }
  const waiting = []
  let failed = null
  const see = async (frame) => {
    const at = frame.timestamp / 1e6
    small.drawImage(frame, 0, 0, LOOK.width, LOOK.height)
    const { data } = small.getImageData(0, 0, LOOK.width, LOOK.height)
    const luma = new Float32Array(LOOK.width * LOOK.height)
    const light = new Float32Array(luma.length)
    for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
      luma[p] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      light[p] = 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]]
    }
    if (wanted.has(out.times.length)) {
      const still = drawing(640, Math.round((640 * picture.height) / picture.width))
      still.drawImage(frame, 0, 0, still.canvas.width, still.canvas.height)
      waiting.push(still.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }).then(async blob => out.stills.push({ at, data: base64(new Uint8Array(await blob.arrayBuffer())) })))
    }
    out.times.push(at)
    out.luma.push(Uint8Array.from(squares(luma, LUMA), Math.round))
    out.light.push(new Uint8Array(Uint16Array.from(squares(light, LIGHT), x => Math.round(x * 65535)).buffer))
    frame.close()
  }
  try {
    const decoder = new VideoDecoder({ output: (frame) => { see(frame).catch(error => { failed ??= error }) }, error: (error) => { failed ??= error } })
    decoder.configure({ codec: picture.decoder, description: picture.config, codedWidth: picture.width, codedHeight: picture.height })
    for (const { at, size, seconds, key } of picture.samples) {
      if (failed) break
      decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: Math.round(seconds * 1e6), data: mp4.subarray(at, at + size) }))
      while (decoder.decodeQueueSize > 8 && !failed) await new Promise(ok => decoder.addEventListener('dequeue', ok, { once: true }))
    }
    if (!failed) await decoder.flush()
    if (decoder.state !== 'closed') decoder.close()
    await Promise.all(waiting)
  } catch (error) { failed ??= error }
  if (failed) return { cannot: String(failed.message ?? failed).slice(0, 200) }
  const packed = (list) => { const all = new Uint8Array(list.reduce((n, part) => n + part.length, 0)); let at = 0; for (const part of list) { all.set(part, at); at += part.length } return base64(all) }
  return { times: out.times, luma: packed(out.luma), light: packed(out.light), stills: out.stills.sort((a, b) => a.at - b.at) }
}

/** How loud the sound is, as a player of the whole file hears it: { peaks: the loudest sample of each hundredth of a second }, or { cannot }. */
export async function listenToSound(mp4) {
  try {
    const heard = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(mp4.slice().buffer)
    const step = RATE / 100
    const peaks = new Array(Math.ceil(heard.length / step)).fill(0)
    for (let c = 0; c < heard.numberOfChannels; c++) heard.getChannelData(c).forEach((x, i) => { const at = Math.floor(i / step); if (Math.abs(x) > peaks[at]) peaks[at] = Math.abs(x) })
    return { peaks: peaks.map(p => Number(p.toFixed(4))) }
  } catch (error) { return { cannot: String(error?.message ?? error).slice(0, 200) } }
}
