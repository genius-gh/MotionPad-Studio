// What window.__probe() tells simulated players: `next` by the rules, `shown` from the screen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, RESULTS_LOCK_TICKS } from '../src/core/game.js'
import { GROUND_Y } from '../src/core/params.js'
import { eachPrompt } from '../src/prompts.js'
import { nextSteps, shownSteps } from '../src/steps.js'
import { CELLS } from './bot.mjs'
import { down, quiet, run, started, up } from './helpers.mjs'

const both = (g, paused) => [nextSteps(g, paused), shownSteps(g, paused)]
const step = (g, seat, key) => { g.feed(down(seat, key, g.s.tick)); g.feed(up(seat, key, g.s.tick)) }
const boxes = (g) => { const out = []; eachPrompt(g.s, g.nPlayers, (kind, seat) => out.push(seat === undefined ? kind : `${kind} ${seat}`)); return out }
const place = (g, ...xs) => { xs.forEach((x, i) => { const p = g.s.players[i]; p.x = p.px = x; p.y = p.py = GROUND_Y }); g.s.cam.x = g.s.cam.px = Math.max(0, xs[0] - 700) }
const foe = (over) => ({ id: 99, type: 'mossling', x: 0, y: GROUND_Y, px: 0, py: GROUND_Y, vx: 0, vy: 0, face: -1, hp: 2, maxHp: 2, hw: 48, h: 80, state: 'rest', st: 999, freeze: 0, flash: 0, dead: false, deadT: 0, age: 0, armored: false, harmful: false, attackable: true, minion: false, value: 50, lastHit: {}, travel: 0, ...over })
const known = (g) => { for (const list of [g.s.tut.walk, g.s.tut.jump, g.s.tut.attack]) list.fill(true) }
const RIGHT = { key: 'right', holdMs: 800 }

test('title: alone the one player is asked for the start tile, two are both asked until one leads', () => {
  const alone = createGame({ players: 1 })
  assert.deepEqual(both(alone), [[{ player: 0, key: 'front' }], [{ player: 0, key: 'front' }]])
  const two = createGame({ players: 2 })
  assert.deepEqual(both(two), [[{ player: 0 }, { player: 1 }], [{ player: 0 }, { player: 1 }]])
  step(two, 1, 'left')
  assert.deepEqual(both(two), [[{ player: 1, key: 'front' }], [{ player: 1, key: 'front' }]])
  step(two, 1, 'front')
  assert.equal(two.s.mode, 'stage', 'and that step does start the run')
})

test('title: the captain the host names is the one asked; the hint bar changes at once, steps count a moment later', () => {
  const g = createGame({ players: 2 })
  g.hostCaptain(1)
  run(g, 10)
  assert.deepEqual(both(g), [[{ player: 1, key: 'front' }], [{ player: 1, key: 'front' }]])
  g.hostCaptain(0)
  assert.deepEqual(both(g), [[], [{ player: 0, key: 'front' }]])
  run(g, 100)
  assert.deepEqual(both(g), [[{ player: 0, key: 'front' }], [{ player: 0, key: 'front' }]])
})

test('title: while the hint bar says that the captain is idle it asks for no step', () => {
  const g = createGame({ players: 2 })
  step(g, 0, 'left')
  run(g, 60 * 21)
  step(g, 1, 'left')
  assert.equal(g.menu.idleHint, true)
  assert.deepEqual(both(g), [[{ player: 0, key: 'front' }], []])
})

test('first stage: the box over each hero is what the screen asks of that player', () => {
  const g = started(); quiet(g)
  assert.deepEqual(boxes(g), ['walk 0', 'walk 1'])
  assert.deepEqual(shownSteps(g), [{ player: 0, ...RIGHT }, { player: 1, ...RIGHT }])
  g.s.tut.walk[0] = true
  assert.deepEqual(shownSteps(g), [{ player: 1, ...RIGHT }], 'far from the stream nothing more is asked of player 1')
  place(g, g.s.def.gaps[0].x0 - 500, g.s.def.gaps[0].x0 - 600)
  assert.deepEqual(boxes(g), ['jump 0', 'walk 1'])
  assert.deepEqual(shownSteps(g)[0], { player: 0, key: 'front' }, 'the box gives no moment')
  g.s.tut.jump[0] = true
  g.s.enemies.push(foe({ x: g.s.players[0].x + 400 }))
  assert.deepEqual(shownSteps(g)[0], { player: 0, key: 'back' })
  known(g)
  assert.deepEqual(both(g).map(l => l.length > 0), [true, false], 'once learned the boxes are gone, and the way still helps')
})

