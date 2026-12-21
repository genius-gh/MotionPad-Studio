// Screenshots through the Studio's own preview server (same page, same runtime, same security
// policy). Input is sent as keyboard events (Q W E / A S D / Z X C), driven by the scripted bot
// from test/bot.mjs bundled into the page. Usage:
//   node tools/shots.mjs <out-dir> [--players 1|2] [--only title,boss,stats,...] [--size 844x390]
//     [--lang ja-JP] [--host-lang zh-Hans]
// --lang is the browser's language; --host-lang is also sent as the app's display language
// (MotionPad.language) once the page has loaded, as a compatible app does.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild-wasm'
import { chromium } from 'playwright-core'
import { devManifest, readProjectConfig } from '../../../src/core/package.js'
import { folderSource, startGameServer } from '../../../src/core/server.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const out = resolve(args[0] ?? 'shots')
const flag = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
const players = Number(flag('--players', 2))
const only = flag('--only', '')?.split(',').filter(Boolean)
const [width, height] = flag('--size', '1920x1080').split('x').map(Number)
const locale = flag('--lang', 'zh-TW')
const hostLang = flag('--host-lang', null)
mkdirSync(out, { recursive: true })

const bundled = await esbuild.build({ entryPoints: [join(ROOT, 'test', 'bot.mjs')], bundle: true, format: 'iife', globalName: 'BotLib', write: false, logLevel: 'silent' })
const botSource = bundled.outputFiles[0].text
await esbuild.stop()

const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry, pad: config.pad })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const problems = []
const want = (n) => !only.length || only.includes(n)

async function open(stage) {
  const page = await browser.newPage({ viewport: { width, height }, locale })
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  await page.goto(`${served.url}?layout=cross2&players=${players}&stage=${stage}`)
  await page.waitForFunction(() => window.__game, null, { timeout: 20000 })
  if (hostLang) await page.evaluate((language) => window.__mpDeliver(JSON.stringify({ t: 'language', language })), hostLang)
  await page.waitForTimeout(1200)
  return page
}

// Installs the bot; its cell events become real key events, so the runtime does the mapping.
async function arm(page, opts = {}) {
  await page.evaluate(({ source, opts }) => {
    (0, eval)(source)
    const KEYS = [null, 'KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC']
    const g = window.__game
    const proxy = { nPlayers: g.nPlayers, pots: null, get s() { return g.s }, feed: (e) => window.dispatchEvent(new KeyboardEvent(e.type === 'down' ? 'keydown' : 'keyup', { code: KEYS[e.cell], bubbles: true })) }
    const bots = [BotLib.createBot(proxy, 0, opts)]
    if (g.nPlayers === 2) bots.push(BotLib.createBot(proxy, 1, { plateDuty: true, ...opts }))
    window.__botTimer = setInterval(() => { for (const b of bots) b.step() }, 16)
    window.__disarm = () => { clearInterval(window.__botTimer); for (const k of KEYS) if (k) window.dispatchEvent(new KeyboardEvent('keyup', { code: k })) }
  }, { source: botSource, opts })
}

const snap = (page) => page.evaluate(() => window.__game.snapshot())
async function until(page, test, ms = 150000) {
  const stop = Date.now() + ms
  while (Date.now() < stop) { const s = await snap(page); if (test(s)) return s; await page.waitForTimeout(80) }
  throw new Error('condition not reached')
}
const shot = (page, name) => page.screenshot({ path: join(out, `${name}-p${players}.png`) })
const key = async (page, code) => { await page.keyboard.down(code); await page.waitForTimeout(80); await page.keyboard.up(code) }
// Seat 0's front tile is Q (cell 1), seat 1's is W (cell 2). With two players the first step only claims the captain.
const startRun = async (page) => { for (let i = 0; i < 3 && (await snap(page)).mode === 'title'; i++) { await key(page, 'KeyQ'); await page.waitForTimeout(150) } }

