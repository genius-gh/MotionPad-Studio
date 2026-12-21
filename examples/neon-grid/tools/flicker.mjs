// Measures flashing for the flicker-stability technique (at most three a second). Plays the song
// with a bot that steps every note on time (every hit a Perfect, the brightest case), samples the
// 3D canvas every frame until the results screen (the words over it are not in it) as the mean
// relative luminance of 60 px squares, and prints, for regions of several sizes at every position,
// the worst one-second window: a move of at least 0.1 in a region's mean luminance since its last
// turn is a turn, two turns are a flash.
// The squares are true means (the 960x540 canvas halved twice, then 15x15 boxes): one plain
// downscale to 16x9 reads only a few pixels per square, and the sparks then count as flashes.
// Usage: node tools/flicker.mjs [--reduced-motion]
// Serves dist/ through Studio's game server, as tools/shots.mjs does. Build first: mpstudio build .
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { devManifest, readProjectConfig } from '../../../src/core/package.js'
import { folderSource, startGameServer } from '../../../src/core/server.js'
import { generateChart, tempoMap } from '../src/logic.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const reduced = process.argv.includes('--reduced-motion')
// Region sizes in 60 px squares: 60, 120 and 240 px squares, a third of the screen, all of it.
const SIZES = [[1, 1], [2, 2], [4, 4], [8, 6], [16, 9]]
const TURN = 0.1

/** The worst one-second count of flashes over every w x h region of the 16x9 samples. */
function worstFlashes(times, frames, w, h) {
  let worst = { flashes: 0, x: 0, y: 0, ms: 0 }
  for (let y0 = 0; y0 + h <= 9; y0++) for (let x0 = 0; x0 + w <= 16; x0++) {
    const turns = []
    let dir = 0
    let ref = null
    for (let i = 0; i < frames.length; i++) {
      let sum = 0
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) sum += frames[i][y * 16 + x]
      const mean = sum / (w * h)
      if (ref === null) { ref = mean; continue }
      if (Math.abs(mean - ref) < TURN) continue
      const sign = Math.sign(mean - ref)
      if (sign !== dir) { turns.push(times[i]); dir = sign }
      ref = mean
    }
    for (let i = 0, j = 0; i < turns.length; i++) {
      while (turns[i] - turns[j] > 1000) j++
      const flashes = (i - j + 1) / 2
      if (flashes > worst.flashes) worst = { flashes, x: x0 * 60, y: y0 * 60, ms: Math.round(turns[i] - times[0]) }
    }
  }
  return worst
}

const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(served.url)
  await page.waitForTimeout(2500)
  const waitState = async (state, ms) => {
    const until = Date.now() + ms
    while (Date.now() < until) {
      if ((await page.evaluate(() => window.__probe().state)) === state) return
      await page.waitForTimeout(30)
    }
    throw new Error(`the game did not reach ${state}`)
  }
  await page.keyboard.press('KeyW')
  await waitState('howto', 10000)
  await page.waitForTimeout(3500)
  await page.keyboard.press('KeyD')
  await waitState('countdown', 10000)
  const notes = generateChart().map((n) => ({ ms: n.ms, cell: n.cell }))
  await page.evaluate(({ notes, playStartMs }) => {
    const KEYS = [null, 'KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC']
    const key = (type, cell) => window.dispatchEvent(new KeyboardEvent(type, { code: KEYS[cell], bubbles: true }))
    const view = document.getElementById('view')
    const half = Object.assign(document.createElement('canvas'), { width: 480, height: 270 })
    const quarter = Object.assign(document.createElement('canvas'), { width: 240, height: 135 })
    const gh = half.getContext('2d')
    const gq = quarter.getContext('2d', { willReadFrequently: true })
    const LINEAR = new Float32Array(256)
    for (let v = 0; v < 256; v++) {
      const c = v / 255
      LINEAR[v] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    window.__flicker = { times: [], frames: [] }
    const sample = () => {
      if (window.__probe().state === 'results') return
      requestAnimationFrame(sample)
      gh.drawImage(view, 0, 0, 480, 270)
      gq.drawImage(half, 0, 0, 240, 135)
      const d = gq.getImageData(0, 0, 240, 135).data
      const row = new Array(144).fill(0)
      for (let y = 0; y < 135; y++) {
        const r = Math.floor(y / 15) * 16
        for (let x = 0; x < 240; x++) {
          const p = (y * 240 + x) * 4
          row[r + Math.floor(x / 15)] += 0.2126 * LINEAR[d[p]] + 0.7152 * LINEAR[d[p + 1]] + 0.0722 * LINEAR[d[p + 2]]
        }
      }
      window.__flicker.times.push(performance.now())
      window.__flicker.frames.push(row.map((v) => v / 225))
    }
    const start = () => {
      if (window.__probe().state !== 'play') return requestAnimationFrame(start)
      const origin = performance.now() - playStartMs
      for (const n of notes) {
        const at = Math.max(0, origin + n.ms - performance.now())
        setTimeout(() => key('keydown', n.cell), at)
        setTimeout(() => key('keyup', n.cell), at + 160)
      }
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(start)
  }, { notes, playStartMs: tempoMap().playStart * 1000 })
  await waitState('results', 120000)
  if (problems.length) throw new Error(problems.join('\n'))
  const { times, frames } = await page.evaluate(() => window.__flicker)
  const seconds = +((times.at(-1) - times[0]) / 1000).toFixed(1)
  let worst = 0
  for (const [w, h] of SIZES) {
    const r = worstFlashes(times, frames, w, h)
    worst = Math.max(worst, r.flashes)
    console.log(JSON.stringify({ region: `${w * 60}x${h * 60}`, worstFlashesInOneSecond: r.flashes, atPx: `${r.x},${r.y}`, atMs: r.ms }))
  }
  console.log(JSON.stringify({ reducedMotion: reduced, frames: frames.length, seconds, worstFlashesInOneSecond: worst, limit: 3 }))
} finally {
  await browser.close()
  await served.close()
}
