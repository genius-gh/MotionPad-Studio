// Plays the built game in headless Chrome through the same server and runtime `mpstudio check`
// uses, with the keyboard standing in for the mat, and saves screenshots. Every screen is reached
// by real key presses; the pilot reads window.__probe() (the game has no debug hook).
//
// Usage: node tools/shots.mjs <out-dir> [--level easy|normal|hard] [--players 1|2] [--policy dodge|idle]
//          [--size 1920x1080] [--fps] [--pointer] [--host] [--seats 1|1,0|0,1] [--p2step] [--lang <tag>] [--relang <tag>]
//   --policy dodge   a pilot that steps off cracking slabs after a human reaction time (default)
//   --policy idle    nobody moves, so slabs break under the characters and hearts are lost
//   --fps            also print frame times for 8 s of play (software rendering, indicative only)
//   --host           start the page the way the player app does: hosted, so the seats are final (no join by stepping)
//   --seats <list>   with --host: the groups of cross2 the lobby seated, in player order: 1 is one person on the second cross, 1,0 two people who checked in on the second cross first (default 0 or 0,1)
//   --p2step         with one player, also step a second-player cell on the select, in play and on the results
//   --pointer        pick the difficulty by clicking its card, and leave the results by clicking "change difficulty"
//   --lang <tag>     the browser's language (BCP 47, for example ja or zh-Hans); with --host also the host's MotionPad.language
//   --relang <tag>   with --host: after the title shot the host changes its language to this one (a languagechange), and the title is shot again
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
const players = flag('seats', '') ? flag('seats', '').split(',').length : Number(flag('players', 1))
const level = ['easy', 'normal', 'hard'].indexOf(flag('level', 'normal'))
const policy = flag('policy', 'dodge')
const [width, height] = flag('size', '1920x1080').split('x').map(Number)
const host = argv.includes('--host')
const p2step = argv.includes('--p2step')
const seats = host && flag('seats', '') ? flag('seats', '').split(',').map(Number) : Array.from({ length: players }, (_, i) => i)
const lang = flag('lang', '')
const relang = host ? flag('relang', '') : ''
const tag = `${['easy', 'normal', 'hard'][level]}-p${players}-${policy}${host ? '-host' : ''}${host && flag('seats', '') ? `-seats${seats.join('')}` : ''}${lang ? `-${lang}` : ''}`
mkdirSync(out, { recursive: true })

