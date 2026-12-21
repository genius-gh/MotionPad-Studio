// pad-setup.json: the steps Play's lobby shows to lay out a custom mat layout, and the manifest
// fields that go with it (minPlay, formatVersion 2, padSetup). Play judges the same file with the
// same vectors (test/fixtures/pad-setup/vectors.json), so a reason names the layout, the step, the
// piece and the tile in words Play can repeat.
//
// Geometry. Each tile is a 1x1 square around its centre; y grows away from the phone, so a
// positive turn is clockwise seen from above with the phone at the top. A piece turns about `at`,
// the centre of its [0, 0] tile, and not about the middle of its tiles:
// - `at` then means the same point at every turn, so a step that only turns a piece keeps it in
//   place, and feet written at `at` stay on that tile.
// - The middle of the tiles moves when a step adds or removes a tile of the piece; the same `at`
//   and `turn` would then put every other tile somewhere else.
// - That is why a piece must have a tile at [0, 0]: the point it turns about is on the piece.
//
// Rotated corners come from cos and sin, so two pieces that only touch can come out a hair apart
// either way. Edges and corners that touch are not an overlap: two tiles overlap when they go
// deeper into each other than OVERLAP_EPSILON along every separating axis (a depth, not an area).
// Feet are moved FOOT_PROBE along the four diagonals of the piece's own turned frame and each moved
// point must be on a tile, so a point on an edge shared by two tiles of the piece counts and a
// point on its outline does not. Play has to use the same two numbers, measured the same way.
import { readFileSync } from 'node:fs'
import { parseStrictJson, StrictJsonError } from './json-strict.js'
import { padProblem, PRESETS } from './pad.js'
import { languagesProblem, LIMITS, MAX_LANGUAGES } from './spec.js'

export const PAD_SETUP_NAME = 'pad-setup.json'
export const PAD_SETUP_MAX_BYTES = 64 * 1024

// The lowest Play version for each feature a package can use. Shaped like the contract's
// play-features.json, so a pinned copy of that file can replace this one.
export const PLAY_FEATURES = Object.freeze(JSON.parse(readFileSync(new URL('./play-features.json', import.meta.url), 'utf8')))

/** The Play version a package without minPlay needs: the first one. */
export const BASE_PLAY = '1.0.0'

export const PAD_SETUP_LIMITS = Object.freeze({
  steps: 3,
  languages: MAX_LANGUAGES,
  title: 24,
  body: 120,
  pieces: 12,
  tiles: 9,
  turn: 90,
  offset: 3,
  x: Object.freeze([-6, 12]),
  y: Object.freeze([-6, 8]),
})

/** Cells 1 to 9 (5 is the centre blank tile) and the spare blank tiles. */
export const TILE_KEYS = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9', 'b1', 'b2', 'b3'])
export const OVERLAP_EPSILON = 1e-9
export const FOOT_PROBE = 1e-6

