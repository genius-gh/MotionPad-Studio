// The picture: nine pads on a dark floor, the target pad glowing, a pad that is held pressed down.
// It reads the rules' state and writes nothing back. Replace the drawing, keep the habits:
// one renderer, a capped pixel ratio, no shadow maps, materials compiled before MotionPad.ready().
import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer,
} from 'three'

const PAD = 1.5
const GAP = 0.25
const IDLE = new Color('#1f3a5c')
const TARGET = new Color('#ffd23f')
const FLASH = new Color('#ff5d73')

export function createStage(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  const scene = new Scene()
  scene.background = new Color('#0b0d14')
  scene.add(new AmbientLight('#8aa0c8', 1.1))
  const sun = new DirectionalLight('#ffffff', 2.2)
  sun.position.set(-3, 8, 6)
  scene.add(sun)

  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 60)
  camera.position.set(0, 8.2, 7.4)
  camera.lookAt(0, 0, 0.2)

  const floor = new Mesh(new PlaneGeometry(40, 40), new MeshStandardMaterial({ color: '#10131d', roughness: 1 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.2
  scene.add(floor)

  const geometry = new BoxGeometry(PAD, 0.3, PAD)
  const pads = []
  for (let cell = 1; cell <= 9; cell++) {
    const material = new MeshStandardMaterial({ color: IDLE, emissive: IDLE, emissiveIntensity: 0.25, roughness: 0.6 })
    const mesh = new Mesh(geometry, material)
    mesh.position.set(((cell - 1) % 3 - 1) * (PAD + GAP), 0, (Math.floor((cell - 1) / 3) - 1) * (PAD + GAP))
    scene.add(mesh)
    pads[cell - 1] = { mesh, material, flash: 0 }
  }

  function resize(width, height) {
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // Keep the whole board in view on a narrow window: widen the field of view instead of cropping.
    camera.fov = camera.aspect >= 16 / 9 ? 38 : 38 * (16 / 9) / camera.aspect
    camera.updateProjectionMatrix()
  }

  return {
    resize,
    /** The pad under the step flashes; `good` picks the colour. */
    pulse(cell, good) {
      const pad = pads[cell - 1]
      if (!pad) return
      pad.flash = 1
      pad.material.emissive.set(good ? TARGET : FLASH)
    },
    /** One fixed step of the loop (dtMs is constant): decays the flashes. */
    step(dtMs) {
      for (const pad of pads) pad.flash = Math.max(0, pad.flash - dtMs / 350)
    },
    render(state, isHeld) {
      pads.forEach((pad, i) => {
        const cell = i + 1
        const isTarget = state.mode === 'play' && cell === state.target
        const base = isTarget ? TARGET : IDLE
        if (pad.flash === 0) pad.material.emissive.copy(base)
        pad.material.color.copy(base)
        pad.material.emissiveIntensity = 0.25 + (isTarget ? 0.6 : 0) + pad.flash * 0.9
        pad.mesh.position.y = isHeld(cell) ? -0.12 : 0
      })
      renderer.render(scene, camera)
    },
    /** Compile every material now, so the first frame of play does not stall. */
    warm() { renderer.compile(scene, camera) },
  }
}
