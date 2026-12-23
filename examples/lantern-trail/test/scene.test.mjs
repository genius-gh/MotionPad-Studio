// What the scene asks the renderer to draw, on one that only remembers it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createScene } from '../src/render/scene.js'
import { STAGE_COUNT, stageDef } from '../src/core/levels.js'
import { GROUND_Y, W } from '../src/core/params.js'
import { STRINGS } from '../src/strings.js'
import { started } from './helpers.mjs'

const atlas = JSON.parse(readFileSync(new URL('../public/assets/atlas.json', import.meta.url), 'utf8'))
const THEMES = ['wood', 'cave', 'ridge']

/** The ground pieces drawn at a camera place: { from, to } on the screen, { left, right } in the picture they are cut from. */
function groundAt(stage, cam) {
  const g = started({ players: 1, stage })
  g.s.cam.px = g.s.cam.x = cam
  const [, sx, sy] = atlas.frames[`ground_${THEMES[stage]}`]
  const pieces = []
  const draw = (_page, x, y, w, _h, to, at, width) => { if (y === sy && x >= sx && x < sx + 256 && at === GROUND_Y - 6) pieces.push({ from: to, to: to + width, left: x - sx, right: x - sx + w }) }
  const gl = { draw, rect() {}, clear() {}, flush() {}, setOffset() {} }
  const vis = { atlas, tex: {}, bg: () => null, sprite() {}, text: () => 0, measure: () => 0 }
  const fx = { shake: () => ({ x: 0, y: 0 }), draw() {} }
  createScene({ gl, vis, fx, S: STRINGS.en, game: g }).draw(g.s, 1, 0, [{}, {}])
  return pieces
}

test('the ground has no seams: no piece is smoothed with what lies beside its picture, and none leaves a gap', () => {
  for (let stage = 0; stage < STAGE_COUNT; stage++) for (const cam of [0, 0.4, 333.7, 1500.2]) {
    const pieces = groundAt(stage, cam)
    assert.ok(pieces.length > 4)
    // Smoothing mixes the two pixels whose middles a place lies between, so half a pixel inside is far enough.
    for (const { left, right } of pieces) assert.ok(left >= 0.5 && right <= 255.5, `stage ${stage}, camera ${cam}: ${left} to ${right}`)
    const gaps = stageDef(stage).gaps.map(({ x0, x1 }) => [x0 - cam, x1 - cam])
    const near = (a, b) => Math.abs(a - b) < 1e-6
    const inGap = (from, to) => gaps.some(([a, b]) => near(a, from) && (near(b, to) || to >= W))
    assert.ok(pieces[0].from <= 0)
    for (const [i, { to }] of pieces.entries()) {
      const next = pieces[i + 1]?.from ?? W
      assert.ok(near(next, to) || (i === pieces.length - 1 && to >= W) || inGap(to, next), `stage ${stage}, camera ${cam}: nothing from ${to} to ${next}`)
    }
  }
})
