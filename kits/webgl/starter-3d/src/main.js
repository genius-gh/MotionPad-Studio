// Wiring: window.MotionPad in, rules and scene in the middle, a fixed-timestep loop that stops
// while the host has the game paused. The runtime is injected before this script runs: never ship
// a copy of it. `check` needs MotionPad.ready() once the first screen is drawn and window.__probe.
import * as game from '../game.json'
import { createMenu, followHostCaptain, pickLang, presetSeats, seatGroups } from './menu.js'
import { createMenuView } from './menu-ui.js'
import { createRules } from './rules.js'
import { createStage } from './scene.js'
import { createSound } from './sound.js'

const MP = window.MotionPad
const STEP_MS = 1000 / 60
const MAX_FRAME_MS = 250

const canvas = document.getElementById('stage')
const stage = createStage(canvas)
const rules = createRules({ seed: 1 })
const sound = createSound()

// Title and results are menus: the captain (the one the app names, else the first player to step)
// runs them with their feet, anyone can also touch an option. Play is not a menu: every player's
// steps count there.
const ROUNDS_MS = { normal: 30000, short: 15000 }
const PAGES = {
  title: { options: ['normal', 'short'], title: document.title, subtitle: 'Step to pick a round', labels: { normal: 'Normal round, 30 s', short: 'Short round, 15 s' } },
  results: { options: ['again', 'title'], title: 'Round over', subtitle: '', labels: { again: 'Play again', title: 'Back to the title' } },
}
let page = 'title'
let lastRoundMs = ROUNDS_MS.normal
// The game shows itself with nobody on the mat (`"attract"` in game.json): no menus, one short round
// after another. An older app has no such member, so it is compared with true.
const attract = MP.attract === true
// The hint bar speaks a language game.json declares, so it never differs from the text above it: the
// one the host asks for (MotionPad.language, null when it sends none; else the browser's) when it is
// declared, otherwise the first declared. Write PAGES in a language before you declare it.
const declared = (game.languages ?? ['en']).map((tag) => pickLang(tag))
const asked = pickLang(MP.language ?? navigator.language)
const lang = declared.includes(asked) ? asked : declared[0]
const menu = createMenu({ seats: presetSeats(MP.layout, MP.players), groups: seatGroups(MP.players), options: PAGES.title.options, lang })
const view = createMenuView(document.getElementById('menu'), {
  onPick: (id) => act(menu.pointer(id)),
  onCaptain: (player) => act(menu.setCaptain(player)),
})
// Not tied to a page or to the frame loop: the app changes the captain while the game is paused.
followHostCaptain(MP, (player) => act(menu.hostCaptain(player)))

function show(next) {
  page = next
  if (next === 'play') { MP.setRoute('game'); return }
  MP.setRoute('menu')
  menu.setPage({ options: PAGES[next].options })
}

function startRound(ms) {
  lastRoundMs = ms
  rules.start(ms)
  show('play')
}

function choose(id) {
  if (page === 'title') startRound(ROUNDS_MS[id])
  else if (id === 'again') startRound(lastRoundMs)
  else { rules.reset(); show('title') }
}

function act(events) {
  for (const event of events) {
    if (event.type === 'wave') view.wave(event.player)
    else if (event.type === 'confirm') choose(event.id)
    else if (event.type === 'back' && page === 'results') { rules.reset(); show('title') }
    else if (event.type === 'leave') MP.exit()
  }
}
if (attract) startRound(ROUNDS_MS.short)
else MP.setRoute('menu')

let paused = false
let clock = 0
let accumulated = 0
let last = null

function onResize() {
  stage.resize(window.innerWidth, window.innerHeight)
}
window.addEventListener('resize', onResize)
onResize()

// React first (flash, sound), judge after: the player sees and hears the step at once.
MP.on('down', (e) => {
  if (e.cell === 5) return
  sound.unlock()
  if (page !== 'play') { stage.pulse(e.cell, true); act(menu.feed(e)); return }
  const outcome = rules.feed(e)
  if (outcome === 'hit') { stage.pulse(e.cell, true); sound.play('hit') }
  else if (outcome === 'miss') { stage.pulse(e.cell, false); sound.play('miss') }
})
MP.on('up', (e) => { if (page !== 'play') act(menu.feed(e)) })

// While paused no events arrive; on resume the frame clock restarts so no time is counted twice.
MP.on('pause', () => { paused = true })
MP.on('resume', () => { paused = false; last = null })

function frame(now) {
  if (last !== null && !paused) {
    accumulated += Math.min(now - last, MAX_FRAME_MS)
    while (accumulated >= STEP_MS) {
      clock += STEP_MS
      rules.tick(clock)
      if (page !== 'play') act(menu.tick(STEP_MS))
      if (page === 'play' && rules.state().mode === 'over') { if (attract) startRound(lastRoundMs); else show('results') }
      stage.step(STEP_MS)
      accumulated -= STEP_MS
    }
  }
  last = now
  stage.render(rules.state(), (cell) => MP.isHeld(cell))
  const shown = page === 'play' ? null : PAGES[page]
  view.update(menu, { ...(shown ?? PAGES.title), show: shown !== null, subtitle: page === 'results' ? `Score ${rules.state().score}` : shown?.subtitle })
  requestAnimationFrame(frame)
}

// The steps that would help now, for who plays by them: the simulated players of `playtest --play`,
// and the one on the mat while the game shows itself. None before the first screen: from the first
// list on, 8 seconds without a change say that the game has stopped.
let ready = false
function nextSteps() {
  if (!ready) return undefined
  if (paused || page === 'results') return []
  if (page === 'play') return [{ cell: rules.state().target }]
  if (menu.captain === null) return MP.players.map(({ player }) => ({ player }))
  const { confirm, prev, next } = menu.roles
  return (confirm ? [confirm] : [prev, next]).map((key) => ({ player: menu.captain, key }))
}

window.__probe = () => {
  const s = rules.state()
  return { state: page, round: s.mode, score: s.score, captain: menu.captain, next: nextSteps() }
}

async function start() {
  await MP.assets.load('boot')
  await sound.load(['hit', 'miss']).catch((error) => console.warn(`sound: ${error.message}`))
  stage.warm()
  requestAnimationFrame((now) => {
    frame(now)
    MP.ready()
    ready = true
  })
}
start()
