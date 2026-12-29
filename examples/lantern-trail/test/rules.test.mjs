import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, hurtPlayer, KEY_ACTIONS } from '../src/core/game.js'
import { stageDef } from '../src/core/levels.js'
import { ATTACK, PLAYER, REVIVE, W } from '../src/core/params.js'
import { shownSteps } from '../src/steps.js'
import { keyOf, down, quiet, run, started, up } from './helpers.mjs'

test('actions follow the position name of the event, identically for both seats, never the cell number', () => {
  assert.deepEqual({ ...KEY_ACTIONS }, { left: 'left', right: 'right', front: 'jump', back: 'attack' })
  for (const seat of [0, 1]) {
    const g = started(); quiet(g)
    const p = g.s.players[seat]
    const x0 = p.x
    // The same cell number means different things for the two seats; only the key counts.
    g.feed({ type: 'down', player: seat, key: 'left', cell: 9, t: 0 })
    run(g, 20)
    assert.ok(p.x < x0 - 60, `seat ${seat}: left walks left`)
    g.feed({ type: 'up', player: seat, key: 'left', cell: 9, t: 0 })
    run(g, 30)
    const x1 = p.x
    g.feed({ type: 'down', player: seat, key: 'right', cell: 7, t: 0 })
    run(g, 20)
    assert.ok(p.x > x1 + 60, `seat ${seat}: right walks right`)
    g.feed({ type: 'up', player: seat, key: 'right', cell: 7, t: 0 })
    run(g, 30)
    g.feed({ type: 'down', player: seat, key: 'front', cell: 3, t: 0 })
    run(g, 3)
    assert.ok(p.vy < 0 || !p.onGround, `seat ${seat}: front jumps`)
    run(g, 120)
    g.feed({ type: 'down', player: seat, key: 'back', cell: 1, t: 0 })
    run(g, 2)
    assert.ok(p.atk, `seat ${seat}: back attacks`)
  }
})

test('an event with no key, an unknown key or a prototype name does nothing in play', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  for (const key of [null, undefined, '5', 'step', 'constructor', '__proto__', 'toString']) g.feed({ type: 'down', player: 0, key, cell: 7, t: 0 })
  run(g, 20)
  assert.equal(p.x, 300)
  assert.equal(p.atk, null)
  assert.equal(p.jumpBuf, 0)
})

test('jump while walking: one foot holds left, the other steps front, the walk goes on', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  p.x = 1500; g.s.cam.x = g.s.cam.px = 800
  g.feed(down(0, 'left', g.s.tick))
  run(g, 30)
  const vx = p.vx
  assert.ok(vx < -300)
  g.feed(down(0, 'front', g.s.tick))
  run(g, 3)
  assert.ok(!p.onGround && p.vy < 0, 'jumped')
  g.feed(up(0, 'front', g.s.tick))
  run(g, 10)
  assert.ok(p.vx < -250, 'still walking left in the air')
  run(g, 80)
  assert.ok(p.onGround && p.vx < -300, 'landed and walking')
})

test('attack while walking: left foot holds, the other foot holds back, swings repeat', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  g.s.enemies.push({ id: 98, type: 'mossling', x: -2000, y: 830, px: -2000, py: 830, vx: 0, vy: 0, face: 1, hp: 99, maxHp: 99, hw: 48, h: 80, state: 'rest', st: 999, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0, armored: false, harmful: false, attackable: true, minion: false, value: 50, lastHit: {}, travel: 0 })
  g.feed(down(0, 'right', g.s.tick))
  g.feed(down(0, 'back', g.s.tick))
  let swings = 0
  for (let i = 0; i < 120; i++) { g.tick(); swings += g.drain().filter((e) => e.type === 'swing').length }
  assert.ok(swings >= 3, `swings ${swings}`)
  assert.ok(p.vx > 300, 'kept walking right while attacking')
})

test('lifting the holding foot for a moment while the other steps front does not stop the walk', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  g.feed(down(0, 'right', g.s.tick))
  run(g, 30)
  g.feed(up(0, 'right', g.s.tick))
  run(g, PLAYER.releaseTicks - 1)
  assert.ok(p.vx > PLAYER.speed - 5, 'still walking inside the grace')
  g.feed(down(0, 'right', g.s.tick))
  run(g, 10)
  assert.ok(p.vx > PLAYER.speed - 5)
})

