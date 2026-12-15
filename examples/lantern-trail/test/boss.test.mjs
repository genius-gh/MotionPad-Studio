import test from 'node:test'
import assert from 'node:assert/strict'
import { BOSS } from '../src/core/params.js'
import { keyOf, down, quiet, run, started } from './helpers.mjs'

function bossGame(players = 2) {
  const g = started({ players, stage: 2 })
  quiet(g)
  g.s.def.groups = []
  g.s.players.forEach((p, i) => { p.x = g.s.def.boss.x + 100 - i * 90 })
  g.s.cam.x = g.s.cam.px = g.s.def.boss.lockX - 200
  g.s.cam.lockMax = g.s.def.boss.lockX
  g.s.stageTick = 400
  return g
}

test('the boss arrives when the lead player crosses the line and the camera locks', () => {
  const g = bossGame()
  run(g, 5)
  assert.ok(g.s.boss)
  assert.equal(g.s.boss.maxHp, BOSS.hp2)
  assert.equal(g.s.cam.lockMax, g.s.def.boss.lockX)
})

test('one player faces a smaller boss', () => {
  const g = bossGame(1)
  run(g, 5)
  assert.equal(g.s.boss.maxHp, BOSS.hp1)
})

test('phases advance with damage: roar, summon, then a shield that needs a team strike', () => {
  const g = bossGame()
  run(g, 5)
  const b = g.s.boss
  const events = []
  const step = (n) => { for (let i = 0; i < n; i++) { g.tick(); events.push(...g.drain().map((e) => e.type)) } }
  step(200)
  assert.equal(b.phase, 1)
  b.state = 'dizzy'; b.st = 400
  const [p0, p1] = g.s.players
  const swing = () => { p0.x = b.x - 120; p0.y = 830; p0.cd = 0; p0.atk = null; p0.atkBuf = 0; g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick)); step(12); g.feed({ type: 'up', player: 0, key: keyOf(g, 0, 'attack'), t: 0 }) }
  while (b.hp > Math.ceil(b.maxHp * 0.66) + 1) { b.state = 'dizzy'; b.st = 400; swing(); step(30) }
  b.state = 'dizzy'; b.st = 400; swing(); step(30)
  assert.equal(b.phase, 2)
  assert.ok(events.includes('bossPhase'))
  step(130)
  assert.ok(g.s.enemies.some((e) => e.type === 'bat'), 'bats were summoned')
  b.hp = Math.ceil(b.maxHp * 0.33) + 1
  b.state = 'dizzy'; b.st = 400
  swing(); step(30)
  assert.equal(b.phase, 3)
  step(300)
  assert.ok(b.shield > 0 || events.includes('shieldUp'), 'shield rose')
  const hp = b.hp
  b.state = 'hover'; b.st = 400; b.shield = 2
  p0.x = b.x - 120; p1.x = b.x - 180
  swing(); step(30)
  assert.equal(b.hp, hp, 'a lone hit does not hurt a shielded boss')
  // both swing together: a team strike breaks a charge
  b.state = 'hover'; b.st = 400; b.shield = 2; b.lastHit = {}
  for (const p of [p0, p1]) { p.x = b.x - 130 + p.id * 40; p.y = 830; p.cd = 0; p.atk = null; p.atkBuf = 0 }
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick)); g.feed(down(1, keyOf(g, 1, 'attack'), g.s.tick))
  step(20)
  assert.ok(events.includes('shieldBreak'))
  assert.equal(b.shield, 1)
})

test('defeating the boss clears the stage', () => {
  const g = bossGame()
  run(g, 5)
  const b = g.s.boss
  b.state = 'hover'; b.hp = 1; b.phase = 1; b.st = 999
  const p = g.s.players[0]
  p.x = b.x - 110; p.cd = 0
  g.feed(down(0, keyOf(g, 0, 'attack'), g.s.tick))
  run(g, 400)
  assert.equal(g.s.bossDefeated, true)
  assert.equal(g.s.phase, 'clear')
  assert.ok(g.s.score >= BOSS.value)
})

test('shock waves hurt a grounded player and pass under a jumper', () => {
  const g = bossGame()
  run(g, 5)
  g.s.boss.state = 'hover'; g.s.boss.st = 9999
  const p = g.s.players[0]
  p.x = 3000; g.s.cam.x = g.s.cam.px = 2100; p.inv = 0; p.hp = 5
  g.s.shocks.push({ id: 7, x: 2950, dir: 1, speed: 460, h: 80, life: 200 })
  run(g, 20)
  assert.ok(p.hp < 5)
  p.inv = 0; p.hp = 5; p.y = 830 - 200; p.vy = -50; p.onGround = false
  g.s.shocks.push({ id: 8, x: p.x - 40, dir: 1, speed: 460, h: 80, life: 200 })
  run(g, 4)
  assert.equal(p.hp, 5)
})
