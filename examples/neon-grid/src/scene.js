// The three.js stage: nebula backdrop, floor grid, nine floating tiles with their charge rings,
// hit bursts and the camera. Glow is faked with additive planes (no post pass) so it stays cheap
// on phones. Nothing in update() allocates.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  DoubleSide, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, Vector3, WebGLRenderer, DirectionalLight, HemisphereLight, SRGBColorSpace,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { HOME_CELL, cellCol, cellRow } from './logic.js'

const TILE = 1.72
const PITCH = 2.02
const RING_START = 1.5
const RING_END = 0.27

export const COLORS = {
  idle: new Color('#2fd9ff'),
  charge: new Color('#ff3fd8'),
  perfect: new Color('#ffd54a'),
  good: new Color('#8dff6a'),
  miss: new Color('#ff4766'),
  replay: new Color('#8dff6a'),
  leave: new Color('#ff8a3d'),
  white: new Color('#ffffff'),
}

const BG_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`
const BG_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uTime; uniform float uAspect; uniform float uPulse;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
  vec3 col = mix(vec3(0.012, 0.008, 0.05), vec3(0.05, 0.015, 0.11), vUv.y);
  float n = noise(p * 2.2 + vec2(uTime * 0.02, -uTime * 0.015)) * 0.6 + noise(p * 5.0 - uTime * 0.03) * 0.4;
  float blobA = exp(-dot(p - vec2(-0.55, 0.28), p - vec2(-0.55, 0.28)) * 3.0);
  float blobB = exp(-dot(p - vec2(0.6, 0.32), p - vec2(0.6, 0.32)) * 3.5);
  col += vec3(0.45, 0.05, 0.42) * blobA * n * 0.55;
  col += vec3(0.02, 0.25, 0.45) * blobB * n * 0.6;
  vec2 g = floor(p * 90.0);
  float s = hash(g);
  float star = step(0.985, s) * (0.5 + 0.5 * sin(uTime * (1.0 + s * 3.0) + s * 40.0));
  vec2 c = fract(p * 90.0) - 0.5;
  col += vec3(0.7, 0.85, 1.0) * star * smoothstep(0.25, 0.0, length(c)) * (0.4 + 0.6 * vUv.y);
  col *= 1.0 + uPulse * 0.25;
  float v = smoothstep(1.25, 0.35, length(p * vec2(0.85, 1.2)));
  gl_FragColor = vec4(col * v, 1.0);
}`

const FLOOR_VERT = `varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const FLOOR_FRAG = `
precision mediump float;
varying vec3 vWorld;
uniform float uScroll; uniform float uPulse;
float line(float x, float w){ float d = abs(fract(x) - 0.5); return smoothstep(0.5 - w, 0.5, d); }
void main(){
  vec2 q = vec2(vWorld.x, vWorld.z + uScroll) / 1.6;
  float l = max(line(q.x, 0.035), line(q.y, 0.035));
  float dist = length(vWorld.xz);
  float fade = exp(-dist * 0.085);
  vec3 col = mix(vec3(0.55, 0.1, 0.85), vec3(0.15, 0.75, 1.0), smoothstep(-6.0, 10.0, vWorld.z));
  float a = l * fade * (0.24 + uPulse * 0.3);
  gl_FragColor = vec4(col * a, 1.0);
}`

const TOP_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const TOP_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uColor; uniform float uGlow; uniform float uCharge; uniform float uPress;
uniform vec3 uFlashColor; uniform float uFlash; uniform float uHold; uniform vec3 uHoldColor;
uniform sampler2D uLabel; uniform float uLabelA;
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float d = sdRoundBox(p, vec2(0.97), 0.2);
  float inside = smoothstep(0.012, -0.012, d);
  float border = exp(-abs(d + 0.06) * 30.0);
  float halo = exp(-abs(d + 0.06) * 7.0) * 0.35;
  vec2 g = abs(fract(p * 2.5 + 0.5) - 0.5);
  float grid = smoothstep(0.46, 0.5, max(g.x, g.y)) * inside;
  float r = length(p);
  float target = exp(-abs(r - 0.31) * 38.0) * inside * (1.0 - 0.8 * uLabelA);
  float core = smoothstep(0.31, 0.0, r) * inside;
  vec3 col = vec3(0.012, 0.02, 0.06) * inside;
  col += uColor * (border * (0.55 + 1.5 * uGlow) + halo * uGlow + grid * (0.07 + 0.25 * uGlow));
  col += mix(uColor, vec3(1.0), uCharge * 0.5) * (target * (0.28 + 1.6 * uCharge) + core * uCharge * uCharge * 0.9);
  col += uColor * inside * uCharge * uCharge * 0.22;
  col += uFlashColor * uFlash * inside * (1.2 - r * 0.6);
  col += vec3(0.75, 0.9, 1.0) * uPress * inside * (0.22 + 0.4 * border);
  float ang = atan(p.x, p.y) / 6.2831853 + 0.5;
  float arc = exp(-abs(d + 0.14) * 13.0) * step(ang, uHold) * step(0.0005, uHold);
  col += uHoldColor * arc * 2.2;
  vec4 lab = texture2D(uLabel, vUv);
  col = mix(col, vec3(1.0), lab.a * uLabelA);
  float a = max(inside, border);
  gl_FragColor = vec4(col, a);
}`

