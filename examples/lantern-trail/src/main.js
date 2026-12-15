// Wires the rules to window.MotionPad, the renderer and the sound. The rules advance in fixed
// steps of 1/60 s from a clock this file owns; drawing runs every animation frame and interpolates.
import { createGame } from './core/game.js'
import { H, TICK_MS, W } from './core/params.js'
import { MENU_TEXT, STRINGS, pickLanguage } from './strings.js'
import { presetSeats, seatGroups } from './core/menu.js'
import { createMenuView } from './menu-ui.js'
import { SEAT_KEYS } from './core/game.js'
import { createGL } from './render/gl.js'
import { loadVisuals } from './render/assets.js'
import { createFx } from './render/fx.js'
import { createScene } from './render/scene.js'
import { createAudio } from './audio.js'

const MP = window.MotionPad
const canvas = document.getElementById('stage')
const query = new URLSearchParams(location.search)
const lang = pickLanguage(navigator.language)
const S = STRINGS[lang]
document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en'

const seats = presetSeats(MP.layout, MP.players).filter((names) => names.length)
const groupOf = seatGroups(MP.players)
const count = Math.min(2, Math.max(1, seats.length))
const T = MENU_TEXT[lang]
// ?stage=N starts at stage N (0 to 2): a development hook for screenshots and playtests.
const startStage = Math.max(0, Math.min(2, Number(query.get('stage')) || 0))
const game = createGame({ players: count, seed: Number(query.get('seed')) || 20261210, startStage, lang: T.menuLang, groups: groupOf.slice(0, count) })

const gl = createGL(canvas, W, H)
// held[seat][position name]: what the plus-shaped picture lights.
const held = [{}, {}]
let visuals = null
let scene = null
let paused = false
let acc = 0
let last = null
let route = null
let renderScale = 1
let slow = 0
const fx = createFx()
const audio = createAudio((p) => MP.assets.url(p))
let frameMs = 0
let worstMs = 0

if (!gl) {
  document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:0;margin:0;display:grid;place-items:center;color:#fff;font:32px sans-serif">WebGL 2 is not available on this device.</p>')
  MP.ready()
} else {
  start().catch((e) => { throw e })
}

async function start() {
  const bar = (u) => { gl.clear(0.05, 0.04, 0.1); gl.rect(W / 2 - 300, H / 2 - 10, 600, 20, 0.2, 0.16, 0.3); gl.rect(W / 2 - 300, H / 2 - 10, 600 * u, 20, 1, 0.83, 0.3); gl.flush() }
  bar(0)
  visuals = await loadVisuals(gl, (p) => MP.assets.url(p), bar)
  scene = createScene({ gl, vis: visuals, fx, S, game })
  await document.fonts.ready
  frame(performance.now())
  MP.ready()
  requestAnimationFrame(frame)
}

const view = createMenuView(document.getElementById('menu'), {
  onPick: (id) => { audio.unlock(); game.pointer(id) },
  onCaptain: (player) => game.setCaptain(player),
  captainNow: T.captainNow,
})

MP.on('down', (e) => {
  if (e.player === null || e.player >= count) return
  if (SEAT_KEYS.includes(e.key)) held[e.player][e.key] = true
  audio.unlock()
  game.feed(e)
})
MP.on('up', (e) => {
  if (e.player === null || e.player >= count) return
  if (SEAT_KEYS.includes(e.key)) held[e.player][e.key] = false
  game.feed(e)
})
MP.on('pause', () => { paused = true; game.releaseAll(); for (const h of held) for (const k in h) h[k] = false; audio.suspend() })
MP.on('resume', () => { paused = false; last = null; acc = 0; audio.resume() })

function trackFor(s) {
  if (s.mode !== 'stage') return 'home'
  if (s.boss) return 'boss'
  return ['wood', 'cave', 'ridge'][s.stageIndex]
}

function frame(now) {
  if (!scene) return
  if (last !== null && !paused) {
    const dt = Math.min(100, now - last)
    frameMs = frameMs * 0.95 + dt * 0.05
    worstMs = Math.max(worstMs * 0.99, dt)
    acc += dt
    let steps = 0
    while (acc >= TICK_MS && steps < 5) {
      game.tick()
      acc -= TICK_MS
      steps++
    }
    if (steps === 5) acc = 0
    const events = game.drain()
    if (events.length) {
      for (const e of events) { fx.onEvent(e, S, lang); if (e.type === 'wave') view.wave(e.player) }
      audio.consume(events, { cam: game.s.cam.x })
    }
    fx.update(steps)
    adaptScale(dt)
  }
  last = now
  const s = game.s
  const wantRoute = s.mode === 'stage' ? 'game' : 'menu'
  if (wantRoute !== route) { route = wantRoute; MP.setRoute(route) }
  audio.music(trackFor(s))
  if (s.exitRequested) { s.exitRequested = false; MP.exit() }
  scene.draw(s, Math.min(1, acc / TICK_MS), now, held)
  view.update(game.menu, { show: s.mode !== 'stage', title: '', subtitle: '', labels: T.labels })
  document.getElementById('menu').dataset.page = s.mode
  requestAnimationFrame(frame)
}

// A device that cannot keep 60 frames drops to a smaller backing store; the picture is scaled by CSS.
function adaptScale(dt) {
  if (renderScale < 1) return
  slow = dt > 24 ? slow + 1 : Math.max(0, slow - 1)
  if (slow > 90) { renderScale = 2 / 3; gl.resize(Math.round(W * renderScale), Math.round(H * renderScale)) }
}

window.__probe = () => {
  const s = game.snapshot()
  return { state: `${s.mode}/${s.stage}/${s.phase}`, score: s.score, hp: s.players.map((p) => p.hp), frameMs: Math.round(frameMs * 10) / 10 }
}
window.__game = game
