// Plays the built game in headless Chrome through the same server and runtime `mpstudio check`
// uses, with the keyboard standing in for the mat, and saves screenshots. Every screen is reached
// by real key presses (the pilot below reads window.__probe()); the game has no debug hook.
//
// Usage: node tools/shots.mjs <out-dir> [--track 0|1|2] [--players 4] [--size 1920x1080]
//          [--lang <tag>]  (the browser's language, for example ja-JP; the game shows it when the
//                           host sends none)
//          [--switch <tag>] (after the first title shot the host changes its language to this)
//          [--fps]         (print frame times for 8 s of racing; software rendering, indicative only)
//          [--finish]      (also play the race to the podium; takes a minute or two)
// Needs the built dist/ (mpstudio build .) and Chrome (MPSTUDIO_BROWSER or a normal install).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../node_modules/playwright-core/index.mjs'
import { devManifest, readProjectConfig } from '../../../src/core/package.js'
import { folderSource, startGameServer } from '../../../src/core/server.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const argv = process.argv.slice(2)
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback }
const out = resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : 'shots')
const players = Number(flag('players', 4))
const track = Number(flag('track', 0))
const [width, height] = flag('size', '1920x1080').split('x').map(Number)
const lang = flag('lang', '')
const switchTo = flag('switch', '')
const tag = `t${track}-p${players}${lang ? `-${lang}` : ''}${switchTo ? `-to-${switchTo}` : ''}`
mkdirSync(out, { recursive: true })