// The contract's app version: three numbers of up to three digits, without leading zeros.
const VERSION = /^(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$/

export const isPlayVersion = (v) => typeof v === 'string' && VERSION.test(v)

/** -1, 0 or 1; each part compared as a number, so 1.10.0 is newer than 1.9.0. */
export function compareVersions(a, b) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

class Refusal extends Error {
  constructor(reason, code) {
    super(reason)
    this.code = code
  }
}
const refuse = (reason, code = 'manifest_field') => { throw new Refusal(reason, code) }

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const shown = (v) => JSON.stringify(typeof v === 'string' ? v.slice(0, 40) : v)
// Judged only inside the floor, after the range, so v * 100 stays small. Play has to use Dart's
// roundToDouble(): round() returns an int, which saturates on a huge number and would call a
// far-off whole number a decimal. Math.round and roundToDouble differ only on exact halves, where
// both answer no.
const twoDecimals = (v) => Math.round(v * 100) / 100 === v
// Unicode's White_Space. String.trim() is not it: JavaScript's keeps U+0085, and JavaScript's and
// Dart's both strip U+FEFF.
const BLANK = /^\p{White_Space}*$/u

function onlyKeys(object, keys, where) {
  for (const key of Object.keys(object)) if (!keys.includes(key)) refuse(`${where}: unknown key ${shown(key)}`)
}

/**
 * Judges the manifest's minPlay, formatVersion and padSetup, and pad-setup.json when the manifest
 * names it. `gameLayouts` is game.json's pad.layouts (undefined: no pad, so only "full");
 * `padSetup` is the file as bytes or text, or null when the package has none.
 * Returns { ok: true, setup } (setup: the parsed file, or null) or { ok: false, code, reason }.
 */
export function validatePadSetup({ manifest, gameLayouts, padSetup }) {
  try {
    if (!manifestRules(manifest)) return { ok: true, setup: null }
    const value = parse(padSetup)
    setupRules(value, declaredLayouts(gameLayouts))
    return { ok: true, setup: value }
  } catch (error) {
    if (error instanceof Refusal) return { ok: false, code: error.code, reason: error.message }
    throw error
  }
}

/**
 * Why minPlay and formatVersion do not go together, or null. For a manifest whose formatVersion is
 * 1 or 2; the package reader asks this right after minRuntime, where Play asks it.
 */
export function minPlayProblem(m) {
  if (m.minPlay !== undefined) {
    if (!isPlayVersion(m.minPlay)) return 'minPlay must be a version such as "1.1.0"'
    if (compareVersions(m.minPlay, BASE_PLAY) < 0) return `minPlay ${m.minPlay} is older than ${BASE_PLAY}`
  }
  const minPlay = m.minPlay ?? BASE_PLAY
  const newer = compareVersions(minPlay, BASE_PLAY) > 0
  if (m.formatVersion === 2 && !newer) return `formatVersion 2 needs a minPlay newer than ${BASE_PLAY}`
  if (m.formatVersion === 1 && newer) return `minPlay ${minPlay} needs formatVersion 2`
  return null
}

/** Why the manifest's padSetup is not acceptable, or null. For a manifest that has one and passed minPlayProblem. */
export function padSetupFieldProblem(m) {
  if (m.padSetup !== PAD_SETUP_NAME) return `padSetup must be "${PAD_SETUP_NAME}"`
  if (!(Array.isArray(m.files) && m.files.some(f => isObject(f) && f.path === PAD_SETUP_NAME))) return `padSetup: ${PAD_SETUP_NAME} is not in files`
  if (m.formatVersion === 1) return 'padSetup needs formatVersion 2'
  if (compareVersions(m.minPlay ?? BASE_PLAY, PLAY_FEATURES.padSetup) < 0) return `padSetup needs minPlay ${PLAY_FEATURES.padSetup} or newer`
  return null
}

/**
 * The versions a package that uses these features (keys of the feature table) is written with:
 * { formatVersion: 1 } when the first Play has them all, else { formatVersion: 2, minPlay } with
 * the newest Play any of them needs. A package without new features stays readable by Play 1.0.0.
 */
export function packageVersions(features, table = PLAY_FEATURES) {
  let minPlay = BASE_PLAY
  for (const feature of features) {
    const needs = Object.hasOwn(table, feature) ? table[feature] : undefined
    if (needs === undefined) throw new Error(`no Play version is known for the package feature ${feature}`)
    if (compareVersions(needs, minPlay) > 0) minPlay = needs
  }
  return compareVersions(minPlay, BASE_PLAY) > 0 ? { formatVersion: 2, minPlay } : { formatVersion: 1 }
}

/** Whether the manifest names a pad-setup file; refuses what breaks the version rules. */
function manifestRules(m) {
  if (!isObject(m)) refuse('manifest is not an object')
  if (m.formatVersion !== 1 && m.formatVersion !== 2) refuse(`formatVersion ${shown(m.formatVersion)} not supported`, 'manifest_version')
  const versions = minPlayProblem(m)
  if (versions) refuse(versions)
  if (m.padSetup === undefined) return false
  const pointer = padSetupFieldProblem(m)
  if (pointer) refuse(pointer)
  return true
}

function parse(raw) {
  if (raw === undefined || raw === null) refuse(`${PAD_SETUP_NAME} is missing`)
  const bytes = typeof raw === 'string' ? Buffer.from(raw, 'utf8') : raw
  if (bytes.length > PAD_SETUP_MAX_BYTES) refuse(`${PAD_SETUP_NAME} is larger than ${PAD_SETUP_MAX_BYTES} bytes`)
  try {
    return parseStrictJson(bytes, LIMITS.manifestDepth)
  } catch (error) {
    if (error instanceof StrictJsonError) refuse(`${PAD_SETUP_NAME} is not valid JSON: ${error.message}`)
    throw error
  }
}

/** Custom layout id -> its groups, from game.json's pad.layouts. */
function declaredLayouts(gameLayouts) {
  const custom = new Map()
  if (gameLayouts === undefined || gameLayouts === null) return custom
  const problem = padProblem({ layouts: gameLayouts })
  if (problem) refuse(`game.json pad: ${problem}`)
  for (const layout of gameLayouts) if (typeof layout !== 'string') custom.set(layout.id, layout.groups)
  return custom
}

function setupRules(value, custom) {
  const where = PAD_SETUP_NAME
  if (!isObject(value)) refuse(`${where} must hold one JSON object`)
  onlyKeys(value, ['version', 'layouts'], where)
  if (value.version !== 1) refuse(`${where}: version must be 1`)
  if (!isObject(value.layouts) || Object.keys(value.layouts).length === 0) refuse(`${where}: layouts must name at least one layout`)
  for (const [id, layout] of Object.entries(value.layouts)) {
    const at = `${where}: layout ${id}`
    if (Object.hasOwn(PRESETS, id)) refuse(`${at} is a preset layout, which Play teaches itself`)
    if (!custom.has(id)) refuse(`${at} is not a custom layout declared in game.json`)
    if (!isObject(layout)) refuse(`${at} must be an object`)
    onlyKeys(layout, ['steps'], at)
    const steps = layout.steps
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > PAD_SETUP_LIMITS.steps) refuse(`${at}: steps must be a list of 1 to ${PAD_SETUP_LIMITS.steps} steps`)
    steps.forEach((step, i) => stepRules(step, i === steps.length - 1, `${at} step ${i + 1}`, custom.get(id)))
  }
}

