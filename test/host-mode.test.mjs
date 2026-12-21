// The host-mode session and the screen-size passes: the runtime hosted the way a compatible app
// hosts it, and one fixture game per finding they can raise.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { devicePasses } from '../src/core/host-session.js'
import { playtestProject } from '../src/core/project-check.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { chrome } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

function fixture(js, { html = '', game } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-host-'))
  mkdirSync(join(dir, 'dist'))
  if (game) writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'host', title: 'Host', version: '0.1.0', entry: 'index.html', tags: ['arcade'], ...game }))
  writeFileSync(join(dir, game ? 'dist' : '.', 'index.html'), `<!doctype html>\n<html><head><meta charset="utf-8"><title>h</title></head><body>${html}<script src="main.js"></script></body></html>`)
  writeFileSync(join(dir, game ? 'dist' : '.', 'main.js'), js)
  return dir
}

// Runs only the host-mode passes on a bare folder, as if the keyboard session had advanced the game.
async function passes(dir) {
  const served = await startGameServer({ source: folderSource(dir), manifest: () => Buffer.from('{}'), entry: 'index.html' })
  try {
    return await devicePasses(served, { pad: undefined, layoutIds: ['full'], outDir: mkdtempSync(join(tmpdir(), 'mpstudio-host-out-')), keyboard: new Map([['full', { advanced: true, ids: [] }]]) })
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