// The centre spot: no sensor on the mat, so it is drawn as the player's home, never lit.
const HOME_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uLabel;
float sdRoundBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sole(vec2 p, vec2 c, float tilt){
  vec2 q = p - c;
  q = vec2(q.x * cos(tilt) - q.y * sin(tilt), q.x * sin(tilt) + q.y * cos(tilt));
  float heel = length((q - vec2(0.0, -0.17)) / vec2(0.1, 0.12));
  float ball = length((q - vec2(0.0, 0.1)) / vec2(0.135, 0.19));
  return min(heel, ball);
}
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float d = sdRoundBox(p, vec2(0.97), 0.2);
  float inside = smoothstep(0.012, -0.012, d);
  float rim = exp(-abs(d + 0.06) * 40.0) * 0.22;
  float feet = min(sole(p + vec2(0.0, -0.16), vec2(-0.22, 0.0), 0.12), sole(p + vec2(0.0, -0.16), vec2(0.22, 0.0), -0.12));
  float mark = smoothstep(1.05, 0.9, feet) * 0.35;
  vec3 col = vec3(0.016, 0.02, 0.04) * inside + vec3(0.45, 0.55, 0.75) * (rim + mark * inside);
  col = mix(col, vec3(0.62, 0.72, 0.9), texture2D(uLabel, vUv).a * 0.75);
  gl_FragColor = vec4(col, max(inside, rim));
}`

// A glowing footprint for the demo foot on the title and how-to screens. uSide −1 left, 1 right.
const FOOT_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uA; uniform float uSide; uniform vec3 uColor;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  p.x *= uSide;
  vec2 q = vec2(p.x * cos(0.14) - p.y * sin(0.14), p.x * sin(0.14) + p.y * cos(0.14));
  float heel = length((q - vec2(0.0, -0.5)) / vec2(0.3, 0.34));
  float ball = length((q - vec2(0.04, 0.22)) / vec2(0.4, 0.56));
  float f = min(heel, ball);
  float fill = smoothstep(1.0, 0.9, f);
  float rim = exp(-abs(f - 0.95) * 14.0);
  float glow = exp(-max(f - 1.0, 0.0) * 4.0) * 0.35;
  gl_FragColor = vec4(uColor * (fill * 0.55 + rim * 1.1 + glow) * uA, 1.0);
}`

const RING_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uR; uniform float uHalf; uniform vec3 uColor; uniform float uA; uniform float uWidth;
void main(){
  float r = length(vUv * 2.0 - 1.0) * uHalf;
  float d = abs(r - uR);
  float ring = smoothstep(uWidth, uWidth * 0.35, d) + exp(-d * 9.0) * 0.45;
  gl_FragColor = vec4(uColor * ring * uA, 1.0);
}`

const GLOW_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uColor; uniform float uA;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  vec2 q = max(abs(p) - 0.32, 0.0);
  float g = exp(-dot(q, q) * 9.0) * smoothstep(1.0, 0.6, max(abs(p.x), abs(p.y)));
  gl_FragColor = vec4(uColor * g * uA, 1.0);
}`

