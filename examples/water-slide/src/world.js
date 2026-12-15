// Builds the scenery of one course out of a handful of merged meshes: the water, the slide walls,
// the hillside, trees, rocks and flagged posts, boost pads, whirlpools and the finish arch.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RING_RADIUS, halfWidthAt } from './courses.js'
import { LEAD, TAIL, frameAt } from './track.js'
import { checkerTexture, chevronTexture, whirlTexture } from './textures.js'

export const WALL_HEIGHT = 1.25
const col = (hex) => new THREE.Color(hex)

export const PALETTE = {
  sky: '#46aef0',
  horizon: '#d6f1ff',
  deep: '#139fc4',
  light: '#4fd0e6',
  foam: '#f2ffff',
  wallA: '#ff8a3d',
  wallB: '#fff2dc',
  rim: '#ffffff',
  grassA: '#74c249',
  grassB: '#62b043',
  sand: '#ecd48a',
  rock: '#8a8499',
  rockDark: '#6a6580',
  flagRed: '#e63946',
  trunk: '#8a5a33',
  leaf: '#2a9d52',
}

function hash(a, b = 0) {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** Flat-shaded triangle soup with per-vertex colour. */
class Soup {
  constructor() { this.p = []; this.c = [] }
  tri(a, b, c, color) {
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.c.push(color.r, color.g, color.b) }
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color) }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.computeVertexNormals()
    return g
  }
}

/** Non-indexed, with only position, normal and colour, so any two shapes can be merged. */
function plain(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name)
  if (!g.attributes.normal) g.computeVertexNormals()
  return g
}

function colored(geo, color) {
  const g = plain(geo)
  const n = g.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return g
}

const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true })

/** World position at s (metres along) and lateral (metres right of the centre line). */
function at(track, s, lateral, lift = 0) {
  const f = frameAt(track, s)
  return [f.x + f.rx * lateral, f.y + lift, f.z + f.rz * lateral]
}

