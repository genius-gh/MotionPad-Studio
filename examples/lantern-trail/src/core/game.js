// The whole rules of the game: no DOM, no clock, no Math.random. Input arrives through feed();
// time advances only through tick(). The renderer and the sound engine read state and drain the
// event list; tests drive both with scripted cell events.
import { ATTACK, CAMERA, DT, GROUND_Y, PLAYER, REVIVE, SCORE, STAGE, TICK_MS, W } from './params.js'
import { createMenu } from './menu.js'
import { mulberry32 } from './rng.js'
import { STAGE_COUNT, clearOfGaps, gapNear, stageDef, standable } from './levels.js'
import { addItem, collectItems, spawnGroupUnits, updateEnemies, updateItems, updateOrbs, updateShocks, hitTargets, vanishAll, spawnBoss } from './enemies.js'
import { helperThink } from './ai.js'

/**
 * Position name -> action. Both seats use the same four names, so the same table serves the
 * corner seat and the edge seat: the names describe the plus the group is laid out as.
 */
export const KEY_ACTIONS = Object.freeze({ left: 'left', right: 'right', front: 'jump', back: 'attack' })
export const SEAT_KEYS = Object.freeze(['front', 'left', 'right', 'back'])

/** Ticks after the results screen opens in which steps are ignored, so a late foot cannot restart the run. */
export const RESULTS_LOCK_TICKS = 45
const WAVE_TICKS = 24
const OPTION_START = 'start'
const OPTION_AGAIN = 'again'
const OPTION_TITLE = 'title'

/** Where the heroes stand when a stage begins. */
const startX = (i) => 300 - i * 110

function makePlayer(id, helper) {
  return {
    id, helper, x: 0, y: GROUND_Y, px: 0, py: GROUND_Y, vx: 0, vy: 0, face: 1, onGround: true,
    held: { left: false, right: false, attack: false }, rel: { left: 0, right: 0 },
    coyote: 0, jumpBuf: 0, atkBuf: 0, cd: 0, atk: null, hp: PLAYER.startHp, inv: 0, freeze: 0, hurt: 0,
    down: false, downT: 0, revive: 0, power: 0, safeX: 0, fellInto: new Set(), atEdge: false, over: 0, fallT: 0, strand: 0, idle: 0, landed: 0, cheer: false,
    anim: 'idle', animT: 0, lastHitTick: -999,
  }
}

/**
 * `players` is the number of people on the mat (the helper is never one of them). The menu only
 * knows the human seats, so the helper cannot be captain and no crown is shown for one person.
 */
// groups[i]: the mat group player i stands on; it decides the hero's number, colour and shape.
// attract: the game shows itself with nobody on the mat. A run opens without the stage's name across
// the picture, and a new one follows the last stage in place of the results.
export function createGame({ players = 1, seed = 1, startStage = 0, lang = 'en', groups = [], attract = false } = {}) {
  const nPlayers = players >= 2 ? 2 : 1
  const lookOf = (i) => (i < nPlayers ? (groups[i] ?? i) : 1 - (groups[0] ?? 0))
  const g = {
    nPlayers, seed, startStage, attract, events: [], rng: mulberry32(seed), look: lookOf,
    menu: createMenu({ seats: Array.from({ length: nPlayers }, () => [...SEAT_KEYS]), groups: Array.from({ length: nPlayers }, (_, i) => groups[i] ?? i), options: [OPTION_START], lang }),
    s: null,
  }
  let host = null
  g.emit = (type, data = {}) => { if (g.events.length < 600) g.events.push({ type, ...data }) }
  g.s = freshRun(g)
  g.s.mode = 'title'
  g.menu.setPage({ options: [OPTION_START] })

  g.feed = (e) => feed(g, e)
  g.tick = () => tick(g)
  g.drain = () => { const out = g.events; g.events = []; return out }
  g.snapshot = () => snapshot(g)
  g.hurt = (p, fromX, dmg) => hurtPlayer(g, p, fromX, dmg)
  g.teamStrike = (e, p) => teamStrike(g, e, p)
  g.startRun = () => startRun(g)
  g.pointer = (id) => (g.s.mode === 'stage' ? [] : handleMenu(g, g.menu.pointer(id)))
  // A hand picked a captain in the game. The host's captain is changed in the host, or the two
  // would disagree.
  g.setCaptain = (p) => (g.s.mode === 'stage' || host !== null ? [] : handleMenu(g, g.menu.setCaptain(p)))
  // The host named a captain (a player index) or nobody (null); it holds at once, in a stage too.
  g.hostCaptain = (p) => {
    if (p === host) return []
    host = p
    g.menu.hostNamed = p !== null
    return handleMenu(g, g.menu.setCaptain(p))
  }
  g.setLang = (l) => g.menu.setLang(l)
  g.pressJump = (p) => pressJump(g, p)
  g.pressAttack = (p) => pressAttack(g, p)
  g.setDir = (p, d) => setDir(p, d)
  g.releaseAll = () => { for (const p of g.s.players) { p.held.left = p.held.right = p.held.attack = false; p.rel.left = p.rel.right = 0 } }
  return g
}