try {
  if (want('title') || want('tutorial')) {
    let page = await open(0)
    if (want('title')) {
      await page.waitForTimeout(800); await shot(page, 'title')
      // The whole plus lit for both seats. Seat 0's front goes first, as the claiming step, so the
      // start option is not confirmed; the other tiles then only move or wave.
      const lit = players === 2 ? ['KeyQ', 'KeyZ', 'KeyE', 'KeyC', 'KeyW', 'KeyA', 'KeyD', 'KeyX'] : ['KeyZ', 'KeyE', 'KeyC']
      if (players === 1) { await page.keyboard.down('KeyZ'); await page.keyboard.down('KeyE'); await page.keyboard.down('KeyC') } else for (const k of lit) await page.keyboard.down(k)
      await page.waitForTimeout(250); await shot(page, 'title-lit')
      for (const k of lit) await page.keyboard.up(k)
    }
    if (want('title') && players === 2) {
      // Seat 1 steps first and becomes captain; seat 0's step then only waves.
      await page.close()
      const p2 = await open(0)
      await key(p2, "KeyW"); await p2.waitForTimeout(100)
      await key(p2, 'KeyQ'); await p2.waitForTimeout(120)
      await shot(p2, 'title-captain-wave')
      await p2.close()
      const p3 = await open(0)
      await startRun(p3)
      await p3.waitForTimeout(1000)
      page = p3
    } else await startRun(page)
    await page.waitForTimeout(1000)
    if (want('tutorial')) {
      await shot(page, 'tutorial-1-intro')
      await page.waitForTimeout(2000)
      await shot(page, 'tutorial-2-walk')
      await page.keyboard.down('KeyZ'); await page.waitForTimeout(900); await shot(page, 'tutorial-3-moving'); await page.keyboard.up('KeyZ')
    }
    await page.close()
  }
  for (const [stage, name, test] of [
    [0, 'stage1-fight', (s) => s.mode === 'stage' && s.enemies.filter((e) => e.st === 'hop' || e.st === 'crouch').length >= 1 && s.enemies.length >= 2],
    // The bots strike a roller before it winds up and the plate keeper opens the gate before the
    // other hero gets there, so these two wait for the roller and for anyone at the closed gate.
    [1, 'stage2-fight', (s) => s.mode === 'stage' && s.enemies.some((e) => e.t === 'roller')],
    [1, 'stage2-gate', (s) => s.mode === 'stage' && s.gate && s.gate.open === false && s.players.some((p) => p.x > s.gate.plate - 300 && p.x < s.gate.x)],
    [2, 'stage3-fight', (s) => s.mode === 'stage' && s.enemies.some((e) => e.t === 'spitter' && e.st === 'charge')],
    [2, 'boss-phase1', (s) => s.boss && s.boss.phase === 1 && s.boss.hp < (players === 2 ? 20 : 16)],
    [2, 'boss-phase3', (s) => s.boss && s.boss.phase === 3 && s.boss.shield > 0],
  ]) {
    if (!want(name)) continue
    const page = await open(stage)
    await startRun(page)
    await arm(page, name === 'stage2-gate' ? { wait: 0 } : {})
    try { await until(page, test); await shot(page, name) } catch (e) { problems.push(`${name}: ${e.message}`) }
    await page.close()
  }
  if (want('results') || want('clear') || want('stats')) {
    const page = await open(2)
    await startRun(page)
    await arm(page)
    await until(page, (s) => s.phase === 'clear' && s.mode === 'stage')
    await page.waitForTimeout(2200)
    await shot(page, 'clear')
    await until(page, (s) => s.mode === 'results')
    await page.waitForTimeout(2600)
    await shot(page, 'results')
    const probe = await page.evaluate(() => window.__probe())
    console.log('probe', JSON.stringify(probe))
    await page.close()
  }
} finally {
  await browser.close()
  await served.close()
}
if (problems.length) { console.log('problems:\n' + problems.join('\n')) } else console.log('no page errors')
