import { createAutopilot } from '../src/autopilot.js'
import { STEP_MS, createRules } from '../src/rules.js'
import { seatsFor } from '../src/pad-map.js'

export const down = (cell, t, player, extra = {}) => ({ type: 'down', cell, t, strength: 1, player, key: String(cell), ...extra })
export const up = (cell, t, player) => ({ type: 'up', cell, t, player, key: String(cell) })

/** A rules object for a layout and the seats that are seated (the first `count`, or the groups in `players`). */
export function newGame(layout, count, { players = null, options, courses } = {}) {
  const rules = createRules({ seats: seatsFor(layout, count, players), options, courses })
  return { rules, layout, count, clock: 0 }
}

/** The first cell of a seated player, for a step that only needs to be "a push". */
export const cellOf = (game, player) => game.rules.state().seats.find(s => s.player === player).cells[0]

/** Advance the clock by ms, feeding the events (sorted by t) that fall inside it. */
export function advance(game, ms, events = []) {
  const end = game.clock + ms
  const sorted = [...events].sort((a, b) => a.t - b.t)
  let i = 0
  while (game.clock < end) {
    game.clock = Math.min(end, game.clock + STEP_MS)
    while (i < sorted.length && sorted[i].t <= game.clock) game.rules.feed(sorted[i++])
    game.rules.tick(game.clock)
  }
  return game
}

/** Play with a policy until a mode is reached or the time runs out. Returns { seconds, modes, events, state }. */
export function playPolicy(game, policy, { until = (st) => st.mode === 'results', maxS = 400 } = {}) {
  const { rules } = game
  const modes = []
  const seen = []
  let s = 0
  while (s < maxS) {
    const st = rules.state()
    for (const e of rules.drain()) seen.push(e)
    if (modes.at(-1) !== st.mode) modes.push(st.mode)
    if (until(st)) break
    const evs = policy(st, game.clock).map(p => down(p.cell, game.clock + 1, p.player))
    advance(game, 50, evs)
    s += 0.05
  }
  for (const e of rules.drain()) seen.push(e)
  return { seconds: s, modes, events: seen, state: rules.state() }
}

export { createAutopilot }

/** Open a course and go through the intro: the countdown starts at once. */
export function toPlay(game, course = 0) {
  const { rules } = game
  rules.openCourse(course)
  advance(game, 100)
  rules.startCountdown()
  for (let i = 0; i < 400 && rules.state().mode !== 'play'; i++) advance(game, 50)
  rules.drain()
  return game
}

/** A whole run of one course by a policy: the ring is set going at the start of the slide. */
export function runCourse(layout, count, courseIndex, { skill = 'good', seed = 3, players = null, maxS = 400 } = {}) {
  const g = newGame(layout, count, { players })
  const pilot = createAutopilot({ skill, seed })
  g.clock = 1000
  advance(g, 1000)
  toPlay(g, courseIndex)
  const r = playPolicy(g, (st, t) => pilot(st, t), { maxS })
  return { g, ...r }
}
