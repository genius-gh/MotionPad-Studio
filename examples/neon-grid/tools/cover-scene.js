// The cover's picture, drawn with the game's own stage (src/scene.js): the same tiles, rings,
// bursts, nebula and floor grid, posed at one moment and seen from a cover camera. Bundled and run
// in a page by tools/cover.mjs, which takes the screenshot. Seeded, so every run draws the same.
import { Vector3 } from 'three'
import { APPROACH_MS, mulberry32 } from '../src/logic.js'
import { COLORS, Stage } from '../src/scene.js'

Math.random = mulberry32(0x6e30)

// Moment of action, seen from the front right: a Perfect lands on the far right tile while the
// next two rings close on the tiles in front of it, a trail up to the hit.
const SHOT = {
  camera: [5.2, 5.6, 9.0], look: [0.6, 1.5, -0.4], fov: 36,
  hit: { cell: 3, atSec: 0.85 }, rings: [{ cell: 6, atSec: 1.28 }, { cell: 9, atSec: 1.71 }],
  captureSec: 1.0,
}

const canvas = document.getElementById('view')
const stage = new Stage(canvas)
stage.resize(window.innerWidth, window.innerHeight)
// The cover is the same for every language, so the tiles carry no words.
stage.setLabels('', '', 'sans-serif')
for (let c = 1; c <= 9; c++) stage.setMood(c, COLORS.idle, 0.25)

const DT = 1 / 60
const held = () => false
let hitDone = false
// The game's own timeline up to the captured moment: rings close over APPROACH_MS, the hit lands.
for (let t = 0; t < SHOT.captureSec; t += DT) {
  for (const r of SHOT.rings) {
    const ahead = (r.atSec - t) * 1000
    if (ahead <= APPROACH_MS) stage.setRing(r.cell, ahead / APPROACH_MS, -ahead / 1000)
  }
  const ahead = (SHOT.hit.atSec - t) * 1000
  if (ahead > 0 && ahead <= APPROACH_MS) stage.setRing(SHOT.hit.cell, ahead / APPROACH_MS, -ahead / 1000)
  if (ahead <= 0 && !hitDone) {
    hitDone = true
    stage.press(SHOT.hit.cell, 1)
    stage.hit(SHOT.hit.cell, 'perfect', 1)
    stage.beat(1)
  }
  stage.update(DT, held)
}

stage.camera.fov = SHOT.fov
stage.camera.updateProjectionMatrix()
// Spark sizes follow the field of view (Stage.resize sets them for its own).
stage.pointUniforms.uScale.value = (window.innerHeight * stage.dpr) / (2 * Math.tan((SHOT.fov * Math.PI) / 360))
stage.camera.position.set(...SHOT.camera)
stage.camera.lookAt(new Vector3(...SHOT.look))
stage.render()

// The judgement word sits on the hit tile, as in play.
{
  const at = stage.project(SHOT.hit.cell, { x: 0, y: 0 })
  const judge = document.getElementById('judge')
  judge.style.left = `${Math.round(at.x * 1920)}px`
  judge.style.top = `${Math.round(at.y * 1080)}px`
  judge.hidden = false
}
window.__coverDone = true
