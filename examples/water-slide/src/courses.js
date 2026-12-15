// Three courses, written as plain data. s is metres along the slide, x is metres across it
// (+ = right of the screen). Nothing here draws anything.

export const RING_RADIUS = 0.95
export const STAR_RADIUS = 0.55

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Stars along a line from s0 to s1; xAt(u) gives the lateral position for u in 0..1. */
function starLine(s0, s1, n, xAt) {
  return Array.from({ length: n }, (_, i) => {
    const u = n === 1 ? 0 : i / (n - 1)
    return { s: Math.round((s0 + (s1 - s0) * u) * 10) / 10, x: Math.round(xAt(u) * 10) / 10 }
  })
}
const sine = (amp, turns, phase = 0) => (u) => amp * Math.sin((u * turns + phase) * Math.PI * 2)
const flat = (x) => () => x
const lerpX = (a, b) => (u) => a + (b - a) * u

function slalom(s0, step, count, x, gap) {
  return Array.from({ length: count }, (_, i) => ({ s: s0 + i * step, x: i % 2 === 0 ? x : -x, gap }))
}

const lazy = {
  id: 'lazy',
  length: 300,
  par: 62,
  smoothMax: 3,
  halfWidth: 4.6,
  baseCurrent: 3.6,
  curves: [
    { s0: 45, s1: 105, k: 0.011 },
    { s0: 110, s1: 185, k: -0.014 },
    { s0: 200, s1: 262, k: 0.011 },
  ],
  narrows: [],
  drops: [{ s0: 150, s1: 190 }],
  rocks: [
    { s: 70, x: -1.7, r: 0.95 },
    { s: 128, x: 1.6, r: 1.0 },
    { s: 164, x: -1.4, r: 1.0 },
    { s: 212, x: 0.3, r: 1.15 },
    { s: 252, x: -2.0, r: 1.0 },
  ],
  gates: [],
  whirls: [],
  boosts: [
    { s0: 96, s1: 106, x0: -1.6, x1: 1.6 },
    { s0: 236, s1: 246, x0: -1.6, x1: 1.6 },
  ],
  stars: [
    ...starLine(30, 62, 5, flat(0)),
    ...starLine(80, 118, 6, lerpX(1.8, -1.8)),
    ...starLine(134, 156, 4, flat(-1.8)),
    ...starLine(170, 205, 6, sine(2.2, 0.75)),
    ...starLine(222, 244, 4, flat(1.8)),
    ...starLine(262, 288, 5, flat(0)),
  ],
}

const rapids = {
  id: 'rapids',
  length: 380,
  par: 72,
  smoothMax: 5,
  halfWidth: 4.4,
  baseCurrent: 3.8,
  curves: [
    { s0: 30, s1: 85, k: 0.026 },
    { s0: 90, s1: 150, k: -0.03 },
    { s0: 160, s1: 205, k: 0.028 },
    { s0: 250, s1: 300, k: -0.026 },
    { s0: 305, s1: 350, k: 0.024 },
  ],
  narrows: [{ s0: 205, s1: 262, halfWidth: 3.1 }],
  drops: [{ s0: 120, s1: 150 }, { s0: 292, s1: 330 }],
  rocks: [
    { s: 58, x: 1.2, r: 1.0 },
    { s: 110, x: -1.5, r: 1.05 },
    { s: 176, x: 0.8, r: 1.1 },
    { s: 192, x: -1.8, r: 0.95 },
    { s: 272, x: 1.4, r: 0.9 },
    { s: 342, x: -1.0, r: 1.1 },
  ],
  gates: slalom(214, 11, 4, 0.9, 3.4),
  whirls: [{ s: 138, x: 0.4, r: 3.3 }],
  boosts: [
    { s0: 78, s1: 88, x0: -1.6, x1: 1.6 },
    { s0: 160, s1: 170, x0: -1.6, x1: 1.6 },
    { s0: 302, s1: 312, x0: -1.4, x1: 1.4 },
  ],
  stars: [
    ...starLine(28, 52, 4, flat(0)),
    ...starLine(66, 100, 6, sine(2.0, 0.6)),
    ...starLine(150, 184, 6, lerpX(-2.2, 2.2)),
    ...starLine(214, 258, 5, (u) => 1.4 * Math.cos((u * 4 + 0.5) * Math.PI)),
    ...starLine(264, 292, 5, flat(-1.4)),
    ...starLine(318, 372, 7, sine(2.0, 1.0)),
  ],
}