test('first stage: who has never jumped is told to jump all the way through a fall, not to attack', () => {
  const g = started({ players: 1 }); quiet(g)
  g.s.tut.walk[0] = true
  const { x0, x1 } = g.s.def.gaps[0]
  place(g, x0 - 300, x0 - 400)
  g.s.enemies.push(foe({ x: x1 + 300, state: 'spawn', st: 9999 }))
  g.feed(down(0, 'right', g.s.tick))
  let inside = false
  while (g.s.stats.falls === 0) {
    assert.deepEqual(boxes(g), ['jump 0'], `${Math.round(g.s.players[0].x - x0)} px past the edge`)
    inside ||= g.s.players[0].x > x0 + 110
    g.tick()
  }
  assert.ok(inside)
  assert.deepEqual(boxes(g), ['jump 0'])
})

test('the boxes in the middle: both strike together; lifting comes first and is for whoever stands', () => {
  const g = started(); quiet(g); known(g)
  place(g, 1000, 900)
  g.s.enemies.push(foe({ x: 1100 }), foe({ id: 98, x: 1300 }))
  assert.deepEqual(boxes(g), ['team'])
  assert.deepEqual(shownSteps(g), [{ player: 0, key: 'back' }, { player: 1, key: 'back' }])
  Object.assign(g.s.players[1], { x: 400, down: true, hp: 0 })
  assert.deepEqual(boxes(g), ['revive'])
  assert.deepEqual(shownSteps(g), [{ player: 0, key: 'left', holdMs: 800 }])
  assert.deepEqual(nextSteps(g)[0], { player: 0, key: 'left', holdMs: 800 })
  g.s.players[1].x = 900
  assert.deepEqual(shownSteps(g), [], 'near enough: staying lifts the partner')
})

test('the plate: the screen asks everybody to it, by the rules the nearest stands there and the other waits at the gate', () => {
  const g = started({ stage: 1 }); quiet(g)
  const { x, gateX } = g.s.plate
  place(g, x - 300, x - 500)
  assert.deepEqual(boxes(g), ['plate'])
  assert.deepEqual(shownSteps(g), [{ player: 0, ...RIGHT }, { player: 1, ...RIGHT }])
  g.s.def.groups.forEach((_, i) => g.s.groupsDone.add(i)) // no foes: they hold the way on their own
  place(g, x, gateX - 60)
  assert.deepEqual(nextSteps(g), [], 'one stands on it, the other is at the closed gate')
  run(g, 2)
  assert.equal(g.s.plate.open, true)
  assert.deepEqual(both(g), [[{ player: 1, ...RIGHT }], []])
  place(g, x, gateX + 110)
  assert.deepEqual(nextSteps(g), [{ player: 1, ...RIGHT }], 'through the gate and on, until it stays open')
})

test('alone the helper is never asked for a step, and the plate is the helper\'s', () => {
  const g = started({ players: 1, stage: 1 }); quiet(g)
  place(g, g.s.plate.x - 200, g.s.plate.x - 300)
  for (const list of both(g)) assert.ok(list.length > 0 && list.every((s) => s.player === 0))
  g.s.players[1].down = true
  assert.deepEqual(boxes(g), ['revive'])
  for (const list of both(g)) assert.ok(list.every((s) => s.player === 0))
})

test('the shield of the last foe asks both players to strike', () => {
  const g = started({ stage: 2 }); quiet(g)
  g.s.boss = foe({ type: 'boss', state: 'hover', shield: 2, x: 1200, hw: 150, h: 200 })
  g.s.enemies.push(g.s.boss)
  place(g, 1100, 1300)
  assert.deepEqual(boxes(g), ['shield'])
  assert.deepEqual(both(g), Array(2).fill([{ player: 0, key: 'back' }, { player: 1, key: 'back' }]))
})

