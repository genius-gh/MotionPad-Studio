// What a game tells simulated players (play.js) through window.__probe(): two lists of steps.
//   next   the steps that would help at this moment, by the game's rules, shown or not
//   shown  the steps the screen asks for at this moment, set where the game draws them
// Both are written the same way; skills/playtest-and-check/references/simulated-players.md is the
// one place that explains them to a game maker.
//   { "player": 0, "key": "left" }  or  { "cell": 4 }   that tile
//   { "player": 0 }                                      any tile of that player
//   "inMs": 600     the step should land that long from now; without it, as soon as possible
//   "holdMs": 1200  the foot stays that long; without it, a short step
// Entries due at the same moment for one player are made together, with two feet. The whole list may
// also be its JSON text: Godot's bridge carries only plain values into the page.
import { safeLine } from './terminal.js'

/** The most entries read of one list: eight players with two feet. */
export const MOST_ENTRIES = 16
/** The most characters of one list that are carried out of the page. */
export const LIST_CHARS = 4096
/** Steps due later than this are not looked at yet. */
export const AHEAD_MS = 10000
const MAX_HOLD_MS = 10000
const CENTRE = 5
const KNOWN = ['player', 'key', 'cell', 'inMs', 'holdMs']

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const quoted = (v) => { const text = safeLine(JSON.stringify(v) ?? 'nothing'); return text.length > 40 ? `${text.slice(0, 37).toWellFormed()}...` : text }

/** One entry as { player, cells, cell?, inMs?, holdMs? }, `cells` being the tiles that will do; or the reason it is none, as text. */
function readEntry(entry, seats) {
  if (!isObject(entry)) return `an entry is ${quoted(entry)}, not an object`
  const odd = Object.keys(entry).find(key => !KNOWN.includes(key))
  if (odd !== undefined) return `unknown key ${quoted(odd)}`
  for (const [name, most] of [['inMs', Infinity], ['holdMs', MAX_HOLD_MS]]) {
    const ms = entry[name]
    if (ms !== undefined && !(Number.isFinite(ms) && ms <= most && (name === 'inMs' || ms >= 0))) return `${name} is ${quoted(ms)}, not ${name === 'inMs' ? 'a number' : `0 to ${most}`}`
  }
  const { key, cell } = entry
  if (cell !== undefined && key !== undefined) return 'an entry has both key and cell'
  if (cell === CENTRE) return 'cell 5 is the centre, which has no sensor'
  if (cell !== undefined && !(Number.isInteger(cell) && cell >= 1 && cell <= 9)) return `cell is ${quoted(cell)}, not 1 to 9`
  const owner = cell === undefined ? -1 : seats.findIndex(tiles => Object.values(tiles).includes(cell))
  if (cell !== undefined && owner < 0) return `cell ${cell} belongs to nobody who plays`
  const player = entry.player ?? (cell !== undefined ? owner : seats.length === 1 ? 0 : undefined)
  if (player === undefined) return 'an entry has no player'
  if (!Number.isInteger(player) || player < 0 || player >= seats.length) return `there is no player ${quoted(player)}`
  if (cell !== undefined && owner !== player) return `cell ${cell} is player ${owner}'s, not player ${player}'s`
  const tiles = seats[player]
  let named = cell
  if (key !== undefined) {
    if (!(typeof key === 'string' || Number.isInteger(key)) || !Object.hasOwn(tiles, String(key))) return `player ${player} has no tile ${quoted(key)}`
    named = tiles[String(key)]
  }
  return {
    player,
    cells: named === undefined ? Object.values(tiles) : [named],
    ...(named === undefined ? {} : { cell: named }),
    ...(entry.inMs === undefined ? {} : { inMs: entry.inMs }),
    ...(entry.holdMs === undefined ? {} : { holdMs: entry.holdMs }),
  }
}

/**
 * Reads one list as the game reports it. seats: each player's tiles by name, in player order.
 * Returns null when the game does not report it, else { steps, problems }: an entry that is not
 * right is left out, and `problems` says why, each reason once.
 */
export function readSteps(value, seats) {
  if (value === undefined || value === null) return null
  let list = value
  if (typeof value === 'string') {
    if (value.trim() === '') return { steps: [], problems: [] }
    try { list = JSON.parse(value) } catch { return { steps: [], problems: ['the list is a text that is not JSON'] } }
  }
  if (!Array.isArray(list)) return { steps: [], problems: [`it is ${quoted(list)}, not a list`] }
  const problems = new Set(list.length > MOST_ENTRIES ? [`${list.length} entries; only the first ${MOST_ENTRIES} are read`] : [])
  const steps = []
  for (const entry of list.slice(0, MOST_ENTRIES)) {
    const read = readEntry(entry, seats)
    if (typeof read === 'string') problems.add(read)
    else if (!(read.inMs > AHEAD_MS)) steps.push(read)
  }
  return { steps, problems: [...problems] }
}

const nameOf = (player, cell, seats) => Object.keys(seats[player]).find(key => seats[player][key] === cell)

/** A read list in words: `player 0's left + any tile of player 1`; "nothing" for an empty one. */
export function stepsText({ steps }, seats) {
  if (!steps.length) return 'nothing'
  const any = steps.filter(step => step.cell === undefined).map(step => step.player)
  if (seats.length > 1 && new Set(any).size === seats.length && steps.length === seats.length) return 'any tile of every player'
  return steps.map(s => (s.cell === undefined ? `any tile of player ${s.player}` : `player ${s.player}'s ${nameOf(s.player, s.cell, seats)}`) + (s.holdMs ? ` held ${s.holdMs} ms` : '')).join(' + ')
}

/** The same as cells, for a label: "4 6", "any". */
export const cellsOf = ({ steps }) => (steps.some(step => step.cell === undefined) ? 'any' : steps.map(step => step.cell).join(' ') || 'nothing')
