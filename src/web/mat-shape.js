// Copyright 2026 Genius Holdings Co., Ltd. Taiwan Branch
// Licensed under the Apache License, Version 2.0 (see LICENSE).
//
// The floor mat's outline, arrows and sound holes as plain data, adapted from the MotionPad
// website's drawing of the mat (website/app/components/matShape.ts; see THIRD_PARTY.md), so the
// preview and the dashboard draw the same teeth, arrow angles and yellow and black tiles as the
// website. Coordinates have the top-left corner of one tile at the origin; a tile is 100 x 100.

/** The arrow angle of each position (cells 1 to 9, index 0 to 8), 0 pointing up; null is the centre blank tile. */
export const TILE_ANGLES = Object.freeze([-45, 0, 45, -90, null, 90, -135, 180, 135])

/** Corners yellow ('y'), sides black ('k'), the centre blank tile ('blank', yellow like the corners). */
export function tileTone(index) {
  return TILE_ANGLES[index] === null ? 'blank' : index % 2 === 0 ? 'y' : 'k'
}

/** The sensor: the radii of the black ring and the yellow disc, the arrow (pointing up), and the five sound holes in a cross above it. */
export const RING_R = 31
export const CORE_R = 18
export const ARROW_POINTS = Object.freeze([
  [50, 35], [62, 48], [55, 48], [55, 65], [45, 65], [45, 48], [38, 48],
])
export const PORTS = Object.freeze([
  [50, 21],
  [45.1, 25.5],
  [50, 25.5],
  [54.9, 25.5],
  [50, 30],
])

export function toPath(pts) {
  return `M${pts.map(([x, y]) => `${x} ${y}`).join(' L')} Z`
}

// The teeth: a short flat stretch at each end of a side, six tooth places between.
const TEETH = [0, 1, 2, 3, 4, 5].map((k) => [8 + 14 * k, 22 + 14 * k])
const DEPTH = 5

/**
 * The outline of the tile at position index (0 to 8) in the assembled 3x3 grid, its top-left corner
 * at the origin. Two neighbours share one seam: on even tooth places the left (upper) tile sticks
 * out and the right (lower) one is cut in, on odd places the other way round, so the nine tiles
 * interlock without a gap. The outer edge sticks out on even places only.
 */
export function assembledTilePoints(index) {
  const c = index % 3
  const r = Math.floor(index / 3)
  const pts = [[0, 0]]
  // Top edge, left to right.
  TEETH.forEach(([a, b], k) => {
    const y = r > 0 ? (k % 2 === 0 ? DEPTH : -DEPTH) : k % 2 === 0 ? -DEPTH : 0
    if (y) pts.push([a, 0], [a, y], [b, y], [b, 0])
  })
  pts.push([100, 0])
  // Right edge, top to bottom.
  TEETH.forEach(([a, b], k) => {
    const x = c < 2 ? (k % 2 === 0 ? 100 + DEPTH : 100 - DEPTH) : k % 2 === 0 ? 100 + DEPTH : 100
    if (x !== 100) pts.push([100, a], [x, a], [x, b], [100, b])
  })
  pts.push([100, 100])
  // Bottom edge, right to left.
  for (let k = TEETH.length - 1; k >= 0; k--) {
    const [a, b] = TEETH[k]
    const y = r < 2 ? (k % 2 === 0 ? 100 + DEPTH : 100 - DEPTH) : k % 2 === 0 ? 100 + DEPTH : 100
    if (y !== 100) pts.push([b, 100], [b, y], [a, y], [a, 100])
  }
  pts.push([0, 100])
  // Left edge, bottom to top.
  for (let k = TEETH.length - 1; k >= 0; k--) {
    const [a, b] = TEETH[k]
    const x = c > 0 ? (k % 2 === 0 ? DEPTH : -DEPTH) : k % 2 === 0 ? -DEPTH : 0
    if (x) pts.push([0, b], [x, b], [x, a], [0, a])
  }
  return pts
}

/**
 * A tile that can be taken out, moved and given new neighbours, as the real one: going round
 * clockwise every side is out, in, out, in, out, in, so any two tiles side by side interlock
 * without a gap however often either is turned by 90 degrees. Its top-left corner is at the
 * origin; teeth stick out and notches cut in by DEPTH.
 */
export const JOINT_TILE_POINTS = (() => {
  const pts = [[0, 0]]
  const out = (k) => (k % 2 === 0 ? DEPTH : -DEPTH)
  TEETH.forEach(([a, b], k) => pts.push([a, 0], [a, -out(k)], [b, -out(k)], [b, 0]))
  pts.push([100, 0])
  TEETH.forEach(([a, b], k) => pts.push([100, a], [100 + out(k), a], [100 + out(k), b], [100, b]))
  pts.push([100, 100])
  TEETH.forEach(([a, b], k) => pts.push([100 - a, 100], [100 - a, 100 + out(k)], [100 - b, 100 + out(k)], [100 - b, 100]))
  pts.push([0, 100])
  TEETH.forEach(([a, b], k) => pts.push([0, 100 - a], [-out(k), 100 - a], [-out(k), 100 - b], [0, 100 - b]))
  return pts
})()
