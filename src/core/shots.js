// `playtest --shots <file.json>`: a scripted session that takes screenshots at chosen game states.
// The file is { "steps": [...] }; each step is exactly one of
//   { "cell": 1-9, "holdMs": 80 }                 press a cell (the keyboard key that stands for it)
//   { "cells": [<tile>, ...], "holdMs": 80 }      press several at once; each comes up after its own holdMs
//   { "down": [<tile>, ...] }, { "up": [...] }    put feet down and leave them there; lift them
//   { "wait": ms }                                 wait on the page's clock
//   { "waitFor": { "<probe key>": value, ... }, "timeoutMs": 10000 }
//                                                  wait until window.__probe() holds those values
//   { "shot": "<name>" }                           screenshot into <out>/shots/<name>.png
//   { "reload": true }                             load the page again; what the browser saved stays
//   { "open": { "language": "ja", "screen": "915x412", "players": 1 } }
//                                                  open the game afresh, with nothing saved: the first
//                                                  step to choose how it starts, later to start over
// A <tile> is a cell from 1 to 9, { "cell": 4 } or { "player": 0, "key": "left" }: the seat and the
// position name the game gets as `player` and `key` in its down events. Inside "cells" a tile may
// have a holdMs of its own.
import { readFile } from 'node:fs/promises'
import { CODES, StudioError } from './findings.js'
import { bootConfig, normalizePad } from './pad.js'
import { LANGUAGE_TAG } from './spec.js'

export const CELL_KEYS = Object.freeze(['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyX', 'KeyC'])
export const HOLD_MS = 80
const MAX_STEPS = 200
const MAX_WAIT_MS = 60000
const MAX_HOLD_MS = 10000
const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/
const SCREEN = /^(\d{3,4})x(\d{3,4})$/
const SIDE = [240, 3840]
// The other keys a step of each kind may have beside the one that names it.
const KINDS = { open: [], cell: ['holdMs'], cells: ['holdMs'], down: [], up: [], wait: [], waitFor: ['timeoutMs'], shot: [], reload: [] }
const TILE = 'a tile is a cell from 1 to 9, { "cell": 4 } or { "player": 0, "key": "left" }'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const isMs = (v, max) => isInt(v, 0, max)
const isCell = (v) => isInt(v, 1, 9)

const wrong = (message) => new StudioError(`shots file: ${message}`, 'E_SHOTS_FILE')

/** The list of tiles a step presses, puts down or lifts; null for any other step. */
const tilesOf = (step) => ('cell' in step ? [step.cell] : step.cells ?? step.down ?? step.up ?? null)
/** The cell a tile stands for; null while its seat is not looked up. */
export const cellOf = (tile) => (typeof tile === 'number' ? tile : tile.cell ?? null)

function checkTile(tile, where, { holds }) {
  if (typeof tile === 'number' && isCell(tile)) return
  const fail = (why) => wrong(`${where}: ${TILE}${why}`)
  if (!isObject(tile)) throw fail('')
  const seat = 'player' in tile || 'key' in tile
  for (const key of Object.keys(tile)) {
    if (key === 'holdMs' && !holds) throw fail('; a holdMs belongs to a tile in "cells", a tile put down stays until "up"')
    if (!['cell', 'player', 'key', 'holdMs'].includes(key)) throw fail(`; unknown key ${JSON.stringify(key)}`)
  }
  if (seat ? 'cell' in tile || !isInt(tile.player, 0, 7) || !(typeof tile.key === 'string' || Number.isInteger(tile.key)) : !isCell(tile.cell)) throw fail('')
  if (tile.holdMs !== undefined && !isMs(tile.holdMs, MAX_HOLD_MS)) throw wrong(`${where}: holdMs is 0 to ${MAX_HOLD_MS}`)
}

