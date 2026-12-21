// Plays the built game in headless Chrome through the same server and runtime `mpstudio check`
// uses, with the keyboard standing in for the mat, and saves screenshots. Menus are driven the way
// a captain drives them (the hint bar says which tiles), a run by the autopilot from src/autopilot.js
// reading window.__probe(); no debug hook exists in the game.
//
// Usage: node tools/shots.mjs <out-dir> [--layout pairs4] [--players 4] [--course 0] [--skill good]
//          [--captain 1] [--lang zh-TW|zh-Hans|en|ja] [--size 1920x1080] [--scale 1] [--only title,ready,play,bank,results,summary]
// --players 3 on pairs4 seats three of the four pairs. Every shot asserts the screen it expects
// (title, ready page, a run in play, results, summary) and throws instead of saving a wrong one.
// Needs the built dist/ (mpstudio build .) and Chrome (MPSTUDIO_BROWSER or a normal install).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '../../../node_modules/playwright-core/index.mjs'
import { devManifest, readProjectConfig } from '../../../src/core/package.js'
import { folderSource, startGameServer } from '../../../src/core/server.js'
import { createAutopilot, menuMove } from '../src/autopilot.js'
import { COURSES } from '../src/courses.js'
import { POSITION_CELLS } from '../src/pad-map.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const argv = process.argv.slice(2)
const flag = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback }
const out = resolve(argv[0] && !argv[0].startsWith('--') ? argv[0] : 'shots')
const layout = flag('layout', 'pairs4')
const players = Number(flag('players', { cross2: 2, pairs4: 4 }[layout]))
const courseIndex = Number(flag('course', 0))
const skill = flag('skill', 'good')
const captainSeat = Number(flag('captain', 1))
const [width, height] = flag('size', '1920x1080').split('x').map(Number)
const lang = flag('lang', 'zh-TW')
const scale = Number(flag('scale', 1))
const only = new Set(flag('only', 'title,ready,play,bank,results').split(','))
const tag = `${lang === 'zh-TW' ? '' : `${lang}-`}${layout}-${players}p-c${courseIndex}`
mkdirSync(out, { recursive: true })

