// The three.js side: renderer, camera, the ring with its riders, splashes. It reads the game
// state each frame and owns nothing about the rules.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RING_RADIUS } from './courses.js'
import { PLAYER_STYLE, pushVector } from './pad-map.js'
import { roundTexture, shapeTexture, sunTexture } from './textures.js'
import { buildTrack, frameAt, worldAt } from './track.js'
import { PALETTE, buildCourse, lagoonCentre } from './world.js'

const TAU = Math.PI * 2
const col = (hex) => new THREE.Color(hex)
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))
const SKIN = ['#ffd7b5', '#e8b48a', '#c68642', '#f1c27d']

function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
  const n = g.attributes.position.count
  const arr = new Float32Array(n * 3)
  const c = col(color)
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return g
}

function buildRingMesh() {
  const g = new THREE.TorusGeometry(0.68, 0.29, 12, 32)
  g.rotateX(Math.PI / 2)
  const pos = g.attributes.position
  const arr = new Float32Array(pos.count * 3)
  const a = col('#ffffff')
  const b = col('#1d3a6e')
  for (let i = 0; i < pos.count; i++) {
    const ang = Math.atan2(pos.getZ(i), pos.getX(i))
    const band = Math.floor(((ang + Math.PI) / TAU) * 16) % 2
    const c = band ? a : b
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }))
}

function buildRider(seat, skin) {
  const style = PLAYER_STYLE[seat]
  const body = new THREE.SphereGeometry(0.4, 10, 8)
  body.scale(1, 0.78, 1)
  body.translate(0, 0.05, 0)
  const arms = new THREE.CylinderGeometry(0.075, 0.075, 0.95, 5)
  arms.rotateZ(Math.PI / 2)
  arms.translate(-0.5, 0.18, 0)
  const shoulder = new THREE.SphereGeometry(0.1, 6, 5)
  shoulder.translate(-0.98, 0.18, 0)
  const lower = mergeGeometries([paint(body, style.color), paint(arms, skin), paint(shoulder, skin)])
  const head = new THREE.SphereGeometry(0.29, 10, 8)
  head.translate(0, 0.62, 0)
  const cap = new THREE.SphereGeometry(0.31, 10, 6, 0, TAU, 0, Math.PI * 0.52)
  cap.translate(0, 0.64, 0)
  const eyeA = new THREE.SphereGeometry(0.045, 5, 4)
  eyeA.translate(-0.24, 0.64, -0.1)
  const eyeB = new THREE.SphereGeometry(0.045, 5, 4)
  eyeB.translate(-0.24, 0.64, 0.1)
  const top = mergeGeometries([paint(head, skin), paint(cap, style.color), paint(eyeA, '#1b1b2f'), paint(eyeB, '#1b1b2f')])
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const group = new THREE.Group()
  group.add(new THREE.Mesh(lower, material), new THREE.Mesh(top, material))
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: shapeTexture(style.shape, style.color), depthTest: false, transparent: true }))
  sprite.scale.set(1.05, 1.05, 1)
  sprite.position.set(0, 1.75, 0)
  sprite.renderOrder = 10
  group.add(sprite)
  return { group, sprite, kick: 0, cheer: 0, home: new THREE.Vector3() }
}

/** Where a rider stands on the ring (angle in the ring's x/z plane): opposite the way their push goes. */
function riderAngle(deg) {
  const d = pushVector(deg)
  return Math.atan2(d.f, -d.x)
}

/** A flat arrow lying on the water, pointing along +x of its own frame; one per rider, shown briefly after a push. */
function buildPushArrow(color) {
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.2)
  shape.lineTo(1.5, -0.2)
  shape.lineTo(1.5, -0.55)
  shape.lineTo(2.4, 0)
  shape.lineTo(1.5, 0.55)
  shape.lineTo(1.5, 0.2)
  shape.lineTo(0, 0.2)
  shape.closePath()
  const geo = new THREE.ShapeGeometry(shape)
  geo.rotateX(-Math.PI / 2)
  const material = new THREE.MeshBasicMaterial({ color: col(color), transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })
  const mesh = new THREE.Mesh(geo, material)
  mesh.renderOrder = 9
  mesh.visible = false
  return mesh
}

