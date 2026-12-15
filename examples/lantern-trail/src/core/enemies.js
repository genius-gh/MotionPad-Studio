// Enemies, the boss, projectiles, shock waves, pots and pickups. Every enemy announces its
// attack with a visible wind-up (telegraph) that lasts at least half a second.
import { ATTACK, BOSS, DT, ENEMY, GROUND_Y, PLAYER, SCORE, W } from './params.js'
import { standable } from './levels.js'

const GRAV = 2900
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0

function living(g) {
  return g.s.players.filter((p, i) => (i < g.nPlayers || p.helper) && !p.down && p.hp > 0)
}

function nearest(g, e) {
  let best = null
  let bd = Infinity
  for (const p of living(g)) {
    const d = Math.abs(p.x - e.x)
    if (d < bd) { bd = d; best = p }
  }
  return best
}

const bodyBox = (p) => ({ x0: p.x - PLAYER.halfWidth + 6, x1: p.x + PLAYER.halfWidth - 6, y0: p.y - PLAYER.height, y1: p.y })
const enemyBox = (e, shrink = 0) => ({ x0: e.x - e.hw + shrink, x1: e.x + e.hw - shrink, y0: e.y - e.h + shrink, y1: e.y })

function make(g, type, x, y, extra = {}) {
  const s = g.s
  const d = ENEMY[type] ?? {}
  const e = {
    id: s.nextId++, type, x, y, px: x, py: y, vx: 0, vy: 0, face: -1, hp: d.hp ?? 1, maxHp: d.hp ?? 1,
    hw: d.hw ?? 50, h: d.h ?? 80, state: 'spawn', st: 40, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0,
    armored: false, harmful: false, attackable: true, minion: false, value: d.value ?? 0, lastHit: {}, travel: 0,
    ...extra,
  }
  s.enemies.push(e)
  return e
}

export function spawnGroupUnits(g, units, baseX, arena) {
  const s = g.s
  let i = 0
  for (const u of units) {
    if (u.c === 2 && g.nPlayers < 2) continue
    let x
    if (arena) {
      const col = Math.floor(i / 2)
      x = i % 2 === 0 ? s.cam.x + W - 250 - 210 * col : s.cam.x + 250 + 210 * col
    } else x = baseX + u.dx
    const y = u.t === 'bat' ? GROUND_Y - 380 : GROUND_Y
    const e = make(g, u.t, x, y, { home: x })
    if (u.t === 'bat') { e.state = 'spawn'; e.st = 30 }
    g.emit('spawn', { x, y: y - 40, type: u.t })
    i++
  }
}

export function vanishAll(g) {
  const s = g.s
  for (const e of s.enemies) if (!e.dead) { g.emit('vanish', { x: e.x, y: e.y - e.h / 2 }); e.dead = true; e.deadT = 90; e.vanished = true }
  s.orbs.length = 0
  s.shocks.length = 0
  if (s.boss && !s.bossDefeated) { s.boss.dead = true; s.bossDefeated = true; s.boss = null }
}

// ---------------------------------------------------------------- hits from the players

export function hitTargets(g, p, box) {
  const s = g.s
  const seen = p.atk.hit
  for (const e of s.enemies) {
    if (e.dead || seen.has(e.id) || e.attackable === false) continue
    if (overlap(box, enemyBox(e))) { seen.add(e.id); damageEnemy(g, e, p) }
  }
  for (const o of s.orbs) {
    if (o.dead || seen.has(o.id)) continue
    if (overlap(box, { x0: o.x - o.r, x1: o.x + o.r, y0: o.y - o.r, y1: o.y + o.r })) {
      seen.add(o.id); o.dead = true
      s.score += 5
      g.emit('orbPop', { x: o.x, y: o.y })
    }
  }
  for (const b of s.pots) {
    if (b.hp <= 0 || seen.has(b.id)) continue
    if (overlap(box, { x0: b.x - b.hw, x1: b.x + b.hw, y0: b.y - b.h, y1: b.y })) { seen.add(b.id); breakPot(g, b, p) }
  }
}

