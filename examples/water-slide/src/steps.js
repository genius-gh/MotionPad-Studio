// What the game tells simulated players (`mpstudio playtest . --play`) in window.__probe():
//   next   the steps that would help now, by the rules, whether or not the screen says so
//   shown  the steps the screen asks for now, from what is drawn
// Pure functions of the rules' state and the flow, called only when somebody reads the probe.
import { cardHintShown } from './hud.js'
import { TIMINGS } from './menu.js'
import { pushVector } from './pad-map.js'
import { steering } from './planner.js'

const NOTHING = Object.freeze([])
const anyTileOf = (players) => players.map((player) => ({ player }))
/** Seats that push almost straight on do not steer. */
const STRAIGHT = 0.15
/** A change of sideways speed smaller than this is not worth a push. */
const WORTH = 0.35
/** A ring on its line that goes faster than this needs nobody: more speed costs more stars than the time is worth. */
const FAST_ENOUGH = 6

/** The captain's step that takes the focused option, from the hint bar itself: a tile, or both tiles of a two-tile seat. */
function confirmHint(menu) {
  const hint = menu.hintItems.find(({ key }) => Array.isArray(key) || (key !== null && key === menu.roles?.confirm))
  return hint ? [hint.key].flat().map((key) => ({ player: menu.captain, key })) : NOTHING
}

/** Everybody who has not ticked the ready page; once it has waited long enough, the captain's next step starts without them. */
function readySteps(st, menu) {
  const missing = menu.seated.filter((p) => !menu.ticks.includes(p))
  const captainMay = missing.length > 0 && menu.ticks.includes(menu.captain) && st.modeT * 1000 >= TIMINGS.readyWaitMs
  return anyTileOf(captainMay ? [...missing, menu.captain] : missing)
}

/**
 * Who should push now. Off its line, the ring needs the seats whose push turns it back; on its line
 * and slow it needs everybody, because pushes from all sides together go straight on.
 */
function pushers(st) {
  const gain = steering(st.course, st, { reaction: 0.35, stars: true })
  const turning = st.seats.filter(({ deg }) => { const side = pushVector(deg).x; return Math.abs(side) > STRAIGHT && gain * side > WORTH })
  const pushing = turning.length || st.v > FAST_ENOUGH ? turning : st.seats
  return anyTileOf(pushing.map((seat) => seat.player))
}

/** On the results nothing helps: a step there throws the run's numbers away. */
export function nextSteps(st, flow) {
  const { menu, page } = flow
  if (st.paused || flow.locked || (page !== null && menu.changed)) return NOTHING
  if (page === 'ready') return readySteps(st, menu)
  if (page === 'title') return menu.captain === null ? anyTileOf(menu.seated) : confirmHint(menu)
  return st.mode === 'play' ? pushers(st) : NOTHING
}

/**
 * tip: the key of the tip that is up, or null. Which seat should push is never on the screen: the
 * line over the slide and the tips speak to everybody, or to those who stopped.
 */
export function shownSteps(st, flow, tip) {
  const { menu, page } = flow
  if (st.paused) return NOTHING
  if (page === 'ready') return readySteps(st, menu)
  if (page !== null) {
    if (menu.idleHint) return NOTHING
    return menu.captain === null ? anyTileOf(menu.seated) : confirmHint(menu)
  }
  if (st.mode !== 'play') return NOTHING
  if (tip === 'idleTip') return anyTileOf(st.seats.filter((seat) => seat.idle).map((seat) => seat.player))
  return tip === 'spinTip' || cardHintShown(st, tip !== null) ? anyTileOf(st.seats.map((seat) => seat.player)) : NOTHING
}
