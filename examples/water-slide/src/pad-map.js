// Every player has one action: push. Which tile the foot lands on never matters. What differs
// between players is where they stand around the ring, and that follows the arrangement the
// player app lays the groups out in, left to right. A push always goes away from the pusher, so
// the player on the left sends the ring right and forward, the player on the right sends it left.

export const SENSING = Object.freeze([1, 2, 3, 4, 6, 7, 8, 9])

/** Seat -> physical cells for the two layouts the game declares. */
export const LAYOUT_SEATS = Object.freeze({
  cross2: Object.freeze([[1, 3, 7, 9], [2, 4, 6, 8]]),
  pairs4: Object.freeze([[1, 2], [3, 6], [9, 8], [7, 4]]),
})

/** Position name -> cell, per seat, as the presets name them (layouts.md). Used to name keys in tests and shots. */
export const POSITION_CELLS = Object.freeze({
  cross2: Object.freeze([
    Object.freeze({ front: 1, left: 7, right: 3, back: 9 }),
    Object.freeze({ front: 2, left: 4, right: 6, back: 8 }),
  ]),
  pairs4: Object.freeze([
    Object.freeze({ left: 1, right: 2 }),
    Object.freeze({ left: 3, right: 6 }),
    Object.freeze({ left: 9, right: 8 }),
    Object.freeze({ left: 7, right: 4 }),
  ]),
})

/** Where each tile sits once a group is laid out, in a 3 x 3 picture: [column, row]. Drawn on screen as the hint. */
export const TILE_SPOTS = Object.freeze({
  cross2: Object.freeze({ front: [1, 0], left: [0, 1], right: [2, 1], back: [1, 2] }),
  pairs4: Object.freeze({ left: [0, 0], right: [1, 0] }),
})

/**
 * Push direction in degrees away from straight downstream, by how many people stand around the
 * ring, listed from the leftmost: positive sends the ring to the right of the screen. Outer seats
 * push more sideways and inner seats more forward. With two people the pair can go straight (equal
 * rhythm) and steer both ways; with three the middle one pushes straight on; with four the inner
 * pair steers gently and the outer pair hard.
 */
export const PUSH_DEG = Object.freeze({
  1: Object.freeze([0]),
  2: Object.freeze([40, -40]),
  3: Object.freeze([55, 0, -55]),
  4: Object.freeze([60, 20, -20, -60]),
})

export const pushAngles = (count) => PUSH_DEG[Math.min(4, Math.max(1, count))]

/** Degrees for each seated player: `players` are mat group indices, in any order; the left-to-right order of the groups decides who pushes which way. */
export function directionsFor(players) {
  const order = [...players].sort((a, b) => a - b)
  const deg = pushAngles(order.length)
  return new Map(order.map((p, rank) => [p, deg[rank]]))
}

/** Seats as the runtime reports them: [{ player, group, cells }]. `players` is the groups taken, in player order, default the first `count`. */
export function seatsFor(layoutId, count, players = null) {
  const groups = LAYOUT_SEATS[layoutId] ?? LAYOUT_SEATS.pairs4
  const chosen = players ?? groups.map((_, i) => i).slice(0, count ?? groups.length)
  return chosen.map((group, player) => ({ player, group, cells: [...groups[group]] }))
}

/** Red circle, yellow square, green triangle, purple diamond: colour never carries it alone. */
export const PLAYER_STYLE = Object.freeze([
  Object.freeze({ name: 'red', shape: 'circle', color: '#e8433f' }),
  Object.freeze({ name: 'yellow', shape: 'square', color: '#f6c514' }),
  Object.freeze({ name: 'green', shape: 'triangle', color: '#2fb35f' }),
  Object.freeze({ name: 'purple', shape: 'diamond', color: '#9156dc' }),
])

/** The ring's push as a pair: sideways (+ = right of the screen) and downstream. */
export function pushVector(deg) {
  const a = (deg * Math.PI) / 180
  return { x: Math.sin(a), f: Math.cos(a) }
}