export function breakPot(g, b, p) {
  const s = g.s
  b.hp = 0
  g.emit('potBreak', { x: b.x, y: b.y - 40 })
  p.freeze = Math.max(p.freeze, 2)
  const r = g.rng()
  const n = 1 + Math.floor(g.rng() * 3)
  for (let i = 0; i < n; i++) addItem(g, 'star', b.x + (i - 1) * 40, b.y - 60, { pop: true })
  if (r > 0.82 && s.players.some(q => q.hp < PLAYER.maxHp)) addItem(g, 'heart', b.x, b.y - 80, { pop: true })
  else if (r < 0.07 && s.stageIndex > 0) addItem(g, 'flame', b.x, b.y - 80, { pop: true })
}

function damageEnemy(g, e, p) {
  const s = g.s
  const other = e.lastHit[1 - p.id]
  const teamed = other !== undefined && s.tick - other <= ATTACK.teamWindow
  e.lastHit[p.id] = s.tick
  if (e.type === 'boss') return damageBoss(g, e, p, teamed)
  if (e.armored) {
    g.emit('clink', { x: e.x, y: e.y - e.h / 2 })
    p.vx = -p.atk.face * 160
    return
  }
  let dmg = 1 + (p.power > 0 ? 1 : 0)
  if (teamed) { dmg += 1; e.lastHit = {}; g.teamStrike(e, p) }
  e.hp -= dmg
  e.flash = 8
  e.freeze = e.hp <= 0 ? 6 : 3
  p.freeze = Math.max(p.freeze, e.hp <= 0 ? 4 : 2)
  e.vx = p.atk.face * (e.type === 'roller' ? 90 : 300)
  if (e.type !== 'bat' && e.type !== 'spitter' && e.type !== 'roller') e.vy = -260
  if (e.state === 'warn' || e.state === 'crouch') { e.state = 'stun'; e.st = 24 }
  if (e.type === 'bat' && e.state !== 'dead') { e.state = 'stun'; e.st = 20; e.harmful = false }
  g.emit('hit', { x: e.x, y: e.y - e.h / 2, p: p.id, teamed, face: p.atk.face })
  if (e.hp <= 0) killEnemy(g, e)
}

function killEnemy(g, e) {
  const s = g.s
  e.dead = true
  e.deadT = 0
  e.harmful = false
  s.stats.kills++
  s.score += e.value
  g.emit('kill', { x: e.x, y: e.y - e.h / 2, type: e.type, value: e.value })
  const stars = e.type === 'roller' || e.type === 'spitter' ? 4 : 2
  for (let i = 0; i < stars; i++) addItem(g, 'star', e.x + (i - stars / 2) * 36, e.y - e.h / 2, { pop: true })
  if (g.rng() < 0.12 && !e.minion) addItem(g, 'heart', e.x, e.y - e.h / 2, { pop: true })
}

// ---------------------------------------------------------------- enemy brains

export function updateEnemies(g) {
  const s = g.s
  for (const e of s.enemies) {
    e.px = e.x; e.py = e.y
    if (e.dead) { e.deadT++; if (!e.vanished) { e.x += e.vx * DT; e.vx *= 0.95; e.y += e.vy * DT; e.vy += GRAV * DT * 0.6 } continue }
    if (e.freeze > 0) { e.freeze--; continue }
    e.age++
    if (e.flash > 0) e.flash--
    switch (e.type) {
      case 'mossling': mossling(g, e); break
      case 'bat': bat(g, e); break
      case 'roller': roller(g, e); break
      case 'spitter': spitter(g, e); break
      case 'boss': boss(g, e); break
    }
    if (e.harmful && !e.dead) contact(g, e)
  }
  s.enemies = s.enemies.filter(e => !(e.dead && e.deadT > 70))
  s.pots = s.pots.filter(b => b.hp > 0 || (b.gone = (b.gone ?? 0) + 1) < 2)
}

function contact(g, e) {
  const box = enemyBox(e, e.type === 'boss' ? 30 : 8)
  for (const p of living(g)) {
    if (overlap(box, bodyBox(p))) g.hurt(p, e.x)
  }
}

