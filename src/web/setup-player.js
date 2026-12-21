// Plays the steps of a layout's pad-setup.json the way a compatible app's lobby does before the
// game starts: the tiles leave the assembled grid, pieces move and turn as one, the phone comes in
// front of the mat in the last step and the players' feet show where each group stands. Steps
// advance by themselves and start over after the last; a person may pause or pick a step. Every
// text from the project is put on the page with textContent. Used by the preview's set-up page and
// by the dashboard.
import { JOINT_TILE, sensor, svgElement, TILE_ANGLES, tileTone } from './mat-tile.js'
import { appStepText, CELL_KEYS, DEVICE_HEIGHT, DEVICE_KEY, DEVICE_WIDTH, isBlankKey, preferredLanguage, setupFrames, stepLanguages, stepText, TILE_KEYS } from './setup-frames.js'

const DURATIONS = [4600, 4800, 6200]
const MOVE_MS = 900
const STAGGER_MS = 110
const FADE_MS = 500
const FADED = 0.35
const KEYS = [...TILE_KEYS, DEVICE_KEY]
const HIDDEN = Object.freeze({ x: 0, y: 0, tilt: 0, opacity: 0 })
const DISTANCE_LABEL = '1–2 m'

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tilt: a.tilt + (b.tilt - a.tilt) * t, opacity: a.opacity + (b.opacity - a.opacity) * t })
const shown = (p, opacity = 1) => ({ x: p.x, y: p.y, tilt: p.tilt, opacity })