function stepRules(step, last, at, groups) {
  if (!isObject(step)) refuse(`${at} must be an object`)
  if (!last && Object.hasOwn(step, 'feet')) refuse(`${at}: feet belongs only in the last step`)
  onlyKeys(step, ['text', 'pieces', 'feet'], at)
  textRules(step.text, at)
  const pieces = piecesRules(step.pieces, at)
  for (let a = 0; a < pieces.length; a++) {
    for (let b = a + 1; b < pieces.length; b++) {
      if (piecesOverlap(pieces[a], pieces[b])) refuse(`${at}: pieces ${a + 1} and ${b + 1} overlap`)
    }
  }
  if (last) lastStepRules(pieces, step.feet, groups, at)
}

function textRules(text, at) {
  const { languages, title, body } = PAD_SETUP_LIMITS
  if (!isObject(text) || Object.keys(text).length < 1 || Object.keys(text).length > languages) refuse(`${at}: text must hold 1 to ${languages} languages`)
  const problem = languagesProblem(Object.keys(text))
  if (problem) refuse(`${at} text: ${problem}`)
  for (const [tag, entry] of Object.entries(text)) {
    const where = `${at} text ${tag}`
    if (!isObject(entry)) refuse(`${where} must be an object with title and body`)
    onlyKeys(entry, ['title', 'body'], where)
    textLength(entry.title, title, `${where}: title`)
    textLength(entry.body, body, `${where}: body`)
  }
}

