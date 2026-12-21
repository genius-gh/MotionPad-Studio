// The steps a pad-setup.json gives one layout, as the frames a compatible app's lobby plays them:
// where each tile ends in each step, the assembled 3x3 grid the first step starts from, the phone
// in front of the mat in the last step, and one view of the floor that every step shares. No DOM,
// so the preview, the dashboard and the tests use the same numbers.
//
// Units: a tile is TILE wide; the origin is the top-left corner of cell 1 in the assembled grid
// and y grows away from the phone. A pose is the top-left corner of a tile's box and the angle
// (clockwise, degrees) the tile is turned by about the middle of that box.

export const TILE = 100
export const DEVICE_KEY = 'dev'
export const DEVICE_WIDTH = 140
export const DEVICE_HEIGHT = 92
// The gap between the mat and the phone, how far the phone slides in from, the margin round the
// view and the room the distance label needs beside its line.
const DEVICE_GAP = 110
const DEVICE_RISE = 65
const MARGIN = 30
const LABEL_ROOM = 90

export const CELL_KEYS = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
export const SPARE_KEYS = Object.freeze(['b1', 'b2', 'b3'])
export const TILE_KEYS = Object.freeze([...CELL_KEYS, ...SPARE_KEYS])

/** Tiles without a sensor: the centre one and the spares. */
export const isBlankKey = (key) => key === '5' || SPARE_KEYS.includes(key)

/** [left, top, right, bottom] of the square a pose covers, turned. */
export function poseBounds(p) {
  const a = (p.tilt * Math.PI) / 180
  const half = (TILE / 2) * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)))
  const cx = p.x + TILE / 2
  const cy = p.y + TILE / 2
  return [cx - half, cy - half, cx + half, cy + half]
}

export const gridPoses = () => new Map(CELL_KEYS.map((key, i) => [key, { x: (i % 3) * TILE, y: Math.floor(i / 3) * TILE, tilt: 0 }]))

/** Where every tile of a step lies. A piece turns about `at`, the centre of its [0, 0] tile. */
function piecePoses(step) {
  const out = new Map()
  for (const piece of step.pieces) {
    const turn = piece.turn ?? 0
    const a = (turn * Math.PI) / 180
    const c = Math.cos(a)
    const s = Math.sin(a)
    for (const [key, [dx, dy]] of Object.entries(piece.tiles)) {
      out.set(key, { x: (piece.at[0] + dx * c - dy * s) * TILE, y: (piece.at[1] + dx * s + dy * c) * TILE, tilt: turn })
    }
  }
  return out
}

const samePlace = (a, b) => a !== undefined && a.x === b.x && a.y === b.y && a.tilt === b.tilt

/**
 * The frames of a layout's steps (pad-setup.json, already judged by the package rules). Each frame:
 * { poses: Map<key, pose> (a tile not in it fades out), from: Map | null (where tiles start
 * instead of where they are), enter: Map (where a tile that was hidden slides in from), order
 * (keys that move one after the other), feet: [{ x, y, group }] (the point between the feet),
 * distance: { x1, y1, x2, y2 } | null (the dashed line from the phone to the mat), view }.
 */
