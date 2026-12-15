// Player policies over the game state. The tests use them for full runs and the screenshot script
// uses them to play through the real keyboard path, so no timetable of steps goes stale when a
// number is tuned. The pilots cooperate: each seat only pushes when its own direction helps, which
// is what the team has to agree on.
import { pushVector } from './pad-map.js'
import { freeLane, starPull } from './planner.js'

// cadence: gap between one player's pushes in ms. Humans step at most about 3 times a second.
const SKILLS = {
  good: { cadence: [480, 700], reaction: 0.35, stars: true },
  brisk: { cadence: [340, 420], reaction: 0.3, stars: true },
  okay: { cadence: [650, 1000], reaction: 0.6, stars: false },
  sleepy: { cadence: [4500, 7000], reaction: 0.9, stars: false },
}

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** state.seats[i] = { player, cells, deg }; state.ticks = seat numbers that ticked the ready page. */
export function createAutopilot({ skill = 'good', seed = 1 } = {}) {
  const cfg = SKILLS[skill]
  const rand = rng(seed)
  const next = []
  const lastCell = []
  const lastStep = []

  const wait = () => cfg.cadence[0] + rand() * (cfg.cadence[1] - cfg.cadence[0])

  function cellFor(seat, i) {
    const options = seat.cells.filter(c => c !== lastCell[i])
    const cell = (options.length ? options : seat.cells)[Math.floor(rand() * (options.length || seat.cells.length))]
    lastCell[i] = cell
    return cell
  }

  /** Returns the steps to make now: [{ player, cell }]. */
  return function act(state, t) {
    const out = []
    const seats = state.seats
    const mode = state.mode
    if (mode === 'intro') {
      seats.forEach((seat, i) => {
        if ((state.ticks ?? []).includes(seat.player) || t < (next[i] ?? 0)) return
        next[i] = t + 300 + rand() * 600
        out.push({ player: seat.player, cell: cellFor(seat, i) })
      })
      return out
    }
    if (mode !== 'play') return out

    const course = state.course
    const ahead = state.s + state.v * cfg.reaction
    let want = freeLane(course, ahead, state.x + state.vx * 0.4, 24)
    if (want === null) want = 0
    if (typeof state.wantX === 'number') want = state.wantX
    if (cfg.stars) {
      const pull = starPull(course, state.s, state.collected)
      if (pull !== null) {
        const aimed = freeLane(course, ahead, pull, 24)
        if (aimed !== null && Math.abs(aimed - pull) < 0.6) want = aimed
      }
    }
    const err = want - (state.x + state.vx * 0.7)
    const target = Math.max(-3.2, Math.min(3.2, err * 1.6))
    const gain = target - state.vx
    seats.forEach((seat, i) => {
      if (t < (next[i] ?? 0)) return
      const side = pushVector(seat.deg).x
      // Seats on the wrong side keep quiet unless the ring overshoots; a straight seat only pushes while no steering is wanted.
      const helps = Math.abs(side) > 0.15 ? gain * side > (gain * side > 0 ? 0.35 : 0.9) : Math.abs(gain) < 0.5
      const starving = t - (lastStep[i] ?? 0) > 5000
      if (!helps && !starving) {
        next[i] = t + 120
        return
      }
      lastStep[i] = t
      next[i] = t + wait()
      out.push({ player: seat.player, cell: cellFor(seat, i) })
    })
    return out
  }
}

/**
 * What the captain should do next on a choose-one menu to reach `target`.
 * menu: { captain, focus, options, scheme, roles }. Returns { role } for a step on the captain's
 * cell with that role (prev, next, confirm), { chord: ['prev', 'next'] } for both of those cells
 * stepped together (a two-cell captain confirms that way), { wait: true } while the page has no
 * focus yet, { claim: true } when nobody leads yet, or { touch: true } when the scheme has no foot
 * choice. A single prev or next step moves only after the menu's chord window, so give it time to
 * land before asking again.
 */
export function menuMove(menu, target) {
  if (menu.captain === null) return { claim: true }
  if (menu.scheme === 'tap') return { touch: true }
  const ids = menu.options
  const from = ids.indexOf(menu.focus)
  const to = ids.indexOf(target)
  if (from < 0 || to < 0) return { wait: true }
  if (from !== to) {
    const forward = (to - from + ids.length) % ids.length
    return { role: forward <= ids.length - forward ? 'next' : 'prev' }
  }
  const roles = menu.roles ?? {}
  if (menu.scheme === 'pair' && roles.confirm === undefined) return { chord: ['prev', 'next'] }
  return { role: 'confirm' }
}