const falls = {
  id: 'falls',
  length: 470,
  par: 86,
  smoothMax: 8,
  halfWidth: 4.2,
  baseCurrent: 4.0,
  curves: [
    { s0: 28, s1: 80, k: 0.034 },
    { s0: 84, s1: 140, k: -0.038 },
    { s0: 148, s1: 190, k: 0.034 },
    { s0: 232, s1: 280, k: -0.032 },
    { s0: 286, s1: 330, k: 0.036 },
    { s0: 372, s1: 420, k: -0.03 },
  ],
  narrows: [{ s0: 190, s1: 232, halfWidth: 3.2 }, { s0: 336, s1: 372, halfWidth: 3.3 }],
  drops: [{ s0: 100, s1: 130 }, { s0: 250, s1: 285 }, { s0: 405, s1: 450 }],
  rocks: [
    { s: 52, x: -1.6, r: 1.0 },
    { s: 66, x: 1.4, r: 1.0 },
    { s: 118, x: 0.2, r: 1.2 },
    { s: 168, x: 1.8, r: 1.0 },
    { s: 180, x: -1.6, r: 0.9 },
    { s: 244, x: -0.6, r: 1.1 },
    { s: 304, x: 1.7, r: 1.0 },
    { s: 318, x: -1.3, r: 1.0 },
    { s: 392, x: 0.6, r: 1.2 },
  ],
  gates: [...slalom(198, 10, 3, 0.9, 3.5), ...slalom(342, 10, 3, -0.9, 3.5)],
  whirls: [{ s: 96, x: -1.0, r: 3.3 }, { s: 262, x: 1.0, r: 3.3 }],
  boosts: [
    { s0: 38, s1: 48, x0: -1.4, x1: 1.4 },
    { s0: 150, s1: 160, x0: -1.4, x1: 1.4 },
    { s0: 290, s1: 300, x0: -1.4, x1: 1.4 },
    { s0: 424, s1: 434, x0: -1.4, x1: 1.4 },
  ],
  stars: [
    ...starLine(26, 50, 4, lerpX(2, -2)),
    ...starLine(78, 112, 6, sine(2.2, 0.8)),
    ...starLine(136, 164, 5, flat(-1.9)),
    ...starLine(198, 226, 5, sine(1.4, 1.2)),
    ...starLine(246, 280, 6, lerpX(-2.3, 2.3)),
    ...starLine(330, 366, 6, sine(1.5, 1.4)),
    ...starLine(380, 408, 5, flat(1.9)),
    ...starLine(436, 462, 5, flat(0)),
  ],
}

export const COURSES = Object.freeze([lazy, rapids, falls])

export function curvatureAt(course, s) {
  let k = 0
  for (const c of course.curves) k += c.k * smooth(c.s0, c.s0 + 14, s) * (1 - smooth(c.s1 - 14, c.s1, s))
  return k
}

export function halfWidthAt(course, s) {
  let w = course.halfWidth
  for (const n of course.narrows) {
    const f = smooth(n.s0 - 10, n.s0 + 4, s) * (1 - smooth(n.s1 - 4, n.s1 + 10, s))
    w = Math.min(w, course.halfWidth + (n.halfWidth - course.halfWidth) * f)
  }
  return w
}

export function dropAt(course, s) {
  let d = 0
  for (const r of course.drops) d = Math.max(d, smooth(r.s0 - 8, r.s0 + 4, s) * (1 - smooth(r.s1 - 4, r.s1 + 8, s)))
  return d
}

/** The water's own speed at s: faster on a drop. */
export function currentAt(course, s) {
  return course.baseCurrent + 2.0 * dropAt(course, s)
}

export const starTotal = (course) => course.stars.length