const KEYS = [null, 'KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC']
const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
const executable = process.env.MPSTUDIO_BROWSER
const browser = await chromium.launch({ ...(executable ? { executablePath: executable } : { channel: 'chrome' }), headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const log = []
try {
  const page = await browser.newPage({ viewport: { width, height }, locale: lang })
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => log.push(`pageerror: ${e.message}`))
  await page.goto(`${served.url}?layout=${layout}&players=${players}&scale=${scale}`)
  const probe = () => page.evaluate(() => window.__probe())
  const shot = async (name, expect) => {
    const st = await probe()
    const [what, ok] = expect
    if (!ok(st)) throw new Error(`shot ${name}: expected ${what}, game is in ${st.state} (page ${st.page})`)
    await page.screenshot({ path: join(out, `${tag}-${name}.png`) })
    console.log('shot', name)
  }
  const ON = {
    title: ['the title page', (s) => s.state === 'title'],
    ready: ['the ready page', (s) => s.state === 'intro' && s.page === 'ready'],
    play: ['a run in play', (s) => s.state === 'play'],
    results: ['the results page', (s) => s.state === 'results'],
    summary: ['the summary page', (s) => s.state === 'summary'],
    count: ['the countdown', (s) => s.state === 'countdown'],
  }
  const t0 = Date.now()
  const pilot = createAutopilot({ skill, seed: 7 })
  const press = async (cell, hold = 90) => {
    await page.keyboard.down(KEYS[cell])
    setTimeout(() => page.keyboard.up(KEYS[cell]).catch(() => {}), hold)
  }
  const stepPosition = (player, name) => press(POSITION_CELLS[layout][player][name])
  const drive = async (until, { maxMs = 420000, every = 40, onTick, steer = true } = {}) => {
    const end = Date.now() + maxMs
    for (;;) {
      const st = await probe()
      if (onTick) await onTick(st)
      if (until(st)) return st
      if (Date.now() > end) throw new Error(`timed out waiting (mode ${st.state}, s ${st.s})`)
      if (steer) {
        const state = { ...st, mode: st.state, course: COURSES[st.courseIndex] }
        for (const step of pilot(state, Date.now() - t0)) await press(step.cell)
      }
      await page.waitForTimeout(every)
    }
  }
  // The captain's way through a choose-one page, from what the page itself reports.
  const choose = async (target, until) => {
    for (let i = 0; i < 40; i++) {
      const st = await probe()
      if (until(st)) return st
      const m = menuMove(st.menu, target)
      if (m.claim) await stepPosition(captainSeat, Object.keys(POSITION_CELLS[layout][captainSeat])[0])
      else if (m.role) await stepPosition(st.menu.captain, st.menu.roles[m.role])
      else if (m.chord) await Promise.all(m.chord.map(r => stepPosition(st.menu.captain, st.menu.roles[r])))
      await page.waitForTimeout(m.wait ? 600 : 450)
    }
    throw new Error(`could not reach ${target}`)
  }

  await page.waitForFunction(() => window.__probe && window.__probe().state === 'title', null, { timeout: 30000 })
  await page.waitForTimeout(2500)
  if (only.has('title')) await shot('title-nobody', ON.title)
  // Claim the lead with one seat, let another wave, move the focus once.
  await stepPosition(captainSeat, Object.keys(POSITION_CELLS[layout][captainSeat])[0])
  await page.waitForTimeout(500)
  await stepPosition(captainSeat === 0 ? 1 : 0, Object.keys(POSITION_CELLS[layout][captainSeat === 0 ? 1 : 0])[0])
  await page.waitForTimeout(150)
  if (only.has('title')) await shot('title-wave', ON.title)
  await page.waitForTimeout(600)
  const afterClaim = await probe()
  await stepPosition(afterClaim.menu.captain, afterClaim.menu.roles.next)
  await page.waitForTimeout(700)
  if (only.has('title')) await shot('title-captain', ON.title)

  // One course from its ready page to its results page. `first` also takes the ready and play shots.
  const playCourse = async (index, first) => {
    await page.waitForTimeout(1200)
    if (first) {
      // Only the first seat has ticked: the others are still to step.
      await stepPosition(0, Object.keys(POSITION_CELLS[layout][0])[0])
      await page.waitForTimeout(700)
      if (only.has('ready')) await shot('ready', ON.ready)
      // Everyone but the last seat has ticked; that seat's step starts the countdown.
      const seatsNow = (await probe()).seats.map(x => x.player)
      for (const p of seatsNow.slice(1, -1)) await stepPosition(p, Object.keys(POSITION_CELLS[layout][p])[0])
      await page.waitForTimeout(500)
      if (only.has('ready')) await shot('ready-most', ON.ready)
      await stepPosition(seatsNow[seatsNow.length - 1], Object.keys(POSITION_CELLS[layout][seatsNow[seatsNow.length - 1]])[0])
      await page.waitForTimeout(400)
      if (only.has('ready')) await shot('ready-all', ON.count)
    }
    await drive((s) => s.state === 'countdown', { steer: true })
    await page.waitForTimeout(1200)
    await drive((s) => s.state === 'play')
    const length = COURSES[index].length
    const marks = [0.1, 0.5, 0.8]
    let next = first ? 0 : marks.length
    let banked = !first || !only.has('bank')
    const pushShot = async (name, seat) => {
      await stepPosition(seat.player, Object.keys(POSITION_CELLS[layout][seat.player])[0])
      await page.waitForTimeout(120)
      await shot(name, ON.play)
    }
    await drive((s) => s.state !== 'play', {
      every: 40,
      steer: true,
      onTick: async (s) => {
        if (s.state !== 'play' || !first) return
        if (!banked && s.s > 12) {
          // One seat alone, until the ring leans on the bank.
          banked = true
          const seat = s.seats[0]
          for (let i = 0; i < 24; i++) {
            await stepPosition(seat.player, Object.keys(POSITION_CELLS[layout][seat.player])[0])
            await page.waitForTimeout(330)
            const now = await probe()
            if (Math.abs(now.x) >= 3.4) break
          }
          await page.waitForTimeout(60)
          await shot('bank', ON.play)
        }
        if (next < marks.length && s.s / length >= marks[next]) {
          next++
          if (only.has('play')) await pushShot(`play-${Math.round(marks[next - 1] * 100)}`, s.seats[(next - 1) % s.seats.length])
        }
      },
    })
    await drive((s) => s.state === 'results', { steer: false })
    await page.waitForTimeout(3200)
    // The page opens on its first option, the longest label, with the captain's tag beside it.
    if (first && only.has('results')) await shot('results-again', ON.results)
    const at = await probe()
    await stepPosition(at.menu.captain, at.menu.roles.next)
    await page.waitForTimeout(600)
    if (first && only.has('results')) await shot('results', ON.results)
  }

  await choose(`course${courseIndex}`, (s) => s.state === 'intro')
  await playCourse(courseIndex, true)
  if (only.has('summary')) {
    for (let index = courseIndex; ; ) {
      await choose('next', (s) => s.state === 'intro' || s.state === 'summary')
      if ((await probe()).state === 'summary') break
      index++
      await playCourse(index, false)
    }
    await page.waitForTimeout(1500)
    await shot('summary', ON.summary)
  }
  console.log('rendering scale at the end', (await probe()).scale)
} finally {
  writeFileSync(join(out, `${tag}-console.txt`), log.join('\n'))
  await browser.close()
  await served.close()
}
console.log(log.length ? `console: ${log.length} message(s), see ${tag}-console.txt` : 'console: clean')