class Spray {
  constructor(count) {
    this.n = count
    this.pos = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.color = new Float32Array(count * 3)
    this.base = new Float32Array(count * 3)
    this.life = new Float32Array(count)
    this.max = new Float32Array(count)
    this.next = 0
    const g = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(this.pos, 3)
    this.colAttr = new THREE.BufferAttribute(this.color, 3)
    this.posAttr.setUsage(THREE.DynamicDrawUsage)
    this.colAttr.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.posAttr)
    g.setAttribute('color', this.colAttr)
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.34, map: roundTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 5
    this.hide()
  }

  hide() { for (let i = 0; i < this.n; i++) this.pos[i * 3 + 1] = -9999 }

  emit(x, y, z, vx, vy, vz, color, life = 0.8) {
    const i = this.next
    this.next = (this.next + 1) % this.n
    this.pos.set([x, y, z], i * 3)
    this.vel.set([vx, vy, vz], i * 3)
    this.base.set([color.r, color.g, color.b], i * 3)
    this.life[i] = life
    this.max[i] = life
  }

  burst(x, y, z, count, speed, color, { up = 3, life = 0.8, spread = 1 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU
      const r = Math.random() * spread
      this.emit(x, y, z, Math.cos(a) * r * speed, up * (0.5 + Math.random()), Math.sin(a) * r * speed, color, life * (0.6 + Math.random() * 0.6))
    }
  }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      const k = i * 3
      if (this.life[i] <= 0) { this.pos[k + 1] = -9999; continue }
      this.vel[k + 1] -= 9 * dt
      this.pos[k] += this.vel[k] * dt
      this.pos[k + 1] += this.vel[k + 1] * dt
      this.pos[k + 2] += this.vel[k + 2] * dt
      const f = Math.min(1, (this.life[i] / this.max[i]) * 1.6)
      this.color[k] = this.base[k] * f
      this.color[k + 1] = this.base[k + 1] * f
      this.color[k + 2] = this.base[k + 2] * f
    }
    this.posAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
  }
}