test('by the rules: a gap is a jump with its moment, both feet at once from its edge', () => {
  const g = started({ players: 1 }); quiet(g); known(g)
  const edge = g.s.def.gaps[0].x0
  place(g, edge - 480, edge - 600)
  assert.deepEqual(nextSteps(g), [{ player: 0, ...RIGHT }, { player: 0, key: 'front', inMs: 1000 }])
  place(g, edge - 60, edge - 200)
  assert.deepEqual(nextSteps(g), [{ player: 0, ...RIGHT }, { player: 0, key: 'front' }])
  g.s.players[0].onGround = false
  assert.deepEqual(nextSteps(g), [{ player: 0, ...RIGHT }], 'in the air no jump helps')
})

test('by the rules: a foe in reach is struck, a rolling one is jumped, and a hero who is down can do nothing', () => {
  const g = started(); quiet(g); known(g)
  place(g, 1000, 900)
  g.s.enemies.push(foe({ x: 1200 }))
  assert.deepEqual(nextSteps(g), [{ player: 0, key: 'back' }, { player: 1, ...RIGHT }])
  g.s.enemies = [foe({ type: 'roller', state: 'roll', x: 1640, face: -1, vx: -560 })]
  assert.equal(nextSteps(g).find((s) => s.key === 'front').inMs, Math.round((1000 * 340) / 560))
  g.s.enemies = [foe({ x: 2200 })]
  assert.equal(nextSteps(g)[0].key, 'right', 'a foe far off is met on the way')
  g.s.enemies = [foe({ x: 150 })]
  assert.equal(nextSteps(g)[0].key, 'right', 'one far behind is left alone')
  g.s.arena = { gi: 0, wave: 0, timer: 0, pause: 0 }
  assert.equal(nextSteps(g)[0].key, 'left', 'but in an arena it bars the way')
  g.s.players[0].down = true
  assert.ok(nextSteps(g).every((s) => s.player === 1))
})

test('a stage that is cleared, the results and a pause: no step helps; the results show their hint bar', () => {
  const g = started()
  assert.deepEqual(both(g, true), [[], []])
  g.s.phase = 'clear'
  assert.deepEqual(both(g), [[], []])
  g.s.mode = 'results'
  g.s.phaseT = RESULTS_LOCK_TICKS + 1
  g.menu.setPage({ options: ['again', 'title'] })
  assert.deepEqual(both(g), [[], [{ player: 0, key: 'front' }]])
  assert.deepEqual(both(g, true), [[], []])
  assert.deepEqual(both(createGame({ players: 2 }), true), [[], []])
})

test('the steps named bring one and two players through the whole run, on tiles the tool can read', async () => {
  const tool = await import('../../../src/core/play-steps.js').catch(() => null)
  for (const players of [1, 2]) {
    const g = createGame({ players, seed: 5 })
    const seats = CELLS.slice(0, players)
    const until = {}
    const seen = new Set()
    for (let n = 0; g.s.mode !== 'results' && n < 60 * 400; n++) {
      const [list, shown] = both(g)
      if (tool) for (const steps of [list, shown]) assert.deepEqual(tool.readSteps(steps, seats).problems, [])
      for (const s of [...list, ...shown]) assert.ok(s.player < players)
      for (const { player, key = 'left', inMs = 0, holdMs = 100 } of list) {
        const id = `${player} ${key}`
        if (inMs > 20 || until[id] > n - 6) continue
        g.feed(down(player, key, g.s.tick)); until[id] = n + Math.round(holdMs * 0.06)
      }
      for (const [id, at] of Object.entries(until)) if (at === n) { const [player, key] = id.split(' '); g.feed(up(Number(player), key, g.s.tick)) }
      seen.add(`${g.s.mode}/${g.s.stageIndex}`)
      g.tick(); g.drain()
    }
    assert.equal(g.s.mode, 'results', `${players}: ${[...seen]}`)
    assert.ok(g.s.stageResults.every((r) => !r.guided), `${players}: no stage had to be ended by the guide`)
  }
})
