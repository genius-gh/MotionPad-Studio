// Small SVG pictures the screens share: the player's colour-and-shape badge, the tiles of a group
// as the player app lays them out, and the ring seen from above with the player's push arrow.
import { TILE_SPOTS, pushVector } from './pad-map.js'

export const CROWN = '<svg viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 L1 3 L7 8 L12 1 L17 8 L23 3 L22 14 Z"/></svg>'

const SVG = 'http://www.w3.org/2000/svg'
const SHAPE_POINTS = {
  triangle: '50,10 92,84 8,84',
  diamond: '50,6 90,50 50,94 10,50',
}

function node(tag, attrs, parent) {
  const n = document.createElementNS(SVG, tag)
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v)
  parent?.appendChild(n)
  return n
}

export function shapeSvg(shape, color) {
  const svg = node('svg', { viewBox: '0 0 100 100' })
  const common = { fill: color, stroke: '#ffffff', 'stroke-width': 9, 'stroke-linejoin': 'round' }
  if (shape === 'circle') node('circle', { cx: 50, cy: 50, r: 40, ...common }, svg)
  else if (shape === 'square') node('rect', { x: 12, y: 12, width: 76, height: 76, rx: 6, ...common }, svg)
  else node('polygon', { points: SHAPE_POINTS[shape], ...common }, svg)
  return svg
}

/** The tiles of one group, laid out as the player app shows them: a plus, or a left and a right tile. */
export function tilesSvg(layout, color) {
  const spots = Object.values(TILE_SPOTS[layout] ?? TILE_SPOTS.pairs4)
  const cols = Math.max(...spots.map(s => s[0])) + 1
  const rows = Math.max(...spots.map(s => s[1])) + 1
  const size = 30
  const gap = 5
  const svg = node('svg', { viewBox: `0 0 ${cols * size + (cols - 1) * gap} ${rows * size + (rows - 1) * gap}`, class: 'tiles' })
  for (const [c, r] of spots) node('rect', { x: c * (size + gap), y: r * (size + gap), width: size, height: size, rx: 7, fill: color, stroke: '#ffffff', 'stroke-width': 3 }, svg)
  return svg
}

/**
 * The ring from above, down the slide is up: the player's dot stands where they stand and the
 * arrow runs through the ring the way their push goes.
 */
export function pushSvg(deg, color) {
  const d = pushVector(deg)
  const dir = { x: d.x, y: -d.f }
  const at = (k, o = 0) => [60 + dir.x * k - dir.y * o, 60 + dir.y * k + dir.x * o]
  const svg = node('svg', { viewBox: '0 0 120 120', class: 'push' })
  node('circle', { cx: 60, cy: 60, r: 27, fill: 'none', stroke: '#ffffff', 'stroke-width': 9, opacity: 0.85 }, svg)
  const [x0, y0] = at(-20)
  const [x1, y1] = at(30)
  const [h0x, h0y] = at(52)
  const [h1x, h1y] = at(30, 15)
  const [h2x, h2y] = at(30, -15)
  const head = `${h0x},${h0y} ${h1x},${h1y} ${h2x},${h2y}`
  node('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: '#ffffff', 'stroke-width': 18, 'stroke-linecap': 'round' }, svg)
  node('polygon', { points: head, fill: '#ffffff', stroke: '#ffffff', 'stroke-width': 8, 'stroke-linejoin': 'round' }, svg)
  node('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: color, 'stroke-width': 10, 'stroke-linecap': 'round' }, svg)
  node('polygon', { points: head, fill: color }, svg)
  const [rx, ry] = at(-48)
  node('circle', { cx: rx, cy: ry, r: 12, fill: color, stroke: '#ffffff', 'stroke-width': 5 }, svg)
  return svg
}
