// Mat layouts: how the eight sensing cells are shared among players, and the manifest's `pad`
// field that declares them. The rules are this project's proposal for the contract (part A);
// contracts/motionpad-web/vectors/pad.json is judged by every implementation of them.

/** Cell 5 has no sensor on the real mat. */
export const SENSING_CELLS = Object.freeze([1, 2, 3, 4, 6, 7, 8, 9])

const group = cells => Object.freeze({ cells: Object.freeze(cells) })

/** Preset layouts: groups in seat order, each mapping a position name to a physical cell. */
export const PRESETS = Object.freeze({
  full: Object.freeze([group({ 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, 7: 7, 8: 8, 9: 9 })]),
  cross2: Object.freeze([
    group({ front: 1, left: 7, right: 3, back: 9 }),
    group({ front: 2, left: 4, right: 6, back: 8 }),
  ]),
  pairs4: Object.freeze([
    group({ left: 1, right: 2 }),
    group({ left: 3, right: 6 }),
    group({ left: 9, right: 8 }),
    group({ left: 7, right: 4 }),
  ]),
  solo8: Object.freeze(SENSING_CELLS.map(cell => group({ step: cell }))),
})

export const DEFAULT_PAD = Object.freeze({
  layouts: Object.freeze([Object.freeze({ id: 'full', groups: PRESETS.full })]),
  players: Object.freeze({ min: 1, max: 1 }),
  checkin: 'host',
})

const LAYOUT_ID = /^[a-z0-9_-]{1,32}$/
// A name starts with a letter or digit: `__proto__` would vanish from a plain object.
const KEY = /^[a-z0-9][a-z0-9_-]{0,15}$/
const MAX_LAYOUTS = 8
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const isCount = v => Number.isSafeInteger(v) && v >= 1 && v <= 8

function customProblem(layout) {
  if (!isObject(layout)) return 'a layout is a preset name or an object'
  if (typeof layout.id !== 'string' || !LAYOUT_ID.test(layout.id)) return 'layout id'
  if (Object.hasOwn(PRESETS, layout.id)) return `layout id ${layout.id} is a preset name`
  if (!Array.isArray(layout.groups) || layout.groups.length < 1 || layout.groups.length > 8) return `${layout.id}: 1 to 8 groups`
  const used = new Set()
  for (const g of layout.groups) {
    if (!isObject(g) || !isObject(g.cells)) return `${layout.id}: a group has "cells"`
    const entries = Object.entries(g.cells)
    if (entries.length < 1) return `${layout.id}: a group has at least one cell`
    for (const [key, cell] of entries) {
      if (!KEY.test(key)) return `${layout.id}: position name ${JSON.stringify(key)}`
      if (!SENSING_CELLS.includes(cell)) return `${layout.id}: ${key} is not a sensing cell`
      if (used.has(cell)) return `${layout.id}: cell ${cell} is in two places`
      used.add(cell)
    }
  }
  return null
}

/** Why a manifest's `pad` is not acceptable, or null. undefined (no field) is acceptable. */
export function padProblem(pad) {
  if (pad === undefined) return null
  if (!isObject(pad)) return 'pad is not an object'
  if (!Array.isArray(pad.layouts) || pad.layouts.length < 1 || pad.layouts.length > MAX_LAYOUTS) return `pad.layouts: 1 to ${MAX_LAYOUTS} layouts`
  const ids = new Set()
  let fewest = 8
  let most = 1
  for (const layout of pad.layouts) {
    let id
    let groups
    if (typeof layout === 'string') {
      if (!Object.hasOwn(PRESETS, layout)) return `pad.layouts: unknown layout ${JSON.stringify(layout)}`
      id = layout
      groups = PRESETS[layout]
    } else {
      const problem = customProblem(layout)
      if (problem) return `pad.layouts: ${problem}`
      id = layout.id
      groups = layout.groups
    }
    if (ids.has(id)) return `pad.layouts: ${id} twice`
    ids.add(id)
    fewest = Math.min(fewest, groups.length)
    most = Math.max(most, groups.length)
  }
  if (pad.players !== undefined) {
    const p = pad.players
    if (!isObject(p) || !isCount(p.min) || !isCount(p.max) || p.min > p.max) return 'pad.players: min and max from 1 to 8, min not above max'
    if (p.min > fewest) return `pad.players.min ${p.min} is more than a layout seats (${fewest})`
    if (p.max > most) return `pad.players.max ${p.max} is more than any layout seats (${most})`
  }
  if (pad.checkin !== undefined && pad.checkin !== 'host' && pad.checkin !== 'game') return 'pad.checkin: "host" or "game"'
  return null
}

/**
 * Why game.json's top-level "players" is not acceptable, or null. The package format keeps this
 * field as a list of the counts 1 and/or 2; how many people a game seats is pad.players.
 */
export function playersListProblem(players, pad) {
  if (players === undefined) return null
  const ok = Array.isArray(players) && players.length >= 1 && players.every(p => p === 1 || p === 2) && new Set(players).size === players.length
  if (ok) return null
  const seats = pad?.players
  const range = seats ? `${seats.min} to ${seats.max}` : 'more than two'
  return `game.json: "players" is ${JSON.stringify(players)}, but it only lists the counts 1 and/or 2 (for example [1], [2] or [1, 2]). For a game for ${range} players leave it at the nearest of those and declare the real range in "pad": { "layouts": [...], "players": { "min": 2, "max": 4 } } (see skills/mat-game-design/references/layouts.md)`
}

/** The pad with presets expanded and defaults filled in. Call only after padProblem is null. */
export function normalizePad(pad) {
  if (pad === undefined) return DEFAULT_PAD
  const layouts = pad.layouts.map(l => typeof l === 'string'
    ? { id: l, groups: PRESETS[l] }
    : { id: l.id, groups: l.groups.map(g => ({ cells: { ...g.cells } })) })
  const most = Math.max(...layouts.map(l => l.groups.length))
  return {
    layouts,
    players: pad.players ? { min: pad.players.min, max: pad.players.max } : { min: 1, max: most },
    checkin: pad.checkin ?? 'host',
  }
}

/**
 * What the runtime starts with: the layout in play and the seats that are taken, in order.
 * layoutId and players come from the preview's address; anything not usable falls back to the
 * first declared layout and to as many players as it and the game allow. `seats` (the groups
 * that are taken, in player order, like the host's seat list) wins over `players` when it is
 * usable: group indexes of the layout, no repeats, no more than the game allows. `captain` is the
 * number of a seat as a game draws it (its group plus one): the result then names the player on it
 * as the host's captain, or nobody for 0 or a seat nobody is on.
 */
export function bootConfig(pad, { captain, ...asked } = {}) {
  const boot = seating(pad, asked)
  if (captain === undefined) return boot
  const player = boot.seats.indexOf(captain - 1)
  return { ...boot, captain: player < 0 ? null : player }
}

function seating(pad, { layoutId, players, seats }) {
  const normal = normalizePad(pad)
  const layout = normal.layouts.find(l => l.id === layoutId) ?? normal.layouts[0]
  const most = Math.min(normal.players.max, layout.groups.length)
  const usable = Array.isArray(seats) && seats.length >= 1 && seats.length <= most &&
    seats.every(g => Number.isSafeInteger(g) && g >= 0 && g < layout.groups.length) && new Set(seats).size === seats.length
  if (usable) return { layout, seats: [...seats] }
  const count = Number.isSafeInteger(players) && players >= 1 && players <= most ? players : most
  return { layout, seats: Array.from({ length: count }, (_, i) => i) }
}
