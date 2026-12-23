// The host-mode session and the screen-size passes: the runtime hosted the way a compatible app
// hosts it, and one fixture game per finding they can raise.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { playtest } from '../src/core/check.js'
import { devicePasses, keyboardSummary } from '../src/core/host-session.js'
import { playtestProject } from '../src/core/project-check.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { chrome } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

function fixture(js, { html = '<h1>Step to start</h1>', game } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-host-'))
  mkdirSync(join(dir, 'dist'))
  if (game) writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'host', title: 'Host', version: '0.1.0', entry: 'index.html', tags: ['arcade'], ...game }))
  writeFileSync(join(dir, game ? 'dist' : '.', 'index.html'), `<!doctype html>\n<html><head><meta charset="utf-8"><title>h</title></head><body>${html}<script src="main.js"></script></body></html>`)
  writeFileSync(join(dir, game ? 'dist' : '.', 'main.js'), js)
  return dir
}

// Runs only the host-mode passes on a bare folder, as if the keyboard session had advanced the game (or as `keyboard` says).
async function passes(dir, { pad, layoutId = 'full', keyboard = {} } = {}) {
  const served = await startGameServer({ source: folderSource(dir), manifest: () => Buffer.from('{}'), entry: 'index.html' })
  try {
    return await devicePasses(served, { pad, layoutIds: [layoutId], outDir: mkdtempSync(join(tmpdir(), 'mpstudio-host-out-')), keyboard: new Map([[layoutId, { advanced: true, ids: [], ...keyboard }]]) })
  } finally {
    await served.close()
  }
}

const codes = (r) => r.findings.map(f => f.code).sort()

