import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/core/game.js'
import { BOSS, PLAYER, STAGE, W } from '../src/core/params.js'
import { mulberry32 } from '../src/core/rng.js'
import { CELLS } from './bot.mjs'

const KEYS = ['front', 'left', 'right', 'back']

const finite = (v) => Number.isFinite(v)

function invariants(g, label) {
  const s = g.s
  for (const p of s.players) {
    assert.ok(finite(p.x) && finite(p.y) && finite(p.vx) && finite(p.vy), `${label}: finite player`)
    assert.ok(p.hp >= 0 && p.hp <= PLAYER.maxHp, `${label}: hp ${p.hp}`)
    assert.ok(p.y < 1500 && p.y > -600, `${label}: y ${p.y}`)
  }
  assert.ok(finite(s.cam.x) && s.cam.x >= 0, `${label}: camera`)
  assert.ok(s.enemies.length < 40 && s.items.length < 200 && s.orbs.length < 60 && s.shocks.length < 30, `${label}: bounded lists`)
  assert.ok(finite(s.score) && s.score >= 0, `${label}: score`)
  if (s.boss) assert.ok(s.boss.hp <= BOSS.hp2)
  if (s.mode === 'stage' && s.phase === 'play') for (const p of s.players.slice(0, g.nPlayers)) if (!p.down) assert.ok(p.x >= s.cam.x + 60 && p.x <= s.cam.x + W - 60, `${label}: on screen`)
}

function fuzz(players, seed, ticksBudget) {
  const rng = mulberry32(seed)
  const g = createGame({ players, seed })
  let reached = false
  for (let i = 0; i < ticksBudget && !reached; i++) {
    const n = rng() < 0.3 ? 1 + Math.floor(rng() * 3) : 0
    for (let k = 0; k < n; k++) {
      const key = rng() < 0.1 ? null : KEYS[Math.floor(rng() * KEYS.length)]
      const seat = rng() < 0.05 ? null : Math.floor(rng() * 2)
      g.feed({ type: rng() < 0.55 ? 'down' : 'up', player: seat, key, cell: seat === null || key === null ? 5 : CELLS[seat][key], t: i * 16.6, strength: 1 })
    }
    if (rng() < 0.001) g.releaseAll()
    g.tick(); g.drain()
    if (i % 17 === 0) invariants(g, `seed ${seed} tick ${i}`)
    if (g.s.mode === 'results') reached = true
  }
  return { g, reached }
}

const budget = 3 * (STAGE.capTicks + STAGE.clearTicks + 400)

for (const [players, seed] of [[1, 101], [2, 202], [2, 303], [1, 404]]) {
  test(`seeded fuzz of random cell events never crashes or stalls (${players} player, seed ${seed})`, () => {
    const { g, reached } = fuzz(players, seed, budget)
    assert.ok(reached, `no results screen; stage ${g.s.stageIndex} phase ${g.s.phase}`)
    assert.ok(g.s.rank >= 1)
  })
}

test('fuzz including restarts from the results screen stays sound', () => {
  const g = createGame({ players: 2, seed: 9 })
  const rng = mulberry32(9)
  let runs = 0
  for (let i = 0; i < budget * 2 && runs < 2; i++) {
    g.feed({ type: rng() < 0.5 ? 'down' : 'up', player: rng() < 0.5 ? 0 : 1, key: KEYS[Math.floor(rng() * 4)], t: i })
    g.tick(); g.drain()
    if (g.s.mode === 'results') { runs++; g.s.phaseT = 99; for (let k = 0; k < 4 && g.s.mode === 'results'; k++) g.feed({ type: 'down', player: 0, key: 'front', t: i }) }
    if (i % 31 === 0) invariants(g, `restart tick ${i}`)
  }
  assert.ok(runs >= 1)
})