// Characters are code points. A grapheme count follows the Unicode version of the segmenter, and
// Node's and Play's differ, so stacked letters (Khmer, Myanmar) would pass in one reader and fail
// in the other. A lone surrogate is not text (Play would draw the whole string as U+FFFD), and
// [...s] would count it as a code point. A text of only white space is empty.
function textLength(s, max, where) {
  const rule = `${where} must be 1 to ${max} characters`
  if (typeof s !== 'string') refuse(rule)
  if (!s.isWellFormed()) refuse(`${where} has a lone surrogate, which is not text`)
  if (BLANK.test(s) || [...s].length > max) refuse(rule)
}

function coordinates(x, y, where) {
  if (![x, y].every(n => typeof n === 'number' && Number.isFinite(n))) refuse(`${where} must be two numbers x and y`)
  const { x: [x0, x1], y: [y0, y1] } = PAD_SETUP_LIMITS
  if (x < x0 || x > x1) refuse(`${where}: x must be from ${x0} to ${x1}`)
  if (y < y0 || y > y1) refuse(`${where}: y must be from ${y0} to ${y1}`)
  if (!twoDecimals(x) || !twoDecimals(y)) refuse(`${where} has more than two decimals`)
}

function piecesRules(pieces, at) {
  const { pieces: most, tiles: tileMost, turn: turnMost, offset } = PAD_SETUP_LIMITS
  if (!Array.isArray(pieces) || pieces.length < 1 || pieces.length > most) refuse(`${at}: pieces must be a list of 1 to ${most} pieces`)
  const pieceOfTile = new Map()
  return pieces.map((piece, i) => {
    const where = `${at} piece ${i + 1}`
    if (!isObject(piece)) refuse(`${where} must be an object`)
    onlyKeys(piece, ['at', 'turn', 'tiles'], where)
    if (!Array.isArray(piece.at) || piece.at.length !== 2) refuse(`${where}: at must be [x, y]`)
    coordinates(piece.at[0], piece.at[1], `${where}: at`)
    const turn = Object.hasOwn(piece, 'turn') ? piece.turn : 0
    if (!Number.isInteger(turn) || turn < -turnMost || turn > turnMost) refuse(`${where}: turn must be a whole number from -${turnMost} to ${turnMost}`)
    if (!isObject(piece.tiles) || Object.keys(piece.tiles).length < 1 || Object.keys(piece.tiles).length > tileMost) refuse(`${where}: tiles must hold 1 to ${tileMost} tiles`)
    const keyAt = new Map()
    const tiles = Object.entries(piece.tiles).map(([key, d]) => {
      if (!TILE_KEYS.includes(key)) refuse(`${where}: unknown tile ${shown(key)}`)
      if (!Array.isArray(d) || d.length !== 2 || !d.every(n => Number.isInteger(n) && Math.abs(n) <= offset)) refuse(`${where} tile ${key}: offset must be two whole numbers from -${offset} to ${offset}`)
      const cell = `${d[0]},${d[1]}`
      if (keyAt.has(cell)) refuse(`${where}: tiles ${keyAt.get(cell)} and ${key} are on the same cell`)
      keyAt.set(cell, key)
      if (pieceOfTile.has(key)) refuse(`${at}: tile ${key} is in pieces ${pieceOfTile.get(key)} and ${i + 1}`)
      pieceOfTile.set(key, i + 1)
      return { key, dx: d[0], dy: d[1] }
    })
    if (!keyAt.has('0,0')) refuse(`${where}: no tile at [0, 0], the point the piece turns about`)
    return { number: i + 1, x: piece.at[0], y: piece.at[1], angle: (turn * Math.PI) / 180, tiles }
  })
}

const CORNERS = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]

function tileCorners(piece, tile) {
  const c = Math.cos(piece.angle)
  const s = Math.sin(piece.angle)
  const cx = piece.x + tile.dx * c - tile.dy * s
  const cy = piece.y + tile.dx * s + tile.dy * c
  return CORNERS.map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c])
}

