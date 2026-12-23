// What the game tells simulated players (`mpstudio playtest . --play`) in window.__probe():
//   next   the steps that would help now, by the rules, whether or not the screen says so
//   shown  the steps the screen asks for now, from the prompt boxes and the hint bar that are drawn
// Pure functions of the rules' state, called only when somebody reads the probe.
import { nextGap } from './core/levels.js'
import { GROUND_Y, PLAYER, REVIVE, TICK_MS } from './core/params.js'
import { eachPrompt } from './prompts.js'

const NOTHING = Object.freeze([])
/** How long a walk tile is held at a time: a stride or two, or nearly there. */
const WALK_MS = 800
const NEAR_MS = 250
/** A swing turns to a foe this near and lunges at it. */
const STRIKE_PX = 280
/** Foes further away than this are left to come, except in an arena: there they bar the way on. */
const HUNT_PX = 700
/** A jump taken this far before the edge clears every gap of the game. */
const TAKEOFF_PX = 90
/** A partner further behind than this is waited for; from the far side of the gate the plate is nearer. */
const WAIT_PX = 1000
/** What is coming is named this long before the jump. */
const AHEAD_MS = 1500

const walk = (player, dx) => ({ player, key: dx < 0 ? 'left' : 'right', holdMs: Math.abs(dx) > 250 ? WALK_MS : NEAR_MS })
const act = (player, key) => ({ player, key })

const humans = (g) => g.s.players.slice(0, g.nPlayers)
const onScreen = (g) => g.s.players.filter((p, i) => i < g.nPlayers || p.helper)

/** The captain's step that takes the focused option, from the hint bar itself. */
function confirmHint(menu) {
  const hint = menu.hintItems.find(({ key }) => key !== null && key === menu.roles?.confirm)
  return hint ? [act(menu.captain, hint.key)] : NOTHING
}
const menuSteps = (menu) => (menu.captain === null ? menu.seated.map((player) => ({ player })) : confirmHint(menu))

/** Milliseconds until `p` should jump over what comes at it, the soonest; null when nothing does. */
function dodge(s, p) {
  const out = []
  // far: how near it may come before the jump; speed in px/s; wait: what is left of its wind-up, in ticks.
  const comes = (x, far, speed, wait = 0) => out.push(wait * TICK_MS + (1000 * Math.max(0, Math.abs(x - p.x) - far)) / speed)
  for (const e of s.enemies) {
    if (e.dead) continue
    const towards = Math.sign(p.x - e.x) === e.face
    if (e.type === 'roller' && towards && (e.state === 'roll' || e.state === 'warn')) comes(e.x, 300, 560, e.state === 'warn' ? e.st : 0)
    if (e.type === 'boss' && e.state === 'swoop' && Math.sign(p.x - e.x) === e.side) comes(e.x, 400, 980)
  }
  for (const o of s.orbs) if (Math.sign(p.x - o.x) === Math.sign(o.vx) && o.y > GROUND_Y - 200) comes(o.x, 200, 250)
  for (const k of s.shocks) if (Math.sign(p.x - k.x) === k.dir) comes(k.x, 200, k.speed)
  const soonest = Math.min(...out)
  return soonest <= AHEAD_MS ? soonest : null
}

/** Where `p` should go, or null to stay: a fallen partner, the nearest foe, the plate, then on to the right. */
function goal(g, p, foe) {
  const s = g.s
  const others = onScreen(g).filter((o) => o !== p)
  const fallen = others.find((o) => o.down)
  if (fallen) return Math.abs(fallen.x - p.x) < REVIVE.radius - 60 ? null : fallen.x
  if (foe) return Math.abs(foe.x - p.x) < STRIKE_PX ? null : foe.x
  if (s.arena || s.boss) return null
  if (s.plate && !s.plate.latched && p.x < s.plate.gateX) {
    // One stands on the plate, the nearest; the helper sees to it when one person plays.
    const nearest = onScreen(g).reduce((a, b) => (Math.abs(b.x - s.plate.x) < Math.abs(a.x - s.plate.x) ? b : a))
    const keeper = g.nPlayers === 1 ? g.s.players[1] : nearest
    if (keeper === p && s.plate.x - p.x < 900) return Math.abs(s.plate.x - p.x) < 50 ? null : s.plate.x
    if (!s.plate.open && p.x > s.plate.gateX - 200) return null
  }
  return others.some((o) => o.x < p.x - WAIT_PX) ? null : p.x + 2 * HUNT_PX
}

function stageSteps(g) {
  const s = g.s
  const out = []
  if (s.phase === 'clear') return out
  humans(g).forEach((p, player) => {
    if (p.down) return
    const near = (list) => list.reduce((best, e) => (Math.abs(e.x - p.x) < Math.abs((best?.x ?? Infinity) - p.x) ? e : best), null)
    const seen = near(s.enemies.filter((e) => !e.dead && e.attackable !== false && e.state !== 'spawn' && e.state !== 'enter'))
    const foe = seen && (s.arena || Math.abs(seen.x - p.x) < HUNT_PX) ? seen : null
    const to = goal(g, p, foe)
    if (to !== null) out.push(walk(player, to - p.x))
    if (foe ? Math.abs(foe.x - p.x) < STRIKE_PX : s.pots.some((b) => b.hp > 0 && Math.abs(b.x - p.x) < 150)) out.push(act(player, 'back'))
    if (!p.onGround) return
    const dir = to === null ? 0 : Math.sign(to - p.x)
    const gap = dir ? nextGap(s.def, p.x, dir, TAKEOFF_PX + (PLAYER.speed * AHEAD_MS) / 1000) : null
    const jumps = [gap && (1000 * Math.max(0, gap.d - TAKEOFF_PX)) / PLAYER.speed, dodge(s, p)].filter((ms) => ms !== null)
    const inMs = Math.round(Math.min(...jumps))
    // At the edge already, the jump and the first stride are one move of both feet.
    if (jumps.length) out.push(inMs > 0 ? { ...act(player, 'front'), inMs } : act(player, 'front'))
  })
  return out
}

/** The step each kind of prompt box asks for; the arrows of the walk box go both ways, the way on is right. */
function promptSteps(g) {
  const s = g.s
  const out = []
  const both = (key) => humans(g).forEach((p, player) => { if (!p.down) out.push(act(player, key)) })
  // "Get close" and "stand on the plate" name a place, so the step is the one that goes there.
  const goTo = (x, room) => humans(g).forEach((p, player) => { if (!p.down && Math.abs(x - p.x) > room) out.push(walk(player, x - p.x)) })
  eachPrompt(s, g.nPlayers, (kind, seat) => {
    if (kind === 'walk') out.push(walk(seat, Infinity))
    else if (kind === 'jump') out.push(act(seat, 'front'))
    else if (kind === 'attack') out.push(act(seat, 'back'))
    else if (kind === 'team' || kind === 'shield') both('back')
    else if (kind === 'revive') goTo(s.players.find((p) => p.down).x, REVIVE.radius)
    else if (kind === 'plate') goTo(s.plate.x, 50)
  })
  return out
}

/** On the results nothing helps: a step there throws the run's numbers away. */
export function nextSteps(g, paused = false) {
  if (paused || g.s.mode === 'results') return NOTHING
  if (g.s.mode === 'title') return g.menu.changed ? NOTHING : menuSteps(g.menu)
  return stageSteps(g)
}

export function shownSteps(g, paused = false) {
  if (paused) return NOTHING
  if (g.s.mode !== 'stage') return g.menu.idleHint ? NOTHING : menuSteps(g.menu)
  return g.s.phase === 'clear' ? NOTHING : promptSteps(g)
}