/**
 * Keeps the game's captain the host's: MotionPad.captain, then every captainchange. An older
 * runtime has no such member and throws for the event's name, so the member is looked for first.
 */
export function followHostCaptain(MP, g) {
  if (!('captain' in MP)) return
  g.hostCaptain(MP.captain)
  MP.on('captainchange', (e) => g.hostCaptain(e.player))
}

function freshRun(g) {
  const players = [makePlayer(0, false), makePlayer(1, g.nPlayers === 1)]
  return {
    mode: 'title', tick: 0, stageTick: 0, stageIndex: 0, phase: 'intro', phaseT: 0, def: null,
    players, enemies: [], orbs: [], shocks: [], items: [], pots: [], nextId: 1,
    cam: { x: 0, px: 0, lead: 0, lockMax: Infinity },
    plate: null, arena: null, groupsDone: new Set(), boss: null,
    score: 0, combo: { n: 0, t: 0 }, stats: null, stageResults: [], rank: 0,
    tut: { walk: [false, false], jump: [false, false], attack: [false, false], team: false },
    exitRequested: false, hitstop: 0, titleT: 0, wave: [0, 0], guided: false, bossDefeated: false,
    clearLines: null,
  }
}

function startRun(g) {
  const keepTick = g.s.tick
  g.rng = mulberry32(g.seed)
  g.s = freshRun(g)
  g.s.tick = keepTick
  g.s.score = 0
  g.s.stageResults = []
  loadStage(g, g.startStage)
  if (g.attract) g.s.phase = 'play'
  g.emit('runStart')
}

function loadStage(g, index) {
  const s = g.s
  const def = stageDef(index)
  s.stageIndex = index
  s.def = def
  s.mode = 'stage'
  s.phase = 'intro'
  s.phaseT = 0
  s.stageTick = 0
  s.enemies = []; s.orbs = []; s.shocks = []; s.items = []
  s.pots = def.pots.map(x => ({ id: s.nextId++, x, y: GROUND_Y, hp: 1, hw: 46, h: 90, flash: 0 }))
  for (const it of def.items) addItem(g, it.k, it.x, it.y, { still: true })
  s.groupsDone = new Set()
  s.arena = null
  s.boss = null
  s.bossDefeated = false
  s.plate = def.plate ? { x: def.plate.x, gateX: def.plate.gateX, pressed: false, latched: false, open: false } : null
  s.stats = { stars: 0, kills: 0, team: 0, falls: 0, downs: 0, together: 0, playing: 0, maxCombo: 0 }
  s.guided = false
  s.clearLines = null
  s.players.forEach((p, i) => {
    const alive = i < g.nPlayers || p.helper
    p.x = p.px = startX(i)
    p.y = p.py = GROUND_Y
    p.vx = p.vy = 0
    p.onGround = true
    p.hp = Math.max(p.hp, PLAYER.stageStartHp)
    p.down = false; p.inv = 90; p.atk = null; p.cd = 0; p.freeze = 0; p.jumpBuf = 0; p.atkBuf = 0; p.cheer = false
    p.power = 0; p.safeX = p.x; p.fellInto = new Set(); p.atEdge = false; p.over = 0; p.fallT = 0; p.strand = 0
    p.face = 1
    if (!alive) p.hp = 0
  })
  s.cam.x = s.cam.px = 0
  s.cam.lead = 0
  s.cam.lockMax = Infinity
  g.emit('stageStart', { stage: index })
}

