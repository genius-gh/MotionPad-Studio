// The rules, with no DOM, no three.js and no clock of their own: main.js feeds in events and the
// game clock, and the tests drive them directly. Replace the game, keep the shape.

/** The centre cell is the player's home spot: it is never a target. */
export const TARGET_CELLS = Object.freeze([1, 2, 3, 4, 6, 7, 8, 9])
export const ROUND_MS = 30000

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Step on the lit cell. start() begins a round (the menu decides when); feed(e) takes a MotionPad
 * `down` event and returns what happened ('hit', 'miss') or null; tick(ms) takes the game clock,
 * which does not run while the host has the game paused. A step outside a round does nothing.
 */
export function createRules({ seed = 1, roundMs = ROUND_MS } = {}) {
  const random = mulberry32(seed)
  let mode = 'start'
  let score = 0
  let clock = 0
  let startedAt = 0
  let target = null
  let roundLength = roundMs

  function pick() {
    const others = TARGET_CELLS.filter(c => c !== target)
    return others[Math.floor(random() * others.length)]
  }

  return {
    start(length = roundMs) {
      mode = 'play'
      score = 0
      roundLength = length
      startedAt = clock
      target = pick()
    },
    /** Back to the title: no round, no target. */
    reset() { mode = 'start'; target = null },
    feed(e) {
      if (e.type !== 'down' || mode !== 'play') return null
      if (e.cell === target) { score += 1; target = pick(); return 'hit' }
      return TARGET_CELLS.includes(e.cell) ? 'miss' : null
    },
    tick(ms) {
      clock = ms
      if (mode === 'play' && clock - startedAt >= roundLength) mode = 'over'
    },
    state() {
      return { mode, score, target, remainingMs: mode === 'play' ? Math.max(0, roundLength - (clock - startedAt)) : 0 }
    },
  }
}