function groundStep(g, e, gravity = GRAV) {
  e.vy += gravity * DT
  e.x += e.vx * DT
  const prev = e.y
  e.y += e.vy * DT
  if (e.vy >= 0 && prev <= GROUND_Y + 2 && e.y >= GROUND_Y && standable(g.s.def, e.x, e.hw * 0.4)) {
    e.y = GROUND_Y
    const landed = e.vy > 300
    e.vy = 0
    return landed ? 'landed' : 'ground'
  }
  if (e.y > GROUND_Y + 380) { e.dead = true; e.deadT = 99; e.vanished = true }
  return e.y >= GROUND_Y && e.vy === 0 ? 'ground' : 'air'
}

function mossling(g, e) {
  const t = nearest(g, e)
  e.harmful = false
  switch (e.state) {
    case 'spawn':
      if (--e.st <= 0) e.state = 'walk'
      return
    case 'walk': {
      if (t) e.face = t.x >= e.x ? 1 : -1
      e.vx = t ? e.face * 85 : 0
      groundStep(g, e)
      if (t && Math.abs(t.x - e.x) < 560 && e.age > 40) { e.state = 'crouch'; e.st = 40; e.vx = 0; g.emit('telegraph', { x: e.x, type: 'mossling' }) }
      return
    }
    case 'crouch':
      e.vx = 0
      if (--e.st <= 0) {
        e.state = 'hop'
        if (t) e.face = t.x >= e.x ? 1 : -1
        const dx = t ? t.x - e.x : e.face * 200
        e.vy = -780
        e.vx = Math.max(-380, Math.min(380, dx / 0.54))
        e.y -= 2
      }
      return
    case 'hop': {
      e.harmful = true
      const r = groundStep(g, e)
      if (r === 'landed' || r === 'ground') { e.state = 'rest'; e.st = 70; e.vx = 0; e.harmful = false; g.emit('thud', { x: e.x, y: e.y }) }
      return
    }
    case 'rest':
      e.vx *= 0.8
      groundStep(g, e)
      if (--e.st <= 0) e.state = 'walk'
      return
    case 'stun':
      e.vx *= 0.9
      groundStep(g, e)
      if (--e.st <= 0) e.state = 'walk'
      return
    default:
      e.state = 'walk'
  }
}

function bat(g, e) {
  const t = nearest(g, e)
  const hoverY = GROUND_Y - 360 + Math.sin(e.age * 0.07) * 36
  e.harmful = false
  switch (e.state) {
    case 'spawn':
      e.y += (hoverY - e.y) * 0.1
      if (--e.st <= 0) { e.state = 'hover'; e.st = 120 + (e.id % 4) * 20 }
      return
    case 'hover': {
      if (t) {
        const want = t.x + Math.sin(e.age * 0.03 + e.id) * 320
        e.vx += (Math.max(-190, Math.min(190, (want - e.x) * 2)) - e.vx) * 0.06
        e.face = t.x >= e.x ? 1 : -1
      }
      e.x += e.vx * DT
      e.y += (hoverY - e.y) * 0.08
      if (--e.st <= 0 && t && Math.abs(t.x - e.x) < 760) { e.state = 'warn'; e.st = 55; e.vx = 0; g.emit('telegraph', { x: e.x, type: 'bat' }) }
      return
    }
    case 'warn':
      e.y += (hoverY - 50 - e.y) * 0.1
      e.armored = false
      if (--e.st <= 0) {
        const tx = t ? t.x : e.x
        const ty = GROUND_Y - 60
        const dx = tx - e.x
        const dy = ty - e.y
        const len = Math.hypot(dx, dy) || 1
        e.vx = (dx / len) * 640
        e.vy = (dy / len) * 640
        e.state = 'dive'
        e.st = 60
      }
      return
    case 'dive':
      e.harmful = true
      e.x += e.vx * DT
      e.y += e.vy * DT
      if (e.y >= GROUND_Y - 40 || --e.st <= 0) { e.state = 'recover'; e.st = 100; e.vx = 0; e.vy = 0; e.harmful = false }
      return
    case 'recover':
      e.y += (hoverY - e.y) * 0.05
      if (--e.st <= 0) { e.state = 'hover'; e.st = 150 }
      return
    case 'stun':
      e.x += e.vx * DT; e.vx *= 0.9
      e.y += (hoverY - e.y) * 0.03
      if (--e.st <= 0) { e.state = 'hover'; e.st = 100 }
      return
    default:
      e.state = 'hover'
  }
}