function waterMaterial() {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 },
    uDeep: { value: col(PALETTE.deep) },
    uLight: { value: col(PALETTE.light) },
    uFoam: { value: col(PALETTE.foam) },
  }])
  return new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    vertexShader: `
      attribute float aEdge;
      attribute float aS;
      varying float vEdge;
      varying float vS;
      varying float vLat;
      #include <fog_pars_vertex>
      void main() {
        vEdge = aEdge;
        vS = aS;
        vLat = position.x;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uLight;
      uniform vec3 uFoam;
      varying float vEdge;
      varying float vS;
      varying float vLat;
      #include <fog_pars_fragment>
      void main() {
        float wave = sin(vS * 0.55 - uTime * 2.2 + vEdge * 2.0) * 0.5 + 0.5;
        float wave2 = sin(vS * 1.3 - uTime * 3.1 - vEdge * 5.0 + 1.7) * 0.5 + 0.5;
        vec3 c = mix(uDeep, uLight, 0.25 + 0.45 * wave);
        float streak = smoothstep(0.9, 0.98, wave2 * wave);
        c = mix(c, uFoam, streak * 0.55);
        float edge = smoothstep(0.80, 1.0, vEdge);
        c = mix(c, uFoam, edge * (0.55 + 0.4 * wave2));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

function buildWater(track) {
  const { course } = track
  const cols = 14
  const pos = []
  const edge = []
  const sArr = []
  const idx = []
  const rows = Math.ceil((course.length + TAIL + LEAD) / 2) + 1
  for (let r = 0; r < rows; r++) {
    const s = Math.min(r * 2 - LEAD, course.length + TAIL)
    const hw = halfWidthAt(course, Math.min(Math.max(s, 0), course.length)) + 0.05
    for (let c = 0; c <= cols; c++) {
      const u = (c / cols) * 2 - 1
      const p = at(track, s, u * hw, 0)
      pos.push(...p)
      edge.push(Math.abs(u))
      sArr.push(s)
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) {
    const a = r * (cols + 1) + c
    const b = a + 1
    const d = a + cols + 1
    idx.push(a, b, d, b, d + 1, d)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1))
  g.setAttribute('aS', new THREE.Float32BufferAttribute(sArr, 1))
  g.setIndex(idx)
  const material = waterMaterial()
  return { mesh: new THREE.Mesh(g, material), material }
}

function buildWalls(track) {
  const { course } = track
  const soup = new Soup()
  const A = col(PALETTE.wallA)
  const B = col(PALETTE.wallB)
  const R = col(PALETTE.rim)
  const under = col('#e9f5f8')
  const end = course.length + TAIL
  for (let s = -LEAD; s < end; s += 2) {
    const s2 = Math.min(s + 2, end)
    const band = Math.floor((s + LEAD) / 8) % 2 === 0 ? A : B
    const hw1 = halfWidthAt(course, Math.min(Math.max(s, 0), course.length))
    const hw2 = halfWidthAt(course, Math.min(Math.max(s2, 0), course.length))
    for (const side of [-1, 1]) {
      const inner1 = at(track, s, side * hw1, 0)
      const inner2 = at(track, s2, side * hw2, 0)
      const top1 = at(track, s, side * hw1, WALL_HEIGHT)
      const top2 = at(track, s2, side * hw2, WALL_HEIGHT)
      const rimO1 = at(track, s, side * (hw1 + 0.55), WALL_HEIGHT)
      const rimO2 = at(track, s2, side * (hw2 + 0.55), WALL_HEIGHT)
      const out1 = at(track, s, side * (hw1 + 0.55), -0.3)
      const out2 = at(track, s2, side * (hw2 + 0.55), -0.3)
      const flip = side > 0
      const face = (a, b, c, d, color) => (flip ? soup.quad(a, b, c, d, color) : soup.quad(d, c, b, a, color))
      face(inner1, inner2, top2, top1, band)
      face(top1, top2, rimO2, rimO1, R)
      face(rimO1, rimO2, out2, out1, band)
    }
    const l1 = at(track, s, -hw1 - 0.55, -0.3)
    const r1 = at(track, s, hw1 + 0.55, -0.3)
    const l2 = at(track, s2, -hw2 - 0.55, -0.3)
    const r2 = at(track, s2, hw2 + 0.55, -0.3)
    soup.quad(l1, r1, r2, l2, under)
  }
  return new THREE.Mesh(soup.geometry(), lambert())
}

function buildHill(track) {
  const { course } = track
  const soup = new Soup()
  const offs = [0.55, 3, 7, 13, 22, 36, 60]
  const lift = [0.7, 1.2, 2.6, 3.6, 3.0, 5.0, 8.0]
  const end = course.length + TAIL
  const ga = col(PALETTE.grassA)
  const gb = col(PALETTE.grassB)
  const sand = col(PALETTE.sand)
  const hillHeight = (s, side, k) => lift[k] + (k > 1 ? (hash(s * 0.31, side * 3 + k) - 0.5) * 0.9 * (k / 3) : 0)
  for (let s = -LEAD; s < end; s += 3) {
    const s2 = Math.min(s + 3, end)
    const hw1 = halfWidthAt(course, Math.min(Math.max(s, 0), course.length))
    const hw2 = halfWidthAt(course, Math.min(Math.max(s2, 0), course.length))
    for (const side of [-1, 1]) {
      for (let k = 0; k < offs.length - 1; k++) {
        const p = (ss, hw, kk) => at(track, ss, side * (hw + offs[kk]), hillHeight(ss, side, kk) - (kk === 0 ? 0 : 0))
        const a = p(s, hw1, k)
        const b = p(s2, hw2, k)
        const c = p(s2, hw2, k + 1)
        const d = p(s, hw1, k + 1)
        const tone = hash(Math.floor(s / 3), k + side * 7)
        let color = tone > 0.5 ? ga : gb
        if (k === 0) color = sand
        if (side > 0) soup.quad(a, b, c, d, color)
        else soup.quad(d, c, b, a, color)
      }
    }
  }
  return new THREE.Mesh(soup.geometry(), lambert())
}

function palm(x, y, z, scale, lean, seed) {
  const parts = []
  const trunk = new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, 3.6 * scale, 5)
  trunk.translate(0, 1.8 * scale, 0)
  trunk.rotateZ(lean)
  parts.push(colored(trunk, col(PALETTE.trunk)))
  const topX = -Math.sin(lean) * 3.6 * scale
  const topY = Math.cos(lean) * 3.6 * scale
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.BoxGeometry(2.1 * scale, 0.07 * scale, 0.5 * scale)
    leaf.translate(1.05 * scale, 0, 0)
    leaf.rotateZ(-0.45)
    leaf.rotateY((i / 6) * Math.PI * 2 + seed)
    leaf.translate(topX, topY, 0)
    parts.push(colored(leaf, col(i % 2 ? PALETTE.leaf : '#35b25f')))
  }
  const merged = mergeGeometries(parts)
  merged.translate(x, y, z)
  return merged
}

function umbrella(x, y, z, scale, a, b) {
  const pole = colored(new THREE.CylinderGeometry(0.06 * scale, 0.06 * scale, 2.4 * scale, 5).translate(0, 1.2 * scale, 0), col('#f3efe6'))
  const top = plain(new THREE.ConeGeometry(1.5 * scale, 0.7 * scale, 8, 1, true).translate(0, 2.6 * scale, 0))
  const n = top.attributes.position.count
  const arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i += 3) {
    const color = col(Math.floor(i / 3) % 2 ? a : b)
    for (let j = 0; j < 3; j++) { arr[(i + j) * 3] = color.r; arr[(i + j) * 3 + 1] = color.g; arr[(i + j) * 3 + 2] = color.b }
  }
  top.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  const merged = mergeGeometries([pole, top])
  merged.translate(x, y, z)
  return merged
}

function buildScenery(track) {
  const { course } = track
  const parts = []
  const end = course.length + TAIL - 6
  for (let s = -LEAD + 4; s < end; s += 7) {
    for (const side of [-1, 1]) {
      const h = hash(s, side + 5)
      if (h < 0.18) continue
      const hw = halfWidthAt(course, Math.min(Math.max(s, 0), course.length))
      const lateral = side * (hw + 6 + hash(s * 2.1, side) * 16)
      const sOff = s + (hash(s, side + 9) - 0.5) * 5
      const p = at(track, sOff, lateral, 0)
      // The hill is about 3 m above the water at this distance; trees stand on it.
      const base = p[1] + 3.1
      if (h > 0.9) parts.push(umbrella(p[0], base, p[2], 1.1, '#ff595e', '#ffffff'))
      else if (h > 0.8) parts.push(umbrella(p[0], base, p[2], 1.1, '#ffca3a', '#ffffff'))
      else parts.push(palm(p[0], base, p[2], 0.9 + hash(s, 4) * 0.6, (hash(s, 8) - 0.5) * 0.4, hash(s, 3) * 6))
    }
  }
  const merged = mergeGeometries(parts)
  return new THREE.Mesh(merged, lambert())
}

function rockGeometry(r, seed) {
  const g = new THREE.DodecahedronGeometry(r, 0)
  g.scale(1, 0.85, 1)
  g.rotateY(seed * 6)
  const ng = plain(g)
  const n = ng.attributes.position.count
  const arr = new Float32Array(n * 3)
  const a = col(PALETTE.rock)
  const b = col(PALETTE.rockDark)
  const pos = ng.attributes.position
  for (let i = 0; i < n; i += 3) {
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3
    const color = a.clone().lerp(b, y < 0 ? 0.8 : 0.2 + (hash(i, seed) * 0.4))
    for (let j = 0; j < 3; j++) { arr[(i + j) * 3] = color.r; arr[(i + j) * 3 + 1] = color.g; arr[(i + j) * 3 + 2] = color.b }
  }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return ng
}

function flagPole(x, y, z, height, radius) {
  const parts = []
  const bands = 4
  for (let i = 0; i < bands; i++) {
    const p = new THREE.CylinderGeometry(radius, radius, height / bands, 6)
    p.translate(0, (i + 0.5) * (height / bands), 0)
    parts.push(colored(p, col(i % 2 ? '#ffffff' : PALETTE.flagRed)))
  }
  const flag = new THREE.BufferGeometry()
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, height, 0, 0, height - 0.7, 0, 1.15, height - 0.35, 0, 0, height, 0, 1.15, height - 0.35, 0, 0, height - 0.7, 0], 3))
  flag.computeVertexNormals()
  parts.push(colored(flag, col('#ffd23f')))
  const m = mergeGeometries(parts)
  m.translate(x, y, z)
  return m
}

function buildObstacles(track) {
  const { course } = track
  const parts = []
  course.rocks.forEach((r, i) => {
    const p = at(track, r.s, r.x, 0.15)
    const rock = rockGeometry(r.r, i + 1)
    rock.translate(p[0], p[1] + r.r * 0.35, p[2])
    parts.push(rock)
    const ring = new THREE.TorusGeometry(r.r + 0.45, 0.07, 5, 24)
    ring.rotateX(Math.PI / 2)
    ring.translate(p[0], p[1] + 0.06, p[2])
    parts.push(colored(ring, col('#ffffff')))
    parts.push(flagPole(p[0] - 0.1, p[1] + r.r * 0.5, p[2], 3.4 + r.r, 0.07))
  })
  course.gates.forEach((g) => {
    for (const side of [-1, 1]) {
      const p = at(track, g.s, g.x + side * g.gap / 2, 0)
      const post = flagPole(p[0], p[1], p[2], 2.3, 0.2)
      parts.push(post)
      const cap = new THREE.SphereGeometry(0.3, 8, 6)
      cap.translate(p[0], p[1] + 2.35, p[2])
      parts.push(colored(cap, col(side < 0 ? '#ff595e' : '#ffffff')))
    }
  })
  if (!parts.length) return null
  return new THREE.Mesh(mergeGeometries(parts), lambert())
}

function buildBoosts(track) {
  const { course } = track
  if (!course.boosts.length) return null
  const tex = chevronTexture()
  const parts = []
  for (const b of course.boosts) {
    const pos = []
    const uv = []
    const idx = []
    const rows = 6
    for (let r = 0; r <= rows; r++) {
      const s = b.s0 + ((b.s1 - b.s0) * r) / rows
      for (const [c, x] of [[0, b.x0], [1, b.x1]]) {
        pos.push(...at(track, s, x, 0.07))
        uv.push(c, (r / rows) * 2.2)
      }
    }
    for (let r = 0; r < rows; r++) { const a = r * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    parts.push(g)
  }
  const material = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  const mesh = new THREE.Mesh(mergeGeometries(parts), material)
  mesh.renderOrder = 2
  return { mesh, texture: tex }
}

function buildWhirls(track) {
  const { course } = track
  const tex = whirlTexture()
  return course.whirls.map((w) => {
    const g = new THREE.CircleGeometry(w.r, 28)
    g.rotateX(-Math.PI / 2)
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
    const p = at(track, w.s, w.x, 0.09)
    m.position.set(p[0], p[1], p[2])
    m.renderOrder = 1
    return m
  })
}

function buildFinish(track) {
  const { course } = track
  const group = new THREE.Group()
  const hw = halfWidthAt(course, course.length)
  const f = frameAt(track, course.length)
  const checker = checkerTexture(10, 2)
  const bannerW = hw * 2 + 1.6
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, 1.6), new THREE.MeshBasicMaterial({ map: checker, side: THREE.DoubleSide }))
  banner.position.set(f.x, f.y + 5.4, f.z)
  banner.rotation.y = f.h
  group.add(banner)
  const postMat = new THREE.MeshLambertMaterial({ color: '#ffffff' })
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 6.4, 8), postMat)
    post.position.set(f.x + f.rx * side * (hw + 0.8), f.y + 3.0, f.z + f.rz * side * (hw + 0.8))
    group.add(post)
  }
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, 1.6), new THREE.MeshBasicMaterial({ map: checkerTexture(10, 2), transparent: true, opacity: 0.9 }))
  strip.position.set(f.x, f.y + 0.08, f.z)
  strip.rotation.order = 'YXZ'
  strip.rotation.set(-Math.PI / 2, f.h, 0)
  group.add(strip)
  return group
}

/** The pool the waterfall ends in; the ring is shown here on the results screens. */
export function lagoonCentre(track) {
  const last = frameAt(track, track.total - 0.01)
  return { x: last.x + last.fx * 22, y: last.y - 3.2, z: last.z + last.fz * 22, h: last.h }
}

function buildLagoon(track) {
  const c = lagoonCentre(track)
  const group = new THREE.Group()
  const sand = new THREE.Mesh(new THREE.CircleGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: PALETTE.sand }))
  sand.position.set(c.x, c.y - 0.25, c.z)
  const water = new THREE.Mesh(new THREE.CircleGeometry(31, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#2ec4d9' }))
  water.position.set(c.x, c.y, c.z)
  group.add(sand, water)
  const props = []
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + hash(i, 2) * 0.3
    const r = 34 + hash(i, 5) * 6
    const px = c.x + Math.cos(a) * r
    const pz = c.z + Math.sin(a) * r
    if (i % 5 === 3) props.push(umbrella(px, c.y - 0.2, pz, 1.4, i % 2 ? '#ff595e' : '#ffca3a', '#ffffff'))
    else props.push(palm(px, c.y - 0.2, pz, 1.3 + hash(i, 7) * 0.5, (hash(i, 1) - 0.5) * 0.4, i))
  }
  group.add(new THREE.Mesh(mergeGeometries(props), lambert()))
  return group
}

function buildStars(track) {
  const { course } = track
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2
    const r = i % 2 ? 0.26 : 0.58
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false })
  geo.translate(0, 0, -0.09)
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffd23f' }), Math.max(1, course.stars.length))
  mesh.frustumCulled = false
  const back = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#7a4a00' }), Math.max(1, course.stars.length))
  back.frustumCulled = false
  const positions = course.stars.map(st => at(track, st.s, st.x, 1.1))
  return { mesh, back, positions }
}

export function buildCourse(track) {
  const group = new THREE.Group()
  const water = buildWater(track)
  const walls = buildWalls(track)
  const hill = buildHill(track)
  const scenery = buildScenery(track)
  const obstacles = buildObstacles(track)
  const boosts = buildBoosts(track)
  const whirls = buildWhirls(track)
  const finish = buildFinish(track)
  const lagoon = buildLagoon(track)
  const stars = buildStars(track)
  group.add(water.mesh, walls, hill, scenery, finish, lagoon, stars.mesh, stars.back, ...whirls)
  if (obstacles) group.add(obstacles)
  if (boosts) group.add(boosts.mesh)
  return {
    group,
    waterMaterial: water.material,
    boostTexture: boosts?.texture ?? null,
    whirls,
    stars,
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) {
          if (o.material.map) o.material.map.dispose()
          o.material.dispose()
        }
      })
    },
  }
}

export { RING_RADIUS }