// pairs4: left and right cell of each seat.
const SEAT_KEYS = [['KeyQ', 'KeyW'], ['KeyE', 'KeyD'], ['KeyC', 'KeyX'], ['KeyZ', 'KeyA']]
const CADENCE = [1.7, 1.35, 1.05, 0.85]
const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
const executable = process.env.MPSTUDIO_BROWSER
const browser = await chromium.launch({ ...(executable ? { executablePath: executable } : { channel: 'chrome' }), headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const log = []
try {
  const page = await browser.newPage({ viewport: { width, height }, ...(lang ? { locale: lang } : {}) })
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => log.push(`pageerror: ${e.message}`))
  await page.goto(`${served.url}?layout=pairs4&players=${players}`)
  const probe = () => page.evaluate(() => window.__probe())
  const shot = async (name) => { await page.screenshot({ path: join(out, `${tag}-${name}.png`) }); console.log('shot', name) }
  const tap = async (code) => {
    await page.keyboard.down(code)
    setTimeout(() => page.keyboard.up(code).catch(() => {}), 90)
  }
  // Both of a seat's cells at once: the captain's confirm on the track choice and the podium.
  const chord = async (seat) => {
    const [a, b] = SEAT_KEYS[seat]
    await page.keyboard.down(a)
    await page.keyboard.down(b)
    setTimeout(() => { page.keyboard.up(a).catch(() => {}); page.keyboard.up(b).catch(() => {}) }, 90)
  }
  // Each seat steps left, right, left, right at its own pace.
  const next = SEAT_KEYS.slice(0, players).map((_, i) => ({ at: 0, foot: 0, gap: 1000 / CADENCE[i] }))
  const pedal = async () => {
    const now = Date.now()
    for (let i = 0; i < players; i++) {
      if (now >= next[i].at) {
        await tap(SEAT_KEYS[i][next[i].foot])
        next[i].foot = 1 - next[i].foot
        next[i].at = now + next[i].gap * (0.9 + Math.random() * 0.2)
      }
    }
  }
  const drive = async (until, { maxMs = 400000, every = 40, pedalIn = ['title', 'grid', 'count', 'race'], onTick } = {}) => {
    const end = Date.now() + maxMs
    for (;;) {
      const st = await probe()
      if (onTick) await onTick(st)
      if (until(st)) return st
      if (Date.now() > end) throw new Error(`timed out waiting (state ${st.state})`)
      if (pedalIn.includes(st.state)) await pedal()
      await page.waitForTimeout(every)
    }
  }
  await page.waitForFunction(() => window.__probe && window.__probe().state === 'title', null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  await shot('title')
  console.log('language', JSON.stringify(await page.evaluate(() => ({ browser: navigator.language, host: window.MotionPad && window.MotionPad.language }))))
  if (switchTo) {
    // What a host app sends when its display language changes (the runtime's host message).
    await page.evaluate((language) => window.__mpDeliver(JSON.stringify({ t: 'language', language })), switchTo)
    await page.waitForTimeout(600)
    await shot('title-switched')
  }
  // Only seat 0 steps for a while: it leads the menus and its card shows a tick.
  for (let i = 0; i < 6; i++) { await tap(SEAT_KEYS[0][i % 2]); await page.waitForTimeout(300) }
  await shot('title-ready')
  await drive(s => s.state === 'select')
  await page.waitForTimeout(1300)
  // The captain (seat 0, the first to step) moves the cursor with its feet; with two options
  // either foot moves, with three tracks right goes on and left goes back. Both together confirm.
  let guard = 0
  for (;;) {
    const st = await probe()
    if (st.choice === track || guard++ > 6) break
    await tap(SEAT_KEYS[0][1])
    await page.waitForTimeout(400)
  }
  if (guard === 0) { await tap(SEAT_KEYS[0][1]); await page.waitForTimeout(300); await tap(SEAT_KEYS[0][0]); await page.waitForTimeout(300) }
  await page.waitForTimeout(500)
  // Another player's step only makes their pill hop; the cursor stays.
  await tap(SEAT_KEYS[1][0])
  await page.waitForTimeout(160)
  await shot('select-wave')
  await page.waitForTimeout(900)
  await shot('select')
  await chord(0)
  await drive(s => s.state === 'grid', { pedalIn: [] })
  await page.waitForTimeout(1500)
  await drive(s => s.state === 'grid' && s.strokes > 12)
  await shot('tutorial')
  await drive(s => s.state === 'count')
  await page.waitForTimeout(900)
  await shot('countdown')
  await drive(s => s.state === 'race')
  if (argv.includes('--fps')) {
    // Indicative only: headless desktop software rendering, not a phone.
    await page.evaluate(() => { window.__dt = []; let last = performance.now(); const f = (t) => { window.__dt.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
    await drive(() => false, { maxMs: 8000 }).catch(() => {})
    const dt = await page.evaluate(() => window.__dt.slice(5).sort((a, b) => a - b))
    const pct = (q) => dt[Math.min(dt.length - 1, Math.floor(dt.length * q))].toFixed(1)
    console.log(`frame ms over ${dt.length} frames: median ${pct(0.5)} p95 ${pct(0.95)} max ${pct(1)}`)
  }
  const marks = [12, 28, 46]
  let m = 0
  await drive(s => s.state !== 'race', { onTick: async (s) => {
    if (s.state === 'race' && m < marks.length && s.time >= marks[m]) {
      m++
      await shot(`race-${marks[m - 1]}s`)
      if (!argv.includes('--finish') && m === marks.length) throw Object.assign(new Error('done'), { quiet: true })
    }
  } }).catch(e => { if (!e.quiet) throw e })
  if (argv.includes('--finish')) {
    await drive(s => s.state === 'finish')
    await page.waitForTimeout(800)
    await shot('finish')
    await drive(s => s.state === 'podium')
    await page.waitForTimeout(3200)
    await shot('podium')
    await tap(SEAT_KEYS[0][0])
    await page.waitForTimeout(500)
    await tap(SEAT_KEYS[1][1])
    await page.waitForTimeout(160)
    await shot('podium-wave')
    await page.waitForTimeout(900)
    await shot('podium-pick')
  }
} finally {
  writeFileSync(join(out, `${tag}-console.txt`), log.join('\n'))
  await browser.close()
  await served.close()
}
console.log(log.length ? `console: ${log.length} message(s), see ${tag}-console.txt` : 'console: clean')