function roller(g, e) {
  const t = nearest(g, e)
  const s = g.s
  e.harmful = false
  switch (e.state) {
    case 'spawn':
      e.armored = false
      if (--e.st <= 0) { e.state = 'walk'; e.st = 120 }
      return
    case 'walk':
      e.armored = false
      if (t) e.face = t.x >= e.x ? 1 : -1
      e.vx = t ? e.face * 70 : 0
      groundStep(g, e)
      if (--e.st <= 0 && t && Math.abs(t.x - e.x) < 800) { e.state = 'warn'; e.st = 78; e.vx = 0; g.emit('telegraph', { x: e.x, type: 'roller' }) }
      return
    case 'warn':
      e.armored = true
      if (--e.st <= 0) { e.state = 'roll'; e.travel = 0; e.vx = e.face * 560 }
      return
    case 'roll': {
      e.armored = true
      e.harmful = true
      groundStep(g, e)
      e.travel += Math.abs(e.vx) * DT
      const edge = e.x < s.cam.x + 90 || e.x > s.cam.x + W - 90
      const gapAhead = !standable(s.def, e.x + Math.sign(e.vx) * 90, 20)
      if (e.travel > 1500 || edge || gapAhead) { e.state = 'dizzy'; e.st = 120; e.vx = 0; e.armored = false; e.harmful = false; g.emit('thud', { x: e.x, y: e.y }) }
      return
    }
    case 'dizzy':
      e.armored = false
      groundStep(g, e)
      if (--e.st <= 0) { e.state = 'walk'; e.st = 100 }
      return
    case 'stun':
      groundStep(g, e)
      if (--e.st <= 0) { e.state = 'walk'; e.st = 60 }
      return
    default: e.state = 'walk'
  }
}

function spitter(g, e) {
  const t = nearest(g, e)
  const s = g.s
  e.harmful = false
  switch (e.state) {
    case 'spawn':
      if (--e.st <= 0) { e.state = 'idle'; e.st = 110 }
      return
    case 'idle':
      if (t) e.face = t.x >= e.x ? 1 : -1
      if (--e.st <= 0 && t && Math.abs(t.x - e.x) < 900) { e.state = 'charge'; e.st = 60; g.emit('telegraph', { x: e.x, type: 'spitter' }) }
      else if (e.st < 0) e.st = 20
      return
    case 'charge':
      if (t) e.face = t.x >= e.x ? 1 : -1
      if (--e.st <= 0) {
        const ox = e.x + e.face * 40
        const oy = e.y - 90
        const tx = t ? t.x : e.x + e.face * 400
        const dx = tx - ox
        const dy = (GROUND_Y - 60) - oy
        const len = Math.hypot(dx, dy) || 1
        s.orbs.push({ id: s.nextId++, x: ox, y: oy, vx: (dx / len) * 250, vy: (dy / len) * 250, r: 30, life: 520, dead: false })
        g.emit('orbShot', { x: ox, y: oy })
        e.state = 'idle'; e.st = 150
      }
      return
    case 'stun':
      if (--e.st <= 0) { e.state = 'idle'; e.st = 100 }
      return
    default: e.state = 'idle'
  }
}

export function updateOrbs(g) {
  const s = g.s
  for (const o of s.orbs) {
    if (o.dead) continue
    o.x += o.vx * DT; o.y += o.vy * DT; o.life--
    if (o.y > GROUND_Y - 10 || o.life <= 0 || o.x < s.cam.x - 200 || o.x > s.cam.x + W + 200) { o.dead = true; continue }
    const box = { x0: o.x - o.r + 6, x1: o.x + o.r - 6, y0: o.y - o.r + 6, y1: o.y + o.r - 6 }
    for (const p of living(g)) if (overlap(box, bodyBox(p)) && g.hurt(p, o.x)) { o.dead = true; g.emit('orbPop', { x: o.x, y: o.y }) }
  }
  s.orbs = s.orbs.filter(o => !o.dead)
}

