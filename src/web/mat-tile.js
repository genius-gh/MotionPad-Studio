// Copyright 2026 Genius Holdings Co., Ltd. Taiwan Branch
// Licensed under the Apache License, Version 2.0 (see LICENSE).
//
// The floor mat drawn as the printed manual draws it, adapted from the MotionPad website
// (website/app/components/MatTile.tsx; see THIRD_PARTY.md) as plain SVG elements: the sensor
// (black ring, yellow disc), the arrow pointing to the tile's place in the 3x3 grid, and the five
// sound holes above it, which face the top edge of the assembled grid. The centre tile 5 is a blank
// tile with no sensor. Colours come from the ag-* classes in setup.css; a page's policy may refuse
// style attributes, so the arrow is turned with the SVG transform attribute.
import { ARROW_POINTS, assembledTilePoints, CORE_R, JOINT_TILE_POINTS, PORTS, RING_R, TILE_ANGLES, tileTone, toPath } from './mat-shape.js'

export { TILE_ANGLES, tileTone } from './mat-shape.js'

const SVG_NS = 'http://www.w3.org/2000/svg'

/** An SVG element with these attributes. */
export function svgElement(doc, tag, attrs = {}) {
  const node = doc.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value))
  return node
}

/** The outline of one tile on its own, as the manual's assembly drawing shows it. */
const TILE =
  'M4 4 H19 V0 H27 V4 H43 V0 H51 V4 H67 V0 H75 V4 H96 V19 H100 V27 H96 V43 H100 V51 H96 V67 H100 V75 H96 V96 H81 V100 H73 V96 H57 V100 H49 V96 H33 V100 H25 V96 H4 V81 H0 V73 H4 V57 H0 V49 H4 V33 H0 V25 H4 Z'
const ARROW = toPath(ARROW_POINTS)

/** The sensor, drawn in the middle of a 100 x 100 tile, its arrow turned by angle degrees. */
export function sensor(doc, angle) {
  const group = svgElement(doc, 'g')
  const ports = svgElement(doc, 'g', { class: 'ag-port' })
  for (const [cx, cy] of PORTS) ports.append(svgElement(doc, 'circle', { cx, cy, r: 1.9 }))
  group.append(
    svgElement(doc, 'circle', { class: 'ag-ring', cx: 50, cy: 50, r: RING_R }),
    svgElement(doc, 'circle', { class: 'ag-core', cx: 50, cy: 50, r: CORE_R }),
    svgElement(doc, 'path', { class: 'ag-arrow', d: ARROW, transform: `rotate(${angle} 50 50)` }),
    ports,
  )
  return group
}

/** One tile on its own (the manual's assembly drawing). index is its place in the grid (0 to 8); with number, its cell number 1 to 9 is written in the top-left corner. */
export function matTile(doc, index, { number = false } = {}) {
  const angle = TILE_ANGLES[index]
  const node = svgElement(doc, 'svg', { class: `ag-tile ag-tile--${tileTone(index)}`, viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' })
  node.append(svgElement(doc, 'path', { class: 'ag-mat', d: TILE }))
  if (angle !== null) node.append(sensor(doc, angle))
  if (number) {
    const label = svgElement(doc, 'text', { class: 'ag-num', x: 11, y: 21 })
    label.textContent = String(index + 1)
    node.append(label)
  }
  return node
}

/** The outline of the tile at position index (0 to 8) in the assembled grid (see mat-shape.js). */
export function assembledTilePath(index) {
  return toPath(assembledTilePoints(index))
}

/** A tile that can be taken out, moved and given new neighbours (see mat-shape.js). */
export const JOINT_TILE = toPath(JOINT_TILE_POINTS)
