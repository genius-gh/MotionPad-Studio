// Whether a preview video can be used: what is in the file, read by Studio itself (video-mp4.js), and
// what is to be seen and heard in it, for which Studio's browser takes it apart (video-encode.js).
// Any MP4 is judged the same way, whoever made it.
import { readFile } from 'node:fs/promises'
import { closeBrowser, holdings, launchBrowser, launchFinding } from './check.js'
import { makeFinding } from './findings.js'
import { HEARD_ABOVE, LIGHT, LUMA } from './video-encode.js'
import { readMp4, VIDEO_RULES } from './video-mp4.js'

const { seconds: LENGTH, width: WIDTH, shape: SHAPE, framesPerSecond: MOST_FRAMES, bytes: MOST_BYTES } = VIDEO_RULES
const PAGE = 'https://studio.invalid/'
const SCRIPTS = ['video-encode.js', 'video-mp4.js']
const PAGE_MS = 120000
// Several times what a preview has, in pictures and in pieces of sound: a longer video is refused for that, and to take it apart would keep the browser busy for nothing.
export const MOST_LOOKED = 7000
// How much goes to or from the page at once.
const PART = 3 * 1024 * 1024

const one = (n) => Number(n.toFixed(1))
const megabytes = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`

/**
 * A page of Studio's own with video-encode.js on it as window.video. Its address leads nowhere: the browser
 * is given the page and the two scripts, and gives encoders only to a page that has a secure address.
 */
export async function openVideoPage(browser) {
  const page = await (await browser.newContext()).newPage()
  page.setDefaultTimeout(PAGE_MS)
  await page.route('**/*', async (route) => {
    const name = route.request().url().slice(PAGE.length)
    if (name === '') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>video</title>' })
    if (!SCRIPTS.includes(name)) return route.abort()
    return route.fulfill({ contentType: 'text/javascript', body: await readFile(new URL(name, import.meta.url)) })
  })
  await page.goto(PAGE)
  await page.evaluate(`import('/video-encode.js').then((video) => { window.video = video; window.bytesOf = (text) => Uint8Array.from(atob(text), c => c.charCodeAt(0)) })`)
  return page
}

/** Hands `bytes` to the page as window[name]. */
async function give(page, name, bytes) {
  await page.evaluate(([name, size]) => { window[name] = new Uint8Array(size) }, [name, bytes.length])
  for (let at = 0; at < bytes.length; at += PART) await page.evaluate(([name, at, text]) => { window[name].set(window.bytesOf(text), at) }, [name, at, Buffer.from(bytes.subarray(at, at + PART)).toString('base64')])
}

/** window[name] of the page, a Uint8Array, as a Buffer. */
export async function fetchBytes(page, name) {
  const size = await page.evaluate((name) => window[name].length, name)
  const parts = []
  for (let at = 0; at < size; at += PART) parts.push(Buffer.from(await page.evaluate(([name, from, to]) => { const part = window[name].subarray(from, to); let text = ''; for (let i = 0; i < part.length; i += 8192) text += String.fromCharCode(...part.subarray(i, i + 8192)); return btoa(text) }, [name, at, at + PART]), 'base64'))
  return Buffer.concat(parts)
}

const soundName = (track) => {
  if (track.codec !== 'mp4a' && track.codec !== 'Opus') return track.codec
  if (!track.described) return `${track.codec === 'Opus' ? 'Opus' : 'AAC'} with a description that not every player reads`
  if (track.codec === 'Opus') return 'Opus'
  if (!track.mpeg4) return 'another kind than AAC, such as MP3'
  if (track.doubled || track.objectType === 5 || track.objectType === 29) return 'HE-AAC'
  if (track.objectType !== 2) return `AAC that is not AAC-LC (object type ${track.objectType})`
  return track.channels ? 'AAC-LC' : 'AAC-LC with channels of its own order'
}

/** Whether every phone plays pictures made by this parameter set. */
const isUsual = ({ profile, chroma, bitDepth }) => ['Baseline', 'Main', 'High'].includes(profile) && chroma === '4:2:0' && bitDepth === 8
const setName = ({ profile, chroma, bitDepth }) => `H.264 ${[profile, chroma, bitDepth && `${bitDepth} bit`].filter(Boolean).join(', ')}`
const AGAIN = 'Save it again from the program it comes from, so that its pictures are made anew (with ffmpeg: `-c:v libx264`, not `-c copy`): a cut without that only hides the rest, and some players show it.'

/** What the file is, in plain values, from readMp4: { seconds, width, height, framesPerSecond, picture, sound }. */
export function videoFacts(file) {
  const picture = file.tracks.find(t => t.kind === 'vide')
  const sound = file.tracks.find(t => t.kind === 'soun')
  return {
    seconds: Number(file.seconds.toFixed(2)),
    width: picture?.width ?? null,
    height: picture?.height ?? null,
    framesPerSecond: picture?.decoded ? Number((picture.samples.length / picture.decoded).toFixed(2)) : null,
    picture: picture ? (picture.profile ? setName(picture.sets.find(set => !isUsual(set)) ?? picture.sets[0]) : picture.codec) : null,
    sound: sound ? soundName(sound) : null,
  }
}

/** The findings that the file itself gives, without a look at its pictures. file: readMp4's answer; size: its bytes. */
export function fileFindings(file, size) {
  const found = []
  const add = (code, message, more) => found.push(makeFinding(code, `the video ${message}`, more))
  if (size > MOST_BYTES) add('E_VIDEO_TOO_BIG', `is ${megabytes(size)} (${size} bytes), over the ${megabytes(MOST_BYTES)} (${MOST_BYTES} bytes) a preview may be`)
  if (file.problem) { add('E_VIDEO_FILE', `cannot be read as an MP4: ${file.problem}`, file.endless ? { next: `Cut out the ${LENGTH.min} to ${LENGTH.max} seconds that are to be seen and save those as an MP4 of their own.` } : {}); return found }
  if (file.strange) add('E_VIDEO_FILE', `holds something beside its index and its data that belongs in no MP4 for others (the box ${JSON.stringify(file.strange)})`)
  if (file.fragmented) add('E_VIDEO_INDEX', 'is written in fragments, as browsers and live tools record: it has no whole index (moov) at the front')
  else if (!file.indexFirst) add('E_VIDEO_INDEX', 'has its index (moov) behind the pictures: a phone would have to download all of it before it can play')
  if (file.located) add('E_VIDEO_LOCATION', 'says where it was recorded, as phones write it into what they film; everybody who gets the video could read it')
  const pictures = file.tracks.filter(t => t.kind === 'vide')
  const sounds = file.tracks.filter(t => t.kind === 'soun')
  const others = file.tracks.filter(t => t.kind !== 'vide' && t.kind !== 'soun')
  if (pictures.length !== 1 || sounds.length > 1 || others.length) add('E_VIDEO_TRACKS', `has ${pictures.length} picture track(s), ${sounds.length} sound track(s) and ${others.length} other(s); it needs one picture track, at most one sound track and nothing else`)
  const [picture] = pictures
  const facts = videoFacts(file)
  if (picture) {
    if (!picture.sets?.every(isUsual)) add('E_VIDEO_PICTURE_CODEC', `has its pictures as ${facts.picture}; every phone plays H.264 with 4:2:0 colour and 8 bits`)
    if (picture.turned || file.turned) add('E_VIDEO_SHAPE', 'is turned, mirrored, moved or scaled by a note in the file, as a phone writes when it is held another way: its pictures themselves have to stand upright')
    else if (picture.framed) add('E_VIDEO_SHAPE', 'shows only a part of its pictures by a note in the file, which not every player reads')
    else if (picture.otherSize) add('E_VIDEO_SHAPE', `is ${picture.width}x${picture.height} by one place in the file and ${picture.otherSize.map(one).join('x')} by another`)
    else if (!picture.square) add('E_VIDEO_SHAPE', `is ${picture.width}x${picture.height} in pixels that are not square, so it is shown in another shape`)
    else if (Math.abs(SHAPE.down * picture.width - SHAPE.across * picture.height) > SHAPE.tolerance * (SHAPE.down + SHAPE.across) || picture.width < WIDTH.min || picture.width > WIDTH.max) add('E_VIDEO_SHAPE', `is ${picture.width}x${picture.height}; it has to be 16:9 across, from ${WIDTH.min}x480 to ${WIDTH.max}x720, give or take ${SHAPE.tolerance} pixels`)
    // Half a picture a second is what the length is rounded to.
    if (!file.fragmented && !(picture.samples.length / picture.decoded <= MOST_FRAMES + 0.5)) add('E_VIDEO_FRAME_RATE', `has ${facts.framesPerSecond ?? 'countless'} pictures a second; the most is ${MOST_FRAMES}`)
  }
  for (const sound of sounds) if (!['AAC-LC', 'Opus'].includes(soundName(sound))) add('E_VIDEO_SOUND_CODEC', `has its sound as ${soundName(sound)}; it has to be AAC-LC or Opus`)
  if (file.fragmented) return found
  // To the thousandth, as a file says it.
  const ms = (seconds) => Math.round(seconds * 1000)
  const short = picture?.plays ?? file.seconds
  if (!file.agrees) add('E_VIDEO_LENGTH', 'does not say everywhere that it plays for the same time: it may hide a part that some players show', { next: AGAIN })
  else if (ms(short) < ms(LENGTH.min - LENGTH.tolerance) || ms(file.seconds) > ms(LENGTH.max + LENGTH.tolerance)) add('E_VIDEO_LENGTH', `plays for ${one(short < LENGTH.min ? short : file.seconds)} s; it may be ${LENGTH.min} to ${LENGTH.max} s, and ${LENGTH.usual} is a good length`)
  return found
}

// --- the pictures ----------------------------------------------------------------------------------

// A square no brighter than this (of 255) is black to the eye.
const BLACK = 20
// A square that differs by more than this (of 255) has changed.
const CHANGED = 8
const STILL_SHARE = 0.01
const LOOK_EVERY_S = 0.5
// Flashing: a change of a tenth of full light and back is one flash, as WCAG 2.3.1 counts, unless even
// its darker half is bright. It counts when it fills a quarter of what an eye takes in at once (ten
// degrees), which on a phone held in the hand is about 7 by 7 of the 16 by 9 squares.
const FLASH = Object.freeze({ step: 0.1, darkerBelow: 0.8, field: 7, squares: 12, most: 3 })

/** lookAtPictures' answer as lists of squares: { times, luma: [Uint8Array], light: [Uint16Array] }. */
export function openLook({ times, luma, light }) {
  const [a, b] = [luma, light].map(text => { const bytes = Buffer.from(text, 'base64'); return new Uint8Array(bytes) })
  const [n, m] = [LUMA.width * LUMA.height, LIGHT.width * LIGHT.height]
  return { times, luma: times.map((_, i) => a.subarray(i * n, (i + 1) * n)), light: times.map((_, i) => new Uint16Array(b.buffer, i * m * 2, m)) }
}

export const isBlack = ({ luma }) => luma.every(squares => squares.every(x => x <= BLACK))

/** The share of the picture that is another at any time than in the first picture, looked at every half second. */
export function changedShare({ times, luma }) {
  const looks = []
  for (const [i, at] of times.entries()) if (!looks.length || at >= looks.at(-1).at + LOOK_EVERY_S - 0.001) looks.push({ at, squares: luma[i] })
  const size = LUMA.width * LUMA.height
  let changed = 0
  for (let i = 0; i < size; i++) if (looks.some(({ squares }) => Math.abs(squares[i] - looks[0].squares[i]) > CHANGED)) changed++
  return changed / size
}

/** For one square, how many flashes there were in the second before each picture. values: its light, up to 65535. */
function flashesOf(times, values) {
  const turns = []
  // The last value at which it turned, or the furthest one since then.
  let far = values[0]
  let way = 0
  let from = 0
  return values.map((now, i) => {
    const change = now - far
    if (way !== 0 && Math.sign(change) === way) far = now
    else if (Math.abs(change) >= FLASH.step * 65535 && Math.min(now, far) < FLASH.darkerBelow * 65535) { turns.push(times[i]); way = Math.sign(change); far = now }
    while (times[i] - turns[from] >= 1) from++
    return Math.floor((turns.length - from) / 2)
  })
}

/** The most flashes in one second that a large part of the picture makes: { flashes, at (seconds, where that second ends) }. A rough measure. */
export function worstFlashing({ times, light }) {
  const squares = Array.from({ length: LIGHT.width * LIGHT.height }, (_, k) => flashesOf(times, light.map(all => all[k])))
  let worst = { flashes: 0, at: 0 }
  for (const [i, at] of times.entries()) {
    if (squares.filter(flashes => flashes[i] > worst.flashes).length < FLASH.squares) continue
    for (let y0 = 0; y0 + FLASH.field <= LIGHT.height; y0++) for (let x0 = 0; x0 + FLASH.field <= LIGHT.width; x0++) {
      const seen = []
      for (let y = y0; y < y0 + FLASH.field; y++) for (let x = x0; x < x0 + FLASH.field; x++) seen.push(squares[y * LIGHT.width + x][i])
      const flashes = seen.sort((a, b) => b - a)[FLASH.squares - 1]
      if (flashes > worst.flashes) worst = { flashes, at }
    }
  }
  return worst
}

/**
 * The findings that the pictures and the sound give. look: openLook's answer, sound: listenToSound's or null.
 * played: what is known of the game meanwhile, when Studio recorded it or a person played it in the preview:
 * { steps (how many were made), changed (whether anything it reports in window.__probe() did), firstScreen (whether
 * the recording began on the first screen of the game and went on to another) }.
 */
export function lookFindings(look, sound, { played } = {}) {
  const found = []
  if (isBlack(look)) found.push(makeFinding('E_VIDEO_BLACK', 'the video is black from beginning to end'))
  else {
    const moves = changedShare(look)
    if (moves < STILL_SHARE) found.push(makeFinding('E_VIDEO_STILL', `nothing moves in the video: from beginning to end ${moves === 0 ? 'no part' : 'less than 1%'} of the picture changes`))
    const why = !played ? null : played.firstScreen ? 'it begins on the first screen of the game' : !played.steps ? 'nobody stepped on a tile while it was recorded' : !played.changed ? 'nothing that the game reports in window.__probe() changed while it was recorded' : null
    if (why && moves >= STILL_SHARE) found.push(makeFinding('W_VIDEO_MENU', `the video looks like a menu or a wait, not like play: ${why}`))
  }
  const { flashes, at } = worstFlashing(look)
  if (flashes > FLASH.most) found.push(makeFinding('W_VIDEO_FLASHING', `a large part of the picture flashes about ${flashes} times in the second before ${one(at)} s; more than ${FLASH.most} a second can cause seizures (a rough measure: look at it yourself)`))
  if (sound?.peaks && !sound.peaks.some(p => p > HEARD_ABOVE)) found.push(makeFinding('W_VIDEO_SILENT', 'the video has a sound track, but nothing is to be heard in it'))
  return found
}

/**
 * Judges a video. bytes: the whole file. browser: one that is open already; without it one is started
 * and ended here. stills: how many pictures of it to give back. played: see lookFindings.
 * Returns { findings, facts, notes, stills: [{ at, data (JPEG) }], measures: { look, sound } | null }; facts is null for a file that cannot be read.
 */
export async function checkVideo(bytes, { browser, stills = 9, played } = {}) {
  const file = readMp4(bytes)
  const findings = fileFindings(file, bytes.length)
  const facts = file.problem ? null : { ...videoFacts(file), bytes: bytes.length }
  const out = { findings, facts, notes: [], stills: [], measures: null }
  const picture = file.tracks?.find(t => t.kind === 'vide' && t.decoder && t.samples.length)
  // What cannot be read has said so already.
  if (!picture) return out
  const longest = file.tracks.reduce((a, b) => (b.samples.length > a.samples.length ? b : a))
  if (longest.samples.length > MOST_LOOKED) { out.notes.push(`the pictures were not looked at, and no sound was listened to: the file holds ${longest.samples.length} ${longest === picture ? 'pictures' : 'pieces of sound'}, far more than a preview`); return out }
  let own = null
  let held = {}
  let page
  let limit
  try {
    if (!browser) {
      const { chromium } = await import('playwright-core')
      try { own = await launchBrowser(chromium) } catch (error) { findings.push(launchFinding(error)); return out }
      held = await holdings(own)
      limit = setTimeout(() => closeBrowser(own, held).catch(() => {}), PAGE_MS)
    }
    page = await openVideoPage(browser ?? own)
    await give(page, 'mp4', bytes)
    const { samples, config, ...track } = picture
    const seen = await page.evaluate(([track, config, stills]) => window.video.lookAtPictures(window.mp4, { ...track, config: window.bytesOf(config) }, { stills }), [{ ...track, samples }, Buffer.from(config).toString('base64'), stills])
    if (seen.cannot !== undefined) { out.notes.push(`the pictures were not looked at: this browser could not play them (${seen.cannot})`); return out }
    const sound = file.tracks.some(t => t.kind === 'soun') ? await page.evaluate(() => window.video.listenToSound(window.mp4)) : null
    if (sound?.cannot) out.notes.push(`the sound was not listened to: this browser could not play it (${sound.cannot})`)
    const look = openLook(seen)
    findings.push(...lookFindings(look, sound, { played }))
    out.stills = seen.stills.map(({ at, data }) => ({ at, data: Buffer.from(data, 'base64') }))
    out.measures = { look, sound }
    return out
  } catch (error) {
    out.notes.push(`the pictures were not looked at: ${error.message.split('\n')[0]}`)
    return out
  } finally {
    clearTimeout(limit)
    await page?.context().close().catch(() => {})
    if (own) await closeBrowser(own, held)
  }
}