export function updateShocks(g) {
  const s = g.s
  for (const k of s.shocks) {
    k.x += k.dir * k.speed * DT
    k.life--
    const box = { x0: k.x - 36, x1: k.x + 36, y0: GROUND_Y - k.h, y1: GROUND_Y }
    for (const p of living(g)) if (overlap(box, bodyBox(p))) g.hurt(p, k.x)
  }
  s.shocks = s.shocks.filter(k => k.life > 0 && k.x > s.cam.x - 150 && k.x < s.cam.x + W + 150)
}

// ---------------------------------------------------------------- the boss

export function spawnBoss(g) {
  const s = g.s
  const maxHp = g.nPlayers === 2 ? BOSS.hp2 : BOSS.hp1
  const e = make(g, 'boss', s.cam.x + W - 420, -260, { hw: BOSS.hw, h: BOSS.h, hp: maxHp, maxHp, value: BOSS.value, state: 'enter', st: 150, phase: 1, shield: 0, cycle: 0, armored: true, shieldT: 0, shieldCool: 0 })
  s.boss = e
  g.emit('bossStart', { x: e.x })
  return e
}

const BOSS_PATTERN = {
  1: ['swoop', 'slam', 'swoop'],
  2: ['slam', 'swoop', 'summon', 'swoop'],
  3: ['swoop', 'slam', 'swoop', 'summon'],
}
const HOVER_Y = GROUND_Y - 120

function bossAvg(g) {
  const l = living(g)
  return l.length ? l.reduce((a, p) => a + p.x, 0) / l.length : g.s.cam.x + W / 2
}

function damageBoss(g, e, p, teamed) {
  if (e.state === 'enter' || e.state === 'roar' || e.state === 'dying') { g.emit('clink', { x: e.x, y: e.y - e.h / 2 }); return }
  if (e.shield > 0) {
    if (teamed) {
      e.lastHit = {}
      e.shield--
      g.teamStrike(e, p)
      g.emit('shieldBreak', { x: e.x, y: e.y - e.h / 2, left: e.shield })
      e.flash = 8; e.freeze = 6; p.freeze = 4
      if (e.shield === 0) { e.state = 'stagger'; e.st = 200; e.harmful = false; e.shieldCool = 520 }
    } else g.emit('clink', { x: e.x, y: e.y - e.h / 2, shield: true })
    return
  }
  let dmg = 1 + (p.power > 0 ? 1 : 0)
  if (teamed) { dmg += 1; e.lastHit = {}; g.teamStrike(e, p) }
  e.hp -= dmg
  e.flash = 8
  e.freeze = 3
  p.freeze = Math.max(p.freeze, 2)
  g.emit('bossHit', { x: e.x, y: e.y - e.h / 2, p: p.id, teamed })
  g.emit('hit', { x: e.x, y: e.y - e.h / 2, p: p.id, teamed, face: p.atk.face })
  const maxHp = e.maxHp
  if (e.hp <= 0) { dyingBoss(g, e); return }
  if (e.phase === 1 && e.hp <= Math.ceil(maxHp * 0.66)) enterPhase(g, e, 2)
  else if (e.phase === 2 && e.hp <= Math.ceil(maxHp * 0.33)) enterPhase(g, e, 3)
}

function enterPhase(g, e, n) {
  e.phase = n
  e.cycle = 0
  e.state = 'roar'
  e.st = 110
  e.harmful = false
  e.shield = 0
  g.emit('bossPhase', { phase: n, x: e.x })
}

function dyingBoss(g, e) {
  const s = g.s
  e.state = 'dying'
  e.st = 170
  e.hp = 0
  e.harmful = false
  e.shield = 0
  s.stats.kills++
  s.score += e.value
  for (const o of s.enemies) if (o !== e && !o.dead) { o.dead = true; o.deadT = 40; o.vanished = true; g.emit('vanish', { x: o.x, y: o.y - 40 }) }
  s.orbs.length = 0; s.shocks.length = 0
  g.emit('bossDown', { x: e.x, y: e.y })
}

