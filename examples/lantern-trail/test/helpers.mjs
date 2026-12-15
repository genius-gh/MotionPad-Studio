import { createGame } from '../src/core/game.js'
import { ACTION_KEY, CELLS } from './bot.mjs'

export const MS = 1000 / 60
export const down = (player, key, tick) => ({ type: 'down', player, key, cell: CELLS[player]?.[key] ?? null, t: tick * MS, strength: 1, seq: 0 })
export const up = (player, key, tick) => ({ type: 'up', player, key, cell: CELLS[player]?.[key] ?? null, t: tick * MS, seq: 0 })
export const keyOf = (g, seat, action) => ACTION_KEY[action]

/** Steps the captain's front tile until the title menu starts the run (the first step only claims the captain). */
export function startFromTitle(g, seat = 0) {
  for (let i = 0; i < 4 && g.s.mode === 'title'; i++) { g.feed(down(seat, 'front', g.s.tick)); g.feed(up(seat, 'front', g.s.tick)) }
}

/** A game already in stage `stage` (0 to 2), after the start step on the title screen. */
export function started({ players = 2, stage = 0, seed = 1 } = {}) {
  const g = createGame({ players, seed, startStage: stage })
  startFromTitle(g)
  g.s.players.forEach((p) => { p.held.left = p.held.right = false; p.rel.left = p.rel.right = 0; p.vx = 0 })
  return g
}

export function run(g, ticks, script = {}) {
  for (let i = 0; i < ticks; i++) {
    const evs = script[g.s.tick]
    if (evs) for (const e of evs) g.feed(e)
    g.tick()
  }
}

/** Skip the intro and clear the field so a test controls what is on screen. */
export function quiet(g) {
  g.s.phase = 'play'
  g.s.enemies = []; g.s.pots = []; g.s.items = []
  g.s.players.forEach((p) => { p.inv = 0 })
  g.drain()
}