// ---------------------------------------------------------------- input

function setDir(p, dir) {
  p.held.left = dir < 0
  p.held.right = dir > 0
  p.rel.left = p.rel.right = 0
}

function pressJump(g, p) {
  p.jumpBuf = PLAYER.jumpBufferTicks
  if (g.s.stageIndex === 0) g.s.tut.jump[p.id] = true
}

function pressAttack(g, p) {
  p.atkBuf = PLAYER.attackBufferTicks
}

function feed(g, e) {
  const s = g.s
  if (!e || (e.type !== 'down' && e.type !== 'up')) return
  const seat = e.player
  if (!Number.isInteger(seat) || seat < 0 || seat >= g.nPlayers) return
  if (s.mode !== 'stage') {
    if (s.mode === 'results' && s.phaseT < RESULTS_LOCK_TICKS && e.type === 'down') return
    handleMenu(g, g.menu.feed(e))
    return
  }
  const action = Object.hasOwn(KEY_ACTIONS, e.key) ? KEY_ACTIONS[e.key] : null
  if (!action) return
  const p = s.players[seat]
  const down = e.type === 'down'
  if (action === 'left' || action === 'right') {
    if (down) { p.held[action] = true; p.rel[action] = 0 } else { p.held[action] = false; p.rel[action] = PLAYER.releaseTicks }
  } else if (action === 'jump') {
    if (down) pressJump(g, p)
  } else if (action === 'attack') {
    p.held.attack = down
    if (down) { pressAttack(g, p); if (s.stageIndex === 0) s.tut.attack[seat] = true }
  }
}

// What the menu decided. The menu itself keeps the captain, the focus and the hold timers.
function handleMenu(g, events) {
  const s = g.s
  for (const e of events) {
    if (e.type === 'wave') { s.wave[e.player] = WAVE_TICKS; g.emit('wave', { player: e.player }) }
    else if (e.type === 'captain') g.emit('captain', { player: e.player, changed: e.changed })
    else if (e.type === 'confirm') {
      if (s.mode === 'title' && e.id === OPTION_START) startRun(g)
      else if (s.mode === 'results' && e.id === OPTION_AGAIN) startRun(g)
      else if (s.mode === 'results' && e.id === OPTION_TITLE) toTitle(g)
    } else if (e.type === 'back' && s.mode === 'results') toTitle(g)
    else if (e.type === 'leave' && s.mode === 'results') { s.exitRequested = true; g.emit('exit') }
    if (g.s !== s) break
  }
  return events
}

function toTitle(g) {
  const keepTick = g.s.tick
  g.s = freshRun(g)
  g.s.tick = keepTick
  g.menu.setPage({ options: [OPTION_START] })
}

// ---------------------------------------------------------------- tick

function tick(g) {
  const s = g.s
  s.tick++
  for (let i = 0; i < 2; i++) if (s.wave[i] > 0) s.wave[i]--
  if (s.mode === 'title') { s.titleT++; handleMenu(g, g.menu.tick(TICK_MS)); return }
  if (s.mode === 'results') { updateResults(g); return }

  s.stageTick++
  s.phaseT++
  if (s.hitstop > 0) s.hitstop--
  if (s.combo.t > 0 && --s.combo.t === 0) s.combo.n = 0

  const cleared = s.phase === 'clear'
  if (!cleared) {
    if (g.nPlayers === 1) helperThink(g, s.players[1], s.players[0])
    for (const p of s.players) updatePlayer(g, p)
    updatePlate(g)
    updateArenas(g)
    updateEnemies(g)
    updateOrbs(g)
    updateShocks(g)
    updateItems(g)
    collectItems(g)
    updateCamera(g)
    clampPlayers(g)
    strandCheck(g)
    stats(g)
    checkGoal(g)
    if (s.stageTick > STAGE.capTicks && !s.guided) { s.guided = true; g.emit('guided'); finishStage(g, true) }
  } else {
    for (const p of s.players) updateCheer(g, p)
    updateItems(g)
    updateCamera(g)
    if (s.phaseT >= (g.attract ? STAGE.attractClearTicks : STAGE.clearTicks)) nextStage(g)
  }
  if (s.phase === 'intro' && s.phaseT >= STAGE.introTicks) { s.phase = 'play'; s.phaseT = 0 }
}