function boss(g, e) {
  const s = g.s
  const cam = s.cam
  e.harmful = false
  if (e.shieldCool > 0) e.shieldCool--
  if (e.phase === 3 && e.shield === 0 && e.shieldCool <= 0 && e.state === 'hover') { e.shield = BOSS.shieldCharges; e.shieldT = 0; g.emit('shieldUp', { x: e.x }) }
  if (e.shield > 0 && ++e.shieldT > BOSS.shieldTimeout) { e.shield = 0; e.shieldCool = 420; g.emit('shieldFade', { x: e.x }) }
  const left = cam.x + 190
  const right = cam.x + W - 190
  switch (e.state) {
    case 'enter':
      e.y += (HOVER_Y - e.y) * 0.04
      e.armored = true
      if (--e.st <= 0) { e.state = 'hover'; e.st = 100; e.armored = false; g.emit('bossRoar', { x: e.x }) }
      return
    case 'roar':
      e.y += (HOVER_Y - 40 - e.y) * 0.08
      if (--e.st === 60 && e.phase === 2) bossSummon(g, e)
      if (e.st <= 0) { e.state = 'hover'; e.st = 80 }
      return
    case 'hover': {
      const want = Math.max(left, Math.min(right, bossAvg(g) + Math.sin(e.age * 0.02) * 260))
      e.x += Math.max(-170 * DT, Math.min(170 * DT, want - e.x))
      e.y += (HOVER_Y + Math.sin(e.age * 0.06) * 24 - e.y) * 0.08
      e.face = bossAvg(g) >= e.x ? 1 : -1
      if (--e.st <= 0) {
        const list = BOSS_PATTERN[e.phase]
        const next = list[e.cycle % list.length]
        e.cycle++
        if (next === 'swoop') {
          const avg = bossAvg(g)
          e.side = avg < cam.x + W / 2 ? 1 : -1
          e.state = 'swoopWarn'; e.st = 80; g.emit('telegraph', { x: e.x, type: 'boss' })
        } else if (next === 'slam') { e.state = 'slamWarn'; e.st = 70; g.emit('telegraph', { x: e.x, type: 'boss' }) }
        else { e.state = 'summon'; e.st = 70 }
      }
      return
    }
    case 'swoopWarn': {
      const startX = e.side > 0 ? left : right
      e.x += (startX - e.x) * 0.1
      e.y += (GROUND_Y - 330 - e.y) * 0.1
      e.face = e.side
      if (--e.st <= 0) { e.state = 'swoop'; e.vx = e.side * 980; e.st = 0; e.x = startX }
      return
    }
    case 'swoop': {
      e.harmful = true
      e.y += (GROUND_Y - 70 - e.y) * 0.25
      e.x += e.vx * DT
      if ((e.side > 0 && e.x >= right + 60) || (e.side < 0 && e.x <= left - 60)) { e.state = 'dizzy'; e.st = 170; e.vx = 0; e.x = e.side > 0 ? right : left; g.emit('thud', { x: e.x, y: GROUND_Y }) }
      return
    }
    case 'dizzy':
      e.y += (GROUND_Y - 20 - e.y) * 0.2
      if (--e.st <= 0) { e.state = 'hover'; e.st = 90 }
      return
    case 'slamWarn': {
      const t = nearestToBoss(g, e)
      const tx = t ? t.x : e.x
      if (e.st > 18) e.x += (tx - e.x) * 0.08
      e.y += (GROUND_Y - 420 - e.y) * 0.1
      e.slamX = e.x
      if (--e.st <= 0) { e.state = 'slam'; e.vy = 1500 }
      return
    }
    case 'slam':
      e.harmful = true
      e.y += e.vy * DT
      if (e.y >= GROUND_Y - 20) {
        e.y = GROUND_Y - 20; e.vy = 0
        s.shocks.push({ id: s.nextId++, x: e.x - 80, dir: -1, speed: 460, h: 80, life: 220 })
        s.shocks.push({ id: s.nextId++, x: e.x + 80, dir: 1, speed: 460, h: 80, life: 220 })
        g.emit('slam', { x: e.x, y: GROUND_Y })
        e.state = 'dizzy'; e.st = 130
      }
      return
    case 'summon':
      e.y += (GROUND_Y - 420 - e.y) * 0.08
      if (e.st === 36) bossSummon(g, e)
      if (--e.st <= 0) { e.state = 'hover'; e.st = 120 }
      return
    case 'stagger':
      e.y += (GROUND_Y - 40 - e.y) * 0.15
      if (--e.st <= 0) { e.state = 'hover'; e.st = 80; e.shield = 0; e.shieldCool = 520 }
      return
    case 'dying':
      e.y += (GROUND_Y - 30 - e.y) * 0.05
      if (e.st % 12 === 0) g.emit('bossBoom', { x: e.x + ((e.st * 37) % 200) - 100, y: e.y - 100 })
      if (--e.st <= 0) {
        e.dead = true; e.deadT = 40; e.vanished = true
        s.bossDefeated = true
        s.boss = null
        s.cam.lockMax = Infinity
        for (let i = 0; i < 8; i++) addItem(g, 'bigstar', e.x + (i - 4) * 70, GROUND_Y - 300, { pop: true })
        addItem(g, 'heart', e.x, GROUND_Y - 300, { pop: true })
        g.emit('bossGone', { x: e.x })
      }
      return
    default: e.state = 'hover'
  }
}

