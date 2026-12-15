// Headless captures for visual review and the cover: title, how-to, countdown, mid-play, resume
// countdown and results, played by a bot that steps on the chart with human-like timing error.
// Usage: node tools/shots.mjs <out-dir> [width height] [--cover]
// Serves dist/ through Studio's game server so the page runs under the same policy and runtime as check.
// Build first: mpstudio build .
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { devManifest, readProjectConfig } from '../../../src/core/package.js'
import { folderSource, startGameServer } from '../../../src/core/server.js'
import { generateChart, tempoMap } from '../src/logic.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const out = resolve(args[0] ?? 'shots')
const width = Number(args[1] ?? 1920)
const height = Number(args[2] ?? 1080)
const cover = args.includes('--cover')
const full = !args.includes('--short')
mkdirSync(out, { recursive: true })

const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] })
const tag = `${width}x${height}`
try {
  const page = await browser.newPage({ viewport: { width, height } })
  const problems = []
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => problems.push(`pageerror: ${e.message}`))
  page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`) })
  await page.goto(served.url)
  const probe = () => page.evaluate(() => window.__probe())
  const waitState = async (s, ms = 20000) => {
    const until = Date.now() + ms
    while (Date.now() < until) { if ((await probe()).state === s) return; await page.waitForTimeout(30) }
    throw new Error(`state ${s} not reached`)
  }
  await page.waitForTimeout(2500)
  await page.screenshot({ path: join(out, `title-${tag}.png`) })
  if (cover) {
    const png = await page.screenshot()
    const webp = await page.evaluate(async (b64) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = 1280
      c.height = 720
      c.getContext('2d').drawImage(img, 0, 0, 1280, 720)
      return c.toDataURL('image/webp', 0.86).split(',')[1]
    }, png.toString('base64'))
    writeFileSync(join(out, 'cover.webp'), Buffer.from(webp, 'base64'))
  }

  await page.keyboard.press('KeyW')
  await waitState('howto')
  // The how-to takes a start only after its demo has run (3.2 s).
  await page.waitForTimeout(3500)
  await page.screenshot({ path: join(out, `howto-${tag}.png`) })
  await page.keyboard.press('KeyD')
  await waitState('countdown')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: join(out, `countdown-${tag}.png`) })

  // The bot: steps on every chart note from inside the page, timed from the moment play starts.
  const map = tempoMap()
  const notes = generateChart().map(n => ({ ms: n.ms, cell: n.cell }))
  await page.evaluate(({ notes, playStartMs }) => {
    const KEYS = [null, 'KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC']
    let seed = 12345
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    const key = (type, cell) => window.dispatchEvent(new KeyboardEvent(type, { code: KEYS[cell], bubbles: true }))
    const wait = () => {
      if (window.__probe().state !== 'play') return requestAnimationFrame(wait)
      const origin = performance.now() - playStartMs
      window.__botStats = { frames: [] }
      notes.forEach((n, i) => {
        if (i % 17 === 9) return
        const err = (rnd() - 0.5) * 2 * (i % 5 === 0 ? 110 : 45)
        const at = origin + n.ms + err - performance.now()
        setTimeout(() => key('keydown', n.cell), Math.max(0, at))
        setTimeout(() => key('keyup', n.cell), Math.max(0, at + 160))
      })
      let last = performance.now()
      const tick = () => {
        const now = performance.now()
        window.__botStats.frames.push(now - last)
        last = now
        if (window.__probe().state === 'play') requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(wait)
  }, { notes, playStartMs: map.playStart * 1000 })
  await waitState('play')
  const t0 = Date.now()
  const at = async (sec, name) => {
    const wait = sec * 1000 - (Date.now() - t0)
    if (wait > 0) await page.waitForTimeout(wait)
    await page.screenshot({ path: join(out, `${name}-${tag}.png`) })
  }
  // Just after notes, so a ring, a burst and a callout are on screen.
  const pick = (from) => (notes.find(n => n.ms / 1000 - map.playStart > from).ms / 1000 - map.playStart) + 0.08
  await at(pick(8), 'play-early')
  await at(pick(26), 'play-mid')
  if (!full) {
    // The bot keeps its schedule through a pause, so this run is only for the pause screens.
    await page.evaluate(() => window.__mpDeliver('{"t":"pause"}'))
    await page.waitForTimeout(400)
    await page.screenshot({ path: join(out, `paused-${tag}.png`) })
    await page.evaluate(() => window.__mpDeliver('{"t":"resume"}'))
    await page.waitForTimeout(1200)
    await page.screenshot({ path: join(out, `resume-${tag}.png`) })
  } else {
    await at(pick(40), 'play-fast')
    await waitState('results', 40000)
    await page.waitForTimeout(2200)
    await page.screenshot({ path: join(out, `results-${tag}.png`) })
    await page.keyboard.down('KeyQ')
    await page.waitForTimeout(1000)
    await page.screenshot({ path: join(out, `results-hold-${tag}.png`) })
    await page.keyboard.up('KeyQ')
  }
  const stats = await page.evaluate(() => {
    const f = (window.__botStats?.frames ?? []).slice(5).sort((a, b) => a - b)
    const mean = f.reduce((a, b) => a + b, 0) / (f.length || 1)
    return { frames: f.length, meanMs: +mean.toFixed(2), p95Ms: +(f[Math.floor(f.length * 0.95)] ?? 0).toFixed(2), probe: window.__probe() }
  })
  console.log(JSON.stringify({ tag, ...stats, problems }))
} finally {
  await browser.close()
  await served.close()
}