function stats(g) {
  const s = g.s
  const alive = s.players.filter(p => !p.down && p.hp > 0)
  if (s.phase === 'intro') return
  s.stats.playing++
  if (g.nPlayers === 1 || (alive.length === 2 && Math.abs(s.players[0].x - s.players[1].x) < 650)) s.stats.together++
}

function activePlayers(g) {
  return g.s.players.filter((p, i) => i < g.nPlayers || p.helper)
}

function updateResults(g) {
  g.s.phaseT++
  handleMenu(g, g.menu.tick(TICK_MS))
}

// ---------------------------------------------------------------- players

function groundHeight(g, p) {
  const s = g.s
  if (standable(s.def, p.x)) return GROUND_Y
  return null
}

function updatePlayer(g, p) {
  const s = g.s
  const def = s.def
  p.px = p.x; p.py = p.y
  if (p.hp <= 0 && !p.down) { p.hp = 0 }
  if (p.freeze > 0) { p.freeze--; return }
  if (p.inv > 0) p.inv--
  if (p.cd > 0) p.cd--
  if (p.jumpBuf > 0) p.jumpBuf--
  if (p.atkBuf > 0) p.atkBuf--
  if (p.coyote > 0) p.coyote--
  if (p.rel.left > 0) p.rel.left--
  if (p.rel.right > 0) p.rel.right--
  if (p.hurt > 0) p.hurt--
  if (p.landed > 0) p.landed--
  p.animT++

  if (p.down) { updateDowned(g, p); return }

  const left = p.held.left || p.rel.left > 0
  const right = p.held.right || p.rel.right > 0
  if (p.onGround) p.over = 0
  const intent = left && right ? 0 : left ? -1 : right ? 1 : p.over
  if (intent !== 0 || p.held.attack || p.jumpBuf > 0) p.idle = 0; else p.idle++
  if (intent !== 0 && !p.atk) p.face = intent
  if (intent !== 0 && g.s.stageIndex === 0 && !p.helper && Math.abs(p.x - startX(p.id)) > 60) s.tut.walk[p.id] = true

  const control = p.onGround ? 1 : PLAYER.airControl
  const target = intent * PLAYER.speed
  if (p.hurt > 0) {
    p.vx *= 0.96
  } else if (intent !== 0) {
    const a = PLAYER.accel * control * DT
    if (p.vx < target) p.vx = Math.min(target, p.vx + a * (p.vx < 0 ? 1.6 : 1))
    else if (p.vx > target) p.vx = Math.max(target, p.vx - a * (p.vx > 0 ? 1.6 : 1))
  } else {
    const f = PLAYER.friction * (p.onGround ? 1 : 0.25) * DT
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f
  }

  if (p.jumpBuf > 0 && (p.onGround || p.coyote > 0)) {
    p.vy = -PLAYER.jumpSpeed
    // From the edge they wait at, a jump alone goes over: the prompt asks for nothing else.
    p.over = p.atEdge ? p.face : 0
    p.onGround = false
    p.coyote = 0
    p.jumpBuf = 0
    p.jumpedT = s.stageTick
    g.emit('jump', { p: p.id, x: p.x, y: p.y })
  }

  p.vy = Math.min(PLAYER.maxFall, p.vy + PLAYER.gravity * DT)
  const prevY = p.y
  p.x += p.vx * DT
  p.y += p.vy * DT
  waitAtEdge(p)

  // The gate is a wall from the left until it opens.
  if (s.plate && !s.plate.open && p.x > s.plate.gateX - 46 && p.px <= s.plate.gateX - 46 + 2) { p.x = s.plate.gateX - 46; p.vx = Math.min(0, p.vx) }
  if (p.x < 40) { p.x = 40; p.vx = Math.max(0, p.vx) }

  let landedOn = null
  if (p.vy >= 0) {
    if (standable(def, p.x) && prevY <= GROUND_Y + 2 && p.y >= GROUND_Y) landedOn = GROUND_Y
    for (const pl of def.platforms) {
      if (p.x > pl.x0 - 20 && p.x < pl.x1 + 20 && prevY <= pl.y + 4 && p.y >= pl.y) landedOn = pl.y
    }
  }
  if (landedOn !== null) {
    if (!p.onGround) { p.landed = 8; g.emit('land', { p: p.id, x: p.x, y: landedOn, vy: p.vy }) }
    p.y = landedOn; p.vy = 0; p.onGround = true; p.coyote = PLAYER.coyoteTicks
    if (landedOn === GROUND_Y && clearOfGaps(def, p.x, 60)) p.safeX = p.x
  } else if (p.onGround) {
    // Walked off an edge: coyote time keeps the jump available a moment longer.
    p.onGround = false
    if (p.coyote === 0) p.coyote = PLAYER.coyoteTicks
  }

  if (p.y > GROUND_Y + 320) fall(g, p)

  attackStep(g, p)
  if (p.power > 0) p.power--
  animate(p)
}

