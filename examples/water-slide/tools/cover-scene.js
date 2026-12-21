// The cover, drawn by the game's own view: a real run played by the autopilot up to a chosen
// spot, then a camera of the cover's own and the game's title on top.
// tools/cover.mjs bundles this file, opens it in headless Chrome and saves the result.
import { createAutopilot } from '../src/autopilot.js'
import { COURSES } from '../src/courses.js'
import { seatsFor } from '../src/pad-map.js'
import { createRules } from '../src/rules.js'
import { STRINGS } from '../src/strings.js'
import { frameAt, worldAt } from '../src/track.js'
import { createView } from '../src/view.js'

const W = 3840
const H = 2160
const STEP = 1000 / 60

// Where the run stops and the camera stands, in the slide's own frame at the ring: metres forward
// (down the slide), right and up. The camera looks back up the slide at the riders from low down,
// which keeps them compact: the title takes the upper middle and Play darkens the lower half.
// `title` is the Chinese title's size and baseline at 3840 x 2160.
export const COVER = {
  course: 0,
  s: 79,
  seed: 5,
  coast: 100,
  eye: [6.2, 0.9, 1.75],
  look: [0, 0, 0.62],
  fov: 44,
  title: [350, 420],
}

function play(rules, view, pilot, { s, coast }) {
  const st = rules.state()
  let clock = 1000
  const tick = () => {
    clock += STEP
    rules.tick(clock)
    for (const e of rules.drain()) view.onEvent(e, st)
    view.update(st, STEP / 1000, COURSES)
  }
  rules.tick(clock)
  while (st.mode !== 'play') {
    if (st.mode === 'intro') rules.startCountdown()
    tick()
  }
  // Steered to the middle of the slide, so the walls frame the riders evenly.
  while (st.s < s) {
    for (const p of pilot({ ...st, wantX: 0 }, clock)) rules.feed({ type: 'down', player: p.player, cell: p.cell, t: clock, strength: 1 })
    tick()
  }
  // Coasting lets the push arrows fade, so the riders sit still around the ring.
  for (let i = 0; i < coast; i++) tick()
  return st
}

function placeCamera(view, st, d) {
  const ring = worldAt(view.track, st.s, st.x, 0.12)
  const f = frameAt(view.track, st.s)
  const at = ([fw, rt, up]) => [ring.x + f.fx * fw + f.rx * rt, ring.y + up, ring.z + f.fz * fw + f.rz * rt]
  const camera = view.camera
  camera.position.set(...at(d.eye))
  camera.fov = d.fov
  camera.updateProjectionMatrix()
  camera.lookAt(...at(d.look))
}

function drawTitle(ctx, [size, y]) {
  const zh = STRINGS['zh-TW'].title
  const en = STRINGS.en.title.toUpperCase()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.lineJoin = 'round'
  // The in-game logo: white letters, a navy outline under the fill and a hard drop shadow.
  ctx.font = `800 ${size}px WaterUI`
  ctx.fillStyle = 'rgba(8, 20, 50, 0.45)'
  ctx.fillText(zh, W / 2, y + size * 0.05)
  ctx.lineWidth = size * 0.095
  ctx.strokeStyle = '#1d3a6e'
  ctx.strokeText(zh, W / 2, y)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(zh, W / 2, y)
  ctx.font = `800 ${Math.round(size * 0.29)}px WaterUI`
  ctx.letterSpacing = `${Math.round(size * 0.048)}px`
  ctx.lineWidth = size * 0.052
  ctx.strokeText(en, W / 2 + size * 0.024, y + size * 0.37)
  ctx.fillStyle = '#ffd23f'
  ctx.fillText(en, W / 2 + size * 0.024, y + size * 0.37)
}

export async function drawCover(override = {}) {
  const d = { ...COVER, ...override }
  const canvas = document.getElementById('view')
  const view = createView(canvas, { scale: 1 })
  view.renderer.setSize(W, H, false)
  const rules = createRules({ seats: seatsFor('pairs4', 4) })
  rules.openCourse(d.course)
  const st = play(rules, view, createAutopilot({ skill: 'okay', seed: d.seed }), d)
  placeCamera(view, st, d)
  await document.fonts.load(`800 ${d.title[0]}px WaterUI`, STRINGS['zh-TW'].title)
  const big = document.createElement('canvas')
  big.width = W
  big.height = H
  const ctx = big.getContext('2d')
  // Copied in the same task as the render: the WebGL buffer is not kept once the page composites.
  view.render()
  ctx.drawImage(canvas, 0, 0, W, H)
  drawTitle(ctx, d.title)
  const out = document.createElement('canvas')
  out.width = W / 2
  out.height = H / 2
  const small = out.getContext('2d')
  small.imageSmoothingQuality = 'high'
  small.drawImage(big, 0, 0, W / 2, H / 2)
  return { canvas: out, state: { course: d.course, s: st.s, x: st.x, mode: st.mode } }
}