function separatedAlong(a, b, ax, ay) {
  const span = (points) => {
    let lo = Infinity
    let hi = -Infinity
    for (const [x, y] of points) {
      const d = x * ax + y * ay
      lo = Math.min(lo, d)
      hi = Math.max(hi, d)
    }
    return [lo, hi]
  }
  const [a0, a1] = span(a)
  const [b0, b1] = span(b)
  return Math.min(a1, b1) - Math.max(a0, b0) <= OVERLAP_EPSILON
}

// A piece's outline need not be convex, its tiles are: two pieces overlap when two of their
// tiles do, and two squares are apart when one of their four edge directions separates them.
function piecesOverlap(p, q) {
  for (const tp of p.tiles) {
    const a = tileCorners(p, tp)
    for (const tq of q.tiles) {
      const b = tileCorners(q, tq)
      const apart = [p.angle, q.angle].some(t => separatedAlong(a, b, Math.cos(t), Math.sin(t)) || separatedAlong(a, b, -Math.sin(t), Math.cos(t)))
      if (!apart) return true
    }
  }
  return false
}

function joined(tiles) {
  const cells = new Set(tiles.map(t => `${t.dx},${t.dy}`))
  const seen = new Set([`${tiles[0].dx},${tiles[0].dy}`])
  const queue = [[tiles[0].dx, tiles[0].dy]]
  while (queue.length > 0) {
    const [x, y] = queue.pop()
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const cell = `${nx},${ny}`
      if (cells.has(cell) && !seen.has(cell)) {
        seen.add(cell)
        queue.push([nx, ny])
      }
    }
  }
  return seen.size === cells.size
}

function footOnPiece(piece, x, y) {
  const c = Math.cos(piece.angle)
  const s = Math.sin(piece.angle)
  const ux = x - piece.x
  const uy = y - piece.y
  const lx = ux * c + uy * s
  const ly = -ux * s + uy * c
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([sx, sy]) => piece.tiles.some(t =>
    Math.abs(lx + sx * FOOT_PROBE - t.dx) <= 0.5 && Math.abs(ly + sy * FOOT_PROBE - t.dy) <= 0.5))
}

function lastStepRules(pieces, feet, groups, at) {
  const pieceOfTile = new Map()
  for (const piece of pieces) for (const tile of piece.tiles) pieceOfTile.set(tile.key, piece)
  const homes = groups.map((group, g) => {
    let home = null
    for (const cell of Object.values(group.cells)) {
      const piece = pieceOfTile.get(String(cell))
      if (!piece) refuse(`${at}: cell ${cell} of group ${g} is missing`)
      if (home && home !== piece) refuse(`${at}: group ${g} is split across pieces ${home.number} and ${piece.number}`)
      home = piece
    }
    return home
  })
  for (const piece of pieces) {
    if (!joined(piece.tiles)) refuse(`${at} piece ${piece.number}: its tiles are not all joined edge to edge`)
    if (!homes.includes(piece)) refuse(`${at} piece ${piece.number} holds no cell of any group`)
  }
  // A wrong group number or a group given twice leaves another group without feet, so the three
  // reasons share one phrase: a reader that checks for the missing group first gives it too.
  const eachGroup = `${at}: feet must list one [x, y, group] for each of the ${groups.length} groups`
  if (!Array.isArray(feet) || feet.length !== groups.length) refuse(eachGroup)
  const placed = new Set()
  feet.forEach((foot, i) => {
    const where = `${at} feet ${i + 1}`
    if (!Array.isArray(foot) || foot.length !== 3) refuse(`${where} must be [x, y, group]`)
    coordinates(foot[0], foot[1], where)
    const g = foot[2]
    if (!Number.isInteger(g) || g < 0 || g >= groups.length) refuse(`${eachGroup}; feet ${i + 1} names group ${shown(g)}`)
    if (placed.has(g)) refuse(`${eachGroup}; group ${g} is named twice`)
    placed.add(g)
    if (!footOnPiece(homes[g], foot[0], foot[1])) refuse(`${at}: the feet of group ${g} are not on its piece`)
  })
}