/**
 * A hero who has fallen into a gap does not walk into it again: they stop at its edge, where the jump
 * prompt comes up, until they jump. Else a walk tile that is held, or stepped again and again, takes
 * them in every time they come back. A blow still throws them in.
 */
function waitAtEdge(p) {
  p.atEdge = false
  if (!p.onGround || p.y < GROUND_Y || p.hurt > 0) return
  for (const gap of p.fellInto) {
    const side = p.px < (gap.x0 + gap.x1) / 2 ? 1 : -1
    const edge = side > 0 ? gap.x0 - PLAYER.edgeRoom : gap.x1 + PLAYER.edgeRoom
    if ((p.x - edge) * side < 0) continue
    // Who came down nearer to the gap than that stays where they are.
    p.x = side > 0 ? Math.max(edge, Math.min(p.px, p.x)) : Math.min(edge, Math.max(p.px, p.x))
    if (p.vx * side > 0) p.vx = 0
    p.atEdge = true
  }
}

function fall(g, p) {
  const s = g.s
  const def = s.def
  const gap = gapNear(def, p.x)
  if (gap) p.fellInto.add(gap)
  if (!p.helper) { s.stats.falls++; s.score = Math.max(0, s.score - SCORE.fallCost) }
  g.emit('fall', { p: p.id, x: p.x })
  p.x = p.safeX
  p.y = GROUND_Y; p.vx = 0; p.vy = 0; p.onGround = true; p.inv = 120; p.freeze = 0
  p.px = p.x; p.py = p.y
  g.emit('bubblePop', { x: p.x, y: p.y - 60 })
}

function attackStep(g, p) {
  const s = g.s
  if (!p.atk && p.cd <= 0 && (p.atkBuf > 0 || (p.held.attack && !p.helper))) {
    const t = nearestTarget(g, p)
    if (t) {
      p.face = t.x >= p.x ? 1 : -1
      if (Math.abs(t.x - p.x) < ATTACK.lungeRange && Math.abs(t.x - p.x) > 70) p.vx = p.face * ATTACK.lunge
    }
    p.atk = { t: 0, face: p.face, hit: new Set() }
    p.atkBuf = 0
    g.emit('swing', { p: p.id, x: p.x, y: p.y, face: p.face })
  }
  if (!p.atk) return
  p.atk.t++
  if (p.atk.t >= ATTACK.startup && p.atk.t <= ATTACK.activeEnd) {
    const reach = p.power > 0 ? ATTACK.reachFlame : ATTACK.reach
    const f = p.atk.face
    const x0 = f > 0 ? p.x - 24 : p.x - reach
    const x1 = f > 0 ? p.x + reach : p.x + 24
    hitTargets(g, p, { x0, x1, y0: p.y - ATTACK.halfHeight - 90, y1: p.y + 30 })
  }
  if (p.atk.t >= ATTACK.total) { p.atk = null; p.cd = ATTACK.cooldown - ATTACK.total + 8 }
}

function nearestTarget(g, p) {
  const s = g.s
  let best = null
  let bd = ATTACK.autoRange
  const consider = (t) => {
    const d = Math.abs(t.x - p.x)
    if (d < bd && Math.abs(t.y - p.y) < 420) { bd = d; best = t }
  }
  for (const e of s.enemies) if (!e.dead && e.attackable !== false) consider(e)
  for (const o of s.orbs) consider(o)
  for (const b of s.pots) consider(b)
  return best
}

