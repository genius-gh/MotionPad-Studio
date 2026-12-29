// Small games whose video has a known answer, for the tests of the preview video.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeBrowser, holdings, launchBrowser } from '../src/core/check.js'
import { fetchBytes, openVideoPage } from '../src/core/video-check.js'

const PAGE = '<!doctype html>\n<html><head><meta charset="utf-8"><title>v</title><style>html,body{margin:0;height:100%;overflow:hidden;background:#123}canvas,p{position:absolute;left:0;top:0;margin:0}p{left:40%;top:45%;font-size:80px;color:#fff}</style></head><body><canvas width="1280" height="720"></canvas><p id="over">0</p><script src="main.js"></script></body></html>'

// A ball that a step moves on, words over the canvas, and a note on every step.
const PLAY = `let state = 'title', score = 0, t = 0
const ctx = new AudioContext({ sampleRate: 48000 })
const g = document.querySelector('canvas').getContext('2d')
MotionPad.on('down', () => {
  if (state === 'title') { state = 'play'; return }
  score++
  document.getElementById('over').textContent = score
  const note = new OscillatorNode(ctx, { frequency: 300 + 40 * (score % 8) })
  const level = new GainNode(ctx, { gain: 0.3 })
  note.connect(level).connect(ctx.destination)
  note.start(); note.stop(ctx.currentTime + 0.15)
})
window.__probe = () => ({ state, score, next: state === 'title' ? [{ cell: 4 }] : [{ cell: score % 2 ? 4 : 6 }] })
const draw = () => {
  t++
  g.fillStyle = '#1a2f4a'; g.fillRect(0, 0, 1280, 720)
  if (state === 'play') for (let i = 0; i < 12; i++) { g.fillStyle = 'hsl(' + (i * 30) + ',70%,55%)'; g.fillRect((i * 110 + t * 4 + score * 30) % 1280, (i * 97) % 640, 90, 90) }
  requestAnimationFrame(draw)
}
draw()
MotionPad.ready()
`

// A game that can show itself, for which `then` says what goes wrong. It has a white countdown of `count` ms, a
// dark play with a note on every step, and an end after `points`. `more` is script of its own, before the game is ready.
const SHOWS = ({ count, points, then, more }) => `const attract = MotionPad.attract === true
let state = 'title', score = 0, since = 0, t = 0
const ctx = ${then === 'silent' ? 'null' : 'new AudioContext({ sampleRate: 48000 })'}
const g = document.querySelector('canvas').getContext('2d')
const go = (next) => { state = next; since = performance.now(); MotionPad.setRoute('${then === 'menu' ? 'menu' : 'game'}') }
const start = () => { score = 0; go('countdown') }
MotionPad.on('down', () => {
  if (state === 'title' || (state === 'results' && !attract)) return start()
  if (state !== 'play') return
  score++
  if (!ctx) return
  const note = new OscillatorNode(ctx, { frequency: 300 + 40 * (score % 8) })
  note.connect(new GainNode(ctx, { gain: 0.3 })).connect(ctx.destination)
  note.start(); note.stop(ctx.currentTime + 0.15)
})
window.__probe = () => ({ state, ${then === 'pointless' ? '' : 'score, '}${then === 'mute' ? '' : `next: state === 'title' ? [{ cell: 4 }] : state === 'play' ? [{ cell: score % 2 ? 4 : 6 }] : []`} })
const draw = () => {
  t++
  const past = performance.now() - since
  if (state === 'countdown' && past > ${count} && ${then === 'waits for sound' ? `(ctx.resume(), ctx.state === 'running')` : 'true'}) go('play')
  if (state === 'play' && score >= ${points}) go('results')
  if (state === 'results' && attract && past > 1000 && ${then !== 'ends'}) start()
  document.getElementById('over').textContent = state === 'countdown' ? 'ready' : score
  g.fillStyle = state === 'countdown' ? '#e8e8e8' : '#102a80'; g.fillRect(0, 0, 1280, 720)
  if (state === 'play') for (let i = 0; i < 12; i++) { g.fillStyle = 'hsl(' + (180 + i * 8) + ',70%,55%)'; g.fillRect((i * 110 + t * 4 + score * 30) % 1280, (i * 97) % 640, 90, 90) }
  requestAnimationFrame(draw)
}
${then === 'begins in its play' ? `if (attract) go('play')` : ''}
draw()
${then === 'saves' ? `if (attract) { document.cookie = 'best=1'; indexedDB.open('saves', 1).onupgradeneeded = (e) => e.target.result.createObjectStore('best', { autoIncrement: true }).add(1) }` : ''}
${then === 'breaks' ? `if (attract) setTimeout(() => { throw new Error('only while it shows itself') }, 500)` : ''}
${more}
MotionPad.ready()
`