test('holding a direction cell walks; releasing glides to a stop; both cells cancel', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  const x0 = p.x
  g.feed(down(0, keyOf(g, 0, 'right'), g.s.tick))
  run(g, 40)
  assert.ok(p.x > x0 + 150, 'walked right')
  assert.ok(Math.abs(p.vx - PLAYER.speed) < 5, 'reached walking speed')
  g.feed(up(0, keyOf(g, 0, 'right'), g.s.tick))
  run(g, 30)
  assert.equal(p.vx, 0)
  const x1 = p.x
  g.feed(down(0, keyOf(g, 0, 'right'), g.s.tick)); g.feed(down(0, keyOf(g, 0, 'left'), g.s.tick))
  run(g, 30)
  assert.ok(Math.abs(p.x - x1) < 30, 'left and right together hold still')
})

test('a bouncing foot does not stop the walk (release grace)', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  const c = keyOf(g, 0, 'right')
  g.feed(down(0, c, 0)); run(g, 30)
  g.feed(up(0, c, 0)); run(g, 2); g.feed(down(0, c, 0)); run(g, 20)
  assert.ok(p.vx > PLAYER.speed - 5)
})

test('events of other seats, unknown keys and shared cells are ignored', () => {
  const g = started({ players: 1 }); quiet(g)
  g.s.players[0].vx = 0
  const x0 = g.s.players[0].x
  g.feed({ type: 'down', player: null, key: null, cell: 5, t: 0 })
  g.feed({ type: 'down', player: 1, key: 'left', cell: 4, t: 0 })
  g.feed({ type: 'down', player: 0, key: null, cell: 5, t: 0 })
  g.feed({ type: 'bogus' }); g.feed(null)
  run(g, 5)
  assert.equal(g.s.players[0].x, x0)
  assert.equal(g.s.players[0].atk, null)
  assert.equal(g.s.players[0].held.left || g.s.players[0].held.right, false)
})

test('jump buffer: a step just before landing jumps on landing', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  p.y = 600; p.vy = 0; p.onGround = false
  const j = keyOf(g, 0, 'jump')
  run(g, 14)
  assert.ok(p.vy > 0 && !p.onGround, 'still falling')
  g.feed(down(0, j, g.s.tick))
  let jumped = false
  for (let i = 0; i < 60 && !jumped; i++) { g.tick(); if (g.drain().some((e) => e.type === 'jump')) jumped = true }
  assert.ok(jumped, 'jumped when landing within the buffer')
})

test('a step long before landing is forgotten', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  p.y = 200; p.vy = 0; p.onGround = false
  g.feed(down(0, keyOf(g, 0, 'jump'), g.s.tick))
  let jumped = false
  for (let i = 0; i < 90; i++) { g.tick(); if (g.drain().some((e) => e.type === 'jump')) jumped = true }
  assert.equal(jumped, false)
})

test('coyote grace: a jump step just after walking off a ledge still jumps, a late one does not', () => {
  const trial = (late) => {
    const g = started({ stage: 1 }); quiet(g)
    const p = g.s.players[0]
    const plat = g.s.def.platforms[0]
    p.x = plat.x1 + 8; p.y = plat.y; p.onGround = true; p.vx = 0
    g.s.cam.x = g.s.cam.px = p.x - 900
    g.feed(down(0, keyOf(g, 0, 'right'), g.s.tick))
    run(g, 6)
    assert.ok(!p.onGround, 'left the ledge')
    run(g, late)
    g.feed(down(0, keyOf(g, 0, 'jump'), g.s.tick))
    run(g, 1)
    return p.vy < 0
  }
  assert.equal(trial(1), true)
  assert.equal(trial(PLAYER.coyoteTicks + 6), false)
})

test('a gap costs score and time, not health: the player returns beside the gap', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  g.s.score = 100
  p.x = g.s.def.gaps[0].x0 + 80; p.y = 830; p.safeX = g.s.def.gaps[0].x0 - 60
  g.s.cam.x = g.s.cam.px = p.x - 900
  p.onGround = false; p.vy = 100
  run(g, 90)
  assert.equal(g.s.stats.falls, 1)
  assert.equal(g.s.score, 50)
  assert.equal(p.hp, PLAYER.startHp)
  assert.ok(p.x < g.s.def.gaps[0].x0)
})