function updateDowned(g, p) {
  const s = g.s
  p.downT++
  p.vx = 0; p.vy = 0
  const mate = s.players.find(o => o !== p && !o.down && o.hp > 0 && (o.id < g.nPlayers || o.helper))
  // The bubble floats up and drifts after the partner.
  const floatY = GROUND_Y - 150
  p.y += (floatY - p.y) * 0.08
  p.onGround = false
  if (mate) {
    const dx = mate.x - p.x
    if (Math.abs(dx) > 260) p.x += Math.sign(dx) * Math.min(Math.abs(dx) - 200, 9)
    if (Math.abs(mate.x - p.x) < REVIVE.radius && Math.abs(mate.y - GROUND_Y) < 260) {
      p.revive++
      if (p.revive >= REVIVE.ticks) { reviveNow(g, p, REVIVE.hpAfter, false); return }
    } else if (p.revive > 0) p.revive -= 2
    if (p.revive < 0) p.revive = 0
  }
  const limit = mate ? REVIVE.autoWithPartner : REVIVE.autoAlone
  if (p.downT >= limit) reviveNow(g, p, REVIVE.autoHp, true)
}

function reviveNow(g, p, hp, auto) {
  const s = g.s
  p.down = false; p.hp = hp; p.inv = 130; p.revive = 0; p.downT = 0
  p.y = GROUND_Y; p.vy = 0; p.onGround = true; p.cd = 0
  if (!standable(s.def, p.x)) p.x = p.safeX
  if (auto) s.score = Math.max(0, s.score - SCORE.autoReviveCost)
  g.emit('revive', { p: p.id, x: p.x, y: p.y, auto })
}

export function hurtPlayer(g, p, fromX, dmg = 1) {
  const s = g.s
  if (p.down || p.inv > 0 || p.hp <= 0 || s.phase === 'clear') return false
  p.hp = Math.max(0, p.hp - dmg)
  p.inv = PLAYER.invTicks
  p.hurt = 24
  p.freeze = 5
  p.atk = null
  const dir = p.x >= fromX ? 1 : -1
  p.vx = dir * PLAYER.knockback
  p.vy = -520
  p.onGround = false
  g.emit('hurt', { p: p.id, x: p.x, y: p.y - 60 })
  if (p.hp === 0) {
    p.down = true; p.downT = 0; p.revive = 0
    s.stats.downs++
    g.emit('down', { p: p.id, x: p.x, y: p.y })
  }
  return true
}

function animate(p) {
  let a
  if (p.down) a = 'down'
  else if (p.hurt > 0) a = 'hurt'
  else if (p.atk) a = 'attack'
  else if (!p.onGround) a = p.vy < 0 ? 'jump' : 'fall'
  else if (Math.abs(p.vx) > 40) a = 'walk'
  else a = 'idle'
  if (a !== p.anim) { p.anim = a; p.animT = 0 }
}

function updateCheer(g, p) {
  p.px = p.x; p.py = p.y
  p.animT++
  p.cheer = true
  if (p.down) { p.down = false; p.hp = Math.max(2, p.hp); p.y = GROUND_Y }
  p.atk = null
  p.vy = Math.min(PLAYER.maxFall, p.vy + PLAYER.gravity * DT)
  p.y += p.vy * DT
  if (p.y >= GROUND_Y) { p.y = GROUND_Y; p.vy = p.animT % 70 === 35 ? -700 : 0 }
  p.vx = 0
  p.anim = p.y < GROUND_Y - 4 ? 'jump' : 'idle'
}

// ---------------------------------------------------------------- plate, arenas, camera

function updatePlate(g) {
  const s = g.s
  const pl = s.plate
  if (!pl) return
  let pressed = false
  for (const p of s.players) if (!p.down && p.hp > 0 && p.onGround && Math.abs(p.x - pl.x) < 80) pressed = true
  if (pressed !== pl.pressed) g.emit(pressed ? 'plateOn' : 'plateOff', { x: pl.x })
  pl.pressed = pressed
  if (!pl.latched) for (const p of s.players) if (p.x > pl.gateX + 140) { pl.latched = true; break }
  const open = pressed || pl.latched
  if (open !== pl.open) g.emit(open ? 'gateOpen' : 'gateClose', { x: pl.gateX })
  pl.open = open
}

function lead(g) {
  const live = g.s.players.filter((p, i) => !p.down && (i < g.nPlayers || p.helper))
  const pool = live.length ? live : g.s.players.slice(0, g.nPlayers)
  return pool.reduce((m, p) => Math.max(m, p.x), -Infinity)
}