function el(doc, tag, className, text) {
  const node = doc.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

// One footprint pair, centred on the point between the feet.
function feetNode(doc, foot) {
  const g = svgElement(doc, 'g', { class: `mp-feet mp-seat-${foot.group % 4}`, transform: `translate(${foot.x} ${foot.y})` })
  for (const side of [-1, 1]) {
    g.append(svgElement(doc, 'path', {
      d: 'M0 -17 C7 -17 9 -9 9 -3 C9 4 6 7 6 12 C6 16 3 18 0 18 C-3 18 -6 16 -6 12 C-6 7 -9 4 -9 -3 C-9 -9 -7 -17 0 -17 Z',
      transform: `translate(${side * 11} 0) rotate(${side * 6})`,
    }))
  }
  return g
}

function deviceNode(doc) {
  const g = svgElement(doc, 'g', { class: 'mp-device' })
  g.append(
    svgElement(doc, 'rect', { class: 'mp-device-body', x: 0, y: 0, width: DEVICE_WIDTH, height: DEVICE_HEIGHT, rx: 14 }),
    svgElement(doc, 'rect', { class: 'mp-device-screen', x: 12, y: 10, width: DEVICE_WIDTH - 24, height: DEVICE_HEIGHT - 20, rx: 6 }),
    svgElement(doc, 'circle', { class: 'mp-device-dot', cx: DEVICE_WIDTH / 2, cy: DEVICE_HEIGHT - 5, r: 2.4 }),
  )
  return g
}

// A tile: its seat's outline, the mat and, on a sensing tile, the sensor with its arrow.
function tileNode(doc, key, seat, outlines) {
  const g = svgElement(doc, 'g', { class: 'mp-tile', 'data-key': key })
  if (seat !== undefined && outlines) g.append(svgElement(doc, 'path', { class: `mp-outline mp-seat-${seat % 4}`, d: JOINT_TILE }))
  const index = Number(key) - 1
  const body = svgElement(doc, 'g', { class: `ag-tile ag-tile--${isBlankKey(key) ? 'blank' : tileTone(index)}` })
  body.append(svgElement(doc, 'path', { class: 'ag-mat', d: JOINT_TILE }))
  if (!isBlankKey(key)) body.append(sensor(doc, TILE_ANGLES[index]))
  g.append(body)
  return g
}

/**
 * steps: one layout's steps from pad-setup.json (judged by the package rules); groups: the
 * layout's groups ({ cells: { name: cell } }), which decide each tile's outline colour; seats: how
 * many of the groups take a player (the game's most players, at most the groups): as in the app's
 * lobby only their tiles are outlined, and the tiles of the other groups and the sensing tiles no
 * group has are drawn at FADED opacity; preferred: the browser's language tags
 * (navigator.languages), which stand for the app's language: each step shows its text as the app
 * picks it in that language, until a language is chosen on the page, which then applies to every
 * step. Returns { node, goTo(step, { instant }), pause(), play(), destroy() }.
 */
export function createSetupPlayer(doc, { steps, groups = [], seats = groups.length, preferred = [], reduceMotion = false }) {
  const frames = setupFrames(steps)
  const languages = stepLanguages(steps)
  const app = preferredLanguage(preferred)
  let chosen = null
  const seatOf = new Map()
  groups.forEach((g, i) => { if (i < seats) for (const cell of Object.values(g.cells ?? {})) seatOf.set(String(cell), i) })
  const faded = new Set(CELL_KEYS.filter((key) => key !== '5' && !seatOf.has(key)))
  const outlines = groups.length > 1

  const node = el(doc, 'div', 'mp-setup')
  const floor = el(doc, 'div', 'mp-setup-floor')
  const svg = svgElement(doc, 'svg', { class: 'mp-setup-svg', role: 'img', preserveAspectRatio: 'xMidYMid meet' })
  const distanceLayer = svgElement(doc, 'g', { class: 'mp-overlay' })
  const tilesLayer = svgElement(doc, 'g')
  const feetLayer = svgElement(doc, 'g', { class: 'mp-overlay' })
  const tiles = new Map()
  for (const key of TILE_KEYS) {
    const t = tileNode(doc, key, seatOf.get(key), outlines)
    tiles.set(key, t)
    tilesLayer.append(t)
  }
  const device = deviceNode(doc)
  tiles.set(DEVICE_KEY, device)
  svg.append(distanceLayer, tilesLayer, device, feetLayer)
  floor.append(svg)

  const side = el(doc, 'div', 'mp-setup-side')
  const where = el(doc, 'p', 'mp-setup-where')
  const title = el(doc, 'h3', 'mp-setup-title')
  const body = el(doc, 'p', 'mp-setup-body')
  const dots = el(doc, 'div', 'mp-setup-dots')
  const bar = el(doc, 'progress', 'mp-setup-bar')
  bar.max = 1
  bar.value = 0
  const dotButtons = frames.map((_, i) => {
    const b = el(doc, 'button', 'mp-setup-dot', String(i + 1))
    b.type = 'button'
    b.setAttribute('aria-label', `Step ${i + 1}`)
    b.addEventListener('click', () => { goTo(i); paint() })
    dots.append(b)
    return b
  })
  dots.append(bar)
  const controls = el(doc, 'div', 'mp-setup-controls')
  const toggle = el(doc, 'button', 'mp-setup-toggle')
  toggle.type = 'button'
  toggle.addEventListener('click', () => { if (playing) pause(); else play() })
  controls.append(toggle)
  if (languages.length > 1) {
    const label = el(doc, 'label', 'mp-setup-lang', 'Text: ')
    const select = el(doc, 'select')
    const auto = el(doc, 'option', null, `app language (${app})`)
    auto.value = ''
    select.append(auto)
    for (const tag of languages) {
      const option = el(doc, 'option', null, tag)
      option.value = tag
      select.append(option)
    }
    select.value = ''
    select.addEventListener('change', () => { chosen = select.value === '' ? null : select.value; writeText() })
    label.append(select)
    controls.append(label)
  }
  side.append(where, title, body, dots, controls)
  node.append(floor, side)

  const poses = new Map(KEYS.map((k) => [k, HIDDEN]))
  let step = 0
  let stepTime = 0
  let playing = !reduceMotion
  let tween = null
  let overlay = 1
  let view = frames[0].view
  let raf = null
  let last = null
  let gone = false
  let attached = false

  function writeText() {
    const frame = steps[step]
    const text = chosen === null ? appStepText(frame.text, app) : stepText(frame.text, chosen)
    where.textContent = `Set up the mats · step ${step + 1} of ${frames.length}`
    title.textContent = text.title
    body.textContent = text.body
    svg.setAttribute('aria-label', `${text.title}. ${text.body}`)
    dotButtons.forEach((b, i) => b.setAttribute('aria-current', String(i === step)))
  }

  function drawOverlay() {
    const frame = frames[step]
    distanceLayer.replaceChildren()
    feetLayer.replaceChildren()
    if (frame.distance) {
      const d = frame.distance
      const label = svgElement(doc, 'text', { class: 'mp-distance-label', x: d.x1 + 18, y: (d.y1 + d.y2) / 2 + 9 })
      label.textContent = DISTANCE_LABEL
      distanceLayer.append(svgElement(doc, 'line', { class: 'mp-distance', x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2 }), label)
    }
    for (const foot of frame.feet) feetLayer.append(feetNode(doc, foot))
  }

  function goTo(i, { instant = false } = {}) {
    step = Math.max(0, Math.min(frames.length - 1, i))
    stepTime = 0
    const frame = frames[step]
    const start = new Map()
    const end = new Map()
    for (const key of KEYS) {
      let from = poses.get(key)
      const authored = frame.from?.get(key)
      if (authored) from = shown(authored)
      const p = frame.poses.get(key)
      if (!p) end.set(key, { ...from, opacity: 0 })
      else {
        end.set(key, shown(p))
        if (from.opacity === 0 && !authored) from = shown(frame.enter.get(key) ?? p, 0)
      }
      start.set(key, from)
    }
    view = frame.view
    writeText()
    drawOverlay()
    if (instant || reduceMotion) {
      tween = null
      for (const [key, p] of end) poses.set(key, p)
      overlay = 1
    } else {
      const delay = new Map(frame.order.map((key, n) => [key, n * STAGGER_MS]))
      const total = (frame.order.length ? STAGGER_MS * (frame.order.length - 1) : 0) + MOVE_MS
      if (frame.from) for (const [key, p] of frame.from) poses.set(key, shown(p))
      tween = { start, end, delay, total, time: 0 }
      overlay = 0
    }
    run()
  }

  function paint() {
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`)
    for (const [key, node] of tiles) {
      const p = poses.get(key)
      if (p.opacity <= 0.001) { node.setAttribute('visibility', 'hidden'); continue }
      node.setAttribute('visibility', 'visible')
      node.setAttribute('transform', `translate(${p.x} ${p.y})${p.tilt ? ` rotate(${p.tilt} 50 50)` : ''}`)
      node.setAttribute('opacity', String(Math.round(p.opacity * (faded.has(key) ? FADED : 1) * 1000) / 1000))
    }
    for (const layer of [distanceLayer, feetLayer]) layer.setAttribute('opacity', String(Math.round(overlay * 1000) / 1000))
    bar.value = playing && !reduceMotion ? clamp01(stepTime / DURATIONS[Math.min(step, DURATIONS.length - 1)]) : 0
    toggle.textContent = playing && !reduceMotion ? 'Pause' : 'Play'
    toggle.disabled = reduceMotion
    node.dataset.step = String(step + 1)
    node.dataset.moving = String(tween !== null)
  }

  function tick(now) {
    raf = null
    if (gone) return
    // Not on the page yet: wait for it. Taken off the page (another view): stop for good.
    if (!node.isConnected) {
      last = null
      if (!attached) raf = doc.defaultView.requestAnimationFrame(tick)
      else gone = true
      return
    }
    attached = true
    const dt = last === null ? 0 : Math.min(100, now - last)
    last = now
    if (tween) {
      tween.time += dt
      for (const key of KEYS) {
        const t = clamp01((tween.time - (tween.delay.get(key) ?? 0)) / MOVE_MS)
        poses.set(key, lerp(tween.start.get(key), tween.end.get(key), ease(t)))
      }
      overlay = clamp01((tween.time - tween.total) / FADE_MS)
      if (tween.time >= tween.total + FADE_MS) { tween = null; overlay = 1 }
    }
    if (playing && !reduceMotion) {
      stepTime += dt
      if (stepTime >= DURATIONS[Math.min(step, DURATIONS.length - 1)]) { goTo((step + 1) % frames.length); return paint() }
    }
    paint()
    run()
  }

  function run() {
    if (gone || raf !== null) return
    if (!tween && !(playing && !reduceMotion)) { last = null; return }
    raf = doc.defaultView.requestAnimationFrame(tick)
  }

  function play() {
    if (reduceMotion) return
    playing = true
    stepTime = 0
    run()
    paint()
  }

  function pause() {
    playing = false
    paint()
  }

  goTo(0)
  paint()
  return {
    node,
    goTo(i, options) { goTo(i, options); paint() },
    play,
    pause,
    destroy() {
      gone = true
      if (raf !== null) doc.defaultView.cancelAnimationFrame(raf)
    },
  }
}