// cross2 keys per player (the cells of the 3x3 mat). Order: front, back, left, right.
const KEYS = [['KeyQ', 'KeyC', 'KeyZ', 'KeyE'], ['KeyW', 'KeyX', 'KeyA', 'KeyD']]
// The cells of the group player i stands on; the other group is the empty seat, where a second
// player who joins by stepping (--p2step) stands.
const P = (i) => KEYS[i < seats.length ? seats[i] : 1 - seats[0]]
const EMPTY = KEYS[1 - seats[0]]
const FRONT = 0, BACK = 1, LEFT = 2, RIGHT = 3
const DELTA = [[0, -1], [0, 1], [-1, 0], [1, 0]]
const config = await readProjectConfig(ROOT)
const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
const executable = process.env.MPSTUDIO_BROWSER
const browser = await chromium.launch({ ...(executable ? { executablePath: executable } : { channel: 'chrome' }), headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const log = []
try {
  const page = await browser.newPage({ viewport: { width, height }, ...(lang ? { locale: lang } : {}) })
  // The runtime treats the page as hosted when the app's message channel exists.
  if (host) {
    // The lobby's seats reach the runtime ahead of the game: the page's own boot script cannot overwrite them.
    await page.addInitScript(([taken, language]) => {
      window.__mpHost = { postMessage() {} }
      const cross2 = { id: 'cross2', groups: [{ cells: { front: 1, left: 7, right: 3, back: 9 } }, { cells: { front: 2, left: 4, right: 6, back: 8 } }] }
      const boot = { layout: cross2, seats: taken, ...(language ? { language } : {}) }
      Object.defineProperty(window, '__mpBoot', { get: () => boot, set() {}, configurable: true })
    }, [seats, lang])
  }
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(`${m.type()}: ${m.text()}`) })
  page.on('pageerror', e => log.push(`pageerror: ${e.message}`))
  await page.goto(`${served.url}?layout=cross2&players=${players}`)
  const probe = () => page.evaluate(() => window.__probe())
  const shot = async (name) => { await page.screenshot({ path: join(out, `${tag}-${name}.png`) }); console.log('shot', name) }
  // Hosted, the runtime ignores the keyboard and takes cell edges from the host: send them the way the app does.
  const CELL = { KeyQ: 1, KeyW: 2, KeyE: 3, KeyA: 4, KeyD: 6, KeyZ: 7, KeyX: 8, KeyC: 9 }
  const edge = (kind, code) => page.evaluate(([k, c]) => window.__mpDeliver(JSON.stringify({ t: 'edge', kind: k, cell: c, strength: k === 'down' ? 1 : 0, hostTimeUs: Math.round(performance.now() * 1000) })), [kind, CELL[code]])
  const down = (code) => (host ? edge('down', code) : page.keyboard.down(code))
  const up = (code) => (host ? edge('up', code) : page.keyboard.up(code))
  const tap = async (code, ms = 90) => {
    await down(code)
    setTimeout(() => up(code).catch(() => {}), ms)
  }
  const parse = (st) => ({
    n: st.size,
    danger: new Set(st.danger ? st.danger.split(';') : []),
    pos: st.pos ? st.pos.split(';').map(s => { const [xy, mode] = s.split(':'); const [x, y] = xy.split(',').map(Number); return { x, y, mode: Number(mode) } }) : [],
  })
  // Human-speed dodger: a player on a cracking slab starts to move after 0.45 s and steps at most every 0.35 s.
  const noticed = [0, 0]
  const lastStep = [0, 0]
  const pilot = async (st) => {
    if (policy !== 'dodge' || st.state !== 'play') return
    const { n, danger, pos } = parse(st)
    const now = Date.now()
    for (let seat = 0; seat < pos.length; seat++) {
      const p = pos[seat]
      if (!danger.has(`${p.x},${p.y}`)) {
        noticed[seat] = 0
        // Wander now and then so the player stays awake and meets the gems.
        if (now - lastStep[seat] > 2500 && p.mode === 0) {
          lastStep[seat] = now
          const open = [0, 1, 2, 3].filter(d => { const x = p.x + DELTA[d][0], y = p.y + DELTA[d][1]; return x >= 0 && y >= 0 && x < n && y < n && !danger.has(`${x},${y}`) })
          if (open.length) await tap(P(seat)[open[Math.floor(Math.random() * open.length)]])
        }
        continue
      }
      if (!noticed[seat]) noticed[seat] = now
      if (now - noticed[seat] < 450 || now - lastStep[seat] < 350) continue
      const options = [0, 1, 2, 3].filter(d => {
        const x = p.x + DELTA[d][0], y = p.y + DELTA[d][1]
        return x >= 0 && y >= 0 && x < n && y < n && !danger.has(`${x},${y}`)
      })
      if (!options.length) continue
      lastStep[seat] = now
      await tap(P(seat)[options[Math.floor(Math.random() * options.length)]])
    }
  }
  const drive = async (until, { maxMs = 200000, every = 40, onTick } = {}) => {
    const end = Date.now() + maxMs
    for (;;) {
      const st = await probe()
      if (onTick) await onTick(st)
      if (until(st)) return st
      if (Date.now() > end) throw new Error(`timed out waiting (state ${st.state})`)
      await pilot(st)
      await page.waitForTimeout(every)
    }
  }
  await page.waitForFunction(() => window.__probe && window.__probe().state === 'title', null, { timeout: 90000 })
  await page.waitForTimeout(2200)
  await shot('title')
  if (relang) {
    await page.evaluate((language) => window.__mpDeliver(JSON.stringify({ t: 'language', language })), relang)
    await page.waitForTimeout(1200)
    await shot(`title-relang-${relang}`)
  }
  await tap(P(0)[FRONT])
  await drive(s => s.state === 'select')
  await page.waitForTimeout(900)
  await shot('select-default')
  const lead = await probe()
  console.log(`select: captain ${lead.captain}, crown ${lead.marker}`)
  if (players === 1 && p2step) {
    await tap(EMPTY[LEFT])
    await page.waitForTimeout(130)
    await shot('select-p2step')
    await page.waitForTimeout(600)
    const after = await probe()
    console.log(`p2 cell step on the select: players ${after.players}, state ${after.state}, captain ${after.captain}`)
  }
  if (players === 2) {
    // The second player's step only waves: the choice does not move and the game does not start.
    const before = await probe()
    await tap(P(1)[LEFT])
    await page.waitForTimeout(130)
    await shot('select-wave')
    await page.waitForTimeout(600)
    const after = await probe()
    console.log(`non-captain step: level ${before.level} -> ${after.level}, state ${after.state}`)
  }
  for (let guard = 0; guard < 4; guard++) {
    const st = await probe()
    if (st.level === level) break
    await tap(P(0)[st.level < level ? RIGHT : LEFT])
    await page.waitForTimeout(450)
  }
  await page.waitForTimeout(500)
  await shot('select')
  if (argv.includes('--pointer')) await page.mouse.click(960 + (level - 1) * 430, 510)
  else await tap(P(0)[FRONT])
  await drive(s => s.state === 'countdown')
  await page.waitForTimeout(1300)
  await shot('countdown')
  await drive(s => s.state === 'play')
  await page.waitForTimeout(1500)
  await shot('play-start')
  if (players === 1 && p2step) {
    await tap(EMPTY[RIGHT])
    await page.waitForTimeout(130)
    await shot('play-p2step')
    console.log(`p2 cell step in play: players ${(await probe()).players}, positions ${(await probe()).pos}`)
  }
  if (argv.includes('--fps')) {
    await page.evaluate(() => { window.__dt = []; let last = performance.now(); const f = (t) => { window.__dt.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
    await drive(() => false, { maxMs: 8000 }).catch(() => {})
    const dt = await page.evaluate(() => window.__dt.slice(5).sort((a, b) => a - b))
    const pct = (q) => dt[Math.min(dt.length - 1, Math.floor(dt.length * q))].toFixed(1)
    console.log(`frame ms over ${dt.length} frames: median ${pct(0.5)} p95 ${pct(0.95)} max ${pct(1)}`)
  }
  // Moments worth a picture: a warning in progress, a slab breaking, a burn, a mid-round board.
  const got = { warn: false, brk: false, burn: false, mid: false }
  let prevDanger = 0
  let prevLives = -1
  await drive(s => s.state === 'results', { every: 25, onTick: async (s) => {
    if (s.state !== 'play') return
    const nd = s.danger ? s.danger.split(';').length : 0
    if (!got.warn && nd >= 3) { got.warn = true; await shot('warning') }
    else if (!got.brk && got.warn && nd < prevDanger) { got.brk = true; await shot('break') }
    if (prevLives >= 0 && s.lives < prevLives && !got.burn) { got.burn = true; await shot('burn') }
    if (!got.mid && s.left <= (level === 0 ? 30 : level === 1 ? 36 : 44) && nd >= 2) { got.mid = true; await shot('mid-round') }
    prevDanger = nd
    prevLives = s.lives
  } })
  await page.waitForTimeout(2600)
  await shot('results')
  if (players === 1 && p2step) {
    await tap(EMPTY[FRONT])
    await page.waitForTimeout(130)
    await shot('results-p2step')
    console.log(`p2 cell step on the results: players ${(await probe()).players}, state ${(await probe()).state}`)
  }
  if (players === 2) {
    await tap(P(1)[FRONT])
    await page.waitForTimeout(130)
    await shot('results-wave')
    await page.waitForTimeout(500)
    console.log(`non-captain step on the results: state ${(await probe()).state}`)
  }
  await tap(P(0)[RIGHT])
  await page.waitForTimeout(500)
  await shot('results-change')
  if (argv.includes('--pointer')) {
    await page.mouse.click(960, 825)
  } else {
    await down(P(0)[BACK])
    await page.waitForTimeout(1000)
    await shot('results-hold')
    await up(P(0)[BACK])
  }
  await page.waitForTimeout(600)
  console.log(`after leaving the results by ${argv.includes('--pointer') ? 'a click' : 'a short hold of back'}: state ${(await probe()).state}`)
  console.log('moments', JSON.stringify(got))
} finally {
  writeFileSync(join(out, `${tag}-console.txt`), log.join('\n'))
  await browser.close()
  await served.close()
}
console.log(log.length ? `console: ${log.length} message(s), see ${tag}-console.txt` : 'console: clean')