function updateArenas(g) {
  const s = g.s
  const def = s.def
  const front = lead(g)
  const w = g.nPlayers
  def.groups.forEach((grp, gi) => {
    if (s.groupsDone.has(gi)) return
    const wake = grp.lock ? front >= grp.x : s.cam.x + W + 200 >= grp.x
    if (!wake) return
    s.groupsDone.add(gi)
    if (grp.lock) {
      s.arena = { gi, wave: -1, timer: 0, pause: 0, grp }
      s.cam.lockMax = grp.x - 420
      g.emit('arenaStart', { x: grp.x })
    } else {
      spawnGroupUnits(g, grp.waves[0], grp.x, false)
    }
  })
  const a = s.arena
  if (a) {
    a.timer++
    const alive = s.enemies.some(e => !e.dead && !e.minion)
    if (a.pause > 0) a.pause--
    else if (!alive && a.timer > 1) {
      if (a.wave + 1 < a.grp.waves.length) {
        a.wave++
        spawnGroupUnits(g, a.grp.waves[a.wave], s.cam.x + 380, true)
        a.pause = 30
        g.emit('wave', { wave: a.wave })
      } else {
        s.arena = null
        s.cam.lockMax = Infinity
        g.emit('arenaEnd', { x: a.grp.x })
        if (s.stageIndex !== 2 || !s.boss) maybeReward(g, a.grp.x)
      }
    }
    if (a && a.timer > STAGE.arenaTimeout) {
      vanishAll(g)
      s.arena = null
      s.cam.lockMax = Infinity
      g.emit('arenaEnd', { x: a.grp.x, timeout: true })
    }
  }
  if (def.boss && !s.boss && !s.bossDefeated && front >= def.boss.x && !s.arena) {
    s.cam.lockMax = def.boss.lockX
    spawnBoss(g)
  }
  void w
}

function maybeReward(g, x) {
  addItem(g, 'heart', x + 120, GROUND_Y - 160, { fall: true })
}

function updateCamera(g) {
  const s = g.s
  const cam = s.cam
  cam.px = cam.x
  const live = s.players.filter((p, i) => (i < g.nPlayers || p.helper) && (!p.down || true))
  const cx = live.reduce((a, p) => a + p.x, 0) / live.length
  const face = live.reduce((a, p) => a + (Math.abs(p.vx) > 20 ? Math.sign(p.vx) : 0), 0) / live.length
  cam.lead += (face * CAMERA.lead - cam.lead) * (1 - Math.exp(-CAMERA.leadSmooth * DT))
  let target = cx + cam.lead - W / 2
  const max = Math.min(cam.lockMax, s.def.length - W)
  target = Math.max(0, Math.min(max, target))
  cam.x += (target - cam.x) * (1 - Math.exp(-CAMERA.smooth * DT))
  cam.x = Math.max(0, Math.min(max, cam.x))
}

function clampPlayers(g) {
  const s = g.s
  const lo = s.cam.x + CAMERA.margin
  const hi = s.cam.x + W - CAMERA.margin
  for (const p of s.players) {
    if (p.down) continue
    if (p.x < lo) { p.x = lo; if (p.vx < 0) p.vx = 0 }
    if (p.x > hi) { p.x = hi; if (p.vx > 0) p.vx = 0 }
  }
}

// A player left far behind (for example held at a closed gate by their own mistake, or simply
// idle) is carried to the partner in a bubble. Nobody is ever stuck off screen.
function strandCheck(g) {
  const s = g.s
  const act = s.players.filter((p, i) => i < g.nPlayers || p.helper)
  if (act.length < 2) return
  const [a, b] = act
  const far = Math.abs(a.x - b.x) > CAMERA.strandDistance
  for (const p of act) {
    const mate = p === a ? b : a
    if (far && p.x < mate.x && !p.down) {
      if (++p.strand >= CAMERA.strandTicks) {
        p.strand = 0
        p.x = Math.min(mate.x - 140, s.plate && !s.plate.open ? s.plate.gateX - 60 : Infinity)
        p.y = GROUND_Y; p.vx = p.vy = 0; p.onGround = true; p.inv = 60
        if (!standable(s.def, p.x)) p.x = mate.safeX
        g.emit('bubblePop', { x: p.x, y: p.y - 60 })
      }
    } else p.strand = 0
  }
}