const BEAM_VERT = `varying float vY; varying float vFace; void main(){ vY = uv.y; vec3 n = normalize(normalMatrix * normal); vFace = abs(n.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const BEAM_FRAG = `
precision mediump float;
varying float vY; varying float vFace;
uniform vec3 uColor; uniform float uA;
void main(){ float a = (1.0 - vY) * (1.0 - vY) * (0.25 + 0.75 * vFace); gl_FragColor = vec4(uColor * a * uA, 1.0); }`

const POINT_VERT = `
attribute float aSize; attribute vec3 aColor;
varying vec3 vColor;
uniform float uScale;
void main(){
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const POINT_FRAG = `
precision mediump float;
varying vec3 vColor;
void main(){ vec2 c = gl_PointCoord - 0.5; float a = exp(-dot(c, c) * 18.0); gl_FragColor = vec4(vColor * a, 1.0); }`

function additive(fragmentShader, uniforms, vertexShader = TOP_VERT) {
  return new ShaderMaterial({
    vertexShader, fragmentShader, uniforms,
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  })
}

function labelTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const LABEL_MAX_PX = 228

/** Writes `text` into a label texture, shrunk to fit the tile when a language's word is long. */
function drawLabel(texture, text, color, font, size, y) {
  const c = texture.image
  const g = c.getContext('2d')
  g.clearRect(0, 0, c.width, c.height)
  g.font = `900 ${size}px ${font}`
  const width = g.measureText(text).width
  if (width > LABEL_MAX_PX) g.font = `900 ${Math.floor(size * LABEL_MAX_PX / width)}px ${font}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.shadowColor = color
  g.shadowBlur = 18
  g.fillStyle = '#ffffff'
  g.fillText(text, 128, y)
  texture.needsUpdate = true
}

// Camera framing per screen: zoom backs the camera away, lookY moves the grid down the screen to
// leave room for the text above it.
const VIEWS = {
  title: { zoom: 1.3, lookY: 1.3 },
  play: { zoom: 0.96, lookY: 0.68 },
  results: { zoom: 1.68, lookY: 0.5 },
}
// Camera moves between screens take this long, eased in and out, so nothing jumps.
const VIEW_SEC = 0.9
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
// Tile surface height above the group origin, where the rings, feet and text sit.
const TOP_Y = 0.2

const PARTICLES = 640
const SHOCKS = 10

export class Stage {
  constructor(canvas) {
    this.canvas = canvas
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.renderer = new WebGLRenderer({ canvas, antialias: dpr < 1.5, powerPreference: 'high-performance', alpha: false })
    this.renderer.setClearColor(0x04030c, 1)
    this.maxDpr = dpr
    this.dpr = dpr
    this.scene = new Scene()
    this.camera = new PerspectiveCamera(38, 16 / 9, 0.1, 120)
    this.lookAt = new Vector3(0, -0.2, 0.35)
    this.camBase = new Vector3()
    this.fit = 1
    this.zoom = VIEWS.title.zoom
    this.lookY = VIEWS.title.lookY
    this.view = VIEWS.title
    this.viewFrom = { zoom: this.zoom, lookY: this.lookY }
    this.viewT = VIEW_SEC
    this.tmpV = new Vector3()
    this.shake = 0
    this.pulse = 0
    this.time = 0
    this.mode = 'title'
    this.calm = false
    this.tmpColor = new Color()

    this.scene.add(new HemisphereLight(0x8fd8ff, 0x2a0b40, 0.9))
    const key = new DirectionalLight(0xffffff, 1.4)
    key.position.set(-3, 8, 5)
    this.scene.add(key)

    this.bgUniforms = { uTime: { value: 0 }, uAspect: { value: 16 / 9 }, uPulse: { value: 0 } }
    const bg = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ vertexShader: BG_VERT, fragmentShader: BG_FRAG, uniforms: this.bgUniforms, depthWrite: false, depthTest: false }))
    bg.frustumCulled = false
    bg.renderOrder = -10
    this.scene.add(bg)

    this.floorUniforms = { uScroll: { value: 0 }, uPulse: { value: 0 } }
    const floor = new Mesh(new PlaneGeometry(70, 70), additive(FLOOR_FRAG, this.floorUniforms, FLOOR_VERT))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -2.6
    floor.renderOrder = -5
    this.scene.add(floor)

    this.buildTiles()
    this.buildBursts()
    this.buildDust()
    this.buildFeet()
  }

  buildTiles() {
    const bodyGeo = new RoundedBoxGeometry(TILE, 0.34, TILE, 4, 0.16)
    const topGeo = new PlaneGeometry(TILE * 0.98, TILE * 0.98)
    topGeo.rotateX(-Math.PI / 2)
    const ringGeo = new PlaneGeometry(RING_START * 2 + 0.6, RING_START * 2 + 0.6)
    ringGeo.rotateX(-Math.PI / 2)
    const glowGeo = new PlaneGeometry(TILE * 2.1, TILE * 2.1)
    glowGeo.rotateX(-Math.PI / 2)
    const beamGeo = new CylinderGeometry(TILE * 0.36, TILE * 0.46, 3.2, 28, 1, true)
    beamGeo.translate(0, 1.6, 0)
    const blank = labelTexture()
    // The leave tile (results) and the rest square; their words come from setLabels.
    this.labels = { 1: labelTexture(), 5: labelTexture() }

    this.tiles = []
    this.grid = new Group()
    this.scene.add(this.grid)
    for (let cell = 1; cell <= 9; cell++) {
      const x = (cellCol(cell) - 1) * PITCH
      const z = (cellRow(cell) - 1) * PITCH
      const g = new Group()
      g.position.set(x, 0, z)
      const bodyMat = cell === HOME_CELL
        ? new MeshStandardMaterial({ color: 0x090b16, emissive: 0x05070d, roughness: 0.6, metalness: 0.3 })
        : new MeshStandardMaterial({ color: 0x0b0f24, emissive: 0x0a1a33, roughness: 0.35, metalness: 0.55 })
      const body = new Mesh(bodyGeo, bodyMat)
      g.add(body)
      const topU = {
        uColor: { value: COLORS.idle.clone() }, uGlow: { value: 0 }, uCharge: { value: 0 }, uPress: { value: 0 },
        uFlashColor: { value: COLORS.white.clone() }, uFlash: { value: 0 }, uHold: { value: 0 },
        uHoldColor: { value: COLORS.leave.clone() }, uLabel: { value: this.labels[cell] ?? blank }, uLabelA: { value: 0 },
      }
      const home = cell === HOME_CELL
      const top = new Mesh(topGeo, new ShaderMaterial({ vertexShader: TOP_VERT, fragmentShader: home ? HOME_FRAG : TOP_FRAG, uniforms: topU, transparent: true, depthWrite: false }))
      top.position.y = 0.175
      top.renderOrder = 2
      g.add(top)
      const glowU = { uColor: { value: COLORS.idle.clone() }, uA: { value: 0.2 } }
      const glow = new Mesh(glowGeo, additive(GLOW_FRAG, glowU))
      glow.visible = !home
      glow.position.y = -0.25
      glow.renderOrder = 1
      g.add(glow)
      const ringU = { uR: { value: RING_START }, uHalf: { value: RING_START + 0.3 }, uColor: { value: COLORS.charge.clone() }, uA: { value: 0 }, uWidth: { value: 0.07 } }
      const ring = new Mesh(ringGeo, additive(RING_FRAG, ringU))
      ring.position.y = 0.2
      ring.renderOrder = 3
      ring.visible = false
      g.add(ring)
      const beamU = { uColor: { value: COLORS.perfect.clone() }, uA: { value: 0 } }
      const beamMat = additive(BEAM_FRAG, beamU, BEAM_VERT)
      beamMat.side = DoubleSide
      const beam = new Mesh(beamGeo, beamMat)
      beam.visible = false
      beam.renderOrder = 4
      g.add(beam)
      this.grid.add(g)
      this.tiles.push({
        cell, group: g, body, bodyMat, topU, glowU, ring, ringU, beam, beamU,
        home, y: 0, vy: 0, held: false, glow: 0, flash: 0, beamA: 0, mood: COLORS.idle, ringWanted: false, ringAppear: 0,
      })
    }
  }

  buildBursts() {
    const geo = new BufferGeometry()
    this.pPos = new Float32Array(PARTICLES * 3)
    this.pCol = new Float32Array(PARTICLES * 3)
    this.pSize = new Float32Array(PARTICLES)
    this.pVel = new Float32Array(PARTICLES * 3)
    this.pLife = new Float32Array(PARTICLES)
    this.pMax = new Float32Array(PARTICLES)
    this.pBase = new Float32Array(PARTICLES * 3)
    this.pSize0 = new Float32Array(PARTICLES)
    this.pNext = 0
    geo.setAttribute('position', new BufferAttribute(this.pPos, 3))
    geo.setAttribute('aColor', new BufferAttribute(this.pCol, 3))
    geo.setAttribute('aSize', new BufferAttribute(this.pSize, 1))
    this.pointUniforms = { uScale: { value: 400 } }
    const points = new Points(geo, additive(POINT_FRAG, this.pointUniforms, POINT_VERT))
    points.frustumCulled = false
    points.renderOrder = 6
    this.scene.add(points)
    this.points = points

    const shockGeo = new PlaneGeometry(2, 2)
    shockGeo.rotateX(-Math.PI / 2)
    this.shocks = []
    for (let i = 0; i < SHOCKS; i++) {
      const u = { uR: { value: 0.5 }, uHalf: { value: 1 }, uColor: { value: COLORS.perfect.clone() }, uA: { value: 0 }, uWidth: { value: 0.06 } }
      const m = new Mesh(shockGeo, additive(RING_FRAG, u))
      m.visible = false
      m.renderOrder = 5
      this.scene.add(m)
      this.shocks.push({ mesh: m, u, life: 0, max: 1, size: 1 })
    }
    this.shockNext = 0
  }

  buildDust() {
    const n = 220
    const geo = new BufferGeometry()
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const size = new Float32Array(n)
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rnd() - 0.5) * 26
      pos[i * 3 + 1] = -2.5 + rnd() * 8
      pos[i * 3 + 2] = (rnd() - 0.5) * 20 - 3
      const c = rnd() < 0.5 ? COLORS.idle : COLORS.charge
      const k = 0.18 + rnd() * 0.25
      col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k
      size[i] = 0.05 + rnd() * 0.1
    }
    geo.setAttribute('position', new BufferAttribute(pos, 3))
    geo.setAttribute('aColor', new BufferAttribute(col, 3))
    geo.setAttribute('aSize', new BufferAttribute(size, 1))
    this.dust = new Points(geo, additive(POINT_FRAG, this.pointUniforms, POINT_VERT))
    this.dust.frustumCulled = false
    this.scene.add(this.dust)
  }

  buildFeet() {
    const geo = new PlaneGeometry(0.62, 0.92)
    geo.rotateX(-Math.PI / 2)
    this.feet = []
    for (const side of [-1, 1]) {
      const u = { uA: { value: 0 }, uSide: { value: side }, uColor: { value: new Color('#bff6ff') } }
      const m = new Mesh(geo, additive(FOOT_FRAG, u))
      m.visible = false
      m.renderOrder = 7
      this.scene.add(m)
      this.feet.push({ mesh: m, u, side })
    }
  }

  /**
   * Places demo foot i (0 left, 1 right) on its way from one cell to another; k is 0 at `from`
   * and 1 at `to`, lifted in an arc between. The home cell puts the foot on its side of home.
   */
  setFoot(i, from, to, k, alpha) {
    const f = this.feet[i]
    f.mesh.visible = alpha > 0.001
    f.u.uA.value = alpha
    if (!f.mesh.visible) return
    const e = k * k * (3 - 2 * k)
    const fx = from === HOME_CELL ? f.side * 0.3 : (cellCol(from) - 1) * PITCH
    const fz = from === HOME_CELL ? 0.05 : (cellRow(from) - 1) * PITCH
    const tx = to === HOME_CELL ? f.side * 0.3 : (cellCol(to) - 1) * PITCH
    const tz = to === HOME_CELL ? 0.05 : (cellRow(to) - 1) * PITCH
    const lift = Math.sin(Math.PI * k) * 0.85
    f.mesh.position.set(fx + (tx - fx) * e, TOP_Y + 0.05 + lift, fz + (tz - fz) * e)
    const s = 1 + lift * 0.18
    f.mesh.scale.set(s, 1, s)
  }

  /** Writes the screen position of a tile's centre into out.x, out.y (0..1, top left origin). */
  project(cell, out) {
    const t = this.tiles[cell - 1]
    const v = this.tmpV.set(t.group.position.x, t.group.position.y + TOP_Y, t.group.position.z)
    v.project(this.camera)
    out.x = (v.x + 1) / 2
    out.y = (1 - v.y) / 2
    return out
  }

  /** The words on the leave tile and the rest square, in the font of the language shown. */
  setLabels(leave, home, font) {
    drawLabel(this.labels[1], leave, '#ff8a3d', font, 96, 132)
    drawLabel(this.labels[5], home, '#6f8cff', font, 58, 196)
  }

  /**
   * Calm hits (the system's reduced-motion setting): no camera shake, softer tile flashes, no
   * light beam and about a third of the sparks.
   */
  setCalm(calm) { this.calm = calm }

  /** The rank reveal: a shock wave and a burst from every outer tile. */
  celebrate(color) {
    const sparks = this.calm ? 5 : 14
    for (const t of this.tiles) {
      if (t.home) continue
      t.flash = this.calm ? 0.5 : 1
      t.topU.uFlashColor.value.copy(color)
      t.vy -= 3
      const x = t.group.position.x
      const z = t.group.position.z
      this.spawnShock(x, z, color, 1.6, 0.7)
      for (let i = 0; i < sparks; i++) {
        const a = Math.random() * Math.PI * 2
        const sp = 1.5 + Math.random() * 3
        this.spawnParticle(x, 0.3, z, Math.cos(a) * sp, 3 + Math.random() * 5, Math.sin(a) * sp, i % 2 ? color : COLORS.white, 0.18 + Math.random() * 0.2, 0.7 + Math.random() * 0.5)
      }
    }
    if (!this.calm) this.shake = Math.min(0.26, this.shake + 0.18)
  }

  resize(width, height) {
    this.width = width
    this.height = height
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(width, height, false)
    const aspect = width / height
    this.camera.aspect = aspect
    // Keep the whole grid in view with room for the side columns: on narrow screens back away.
    this.fit = Math.max(1, 1.85 / aspect)
    this.camera.fov = 36
    this.camera.updateProjectionMatrix()
    this.bgUniforms.uAspect.value = aspect
    this.pointUniforms.uScale.value = (height * this.dpr) / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
  }

  setPixelRatio(dpr) {
    this.dpr = dpr
    this.resize(this.width, this.height)
  }

  tile(cell) { return this.tiles[cell - 1] }

  setView(name) {
    const next = VIEWS[name] ?? VIEWS.play
    if (next === this.view) return
    this.view = next
    this.viewFrom.zoom = this.zoom
    this.viewFrom.lookY = this.lookY
    this.viewT = 0
  }

  /** progress 1 → 0 while the ring closes; 0 is the target moment. late > 0 after the target. */
  setRing(cell, progress, late, color) {
    const t = this.tiles[cell - 1]
    t.ringWanted = true
    const p = Math.max(0, progress)
    t.ringU.uR.value = RING_END + (RING_START - RING_END) * p
    const near = 1 - p
    // Fades in over the first eighth of its approach instead of appearing at full strength.
    const appear = Math.min(1, near * 8)
    t.ringU.uA.value = late > 0 ? Math.max(0, 1 - late * 6) * 1.6 : (0.35 + 1.25 * near * near) * appear
    t.ringU.uWidth.value = 0.05 + 0.05 * near
    t.ringU.uColor.value.copy(color || COLORS.charge).lerp(COLORS.white, near * near * 0.45)
    t.topU.uCharge.value = Math.max(t.topU.uCharge.value, near * near)
  }

  /** Tile mood for the current screen: base colour and how strongly it glows. */
  setMood(cell, color, glow) {
    const t = this.tiles[cell - 1]
    t.mood = color
    t.moodGlow = glow
  }

  setLabel(cell, alpha) { this.tiles[cell - 1].topU.uLabelA.value = alpha }

  setHold(cell, value) { this.tiles[cell - 1].topU.uHold.value = value }

  press(cell, strength) {
    const t = this.tiles[cell - 1]
    if (t.home) return
    t.vy -= 2.2 + 2.4 * strength
    t.flash = Math.max(t.flash, this.calm ? 0.2 : 0.35)
    t.topU.uFlashColor.value.copy(COLORS.white)
  }

  hit(cell, grade, strength) {
    const t = this.tiles[cell - 1]
    const color = grade === 'perfect' ? COLORS.perfect : grade === 'good' ? COLORS.good : COLORS.miss
    t.flash = this.calm ? 0.45 : 1
    t.topU.uFlashColor.value.copy(color)
    if (grade === 'miss') return
    const s = 0.6 + 0.8 * strength
    if (!this.calm) {
      t.beamA = grade === 'perfect' ? 0.75 : 0.5
      t.beamU.uColor.value.copy(color)
    }
    const x = t.group.position.x
    const z = t.group.position.z
    this.spawnShock(x, z, color, 0.95 * s, 0.4)
    if (grade === 'perfect' && !this.calm) this.spawnShock(x, z, COLORS.idle, 1.35 * s, 0.5)
    const count = Math.round((grade === 'perfect' ? 46 : 26) * s * (this.calm ? 0.35 : 1))
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = (1.8 + Math.random() * 3.6) * s
      const up = 2.5 + Math.random() * 5.5 * s
      const c = i % 3 === 0 ? COLORS.white : i % 3 === 1 ? color : COLORS.idle
      this.spawnParticle(x, 0.3, z, Math.cos(a) * sp, up, Math.sin(a) * sp, c, 0.16 + Math.random() * 0.2 * s, 0.5 + Math.random() * 0.5)
    }
  }

  missFlash(cell) {
    const t = this.tiles[cell - 1]
    t.flash = this.calm ? 0.45 : 0.9
    t.topU.uFlashColor.value.copy(COLORS.miss)
  }

  spawnShock(x, z, color, size, life) {
    const s = this.shocks[this.shockNext]
    this.shockNext = (this.shockNext + 1) % SHOCKS
    s.mesh.position.set(x, 0.22, z)
    s.u.uColor.value.copy(color)
    s.life = 0
    s.max = life
    s.size = size
    s.mesh.visible = true
  }

  spawnParticle(x, y, z, vx, vy, vz, color, size, life) {
    const i = this.pNext
    this.pNext = (this.pNext + 1) % PARTICLES
    this.pPos[i * 3] = x; this.pPos[i * 3 + 1] = y; this.pPos[i * 3 + 2] = z
    this.pVel[i * 3] = vx; this.pVel[i * 3 + 1] = vy; this.pVel[i * 3 + 2] = vz
    this.pBase[i * 3] = color.r; this.pBase[i * 3 + 1] = color.g; this.pBase[i * 3 + 2] = color.b
    this.pSize0[i] = size
    this.pLife[i] = life
    this.pMax[i] = life
  }

  beat(strength = 1) { this.pulse = Math.max(this.pulse, strength) }

  /** dt in seconds; held(cell) tells whether a foot is on the cell right now. */
  update(dt, held) {
    this.time += dt
    const time = this.time
    this.pulse = Math.max(0, this.pulse - dt * 3.2)
    this.bgUniforms.uTime.value = time
    this.bgUniforms.uPulse.value = this.pulse
    this.floorUniforms.uScroll.value = time * 0.9
    this.floorUniforms.uPulse.value = this.pulse

    for (let i = 0; i < 9; i++) {
      const t = this.tiles[i]
      if (t.home) {
        t.group.position.y = -0.12 + Math.sin(time * 1.3 + i * 0.7) * 0.03
        continue
      }
      const isHeld = held(t.cell)
      // Spring toward the rest height, or pressed down while a foot is on the tile.
      // A closing ring lifts its tile a little (anticipation); a foot presses it down.
      const rest = isHeld ? -0.16 : 0.07 * t.topU.uCharge.value
      t.vy += ((rest - t.y) * 260 - t.vy * 18) * dt
      t.y += t.vy * dt
      t.group.position.y = t.y + Math.sin(time * 1.3 + i * 0.7) * 0.03
      t.flash = Math.max(0, t.flash - dt * 3.2)
      t.topU.uFlash.value = t.flash
      t.topU.uPress.value += ((isHeld ? 1 : 0) - t.topU.uPress.value) * Math.min(1, dt * 20)
      const glowTarget = (t.moodGlow ?? 0.25) + (isHeld ? 0.6 : 0)
      t.glow += (glowTarget - t.glow) * Math.min(1, dt * 10)
      t.topU.uGlow.value = t.glow + this.pulse * 0.25
      t.topU.uColor.value.lerp(t.mood, Math.min(1, dt * 8))
      t.glowU.uColor.value.copy(t.topU.uColor.value)
      t.glowU.uA.value = 0.16 + t.glow * 0.5 + t.flash * 0.9 + t.topU.uCharge.value * 0.6
      t.ring.visible = t.ringWanted
      if (!t.ringWanted) t.topU.uCharge.value = Math.max(0, t.topU.uCharge.value - dt * 4)
      t.ringWanted = false
      if (t.beamA > 0) {
        t.beamA = Math.max(0, t.beamA - dt * 2.4)
        t.beam.visible = t.beamA > 0
        t.beamU.uA.value = t.beamA
        t.beam.scale.set(1 + (0.75 - t.beamA) * 0.4, 0.5 + t.beamA * 0.8, 1 + (0.75 - t.beamA) * 0.4)
      }
    }

    for (let i = 0; i < SHOCKS; i++) {
      const s = this.shocks[i]
      if (!s.mesh.visible) continue
      s.life += dt
      const k = s.life / s.max
      if (k >= 1) { s.mesh.visible = false; continue }
      const e = 1 - (1 - k) * (1 - k)
      const r = 0.4 + e * s.size
      s.mesh.scale.set(r + 0.4, 1, r + 0.4)
      s.u.uHalf.value = r + 0.4
      s.u.uR.value = r
      s.u.uA.value = (1 - k) * 1.6
    }

    const drag = Math.exp(-dt * 2.4)
    for (let i = 0; i < PARTICLES; i++) {
      if (this.pLife[i] <= 0) { this.pSize[i] = 0; continue }
      this.pLife[i] -= dt
      const k = Math.max(0, this.pLife[i] / this.pMax[i])
      const j = i * 3
      this.pVel[j] *= drag; this.pVel[j + 1] = this.pVel[j + 1] * drag - 9 * dt; this.pVel[j + 2] *= drag
      this.pPos[j] += this.pVel[j] * dt; this.pPos[j + 1] += this.pVel[j + 1] * dt; this.pPos[j + 2] += this.pVel[j + 2] * dt
      this.pCol[j] = this.pBase[j] * k * 1.4; this.pCol[j + 1] = this.pBase[j + 1] * k * 1.4; this.pCol[j + 2] = this.pBase[j + 2] * k * 1.4
      this.pSize[i] = this.pSize0[i] * (0.4 + k)
    }
    const geo = this.points.geometry
    geo.attributes.position.needsUpdate = true
    geo.attributes.aColor.needsUpdate = true
    geo.attributes.aSize.needsUpdate = true

    this.dust.position.y = Math.sin(time * 0.05) * 0.8
    this.dust.rotation.y = time * 0.01

    this.viewT = Math.min(VIEW_SEC, this.viewT + dt)
    const e = easeInOut(this.viewT / VIEW_SEC)
    this.zoom = this.viewFrom.zoom + (this.view.zoom - this.viewFrom.zoom) * e
    this.lookY = this.viewFrom.lookY + (this.view.lookY - this.viewFrom.lookY) * e
    const k = this.fit * this.zoom
    this.camBase.set(0, 8.4 * k, 7.6 * k)
    this.lookAt.y = -0.2 + this.lookY
    // Idle camera drift, plus a short shake at the rank reveal only: the board is what the player
    // reads, so a hit never moves it. The shake follows two fast sines, not a new random offset
    // every frame, which shimmers.
    this.shake = Math.max(0, this.shake - dt * 0.9)
    const sh = this.shake * this.shake * 2
    this.camera.position.set(
      this.camBase.x + Math.sin(time * 0.23) * 0.35 + Math.sin(time * 37) * sh,
      this.camBase.y + Math.sin(time * 0.31) * 0.18 + Math.sin(time * 43 + 1.3) * sh,
      this.camBase.z + Math.cos(time * 0.19) * 0.22,
    )
    this.camera.lookAt(this.lookAt)
  }

  render() { this.renderer.render(this.scene, this.camera) }

  /** The demo feet rest at home. */
  hideFeet() { for (let i = 0; i < 2; i++) this.setFoot(i, HOME_CELL, HOME_CELL, 0, 0) }

  markTexturesDirty() {
    for (const t of Object.values(this.labels)) t.needsUpdate = true
  }
}