function checkOpen(open, where) {
  if (!isObject(open)) throw wrong(`${where}: open is an object that may hold language, screen and players`)
  for (const key of Object.keys(open)) if (!['language', 'screen', 'players'].includes(key)) throw wrong(`${where}: open: unknown key ${JSON.stringify(key)}; it may hold language, screen and players`)
  if (open.language !== undefined && !(typeof open.language === 'string' && LANGUAGE_TAG.test(open.language))) throw wrong(`${where}: language is a language tag such as "en" or "zh-Hant"`)
  if (open.screen !== undefined) {
    const sides = SCREEN.exec(open.screen)?.slice(1).map(Number)
    if (!sides?.every(side => isInt(side, ...SIDE))) throw wrong(`${where}: screen is a size such as "915x412", each side ${SIDE.join(' to ')} pixels`)
  }
  if (open.players !== undefined && !isInt(open.players, 1, 8)) throw wrong(`${where}: players is 1 to 8`)
}

/**
 * Refuses a cell pressed while it is down, or lifted while it is not: no foot does either. A tile
 * whose seat is not looked up yet may be any cell, so lifting one is judged once seats are known.
 */
function checkFeet(steps) {
  const down = new Map()
  let unknown = false
  steps.forEach((step, i) => {
    const where = `step ${i + 1}`
    if ('reload' in step || 'open' in step) { down.clear(); unknown = false; return }
    const seen = new Set()
    for (const cell of (tilesOf(step) ?? []).map(cellOf)) {
      if (cell === null) { unknown = true; continue }
      if (seen.has(cell)) throw wrong(`${where}: cell ${cell} is there twice`)
      seen.add(cell)
      if ('up' in step) {
        if (!down.delete(cell) && !unknown) throw wrong(`${where}: cell ${cell} is not down`)
      } else {
        if (down.has(cell)) throw wrong(`${where}: cell ${cell} is already down since step ${down.get(cell)}`)
        if ('down' in step) down.set(cell, i + 1)
      }
    }
  })
}

/**
 * Throws a message naming the step that is wrong; returns the steps. onePage: for a sound session,
 * whose recording is lost with the page it was made on.
 */
export function parseShots(value, { onePage = false } = {}) {
  if (!isObject(value) || !Array.isArray(value.steps) || value.steps.length < 1 || value.steps.length > MAX_STEPS) {
    throw wrong(`{ "steps": [...] } with 1 to ${MAX_STEPS} steps`)
  }
  for (const key of ['language', 'screen', 'players']) if (key in value) throw wrong(`"${key}" goes into a first step: { "open": { "${key}": ${JSON.stringify(value[key])} } }`)
  if ('layout' in value) throw wrong('"layout" is not in the file: choose it with --layout <id> (MCP: layout)')
  const names = new Set()
  const { steps } = value
  steps.forEach((step, i) => {
    const where = `step ${i + 1}`
    if (!isObject(step)) throw wrong(`${where} is not an object`)
    const kinds = Object.keys(KINDS).filter(k => k in step)
    if (kinds.length !== 1) throw wrong(`${where} needs exactly one of ${Object.keys(KINDS).join(', ')}`)
    const [kind] = kinds
    for (const key of Object.keys(step)) if (key !== kind && !KINDS[kind].includes(key)) throw wrong(`${where}: unknown key "${key}"`)
    if (kind === 'cell' && !isCell(step.cell)) throw wrong(`${where}: cell is 1 to 9; several tiles at once are { "cells": [4, 6] }`)
    if (kind === 'cells' || kind === 'down' || kind === 'up') {
      if (!Array.isArray(step[kind]) || step[kind].length < 1 || step[kind].length > 9) throw wrong(`${where}: ${kind} is a list of 1 to 9 tiles; ${TILE}`)
      for (const tile of step[kind]) checkTile(tile, where, { holds: kind === 'cells' })
    }
    if (step.holdMs !== undefined && !isMs(step.holdMs, MAX_HOLD_MS)) throw wrong(`${where}: holdMs is 0 to ${MAX_HOLD_MS}`)
    if (kind === 'wait' && !isMs(step.wait, MAX_WAIT_MS)) throw wrong(`${where}: wait is 0 to ${MAX_WAIT_MS} ms`)
    if (kind === 'waitFor' && (!isObject(step.waitFor) || Object.keys(step.waitFor).length < 1)) throw wrong(`${where}: waitFor is an object of probe values`)
    if (step.timeoutMs !== undefined && !isMs(step.timeoutMs, MAX_WAIT_MS)) throw wrong(`${where}: timeoutMs is 0 to ${MAX_WAIT_MS}`)
    if (kind === 'shot') {
      if (typeof step.shot !== 'string' || !NAME.test(step.shot)) throw wrong(`${where}: shot name is lower-case letters, digits, - and _ (up to 40)`)
      if (names.has(step.shot)) throw wrong(`${where}: shot name "${step.shot}" is used twice`)
      names.add(step.shot)
    }
    if (kind === 'open') checkOpen(step.open, where)
    if (kind === 'reload' && step.reload !== true) throw wrong(`${where}: reload is true`)
    if (onePage && (kind === 'reload' || (kind === 'open' && i > 0))) throw wrong(`${where}: a sound session listens to one page from start to end, so its file cannot ${kind} it on the way; give it a file without that step`)
  })
  checkFeet(steps)
  return steps
}