// ---------------------------------------------------------------- stage flow and score

export function addScore(g, n) { g.s.score += n }

export function teamStrike(g, e, p) {
  const s = g.s
  s.stats.team++
  s.combo.n = s.combo.t > 0 ? s.combo.n + 1 : 1
  s.combo.t = ATTACK.comboTicks
  s.stats.maxCombo = Math.max(s.stats.maxCombo, s.combo.n)
  s.score += SCORE.teamStrike * Math.min(4, s.combo.n)
  s.tut.team = true
  g.emit('team', { x: e.x, y: e.y - e.h / 2, n: s.combo.n })
}

function checkGoal(g) {
  const s = g.s
  const def = s.def
  if (s.phase === 'intro') return
  if (s.stageIndex === 2) {
    if (s.bossDefeated && s.phase === 'play') finishStage(g, false)
    return
  }
  const live = s.players.filter((p, i) => i < g.nPlayers || p.helper)
  if (!s.arena && live.some(p => p.x >= def.goalX - 40)) finishStage(g, false)
}

function finishStage(g, guided) {
  const s = g.s
  if (s.phase === 'clear') return
  vanishAll(g)
  s.arena = null
  s.cam.lockMax = Infinity
  s.phase = 'clear'
  s.phaseT = 0
  const t = s.stageTick / 60
  const lines = []
  const timeBonus = guided ? 0 : Math.round(Math.max(0, s.def.par - t) * SCORE.timeRate)
  const together = Math.round(SCORE.togetherMax * (s.stats.playing ? s.stats.together / s.stats.playing : 1))
  const noDown = s.stats.downs === 0 ? SCORE.noDownBonus : 0
  lines.push({ k: 'clear', v: SCORE.stageBonus }, { k: 'time', v: timeBonus }, { k: 'together', v: g.nPlayers === 2 ? together : 0 }, { k: 'safe', v: noDown })
  const total = lines.reduce((a, l) => a + l.v, 0)
  s.score += total
  s.clearLines = lines
  s.stageResults.push({ stage: s.stageIndex, seconds: Math.round(t), lines, stars: s.stats.stars, kills: s.stats.kills, team: s.stats.team, falls: s.stats.falls, downs: s.stats.downs, guided })
  // Everyone gathers at the lantern.
  const gx = guided ? Math.min(s.cam.x + W / 2, s.def.length - 300) : Math.max(...s.players.map(p => p.x))
  s.players.forEach((p, i) => { if (i < g.nPlayers || p.helper) { p.x = Math.min(gx - i * 130, s.def.length - 100); p.y = GROUND_Y; p.vy = 0; p.vx = 0; p.px = p.x; p.py = p.y } })
  g.emit('stageClear', { stage: s.stageIndex })
}

function nextStage(g) {
  const s = g.s
  if (s.stageIndex + 1 < STAGE_COUNT) { loadStage(g, s.stageIndex + 1); return }
  if (g.attract) { startRun(g); return }
  s.mode = 'results'
  s.phaseT = 0
  const sc = s.score
  s.rank = 1 + SCORE.rankSteps.filter(v => sc >= v).length
  g.menu.setPage({ options: [OPTION_AGAIN, OPTION_TITLE] })
  g.emit('results', { rank: s.rank })
}

// ---------------------------------------------------------------- read-only view

function snapshot(g) {
  const s = g.s
  return {
    mode: s.mode, stage: s.stageIndex, phase: s.phase, tick: s.tick, stageTick: s.stageTick, score: s.score,
    rank: s.rank, cam: Math.round(s.cam.x), combo: s.combo.n,
    players: s.players.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), hp: p.hp, down: p.down, power: p.power, anim: p.anim })),
    enemies: s.enemies.filter(e => !e.dead).map(e => ({ t: e.type, x: Math.round(e.x), y: Math.round(e.y), st: e.state, hp: e.hp })),
    boss: s.boss ? { hp: s.boss.hp, phase: s.boss.phase, st: s.boss.state, shield: s.boss.shield } : null,
    arena: !!s.arena, gate: s.plate ? { open: s.plate.open, x: s.plate.gateX, plate: s.plate.x } : null,
  }
}