// Every 0.9 s the page turns bright and a tone begins, both in the same turn of the script, for 0.25 s.
const pulses = (sound) => `let state = 'play', score = 0
window.__probe = () => ({ state, score })
MotionPad.on('down', () => score++)
document.querySelector('canvas').style.display = 'none'
${sound}
setInterval(() => {
  document.body.style.background = '#fff'
  tone()
  setTimeout(() => { document.body.style.background = '#123' }, 250)
}, 900)
MotionPad.ready()
`
const TONE = {
  // The usual way, at the rate of the video.
  context: `const ctx = new AudioContext({ sampleRate: 48000 })
const tone = () => { const n = new OscillatorNode(ctx, { frequency: 500 }); const g = new GainNode(ctx, { gain: 0.4 }); n.connect(g).connect(ctx.destination); n.start(); n.stop(ctx.currentTime + 0.25) }`,
  // Another rate, so the sound has to be changed to the one of the video.
  rate44100: `const ctx = new AudioContext({ sampleRate: 44100 })
const tone = () => { const n = new OscillatorNode(ctx, { frequency: 500 }); const g = new GainNode(ctx, { gain: 0.4 }); n.connect(g).connect(ctx.destination); n.start(); n.stop(ctx.currentTime + 0.25) }`,
  // An element that no audio context plays.
  element: `const audio = new Audio('tone.wav')
audio.volume = 0.5
const tone = () => { audio.currentTime = 0; audio.play() }`,
}

/** A mono WAV of 0.25 s of a tone at half of full scale. */
function toneWav() {
  const n = 12000
  const bytes = Buffer.alloc(44 + n * 2)
  bytes.write('RIFF', 0); bytes.writeUInt32LE(36 + n * 2, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(48000, 24); bytes.writeUInt32LE(96000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) bytes.writeInt16LE(Math.round(16383 * Math.sin((2 * Math.PI * 500 * i) / 48000)), 44 + i * 2)
  return bytes
}

function project(name, script, files = {}, { inProjectFolder = false, ...more } = {}) {
  const dir = mkdtempSync(join(tmpdir(), `mpstudio-video-${name}-`))
  const dist = inProjectFolder ? dir : join(dir, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: name, title: name, version: '0.1.0', entry: 'index.html', tags: ['arcade'], languages: ['en'], ...(inProjectFolder ? { dist: '.' } : {}), ...more }))
  writeFileSync(join(dist, 'index.html'), PAGE)
  writeFileSync(join(dist, 'main.js'), script)
  for (const [file, bytes] of Object.entries(files)) writeFileSync(join(dist, file), bytes)
  return dir
}

/** A game with a title and a round, that says in `next` what helps, with a note on every step. */
export const playGame = (options) => project('play', PLAY, {}, options)
/** The same, but nothing in it makes a sound. */
export const muteGame = () => project('mute', PLAY.replace(/const note[\s\S]*?0\.15\)\n/, ''))
/** The game of a project that has just been made: silent, and it does not say which steps would help. */
export const youngGame = () => project('young', PLAY.replace(/const note[\s\S]*?0\.15\)\n/, '').replace(/, next: .*(?= \}\)\n)/, ''))
/** A game that says it can show itself (SHOWS); attract: undefined leaves that out of game.json. A round of fewer points is over sooner than a check believes one to be (ROUND_MS). */
export const showGame = ({ count = 1000, points = 24, then, more = '', ...config } = {}) => project('shows', SHOWS({ count, points, then, more }), {}, { attract: true, ...config })
/** Light and sound that begin together. how: 'context', 'rate44100' or 'element'. */
export const pulseGame = (how) => project(`pulse-${how.toLowerCase()}`, pulses(TONE[how]), { 'tone.wav': toneWav() })

/** The bytes of a preview video with nothing wrong in it: 6 s of moving squares, made by Chrome's encoder. black: one that is refused. */
export async function videoFile({ black = false } = {}) {
  const { chromium } = await import('playwright-core')
  const browser = await launchBrowser(chromium, { args: ['--mute-audio'] })
  const held = await holdings(browser)
  try {
    const page = await openVideoPage(browser)
    await page.evaluate(async (black) => {
      const frames = []
      for (let k = 0; k < 180; k++) {
        const g = new OffscreenCanvas(1280, 720).getContext('2d', { willReadFrequently: true })
        g.fillStyle = black ? '#000' : '#123'
        g.fillRect(0, 0, 1280, 720)
        if (!black) for (let i = 0; i < 9; i++) { g.fillStyle = `hsl(${i * 40},70%,60%)`; g.fillRect((i * 150 + k * 6) % 1280, i * 80, 100, 80) }
        frames.push({ at: k / 30, picture: await g.canvas.convertToBlob({ type: 'image/jpeg' }) })
      }
      window.made = (await window.video.encodeVideo({ frames, seconds: 6 })).mp4
    }, black)
    return await fetchBytes(page, 'made')
  } finally { await closeBrowser(browser, held) }
}