export function createView(canvas, { scale = 0.75, reducedMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(1)
  let renderScale = scale
  const W = 1920
  const H = 1080
  const apply = () => renderer.setSize(Math.round(W * renderScale), Math.round(H * renderScale), false)
  apply()

  const scene = new THREE.Scene()
  scene.background = col(PALETTE.horizon)
  scene.fog = new THREE.Fog(PALETTE.horizon, 70, 200)
  const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 280)

  scene.add(new THREE.HemisphereLight('#e6f6ff', '#d6c79a', 2.0))
  const sun = new THREE.DirectionalLight('#fff3d8', 1.7)
  sun.position.set(-40, 80, 30)
  scene.add(sun)

  // Sky dome with a gradient, a sun, a sea far below and a few clouds, all following the camera.
  const skyGeo = new THREE.SphereGeometry(240, 16, 10)
  const skyCol = new Float32Array(skyGeo.attributes.position.count * 3)
  const top = col(PALETTE.sky)
  const hor = col(PALETTE.horizon)
  for (let i = 0; i < skyGeo.attributes.position.count; i++) {
    const y = skyGeo.attributes.position.getY(i) / 240
    const c = hor.clone().lerp(top, Math.min(1, Math.max(0, y * 1.5)))
    skyCol.set([c.r, c.g, c.b], i * 3)
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCol, 3))
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }))
  sky.renderOrder = -10
  scene.add(sky)
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTexture(), fog: false, depthWrite: false, transparent: true }))
  sunSprite.scale.set(70, 70, 1)
  sunSprite.position.set(-90, 110, -150)
  sunSprite.renderOrder = -9
  sky.add(sunSprite)
  const cloudParts = []
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + (i % 3) * 0.2
    const d = 140 + (i % 4) * 20
    for (let j = 0; j < 4; j++) {
      const s = new THREE.SphereGeometry(7 + ((i * 7 + j * 3) % 5), 8, 6)
      s.scale(1.5, 0.55, 1)
      s.translate(Math.cos(a) * d + (j - 1.5) * 10, 55 + (i % 5) * 9, Math.sin(a) * d + (j % 2) * 4)
      cloudParts.push(paint(s, '#ffffff'))
    }
  }
  const clouds = new THREE.Mesh(mergeGeometries(cloudParts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))
  sky.add(clouds)
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7fd6ea' }))
  scene.add(sea)

  const ringRoot = new THREE.Group()
  const ringTilt = new THREE.Group()
  ringRoot.add(ringTilt)
  ringTilt.add(buildRingMesh())
  const knobGeo = new THREE.SphereGeometry(0.2, 10, 8)
  const knobs = new THREE.InstancedMesh(knobGeo, new THREE.MeshLambertMaterial(), 4)
  ringTilt.add(knobs)
  const riders = []
  scene.add(ringRoot)

  const spray = new Spray(420)
  scene.add(spray.points)

  let courseBuilt = null
  let track = null
  let courseIndex = -1
  let seatKey = ''
  let time = 0
  const cam = { pos: new THREE.Vector3(0, 5, 10), look: new THREE.Vector3(), fov: 55, snap: true, lead: 12 }
  const squash = { v: 0 }
  const tmp = new THREE.Vector3()
  const flashT = []
  const knobMatrix = new THREE.Matrix4()
  const knobColor = new THREE.Color()
  const dummy = new THREE.Object3D()
  const confettiColors = PLAYER_STYLE.map(p => col(p.color))
  let lastMode = ''
  let finishLanded = false

  function setCourse(index, courses) {
    if (index === courseIndex) return
    if (courseBuilt) { scene.remove(courseBuilt.group); courseBuilt.dispose() }
    courseIndex = index
    track = buildTrack(courses[index])
    courseBuilt = buildCourse(track)
    scene.add(courseBuilt.group)
    const f = frameAt(track, track.total)
    sea.position.set(f.x, f.y - 12, f.z)
    cam.snap = true
  }

  function setSeats(seats) {
    const key = JSON.stringify(seats.map(s => [s.player, s.group, s.deg]))
    if (key === seatKey) return
    seatKey = key
    for (const r of riders) { ringTilt.remove(r.group); ringTilt.remove(r.arrow) }
    riders.length = 0
    seats.forEach((s, i) => {
      const style = PLAYER_STYLE[s.group % PLAYER_STYLE.length]
      const rider = buildRider(s.group % PLAYER_STYLE.length, SKIN[s.group % SKIN.length])
      rider.group.scale.setScalar(0.74)
      const a = riderAngle(s.deg)
      rider.angle = a
      rider.deg = s.deg
      rider.home.set(Math.cos(a) * 1.62, 0.12, Math.sin(a) * 1.62)
      rider.group.position.copy(rider.home)
      rider.group.rotation.y = -a
      rider.arrow = buildPushArrow(style.color)
      const d = pushVector(s.deg)
      rider.arrow.rotation.y = -Math.atan2(-d.f, d.x)
      rider.arrow.position.set(rider.home.x * 0.55, 0.62, rider.home.z * 0.55)
      ringTilt.add(rider.group, rider.arrow)
      riders.push(rider)
      dummy.position.set(Math.cos(a) * 0.72, 0.3, Math.sin(a) * 0.72)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      knobs.setMatrixAt(i, dummy.matrix)
      knobs.setColorAt(i, col(style.color))
    })
    knobs.count = seats.length
    knobs.instanceMatrix.needsUpdate = true
    if (knobs.instanceColor) knobs.instanceColor.needsUpdate = true
  }

  function ringWorld(st) {
    return worldAt(track, st.s, st.x, 0.12)
  }

  function onEvent(e, st) {
    if (!track) return
    const p = ringWorld(st)
    if (e.type === 'push') {
      const rider = riders[e.seat]
      if (rider) {
        rider.kick = 1
        rider.arrowT = e.sync ? 1.25 : 1
      }
      squash.v = Math.min(1, squash.v + 0.5)
      const style = PLAYER_STYLE[e.group % PLAYER_STYLE.length]
      const a = rider ? rider.angle : 0
      const yaw = ringRoot.rotation.y
      const lx = Math.cos(a) * 1.45
      const lz = Math.sin(a) * 1.45
      const wx = p.x + lx * Math.cos(yaw) + lz * Math.sin(yaw)
      const wz = p.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)
      spray.burst(wx, p.y + 0.1, wz, e.sync ? 14 : 8, 1.6, col(style.color).lerp(col('#ffffff'), 0.35), { up: 3.2, life: 0.7 })
      flashT[e.seat] = 1
    } else if (e.type === 'hit' || e.type === 'scrape') {
      spray.burst(p.x, p.y + 0.3, p.z, e.type === 'hit' ? 26 : 8, 3.2, col('#fff4cf'), { up: 5, life: 0.8, spread: 1.2 })
      if (e.type === 'hit') squash.v = 1.2
    } else if (e.type === 'star') {
      spray.burst(p.x, p.y + 1, p.z, 16, 2.4, col('#ffd23f'), { up: 4, life: 0.9, spread: 1 })
    } else if (e.type === 'boost') {
      spray.burst(p.x, p.y + 0.4, p.z, 30, 2.2, col('#8ff0ff'), { up: 4, life: 0.8, spread: 1.4 })
      cam.fovKick = 5
    } else if (e.type === 'finish') {
      finishLanded = false
    } else if (e.type === 'rescue') {
      spray.burst(p.x, p.y + 0.5, p.z, 40, 3, col('#ffffff'), { up: 6, life: 1 })
    } else if (e.type === 'mode') {
      cam.snap = cam.snap || e.mode === 'results' || e.mode === 'title' || e.mode === 'intro'
      if (e.mode === 'results') {
        const lc = lagoonCentre(track)
        for (let i = 0; i < 140; i++) {
          const color = confettiColors[i % 4]
          spray.emit(lc.x + (Math.random() - 0.5) * 8, lc.y + 3 + Math.random() * 4, lc.z + (Math.random() - 0.5) * 8,
            (Math.random() - 0.5) * 5, 4 + Math.random() * 5, (Math.random() - 0.5) * 5, color, 2.4 + Math.random())
        }
      }
    }
  }

  function placeRing(st, mode) {
    const lagoon = mode === 'results' || mode === 'summary'
    if (lagoon) {
      const lc = lagoonCentre(track)
      ringRoot.position.set(lc.x, lc.y + 0.1 + Math.sin(time * 2) * 0.05, lc.z)
      ringRoot.rotation.y = lc.h + Math.sin(time * 0.6) * 0.2
      ringTilt.rotation.set(Math.sin(time * 1.3) * 0.03, 0, Math.cos(time * 1.1) * 0.03)
      return
    }
    const p = ringWorld(st)
    ringRoot.position.set(p.x, p.y + Math.sin(time * 3.1) * 0.04, p.z)
    ringRoot.rotation.y = p.h - st.yaw
    ringTilt.rotation.set(-0.02 * Math.min(st.v, 8) / 8 + Math.sin(time * 2.3) * 0.015, 0, -st.vx * 0.05)
  }

  function animateRiders(dt, mode, st) {
    const lagoon = mode === 'results' || mode === 'summary'
    riders.forEach((r, i) => {
      r.kick = Math.max(0, r.kick - dt * 5)
      r.sprite.visible = !lagoon
      r.arrowT = Math.max(0, (r.arrowT ?? 0) - dt * 0.7)
      const fade = Math.min(1, r.arrowT * 2)
      r.arrow.visible = fade > 0.01
      r.arrow.material.opacity = 0.92 * fade
      r.arrow.scale.setScalar(1.15 + 0.2 * r.arrowT)
      const idle = st.seats[i]?.idle
      const inward = r.kick * 0.28
      r.group.position.set(r.home.x * (1 - inward / 1.62), r.home.y + (lagoon ? Math.abs(Math.sin(time * 5 + i)) * 0.35 : 0) + Math.sin(time * 3 + i * 1.7) * 0.04, r.home.z * (1 - inward / 1.62))
      r.group.scale.set(0.74 * (1 + r.kick * 0.1), 0.74 * (1 - r.kick * 0.18), 0.74 * (1 + r.kick * 0.1))
      r.sprite.position.y = 1.9 + Math.sin(time * 4 + i) * 0.05 + (idle ? -0.15 : 0)
      r.sprite.material.opacity = idle ? 0.45 : 1
    })
    squash.v = Math.max(0, squash.v - dt * 5)
    const q = squash.v * 0.1
    ringTilt.scale.set(1 + q, 1 - q * 1.4, 1 + q)
  }

  function updateCamera(st, dt, mode) {
    const lagoon = mode === 'results' || mode === 'summary'
    let tp
    let tl
    let tfov = 55
    if (lagoon) {
      const lc = lagoonCentre(track)
      const a = time * 0.28
      tp = new THREE.Vector3(lc.x + Math.cos(a) * 10.5, lc.y + 3.6, lc.z + Math.sin(a) * 10.5)
      tl = new THREE.Vector3(lc.x, lc.y + 0.8, lc.z)
      if (mode === 'results') {
        // Look to the left of the ring so it sits in the right half, beside the result card.
        const dir = tl.clone().sub(tp).normalize()
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize()
        tl.addScaledVector(right, -3.6)
        tl.y -= 1.2
      }
      tfov = 50
    } else if (mode === 'title') {
      const p = worldAt(track, 3, 0, 0)
      const f = frameAt(track, 3)
      const a = -0.5 + Math.sin(time * 0.25) * 0.22
      const dx = f.fx * -Math.cos(a) * 13 + f.rx * Math.sin(a) * 13
      const dz = f.fz * -Math.cos(a) * 13 + f.rz * Math.sin(a) * 13
      tp = new THREE.Vector3(p.x + dx, p.y + 5.2, p.z + dz)
      tl = new THREE.Vector3(p.x + f.rx * -4.6 + f.fx * 3, p.y - 3.4, p.z + f.rz * -4.6 + f.fz * 3)
      tfov = 50
    } else if (mode === 'intro' || mode === 'countdown') {
      const back = worldAt(track, st.s - 11.5, st.x * 0.6, 5.6)
      const p = worldAt(track, st.s + 4.5, st.x * 0.4, -2.2)
      tp = new THREE.Vector3(back.x, back.y, back.z)
      tl = new THREE.Vector3(p.x, p.y, p.z)
      tfov = 54
    } else if (mode === 'finish') {
      const back = worldAt(track, st.s - 12 - st.modeT * 1.5, st.x * 0.6, 6.5)
      const p = worldAt(track, st.s + 6, 0, 0)
      tp = new THREE.Vector3(back.x, back.y, back.z)
      tl = new THREE.Vector3(p.x, p.y - 1.2, p.z)
      tfov = 58
    } else {
      cam.lead = damp(cam.lead, 11 + st.v * 0.9, 2, dt)
      const back = worldAt(track, st.s - 8.6 - st.v * 0.18, st.x * 0.55, 4.5)
      const p = worldAt(track, st.s + cam.lead, st.x * 0.35, 0.2)
      tp = new THREE.Vector3(back.x, back.y, back.z)
      tl = new THREE.Vector3(p.x, p.y, p.z)
      tfov = reducedMotion ? 55 : 53 + Math.min(5, Math.max(0, st.v - 4) * 0.9)
    }
    cam.fovKick = Math.max(0, (cam.fovKick ?? 0) - dt * 8)
    if (!reducedMotion) tfov += cam.fovKick ?? 0
    if (cam.snap) { cam.pos.copy(tp); cam.look.copy(tl); cam.fov = tfov; cam.snap = false }
    const kp = lagoon || mode === 'title' ? 1.6 : mode === 'play' ? 6 : 3.5
    cam.pos.set(damp(cam.pos.x, tp.x, kp, dt), damp(cam.pos.y, tp.y, kp, dt), damp(cam.pos.z, tp.z, kp, dt))
    cam.look.set(damp(cam.look.x, tl.x, kp * 1.3, dt), damp(cam.look.y, tl.y, kp * 1.3, dt), damp(cam.look.z, tl.z, kp * 1.3, dt))
    cam.fov = damp(cam.fov, tfov, 3, dt)
    camera.position.copy(cam.pos)
    camera.fov = cam.fov
    camera.updateProjectionMatrix()
    camera.lookAt(cam.look)
    sky.position.copy(camera.position)
  }

  function ambient(st, dt, mode) {
    // Wake behind the ring and a mist at the waterfall lip.
    if (mode === 'play' || mode === 'finish') {
      const p = ringWorld(st)
      const f = frameAt(track, st.s)
      const n = st.v > 5 ? 2 : 1
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1
        spray.emit(
          p.x + f.rx * side * 0.9 - f.fx * 0.6, p.y + 0.1, p.z + f.rz * side * 0.9 - f.fz * 0.6,
          f.rx * side * (0.6 + Math.random()) - f.fx * st.v * 0.35, 1.2 + Math.random() * 1.2, f.rz * side * (0.6 + Math.random()) - f.fz * st.v * 0.35,
          col('#d6f6ff'), 0.45,
        )
      }
      const lip = frameAt(track, track.course.length + 8)
      if (Math.abs(st.s - track.course.length) < 70) {
        for (let i = 0; i < 3; i++) {
          const lat = (Math.random() * 2 - 1) * 3.4
          spray.emit(lip.x + lip.rx * lat, lip.y + 0.2, lip.z + lip.rz * lat, lip.fx * (1 + Math.random() * 2), 3 + Math.random() * 5, lip.fz * (1 + Math.random() * 2), col('#ffffff'), 1.1)
        }
      }
    }
  }

  function updateWorld(st, dt, mode) {
    courseBuilt.waterMaterial.uniforms.uTime.value = time
    if (courseBuilt.boostTexture) courseBuilt.boostTexture.offset.y = -time * 0.9
    for (const w of courseBuilt.whirls) w.rotation.y = -time * 1.3
    const { mesh, back, positions } = courseBuilt.stars
    const rotation = time * 1.6
    for (let i = 0; i < positions.length; i++) {
      const pos = positions[i]
      const near = Math.abs(track.course.stars[i].s - st.s) < 120 && !st.collected[i]
      dummy.position.set(pos[0], pos[1] + Math.sin(time * 2 + i) * 0.12, pos[2])
      dummy.rotation.set(0, rotation + i, 0)
      dummy.scale.setScalar(near ? 1 : 0.0001)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      dummy.scale.set(near ? 1.25 : 0.0001, near ? 1.25 : 0.0001, near ? 0.5 : 0.0001)
      dummy.updateMatrix()
      back.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    back.instanceMatrix.needsUpdate = true
    // The handle in front of each rider pulses when that rider pushes.
    riders.forEach((r, i) => {
      flashT[i] = Math.max(0, (flashT[i] ?? 0) - dt * 4)
      dummy.rotation.set(0, 0, 0)
      dummy.position.set(Math.cos(r.angle) * 0.72, 0.3 + flashT[i] * 0.12, Math.sin(r.angle) * 0.72)
      dummy.scale.setScalar(1 + flashT[i] * 0.9)
      dummy.updateMatrix()
      knobs.setMatrixAt(i, dummy.matrix)
    })
    knobs.instanceMatrix.needsUpdate = true
  }

  return {
    renderer,
    camera,
    get track() { return track },
    get renderScale() { return renderScale },
    setRenderScale(v) { renderScale = Math.min(1, Math.max(0.4, v)); apply() },
    info: () => renderer.info,
    onEvent,
    update(st, dt, courses) {
      time += dt
      setCourse(st.courseIndex, courses)
      setSeats(st.seats)
      if (st.mode !== lastMode) { lastMode = st.mode }
      placeRing(st, st.mode)
      animateRiders(dt, st.mode, st)
      updateWorld(st, dt, st.mode)
      ambient(st, dt, st.mode)
      spray.update(dt)
      updateCamera(st, dt, st.mode)
    },
    render() { renderer.render(scene, camera) },
    warm() { renderer.compile(scene, camera) },
    riderCount: () => riders.length,
    tmp,
    RING_RADIUS,
  }
}