export function setupFrames(steps) {
  const poses = steps.map(piecePoses)
  const start = gridPoses()
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const step of [start, ...poses]) {
    for (const p of step.values()) {
      const [l, t, r, b] = poseBounds(p)
      left = Math.min(left, l)
      top = Math.min(top, t)
      right = Math.max(right, r)
      bottom = Math.max(bottom, b)
    }
  }
  let lastLeft = Infinity
  let lastRight = -Infinity
  for (const p of poses.at(-1).values()) {
    const [l, , r] = poseBounds(p)
    lastLeft = Math.min(lastLeft, l)
    lastRight = Math.max(lastRight, r)
  }
  const device = { x: (lastLeft + lastRight) / 2 - DEVICE_WIDTH / 2, y: top - DEVICE_GAP - DEVICE_HEIGHT, tilt: 0 }
  const middle = device.x + DEVICE_WIDTH / 2
  const distance = { x1: middle, y1: device.y + DEVICE_HEIGHT + 8, x2: middle, y2: top - 12 }
  const viewLeft = Math.min(left, middle - LABEL_ROOM)
  const viewRight = Math.max(right, middle + LABEL_ROOM)
  const view = { x: viewLeft - MARGIN, y: device.y - DEVICE_RISE - MARGIN, width: viewRight - viewLeft + 2 * MARGIN, height: bottom - device.y + DEVICE_RISE + 2 * MARGIN }
  const last = steps.length - 1
  return steps.map((step, i) => ({
    poses: i === last ? new Map([...poses[i], [DEVICE_KEY, device]]) : poses[i],
    from: i === 0 ? start : null,
    enter: i === last ? new Map([[DEVICE_KEY, { x: device.x, y: device.y - DEVICE_RISE, tilt: 0 }]]) : new Map(),
    // Tiles leave the grid one after the other; after that a piece moves and turns as one.
    order: i === 0 ? [...poses[0]].filter(([key, p]) => !samePlace(start.get(key), p)).map(([key]) => key) : [],
    feet: (step.feet ?? []).map(([x, y, group]) => ({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2, group })),
    distance: i === last ? distance : null,
    view,
  }))
}

const lower = (tag) => String(tag).toLowerCase()

/**
 * Which of the app's four languages ('zh-Hant', 'zh-Hans', 'en', 'ja') a language tag names, as
 * the app maps it, or null for any other language. For Chinese a script subtag decides (a region
 * does not override it); with none, TW, HK and MO are Traditional and anything else Simplified.
 */
export function appLanguage(tag) {
  const parts = lower(tag).split(/[-_]/).filter((p) => p !== '')
  if (parts[0] === 'en' || parts[0] === 'ja') return parts[0]
  if (parts[0] !== 'zh') return null
  let script = null
  let region = null
  for (const p of parts.slice(1)) {
    // A single character starts an extension or private-use section.
    if (p.length === 1) break
    if (/^[a-z]{4}$/.test(p)) script ??= p
    else if (/^([a-z]{2}|\d{3})$/.test(p)) region ??= p
  }
  if (script === 'hant') return 'zh-Hant'
  if (script === 'hans') return 'zh-Hans'
  return ['tw', 'hk', 'mo'].includes(region) ? 'zh-Hant' : 'zh-Hans'
}

const inLanguage = (tags, language) => tags.find((t) => appLanguage(t) === language)

/**
 * The text of a step in a language tag chosen on the page: the author's text in that tag, else in
 * a tag of the same app language, else in English, else the first one written.
 */
export function stepText(text, tag) {
  const tags = Object.keys(text)
  const language = appLanguage(tag)
  const chosen = tags.find((t) => lower(t) === lower(tag)) ?? (language && inLanguage(tags, language)) ?? inLanguage(tags, 'en') ?? tags[0]
  return text[chosen]
}

/** Every language tag the steps are written in, in the order they first appear. */
export function stepLanguages(steps) {
  const out = []
  for (const step of steps) for (const tag of Object.keys(step.text)) if (!out.includes(tag)) out.push(tag)
  return out
}

/** The app's language for the preferred tags (navigator.languages): the first that names one of its four, else English. */
export function preferredLanguage(preferred = []) {
  return preferred.map(appLanguage).find((l) => l !== null) ?? 'en'
}

/**
 * The text of a step as the app shows it in one of its four languages: the first tag written in
 * that language, else in English, else the first one written. The app picks for each step on its
 * own, so two steps may show different tags.
 */
export function appStepText(text, language) {
  const tags = Object.keys(text)
  return text[inLanguage(tags, language) ?? inLanguage(tags, 'en') ?? tags[0]]
}