// Nobody jumps: the walk tile is held for a minute, or stepped on twice a second.
const WALKS = { held: () => true, 'stepped again and again': (i) => i % 30 < 18 }
for (const [how, on] of Object.entries(WALKS)) {
  test(`a walk tile that is ${how} takes a hero into a gap once: then they wait at the edge, and one jump takes them over`, () => {
    for (let stage = 0; stage < 3; stage++) for (const gap of stageDef(stage).gaps) for (const key of ['right', 'left']) {
      const where = `stage ${stage}, gap at ${gap.x0}, to the ${key}`
      const g = started({ stage }); quiet(g)
      g.s.def.groups.forEach((_, i) => g.s.groupsDone.add(i))
      const [p, mate] = g.s.players
      p.x = p.px = p.safeX = mate.x = mate.px = key === 'right' ? gap.x0 - 300 : gap.x1 + 300
      g.s.cam.x = g.s.cam.px = gap.x0 - 900
      let down = false
      const walk = (ticks) => { for (let i = 0; i < ticks; i++) { if (on(i) !== down) { down = !down; g.feed({ ...(down ? { type: 'down', strength: 1 } : { type: 'up' }), player: 0, key }) } g.tick() } }
      walk(3600)
      assert.equal(g.s.stats.falls, 1, where)
      assert.ok(p.onGround && p.atEdge && (key === 'right' ? p.x < gap.x0 && p.x > gap.x0 - 60 : p.x > gap.x1 && p.x < gap.x1 + 60), `${where}: waits at ${p.x}`)
      assert.ok(shownSteps(g).some((s) => s.player === 0 && s.key === 'front'), `${where}: told to jump`)
      if (!down) { down = true; g.feed({ type: 'down', strength: 1, player: 0, key }) }
      g.feed({ type: 'down', strength: 1, player: 0, key: 'front' })
      run(g, 60)
      assert.equal(g.s.stats.falls, 1, where)
      assert.ok(key === 'right' ? p.x > gap.x1 : p.x < gap.x0, `${where}: over it, at ${p.x}`)
      assert.equal(p.atEdge, false)
    }
  })
}

test('from the edge they wait at, a step on the jump tile alone takes a hero over, whichever way they face; elsewhere it goes straight up', () => {
  for (const [side, face] of [['left', 1], ['right', -1]]) {
    const g = started({ stage: 1, players: 2 }); quiet(g)
    const [p, mate] = g.s.players
    const gap = g.s.def.gaps[0]
    const x = side === 'left' ? gap.x0 - 60 : gap.x1 + 60
    p.fellInto.add(gap)
    for (const q of [p, mate]) q.x = q.px = q.safeX = x
    g.s.cam.x = g.s.cam.px = gap.x0 - 900
    const step = (key, ticks) => { g.feed({ type: 'down', player: 0, key, strength: 1 }); for (let i = 0; i < ticks; i++) g.tick(); g.feed({ type: 'up', player: 0, key, strength: 1 }) }
    const from = p.x
    step('front', 10); for (let i = 0; i < 90; i++) g.tick()
    assert.ok(Math.abs(p.x - from) < 1 && p.onGround, `${side}: straight up away from the edge, ${from} to ${p.x}`)
    step(face > 0 ? 'right' : 'left', 40); for (let i = 0; i < 40; i++) g.tick()
    assert.ok(p.atEdge && p.face === face, `${side}: waits at ${p.x}`)
    step('front', 10); for (let i = 0; i < 90; i++) g.tick()
    assert.ok(p.onGround && (face > 0 ? p.x > gap.x1 : p.x < gap.x0) && !g.s.stats.falls, `${side}: over it, at ${p.x}`)
  }
})

test('waiting at the edge is for who fell there, walks and stands on the ground: a new hero falls, a blow throws them in, a step back leaves', () => {
  const g = started(); quiet(g)
  const [p, mate] = g.s.players
  const gap = g.s.def.gaps[0]
  p.fellInto.add(gap)
  for (const q of [p, mate]) q.x = q.px = q.safeX = gap.x0 - 100
  g.s.cam.x = g.s.cam.px = gap.x0 - 900
  for (const player of [0, 1]) g.feed(down(player, 'right', g.s.tick))
  run(g, 70)
  assert.deepEqual([p.atEdge, g.s.stats.falls], [true, 1], 'only the other one fell')
  g.feed(up(0, 'right', g.s.tick)); g.feed(down(0, 'left', g.s.tick)); run(g, 20)
  assert.ok(!p.atEdge && p.x < gap.x0 - 60, 'walks away from it')
  g.feed(up(0, 'left', g.s.tick)); run(g, 10)
  p.x = p.px = gap.x0 - 30
  hurtPlayer(g, p, p.x - 50)
  run(g, 90)
  assert.equal(g.s.stats.falls, 2, 'a blow from behind still throws them in')
})

