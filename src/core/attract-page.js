// The player of a demonstration (attract.js), in the page: it reads window.__probe().next, steps as
// the simulated player `sharp` would (players.js) with the keys of the runtime's keyboard mode, and
// tells the page around the frame how it goes. tools/make-attract.mjs makes the one file from it that
// a host puts after the runtime and before the game; in every other page that file does nothing.
import { createJudge, standingOf } from './attract.js'
import { LIST_CHARS, readSteps } from './play-steps.js'
import { createReader } from './players.js'

// How often the game is read, as `playtest --play` does it.
const EVERY_MS = 40
// Always the same, so that a demonstration steps the same way every time.
const SEED = 1
// The keys that stand for cells 1 to 9.
const KEYS = 'qweasdzxc'
const WHOLE_MAT = { 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, 7: 7, 8: 8, 9: 9 }

/** The origin that may hear how it goes, or null: a missing or odd value is told to nobody, never to everybody. */
function originOf(value) {
  try {
    const { origin } = new URL(value)
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

/** Each player's tiles by name. The runtime tells the cells only; for a layout it did not take it plays on the whole mat. */
function seatsOf({ layout, players }, boot) {
  const groups = boot.layout?.id === layout ? boot.layout.groups : null
  return players.map(({ group }) => groups?.[group]?.cells ?? WHOLE_MAT)
}

/** The list as `playtest --play` carries it out of a page: what it could not carry holds no step. Null when the game reports none. */
function listOf(list, seats) {
  if (list === undefined || list === null) return null
  // Its text would be longer still, and need not be made to know that.
  if (list.length > LIST_CHARS) return { steps: [] }
  const text = JSON.stringify(list) ?? 'null'
  return text.length > LIST_CHARS ? { steps: [] } : readSteps(JSON.parse(text), seats)
}

function play(MotionPad, boot) {
  const game = window.__mpAttractGame
  const outside = window.parent === window ? null : window.parent
  const origin = originOf(boot.attractOrigin)
  const seats = seatsOf(MotionPad, boot)
  const reader = createReader('sharp', { seed: SEED, seats })
  const judge = createJudge()
  let steps = 0
  let over = false
  let timer
  let paused = false

  // A hidden page draws nothing and a paused game stands still by order: neither says anything of
  // the demonstration, so the clock stops with them.
  let restedMs = 0
  let restsSince = null
  const clock = () => (restsSince ?? performance.now()) - restedMs

  const press = (type, cell) => {
    const key = KEYS[cell - 1]
    const target = document.activeElement ?? document.body ?? document
    target.dispatchEvent(new KeyboardEvent(type, { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true, composed: true }))
  }
  // Each foot on the mat with the timer that lifts it, and the timers of the steps still to come.
  const feet = new Map()
  const coming = new Set()
  const lift = (cell) => {
    clearTimeout(feet.get(cell))
    feet.delete(cell)
    press('keyup', cell)
  }
  const step = ({ at, cell, holdMs }) => {
    const due = setTimeout(() => {
      coming.delete(due)
      if (feet.has(cell)) return
      feet.set(cell, setTimeout(() => lift(cell), holdMs))
      steps++
      judge.stepped()
      press('keydown', cell)
    }, Math.max(0, at - clock()))
    coming.add(due)
  }
  const liftAll = () => {
    for (const cell of [...feet.keys()]) lift(cell)
    reader.lifted()
  }
  const stop = () => {
    clearTimeout(timer)
    for (const due of coming) clearTimeout(due)
    coming.clear()
    liftAll()
  }

  const read = () => {
    try {
      if (typeof window.__probe !== 'function') return null
      const value = window.__probe()
      const list = listOf(value?.next, seats)
      return { standing: standingOf(value), listed: list !== null, steps: list?.steps ?? [] }
    } catch {
      return null
    }
  }
  const look = () => {
    const at = clock()
    const reading = read()
    for (const state of judge.look(at, { reading, ready: game.ready, menu: game.route === 'menu' })) {
      if (state === 'stuck') { over = true; stop() }
      if (origin !== null) outside?.postMessage({ motionpad: 'attract', v: 1, state }, origin)
    }
    if (over) return
    if (reading) for (const decided of reader.see(reading.steps, at)) step(decided)
    timer = setTimeout(look, EVERY_MS)
  }
  const rest = () => {
    const resting = document.hidden || paused
    if (over || resting === (restsSince !== null)) return
    if (resting) {
      stop()
      restsSince = performance.now()
    } else {
      restedMs += performance.now() - restsSince
      restsSince = null
      look()
    }
  }

  Object.defineProperty(window, '__mpAttract', { get: () => Object.freeze({ ...judge.seen, steps }) })
  document.addEventListener('visibilitychange', rest)
  MotionPad.on('pause', () => { paused = true; rest() })
  MotionPad.on('resume', () => { paused = false; rest() })
  // The runtime has let go of every tile by then.
  window.addEventListener('blur', liftAll)
  if (document.readyState === 'complete') judge.loaded(clock())
  else window.addEventListener('load', () => judge.loaded(clock()))
  timer = setTimeout(look, EVERY_MS)
  rest()
}

if (window.MotionPad?.attract === true) play(window.MotionPad, window.__mpBoot)