/** parseShots of the file's text. */
export function parseShotsText(text, options) {
  let value
  try { value = JSON.parse(text) } catch (error) { throw wrong(`not JSON: ${error.message}`) }
  return parseShots(value, options)
}

export async function readShots(file, options) {
  let text
  try { text = await readFile(file, 'utf8') } catch (error) { throw new StudioError(`cannot read shots file ${file}: ${error.message}`, 'E_SHOTS_FILE', `Pass the path of a shots file that exists. ${CODES.E_SHOTS_FILE.next}`) }
  return parseShotsText(text, options)
}

/** How a step opens the page: { language, screen: { width, height }, players }, only what it names. */
export function openSettings({ open } = {}) {
  const [, width, height] = SCREEN.exec(open?.screen) ?? []
  return {
    ...(open?.language !== undefined ? { language: open.language } : {}),
    ...(width !== undefined ? { screen: { width: Number(width), height: Number(height) } } : {}),
    ...(open?.players !== undefined ? { players: open.players } : {}),
  }
}

/** openSettings of the page a file starts on. */
export const shotsView = (steps) => openSettings(steps?.[0])

/**
 * The steps with every { player, key } looked up in the layout played (layoutId, or the first one
 * `pad` declares): such a tile also gets its `cell`. Throws like parseShots for a seat or a tile the
 * layout does not have. pad: game.json's, already valid.
 */
export function seatShots(steps, pad, layoutId) {
  const { min } = normalizePad(pad).players
  let { layout, seats } = bootConfig(pad, { layoutId })
  const most = seats.length
  const seated = steps.map((step, i) => {
    const where = `step ${i + 1}`
    if ('open' in step) {
      const { players } = step.open
      if (players !== undefined && !isInt(players, min, most)) throw wrong(`${where}: players is ${min === most ? min : `${min} to ${most}`} in layout ${layout.id}`)
      seats = bootConfig(pad, { layoutId, players }).seats
      return step
    }
    const kind = ['cells', 'down', 'up'].find(k => k in step)
    if (!kind) return step
    return {
      ...step,
      [kind]: step[kind].map((tile) => {
        if (!isObject(tile) || !('player' in tile)) return tile
        const count = seats.length
        if (tile.player >= count) throw wrong(`${where}: there is no player ${tile.player} in layout ${layout.id} with ${count} player${count === 1 ? '' : 's'}; the first is player 0`)
        const { cells } = layout.groups[seats[tile.player]]
        const key = String(tile.key)
        if (!Object.hasOwn(cells, key)) throw wrong(`${where}: player ${tile.player} has no tile ${JSON.stringify(key)} in layout ${layout.id}; it has ${Object.keys(cells).join(', ')}`)
        return { ...tile, key, cell: cells[key] }
      }),
    }
  })
  checkFeet(seated)
  return seated
}

/** True when every key of `want` equals the same key of `have` (objects compared by their JSON). */
export const probeMatches = (have, want) => have !== null && typeof have === 'object' && Object.entries(want).every(([k, v]) => JSON.stringify(have[k]) === JSON.stringify(v))