function nearestToBoss(g, e) { return nearest(g, e) }

function bossSummon(g, e) {
  const s = g.s
  const alive = s.enemies.filter(x => x.type === 'bat' && !x.dead).length
  for (let i = 0; i < 2 && alive + i < 3; i++) {
    const b = make(g, 'bat', s.cam.x + (i ? 260 : W - 260), GROUND_Y - 560, { minion: true })
    b.state = 'spawn'; b.st = 30
    g.emit('spawn', { x: b.x, y: b.y, type: 'bat' })
  }
}

// ---------------------------------------------------------------- pickups

export function addItem(g, k, x, y, opt = {}) {
  const s = g.s
  const it = { id: s.nextId++, k, x, y, vx: 0, vy: 0, still: !!opt.still, t: 0, life: opt.still ? Infinity : 1000, baseY: y, gone: false }
  if (opt.pop) { it.vx = (g.rng() - 0.5) * 340; it.vy = -520 - g.rng() * 200 }
  if (opt.fall) it.vy = 0
  if (!it.still) it.falls = true
  s.items.push(it)
  return it
}

export function updateItems(g) {
  const s = g.s
  for (const it of s.items) {
    it.t++
    if (it.falls) {
      it.vy += 2200 * DT
      it.x += it.vx * DT; it.y += it.vy * DT
      const rest = GROUND_Y - 44
      if (it.y >= rest) { it.y = rest; it.vy *= -0.3; it.vx *= 0.6; if (Math.abs(it.vy) < 80) { it.vy = 0; it.falls = false; it.baseY = rest } }
      it.life--
    }
  }
  s.items = s.items.filter(it => !it.gone && it.life > 0)
}

export function collectItems(g) {
  const s = g.s
  const ps = living(g)
  for (const it of s.items) {
    if (it.gone) continue
    for (const p of ps) {
      const dx = p.x - it.x
      const dy = (p.y - 60) - it.y
      if (it.k === 'star' || it.k === 'bigstar') {
        const d = Math.hypot(dx, dy)
        if (d < 230 && d > 1 && !it.falls) { it.still = false; it.x += (dx / d) * 640 * DT; it.y += (dy / d) * 640 * DT }
      }
      if (Math.abs(dx) < 70 && Math.abs(dy) < 120) { pickup(g, it, p); break }
    }
  }
}

function pickup(g, it, p) {
  const s = g.s
  it.gone = true
  if (it.k === 'star') { s.score += SCORE.star; s.stats.stars++; g.emit('star', { x: it.x, y: it.y, p: p.id }) }
  else if (it.k === 'bigstar') { s.score += SCORE.bigStar; s.stats.stars++; g.emit('star', { x: it.x, y: it.y, p: p.id, big: true }) }
  else if (it.k === 'heart') {
    p.hp = Math.min(PLAYER.maxHp, p.hp + 2)
    for (const o of s.players) if (o !== p && !o.down && o.hp > 0 && o.hp < PLAYER.maxHp && (o.id < g.nPlayers || o.helper)) o.hp++
    g.emit('heart', { x: it.x, y: it.y, p: p.id })
  } else if (it.k === 'flame') {
    for (const o of s.players) if (o.id < g.nPlayers || o.helper) o.power = ATTACK.flameTicks
    g.emit('flame', { x: it.x, y: it.y, p: p.id })
  }
}
