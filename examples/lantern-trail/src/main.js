// Wires the rules to window.MotionPad, the renderer and the sound. The rules advance in fixed
// steps of 1/60 s from a clock this file owns; drawing runs every animation frame and interpolates.
import { createGame, followHostCaptain } from './core/game.js'
import { H, TICK_MS, W } from './core/params.js'
import { LANGS, MENU_TEXT, STRINGS, pickLanguage } from './strings.js'
import { presetSeats, seatGroups } from './core/menu.js'
import { createMenuView } from './menu-ui.js'
import { SEAT_KEYS } from './core/game.js'
import { createGL } from './render/gl.js'
import { loadVisuals } from './render/assets.js'
import { createFx } from './render/fx.js'
import { createScene } from './render/scene.js'
import { createAudio } from './audio.js'
import { nextSteps, shownSteps } from './steps.js'

const MP = window.MotionPad
const canvas = document.getElementById('stage')
const query = new URLSearchParams(location.search)
// The app's display language comes with its first message, after the page has started, so
// MotionPad.language may still be null here. An app older than runtime 1.2.0 has neither the
// field nor the languagechange event, and MotionPad.on throws for an event it does not know.
const hostLanguage = 'language' in MP
let lang = pickLanguage(hostLanguage ? MP.language : null, navigator.languages ?? [navigator.language])
let wanted = lang
let S = STRINGS[lang]
let T = MENU_TEXT[lang]
document.documentElement.lang = lang

const seats = presetSeats(MP.layout, MP.players).filter((names) => names.length)
const groupOf = seatGroups(MP.players)
const count = Math.min(2, Math.max(1, seats.length))
// The game shows itself with nobody on the mat (a web site's demonstration, the preview video): the
// last stage, the one with every foe and the boss, over and over.
const attract = MP.attract === true
// ?stage=N starts at stage N (0 to 2): a development hook for screenshots and playtests.
const startStage = attract ? 2 : Math.max(0, Math.min(2, Number(query.get('stage')) || 0))
const game = createGame({ attract, players: count, seed: Number(query.get('seed')) || 20261210, startStage, lang: T.menuLang, groups: groupOf.slice(0, count) })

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
// The WebGL context: how often it was lost, and the promise of its return.
let losses = 0
let back = Promise.resolve()
let isBack = null

if (!gl) {
  const note = document.createElement('p')
  note.className = 'no-webgl'
  note.textContent = T.noWebgl
  document.body.append(note)
  MP.ready()
} else {
  start().catch((e) => { throw e })
}

function showLanguage(next) {
  visuals.use(next)
  lang = next
  S = STRINGS[next]
  T = MENU_TEXT[next]
  game.setLang(T.menuLang)
  document.documentElement.lang = next
  scene?.setStrings(S)
  fx.clearText()
}

// A change while the pictures load is picked up by start(); after that the new glyph page is
// loaded first, and the text switches only if no later change came in meanwhile.
function switchLanguage(next) {
  wanted = next
  if (!scene) return
  visuals.prepare(next).then((ready) => { if (ready === wanted) showLanguage(ready) }, () => {})
}

// A phone can take the picture away (little memory, a long stay in the background) and give it back
// empty. Until everything is loaded again there is no scene, and without one the run waits.
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault() // or it never comes back
  losses++
  if (!isBack) back = new Promise((resolve) => { isBack = resolve })
  if (scene) { scene = null; pictures() }
})
canvas.addEventListener('webglcontextrestored', () => {
  try { gl.restore() } catch (error) {
    // Lost again on its way back: `lost` and `restored` come once more, and the same wait goes on.
    if (gl.gl.isContextLost()) return
    throw error
  }
  isBack()
  isBack = null
})

/** Loads all pictures and makes the scene; from the start again when the context is lost on the way. */
async function pictures() {
  const bar = (u) => { gl.clear(0.05, 0.04, 0.1); gl.rect(W / 2 - 300, H / 2 - 10, 600, 20, 0.2, 0.16, 0.3); gl.rect(W / 2 - 300, H / 2 - 10, 600 * u, 20, 1, 0.83, 0.3); gl.flush() }
  let seen
  do {
    await back
    seen = losses
    bar(0)
    visuals = await loadVisuals(gl, (p) => MP.assets.url(p), bar)
    showLanguage(await firstPage())
  } while (seen !== losses)
  scene = createScene({ gl, vis: visuals, fx, S, game })
  // The wanted language differs from the shown one when its page failed or when it came in while
  // another page loaded: it is tried once more now that a switch can take it.
  if (wanted !== lang) switchLanguage(wanted)
}

async function start() {
  await pictures()
  await document.fonts.ready
  // On a phone the audio context may start suspended and nobody touches the screen on a mat:
  // asking for it now lets the title music play before the first step.
  audio.unlock()
  if (attract) {
    await audio.ready()
    game.startRun()
  }
  frame(performance.now())
  MP.ready()
}

// The language to start in: the wanted one, following changes that come in while its glyph page
// loads. If that page fails, the one already loaded, else the first other page that loads; only
// when no page loads does start() fail, as it does for any other picture.
async function firstPage() {
  let loaded = null
  let next
  do {
    next = wanted
    loaded = await visuals.prepare(next).catch(() => loaded)
  } while (next !== wanted)
  if (loaded) return loaded
  for (const other of ['en', ...LANGS.filter((l) => l !== 'en')]) {
    if (other !== next && (await visuals.prepare(other).then(() => true, () => false))) return other
  }
  throw new Error('no glyph page loads')
}

const view = createMenuView(document.getElementById('menu'), {
  onPick: (id) => { audio.unlock(); game.pointer(id) },
  onCaptain: (player) => game.setCaptain(player),
})

followHostCaptain(MP, game)
if (hostLanguage) MP.on('languagechange', (e) => switchLanguage(pickLanguage(e.language)))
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
  if (!scene) { last = null; requestAnimationFrame(frame); return }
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
  view.update(game.menu, { show: s.mode !== 'stage', title: '', subtitle: '', labels: T.labels, captainNow: T.captainNow })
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
  // Until the first picture there is nothing to read and nothing to step for.
  const quiet = paused || !scene
  // Before its run begins a demonstration names no steps at all, or the time would count against it.
  const next = attract && s.mode !== 'stage' ? undefined : nextSteps(game, quiet)
  return { state: `${s.mode}/${s.stage}/${s.phase}`, score: s.score, hp: s.players.map((p) => p.hp), frameMs: Math.round(frameMs * 10) / 10, lang, next, shown: shownSteps(game, quiet) }
}
window.__game = game
