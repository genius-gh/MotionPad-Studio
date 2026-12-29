// Hand-authored stage data. x is the world position in pixels, ground is GROUND_Y.
// group: enemies that wake when the camera's right edge nears x; `lock` groups also hold the
// camera until their waves are cleared (or the arena timeout passes).
// unit.c = 2 means "only when two people play".
import { GROUND_Y } from './params.js'

const line = (x, n, gap = 90, lift = 90) => Array.from({ length: n }, (_, i) => ({ k: 'star', x: x + i * gap, y: GROUND_Y - lift }))
const arc = (x, n, gap = 90, lift = 90, rise = 150) => Array.from({ length: n }, (_, i) => {
  const u = n === 1 ? 0.5 : i / (n - 1)
  return { k: 'star', x: x + i * gap, y: GROUND_Y - lift - Math.sin(u * Math.PI) * rise }
})
const at = (k, x, y = GROUND_Y - 70) => ({ k, x, y })

const STAGES = [
  {
    id: 'wood',
    length: 6700,
    goalX: 6350,
    par: 80,
    gaps: [{ x0: 1980, x1: 2140 }],
    platforms: [],
    pots: [900, 1520, 3150, 4150, 5200, 5800],
    items: [
      ...line(500, 5), ...arc(1700, 6, 80, 90, 190), ...line(2650, 4), ...line(3600, 5),
      ...arc(4500, 6), at('heart', 4950), ...line(5400, 5), ...line(5900, 4),
    ],
    groups: [
      { x: 2850, waves: [[{ t: 'mossling', dx: 160 }]] },
      { x: 3450, waves: [[{ t: 'mossling', dx: 120 }, { t: 'mossling', dx: 420, c: 2 }]] },
      { x: 4250, lock: true, waves: [[{ t: 'mossling', dx: 0 }, { t: 'mossling', dx: 600 }], [{ t: 'mossling', dx: 0 }, { t: 'mossling', dx: 400, c: 2 }, { t: 'mossling', dx: 700 }]] },
      { x: 5350, waves: [[{ t: 'mossling', dx: 100 }, { t: 'mossling', dx: 420 }]] },
    ],
  },
  {
    id: 'cave',
    length: 7500,
    goalX: 7150,
    par: 95,
    gaps: [{ x0: 1900, x1: 2070 }, { x0: 3350, x1: 3530 }, { x0: 5600, x1: 5780 }],
    platforms: [{ x0: 2500, x1: 2900, y: GROUND_Y - 190 }, { x0: 6150, x1: 6550, y: GROUND_Y - 190 }],
    plate: { x: 3950, gateX: 4560 },
    pots: [800, 1500, 2700, 4000, 5000, 6300, 6900],
    items: [
      ...line(450, 5), ...arc(1750, 6, 90, 90, 190), ...arc(2500, 5, 100, 270, 40), ...arc(3300, 6, 80, 90, 190),
      ...line(4100, 4), at('heart', 4400), ...line(4800, 5), ...arc(5500, 6, 80, 90, 190), ...arc(6180, 5, 100, 270, 40), at('heart', 6700), ...line(6750, 3),
    ],
    groups: [
      { x: 1400, waves: [[{ t: 'bat', dx: 400 }]] },
      { x: 2650, waves: [[{ t: 'mossling', dx: 200 }, { t: 'bat', dx: 500, c: 2 }]] },
      { x: 3000, lock: true, waves: [[{ t: 'roller', dx: 500 }], [{ t: 'bat', dx: 100 }, { t: 'bat', dx: 400, c: 2 }]] },
      { x: 5000, lock: true, waves: [[{ t: 'bat', dx: 0 }, { t: 'mossling', dx: 600 }], [{ t: 'roller', dx: 300 }, { t: 'bat', dx: 600, c: 2 }]] },
      { x: 6700, waves: [[{ t: 'mossling', dx: 0 }, { t: 'bat', dx: 300 }]] },
    ],
  },
  {
    id: 'ridge',
    length: 7700,
    goalX: 5700,
    par: 110,
    gaps: [{ x0: 1100, x1: 1280 }, { x0: 3900, x1: 4090 }],
    platforms: [{ x0: 2400, x1: 2800, y: GROUND_Y - 190 }, { x0: 4600, x1: 5000, y: GROUND_Y - 190 }],
    pots: [700, 1800, 3000, 3500, 4400, 5200],
    items: [
      ...line(400, 4), ...arc(1000, 6, 80, 90, 190), ...arc(2400, 5, 100, 270, 40), ...line(3100, 5), ...arc(3800, 6, 80, 90, 190),
      at('heart', 4350), ...arc(4600, 5, 100, 270, 40), at('flame', 5350), at('heart', 5450), ...line(5000, 3),
    ],
    groups: [
      { x: 1700, waves: [[{ t: 'spitter', dx: 500 }]] },
      { x: 2900, waves: [[{ t: 'spitter', dx: 300 }, { t: 'mossling', dx: 520, c: 2 }]] },
      { x: 3300, lock: true, waves: [[{ t: 'roller', dx: 500 }, { t: 'bat', dx: 300 }], [{ t: 'mossling', dx: 0 }, { t: 'bat', dx: 400, c: 2 }, { t: 'mossling', dx: 700 }]] },
      { x: 4800, lock: true, waves: [[{ t: 'spitter', dx: 600 }, { t: 'bat', dx: 100 }], [{ t: 'roller', dx: 400 }, { t: 'spitter', dx: 700, c: 2 }]] },
    ],
    boss: { x: 5900, lockX: 5650 },
  },
]

export const STAGE_COUNT = STAGES.length
export const stageDef = (i) => STAGES[i]

export function gapAt(def, x) {
  for (const g of def.gaps) if (x >= g.x0 && x <= g.x1) return g
  return null
}

/** The gap whose middle is nearest to x: the one a hero who fell there went into. */
export const gapNear = (def, x) => def.gaps.reduce((a, b) => (a && Math.abs(a.x0 + a.x1 - 2 * x) <= Math.abs(b.x0 + b.x1 - 2 * x) ? a : b), null)

/** True when a body of half width `hw` centred on x has ground under either foot. */
export function standable(def, x, hw = 26) {
  return !gapAt(def, x - hw) || !gapAt(def, x + hw)
}

/** True when no gap is within `room` px on either side: a place to come back to. */
export const clearOfGaps = (def, x, room) => !def.gaps.some((g) => g.x0 <= x + room && g.x1 >= x - room)

export function nextGap(def, x, dir, reach) {
  let best = null
  for (const g of def.gaps) {
    const edge = dir > 0 ? g.x0 : g.x1
    const d = (edge - x) * dir
    if (d >= -30 && d < reach && (!best || d < best.d)) best = { gap: g, d }
  }
  return best
}