test('playtest also runs the game hosted: config with the seats, clock replies, steps, pause and resume, and no new finding for a well-behaved game', { skip }, async () => {
  const dir = fixture(`let state = 'start', score = 0, pauses = 0, resumes = 0
MotionPad.on('down', (e) => { if (state === 'start') state = 'play'; else score += e.cell })
MotionPad.on('pause', () => { pauses++ })
MotionPad.on('resume', () => { resumes++ })
window.__probe = () => ({ state, score, pauses, resumes, source: MotionPad.source, players: MotionPad.players.length })
MotionPad.ready()`, { game: { pad: { layouts: ['cross2'], players: { min: 1, max: 2 } } } })
  const r = await playtestProject(dir, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-host-out-')) })
  assert.deepEqual(r.findings.map(f => f.code), [])
  const [host] = r.host
  assert.equal(host.layout, 'cross2')
  assert.deepEqual(host.seats, [0, 1])
  assert.ok(host.received.includes('{"t":"ready"}'), JSON.stringify(host.received))
  // The first burst at start and the one after resume, each five syncs.
  assert.ok(host.clockReplies >= 10, String(host.clockReplies))
  const last = host.probes.at(-1).value
  assert.equal(last.source, 'mat')
  assert.equal(last.players, 2)
  assert.equal(last.state, 'play')
  assert.ok(last.score > 0, JSON.stringify(last))
  assert.equal(last.pauses, 1)
  assert.equal(last.resumes, 1)
  assert.deepEqual(r.screens.map(s => `${s.width}x${s.height}`), ['915x412', '1024x768'])
})

test('a game that waits for a tap under a touch screen gets W_HOST_WAITS_FOR_TAP', { skip }, async () => {
  const r = await passes(fixture(`let started = navigator.maxTouchPoints === 0, state = 'start'
document.addEventListener('pointerdown', () => { started = true })
MotionPad.on('down', () => { if (started) state = 'play' })
window.__probe = () => ({ state })
MotionPad.ready()`))
  assert.deepEqual(codes(r), ['W_HOST_WAITS_FOR_TAP'])
  assert.match(r.findings[0].message, /pointerdown on document/)
})

test('a game that reads keys instead of steps gets W_HOST_NO_PROGRESS', { skip }, async () => {
  const r = await passes(fixture(`let keys = 0
addEventListener('keydown', () => { keys++ })
window.__probe = () => ({ keys })
MotionPad.ready()`))
  assert.deepEqual(codes(r), ['W_HOST_NO_PROGRESS'])
})

test('a game that calls ready() only with a keyboard gets one E_HOST_READY_TIMEOUT', { skip }, async () => {
  const r = await passes(fixture(`if (MotionPad.source === 'keyboard') MotionPad.ready()`))
  assert.deepEqual(codes(r), ['E_HOST_READY_TIMEOUT'])
})

test('a fixed-size canvas that ignores pause and throws on a 4:3 screen gets the pause, fit and screen-size warnings', { skip }, async () => {
  const r = await passes(fixture(`const g = document.querySelector('canvas').getContext('2d')
// A bar that moves with the clock, not with the frame count, so the picture changes at any frame rate.
const frame = () => { g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#fff'; g.fillRect(performance.now() / 2 % 1080, 0, 200, 720); requestAnimationFrame(frame) }
frame()
MotionPad.ready()
if (innerWidth / innerHeight < 1.5) throw new Error('screen too narrow for this layout')`, { html: '<canvas width="1280" height="720" style="display:block"></canvas>' }))
  assert.deepEqual(codes(r), ['W_HOST_PAUSE_IGNORED', 'W_VIEWPORT_ERROR', 'W_VIEWPORT_FIT', 'W_VIEWPORT_FIT'])
  assert.match(r.findings.find(f => f.code === 'W_VIEWPORT_ERROR').message, /^1024x768 .*screen too narrow/)
})

// A game with a pause flag, a clock and a menu captain in its probe, none of which is progress.
const NOISY = `let state = 'title', paused = false, focus = 0, captain = null
MotionPad.on('pause', () => { paused = true })
MotionPad.on('resume', () => { paused = false })
window.__probe = () => ({ state: paused ? 'paused' : state, paused, focus, captain, timeS: performance.now() / 1000, frame: { ms: performance.now() % 7 } })
MotionPad.on('down', (e) => { captain ??= e.player })
MotionPad.ready()
`
const standsStill = { keyboard: { advanced: false } }

test('a game only the centre tile starts gets W_HOST_CENTRE_ONLY, whatever else its probe reports', { skip }, async () => {
  for (const js of [
    "MotionPad.on('down', (e) => { if (e.cell === 5) state = 'play' })",
    "MotionPad.on('down', (e) => { if (e.cell === 5) state = 'play'; else focus = e.cell })", // the others move the menu, the centre confirms
  ]) {
    const r = await passes(fixture(NOISY + js))
    assert.deepEqual(codes(r), ['W_HOST_CENTRE_ONLY'], js)
    assert.match(r.findings[0].next, /ignore this/)
  }
})

test('a game no step changes gets one W_STEPS_CHANGE_NOTHING, with none of its probe text; no error comes of it', { skip }, async () => {
  const stuck = await passes(fixture(NOISY), standsStill)
  assert.deepEqual(codes(stuck), ['W_STEPS_CHANGE_NOTHING'])
  assert.equal(stuck.findings[0].severity, 'warning')
  assert.match(stuck.findings[0].next, /ignore this/)
  assert.doesNotMatch(stuck.findings[0].message, /title/)
  // Without a probe the picture is what there is to judge by.
  const mute = await passes(fixture('MotionPad.ready()'), standsStill)
  assert.deepEqual(codes(mute), ['W_STEPS_CHANGE_NOTHING'])
  assert.match(mute.findings[0].message, /picture/)
})

test('a game that starts by standing on two tiles for a while is not said to ignore steps, with a probe or without', { skip }, async () => {
  const pairs = { ...standsStill, layoutId: 'pairs4', pad: { layouts: ['pairs4'], players: { min: 1, max: 4 } } }
  const stand = `const feet = new Set()
let timer
MotionPad.on('down', (e) => { feet.add(e.cell); if (feet.size === 2) timer = setTimeout(start, 1500) })
MotionPad.on('up', (e) => { feet.delete(e.cell); clearTimeout(timer) })
`
  const told = await passes(fixture(`${NOISY}${stand}function start() { state = 'play' }`), pairs)
  assert.deepEqual(codes(told), [])
  assert.ok(told.notes.some(n => /held for 2 s/.test(n)), JSON.stringify(told.notes))
  assert.deepEqual(codes(await passes(fixture(`${stand}function start() { document.querySelector('h1').textContent = 'Go' }\nMotionPad.ready()`), pairs)), [])
})

test('a broken game is told so although standing on two tiles leaves it, or although it reports which tiles are stood on', { skip }, async () => {
  const pairs = { ...standsStill, layoutId: 'pairs4', pad: { layouts: ['pairs4'], players: { min: 1, max: 4 } } }
  const held = `const held = new Set()
let timer
MotionPad.on('down', (e) => { held.add(e.cell); if (held.size === 2) timer = setTimeout(leave, 1500) })
MotionPad.on('up', (e) => { held.delete(e.cell); clearTimeout(timer) })
`
  const leaves = await passes(fixture(`${NOISY}${held}function leave() { state = 'bye'; MotionPad.exit() }`), pairs)
  assert.deepEqual(codes(leaves), ['W_STEPS_CHANGE_NOTHING'])
  assert.match(leaves.findings[0].message, /two tiles held for 2 s only left the game/)
  assert.ok(!leaves.notes.some(n => /held for 2 s/.test(n)), JSON.stringify(leaves.notes))
  // Its loop, a slow one here, sees the feet a moment after they moved.
  const dir = fixture(`${NOISY}${held}function leave() {}
const told = window.__probe
let feet = []
setInterval(() => { feet = [...held] }, 120)
window.__probe = () => ({ ...told(), feet })`)
  const served = await startGameServer({ source: folderSource(dir), manifest: () => Buffer.from('{}'), entry: 'index.html' })
  try {
    const session = await playtest(served, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-host-out-')) })
    assert.equal(keyboardSummary(session).advanced, false, JSON.stringify(session.probes.at(-1)))
  } finally { await served.close() }
  const reports = await passes(dir, pairs)
  assert.deepEqual(codes(reports), ['W_STEPS_CHANGE_NOTHING'])
  assert.match(reports.findings[0].message, /nor did two tiles held for 2 s/)
})

test('a game that ignores steps is told so although it changes by itself after a long while', { skip }, async () => {
  const r = await passes(fixture(`${NOISY}setTimeout(() => { state = 'demo' }, 11000)`), standsStill)
  assert.deepEqual(codes(r), ['W_STEPS_CHANGE_NOTHING'])
  assert.match(r.findings[0].next, /long intro/)
})

test('games that do react are left alone: a score in one state, a flash without a probe, a menu that needs a second round, a state that moves by itself', { skip }, async () => {
  for (const [js, options] of [
    ["MotionPad.on('down', (e) => { focus += e.cell })", standsStill],
    // Three-cell seats: the first player's first step, the middle one, only claims the menu; the next time it confirms.
    ["let claimed = false; MotionPad.on('down', (e) => { if (e.player !== 0) return; if (claimed && e.key === 'mid') state = 'play'; claimed = true })", { ...standsStill, layoutId: 'trio', pad: { layouts: [{ id: 'trio', groups: [{ cells: { mid: 7, low: 8, top: 9 } }, { cells: { mid: 2, low: 3, top: 1 } }] }], players: { min: 1, max: 2 } } }],
    ["setInterval(() => { state = state === 'title' ? 'demo' : 'title' }, 100)", standsStill],
  ]) assert.deepEqual(codes(await passes(fixture(NOISY + js), options)), [], js)
  const flash = `const h = document.querySelector('h1')
MotionPad.on('down', () => { h.textContent = 'Step!' })
MotionPad.on('up', () => { h.textContent = 'Step to start' })
MotionPad.ready()`
  assert.deepEqual(codes(await passes(fixture(flash), standsStill)), [])
})

test('a picture the browser fails to take while a tile is down is not judged, and never fails the check', { skip }, async () => {
  const { chromium } = await import('playwright-core')
  const launch = chromium.launch
  let refused = 0
  // Chrome on Windows now and then cannot capture a page: here the second picture of the game, the one of the first step.
  chromium.launch = async (...args) => {
    const browser = await launch.apply(chromium, args)
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...options) => {
      const context = await newContext(...options)
      context.on('page', (page) => {
        const screenshot = page.screenshot.bind(page)
        let taken = 0
        page.screenshot = (o) => {
          if (++taken !== 2 || refused) return screenshot(o)
          refused++
          return Promise.reject(new Error('Unable to capture screenshot'))
        }
      })
      return context
    }
    return browser
  }
  try {
    const r = await passes(fixture('MotionPad.ready()'), standsStill)
    assert.equal(refused, 1)
    assert.deepEqual(r.findings.map(f => f.message), [])
  } finally {
    chromium.launch = launch
  }
})

test('a page that draws nothing gets W_PAGE_BLANK alone; with an error only the error is reported', { skip }, async () => {
  const blank = await passes(fixture('MotionPad.ready()', { html: '' }), standsStill)
  assert.deepEqual(codes(blank), ['W_PAGE_BLANK'])
  assert.match(blank.findings[0].next, /ignore this/)
  const broken = await passes(fixture("MotionPad.ready(); throw new Error('no scene')", { html: '' }), standsStill)
  assert.deepEqual(codes(broken), ['E_UNCAUGHT'])
})

test('an odd but valid game passes: everyone shares the mat, holds the lit stones and stands still', { skip }, async () => {
  const cells = [1, 2, 3, 4, 6, 7, 8, 9]
  const pad = { layouts: [{ id: 'together', groups: cells.map(cell => ({ cells: { stone: cell } })) }], players: { min: 1, max: 8 } }
  const dir = fixture(`const LINES = [[4, 6], [2, 8]], held = new Set()
let line = 0, still = 0, last = performance.now()
MotionPad.on('down', (e) => { held.add(e.cell); still = 0 })
MotionPad.on('up', (e) => { held.delete(e.cell); still = 0 })
const g = document.querySelector('canvas').getContext('2d')
const frame = (now) => {
  still = LINES[line].every(c => held.has(c)) ? still + now - last : 0
  last = now
  if (still > 3000 && line < LINES.length - 1) { line++; still = 0 }
  g.fillStyle = '#2f5a5c'
  g.fillRect(0, 0, 1280, 720)
  g.fillStyle = '#c9d6c4'
  for (const c of LINES[line]) g.fillRect(((c - 1) % 3) * 400 + 100, Math.floor((c - 1) / 3) * 220 + 40, 280, 140)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.__probe = () => ({ line, held: [...held], still: Math.round(still / 100) / 10 })
MotionPad.ready()`, { html: '<style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas width="1280" height="720"></canvas>', game: { pad } })
  const r = await playtestProject(dir, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-host-out-')) })
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.findings.map(f => f.code), ['W_STEPS_CHANGE_NOTHING'], 'one line of advice, which says when to ignore it')
})