test('a hero who walks into a gap comes back with room to step before the edge', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  const edge = g.s.def.gaps[0].x0
  p.x = edge - 400
  g.s.cam.x = g.s.cam.px = p.x - 900
  g.feed(down(0, 'right', g.s.tick))
  for (let i = 0; i < 300 && g.s.stats.falls === 0; i++) g.tick()
  assert.equal(g.s.stats.falls, 1)
  assert.ok(p.x <= edge - 60, `back ${Math.round(edge - p.x)} px before the edge`)
  // A short step on is not the next fall.
  g.feed(up(0, 'right', g.s.tick)); run(g, 20)
  g.feed(down(0, 'right', g.s.tick)); run(g, 6); g.feed(up(0, 'right', g.s.tick)); run(g, 60)
  assert.equal(g.s.stats.falls, 1)
  assert.ok(p.x > edge - 60 && p.x < edge)
})

test('the walk prompt of each hero stays until that hero has walked', () => {
  for (const seat of [0, 1]) {
    const g = started(); quiet(g)
    g.feed(down(seat, 'right', g.s.tick)); run(g, 2); g.feed(up(seat, 'right', g.s.tick)); run(g, 30)
    assert.equal(g.s.tut.walk[seat], false, `player ${seat + 1}: one short touch is no walk`)
    g.feed(down(seat, 'right', g.s.tick)); run(g, 30)
    assert.equal(g.s.tut.walk[seat], true, `player ${seat + 1}`)
  }
})

test('attack auto-faces the nearest foe, lunges and hits it', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  p.x = 1000; p.face = 1
  g.s.cam.x = g.s.cam.px = 100
  const e = { id: 99, type: 'mossling', x: 800, y: 830, px: 800, py: 830, vx: 0, vy: 0, face: 1, hp: 2, maxHp: 2, hw: 48, h: 80, state: 'rest', st: 999, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0, armored: false, harmful: false, attackable: true, minion: false, value: 50, lastHit: {}, travel: 0 }
  g.s.enemies.push(e)
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick))
  run(g, 3)
  assert.equal(p.atk.face, -1, 'turned toward the foe behind')
  run(g, 20)
  assert.ok(e.hp < 2 || e.dead, 'the swing connected')
})

test('two players hitting the same foe within the window make a team strike and a combo', () => {
  const g = started(); quiet(g)
  const [a, b] = g.s.players
  a.x = 1000; b.x = 1100; g.s.cam.x = g.s.cam.px = 200
  const e = { id: 98, type: 'roller', x: 1280, y: 830, px: 1280, py: 830, vx: 0, vy: 0, face: -1, hp: 6, maxHp: 6, hw: 62, h: 100, state: 'dizzy', st: 999, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0, armored: false, harmful: false, attackable: true, minion: false, value: 120, lastHit: {}, travel: 0 }
  g.s.enemies.push(e)
  a.x = 1150; b.x = 1190
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick)); g.feed(down(1, keyOf(g, 1, 'attack'), g.s.tick))
  const seen = []
  for (let i = 0; i < 30; i++) { g.tick(); seen.push(...g.drain().map((x) => x.type)) }
  assert.ok(seen.includes('team'), seen.join())
  assert.ok(g.s.stats.team >= 1 && g.s.combo.n >= 1)
  assert.ok(e.hp <= 3, `bonus damage was applied, hp ${e.hp}`)
})

test('the armoured roller shrugs off hits until it is dizzy', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  p.x = 1000; g.s.cam.x = g.s.cam.px = 100
  const e = { id: 97, type: 'roller', x: 1100, y: 830, px: 1100, py: 830, vx: 0, vy: 0, face: -1, hp: 3, maxHp: 3, hw: 62, h: 100, state: 'warn', st: 500, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0, armored: true, harmful: false, attackable: true, minion: false, value: 120, lastHit: {}, travel: 0 }
  g.s.enemies.push(e)
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick)); run(g, 25)
  assert.equal(e.hp, 3)
})

