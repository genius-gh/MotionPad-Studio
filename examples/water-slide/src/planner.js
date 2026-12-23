// Where the ring can go without touching anything, looking a few metres ahead. The assist uses
// it to steer away from a rock the team is about to hit; the autopilot used by the tests and the
// screenshot script, and the steps the probe names (steps.js), use it to choose where to go.
import { RING_RADIUS, halfWidthAt } from './courses.js'

const MARGIN = 0.25
const POST_RADIUS = 0.35

/** Circles ahead of the ring: rocks and gate posts, as { s, x, r }. */
export function circlesNear(course, s0, s1) {
  const out = []
  for (const r of course.rocks) if (r.s >= s0 && r.s <= s1) out.push(r)
  for (const g of course.gates) {
    if (g.s < s0 || g.s > s1) continue
    out.push({ s: g.s, x: g.x - g.gap / 2, r: POST_RADIUS }, { s: g.s, x: g.x + g.gap / 2, r: POST_RADIUS })
  }
  return out
}

/** True when a ring at lateral position x would touch something between s and s + look. */
export function blockedAt(course, s, x, look) {
  for (const c of circlesNear(course, s - 1, s + look)) {
    if (Math.abs(x - c.x) < c.r + RING_RADIUS + MARGIN) return true
  }
  return false
}

/**
 * The free lateral position nearest to `want` over the next `look` metres, or null when nothing
 * is free. Candidates are every 0.25 m across the narrowest part of the stretch.
 */
export function freeLane(course, s, want, look = 22) {
  let limit = Infinity
  for (let q = s; q <= s + look; q += 2) limit = Math.min(limit, halfWidthAt(course, q) - RING_RADIUS - 0.15)
  let best = null
  for (let x = -limit; x <= limit + 1e-9; x += 0.25) {
    if (blockedAt(course, s, x, look)) continue
    if (best === null || Math.abs(x - want) < Math.abs(best - want)) best = x
  }
  return best
}

/** Mean lateral position of the stars within the next `look` metres, or null. */
export function starPull(course, s, collected, look = 18) {
  let sum = 0
  let n = 0
  course.stars.forEach((st, i) => {
    if (collected[i] || st.s < s || st.s > s + look) return
    sum += st.x * (1 - (st.s - s) / look)
    n += 1 - (st.s - s) / look
  })
  return n > 0 ? sum / n : null
}

/**
 * The change of sideways speed (+ = right of the screen) that takes the ring `reaction` seconds from
 * now into the free lane, over the stars ahead when `stars` and their line is free. wantX: a place
 * to go to instead of the lane.
 */
export function steering(course, st, { reaction, stars = false, wantX }) {
  const ahead = st.s + st.v * reaction
  let want = wantX ?? freeLane(course, ahead, st.x + st.vx * 0.4, 24) ?? 0
  const pull = stars ? starPull(course, st.s, st.collected) : null
  const aimed = pull === null ? null : freeLane(course, ahead, pull, 24)
  if (aimed !== null && Math.abs(aimed - pull) < 0.6) want = aimed
  const target = Math.max(-3.2, Math.min(3.2, (want - (st.x + st.vx * 0.7)) * 1.6))
  return target - st.vx
}
