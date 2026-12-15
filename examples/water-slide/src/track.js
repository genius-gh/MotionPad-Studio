// The slide as a 3D centre line, built from the course's curvature. Pure arithmetic, no three.js.
// World: y is up, the slide starts at the origin heading toward -z, a left turn raises the heading.
import { curvatureAt, dropAt } from './courses.js'

export const TAIL = 46
/** Metres of slide behind the start, so the camera has something to stand on. */
export const LEAD = 16
const SLOPE = 0.085
const DROP_SLOPE = 0.2
const FALL_SLOPE = 0.95
const STEP = 1

export function buildTrack(course) {
  const total = course.length + TAIL
  const n = Math.ceil((total + LEAD) / STEP) + 1
  const pts = new Array(n)
  let x = 0
  let y = 0
  let z = 0
  let h = 0
  for (let i = 0; i < n; i++) {
    const s = i * STEP - LEAD
    pts[i] = { s, x, y, z, h }
    const k = s > course.length || s < 0 ? 0 : curvatureAt(course, s)
    let slope = SLOPE + (DROP_SLOPE - SLOPE) * dropAt(course, Math.max(0, s))
    if (s > course.length + 8) slope = FALL_SLOPE
    h += k * STEP
    x += -Math.sin(h) * STEP
    z += -Math.cos(h) * STEP
    y -= slope * STEP
  }
  return { course, pts, total, step: STEP }
}

/** Centre-line frame at s: position, heading and the unit vectors forward and right. */
export function frameAt(track, s) {
  const { pts } = track
  const f = (Math.min(Math.max(s, -LEAD), track.total - 0.001) + LEAD) / STEP
  const i = Math.floor(f)
  const u = f - i
  const a = pts[i]
  const b = pts[Math.min(i + 1, pts.length - 1)]
  const h = a.h + (b.h - a.h) * u
  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    z: a.z + (b.z - a.z) * u,
    h,
    fx: -Math.sin(h), fz: -Math.cos(h),
    rx: Math.cos(h), rz: -Math.sin(h),
  }
}

/** World position of the point lateral metres to the right of the centre line at s. */
export function worldAt(track, s, lateral, lift = 0) {
  const f = frameAt(track, s)
  return { x: f.x + f.rx * lateral, y: f.y + lift, z: f.z + f.rz * lateral, h: f.h }
}