test('items: stars score, hearts heal both, the flame powers both', () => {
  const g = started(); quiet(g)
  const [a, b] = g.s.players
  a.hp = 2; b.hp = 3
  const add = (k, x) => g.s.items.push({ id: 1000 + x, k, x, y: 830 - 60, vx: 0, vy: 0, still: true, t: 0, life: Infinity, baseY: 770, gone: false })
  add('star', a.x); add('heart', a.x); add('flame', a.x)
  run(g, 3)
  assert.equal(g.s.score, 10)
  assert.equal(a.hp, 4)
  assert.equal(b.hp, 4)
  assert.ok(a.power > 0 && b.power > 0)
})

test('breaking a pot drops stars', () => {
  const g = started(); quiet(g)
  const p = g.s.players[0]
  g.s.pots.push({ id: 500, x: p.x + 90, y: 830, hp: 1, hw: 46, h: 90, flash: 0 })
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick)); run(g, 20)
  assert.ok(g.s.score > 0 || g.s.items.length >= 1, 'the pot gave up its stars')
  assert.equal(g.s.pots.length, 0)
})

test('a downed player is lifted by the partner standing close', () => {
  const g = started(); quiet(g)
  const [a, b] = g.s.players
  g.s.cam.x = g.s.cam.px = a.x - 900
  g.hurt(b, a.x, 5)
  assert.ok(b.down)
  b.x = a.x + 100
  run(g, REVIVE.ticks + 20)
  assert.equal(b.down, false)
  assert.equal(b.hp, REVIVE.hpAfter)
})

test('with the partner far away the bubble floats to them, and light revives alone after a while', () => {
  const g = started({ players: 2 }); quiet(g)
  const [a, b] = g.s.players
  g.hurt(a, 0, 5); g.hurt(b, 0, 5)
  assert.ok(a.down && b.down)
  run(g, 330)
  assert.equal(a.down || b.down, false, 'both are back: the first by lantern light, the second lifted by the first')
  assert.ok(g.s.score === 0)
})

test('one player: the helper stands by and lifts the human', () => {
  const g = started({ players: 1 }); quiet(g)
  const [h, helper] = g.s.players
  assert.equal(helper.helper, true)
  g.hurt(h, h.x - 50, 5)
  run(g, 400)
  assert.equal(h.down, false)
  assert.ok(g.s.score >= 0)
})

test('camera: nobody leaves the screen and the stage cannot be skipped by one runner', () => {
  const g = started(); quiet(g)
  g.s.def.groups = []
  const [a, b] = g.s.players
  g.feed(down(0, keyOf(g, 0, 'right'), g.s.tick))
  for (let i = 0; i < 600; i++) {
    g.tick(); g.drain()
    for (const p of [a, b]) assert.ok(p.x >= g.s.cam.x + 70 && p.x <= g.s.cam.x + W - 70 || p.down, `on screen at tick ${i}`)
  }
  assert.ok(a.x - b.x < W - 100)
})

test('a player left far behind is carried to the partner in a bubble', () => {
  const g = started(); quiet(g)
  g.s.def.groups = []
  const [a, b] = g.s.players
  a.x = 3000; a.y = 830; g.s.cam.x = g.s.cam.px = 2100
  b.x = 300
  const popped = []
  for (let i = 0; i < 400; i++) { g.tick(); popped.push(...g.drain().filter((e) => e.type === 'bubblePop')) }
  assert.ok(popped.length >= 1)
  assert.ok(Math.abs(a.x - b.x) < 1200)
})

test('the crystal gate opens while someone stands on the plate and stays open once passed', () => {
  const g = started({ stage: 1 }); quiet(g)
  const [a, b] = g.s.players
  const pl = g.s.plate
  g.s.def.groups = []
  a.x = pl.x - 400; b.x = pl.x; g.s.cam.x = g.s.cam.px = pl.x - 900
  run(g, 4)
  assert.equal(pl.open, true)
  a.x = pl.gateX + 200; b.x = pl.gateX + 160
  run(g, 4)
  assert.equal(pl.latched, true)
  b.x = pl.x - 300
  run(g, 4)
  assert.equal(pl.open, true)
})

test('the closed gate stops a player', () => {
  const g = started({ stage: 1 }); quiet(g)
  g.s.def.groups = []
  const a = g.s.players[0]
  const pl = g.s.plate
  a.x = pl.gateX - 300; g.s.cam.x = g.s.cam.px = a.x - 900
  g.s.players[1].x = a.x - 100
  g.feed(down(0, keyOf(g, 0, 'right'), g.s.tick))
  run(g, 200)
  assert.ok(a.x <= pl.gateX - 40)
})

test('flame power widens the swing', () => {
  assert.ok(ATTACK.reachFlame > ATTACK.reach)
})
