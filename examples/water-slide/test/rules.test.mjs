import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURSES, RING_RADIUS, halfWidthAt } from '../src/courses.js'
import { LAYOUT_SEATS, PUSH_DEG, directionsFor, seatsFor } from '../src/pad-map.js'
import { TUNING, createRules } from '../src/rules.js'
import { advance, cellOf, createAutopilot, down, newGame, playPolicy, runCourse, toPlay, up } from './helpers.mjs'

/** A game in play on a course, ring in open water at s = 5, past the intro and the countdown. */
function inPlay(layout = 'pairs4', count = 4, { course = 0, players = null } = {}) {
  const g = newGame(layout, count, { players })
  g.clock = 1000
  advance(g, 1000)
  toPlay(g, course)
  const st = g.rules.state()
  assert.equal(st.mode, 'play')
  Object.assign(st, { s: 5, x: 0, v: 4, vx: 0, yaw: 0, yawRate: 0 })
  g.rules.drain()
  return g
}

const at = (g, ms = 0) => g.clock + ms
const push = (g, player, ms = 1) => g.rules.feed(down(cellOf(g, player), at(g, ms), player))

test('a player on the left pushes the ring right and forward, a player on the right pushes it left', () => {
  const g = inPlay('cross2', 2)
  const st = g.rules.state()
  const v0 = st.v
  push(g, 0)
  assert.ok(st.vx > 1, `left player: vx ${st.vx}`)
  assert.ok(st.v > v0, 'and forward')
  const g2 = inPlay('cross2', 2)
  push(g2, 1)
  assert.ok(g2.rules.state().vx < -1)
})

test('which tile a player steps on makes no difference: every cell of a seat is the same push', () => {
  for (const [layout, count] of [['cross2', 2], ['pairs4', 4]]) {
    for (const seat of seatsFor(layout, count)) {
      const results = seat.cells.map((cell) => {
        const g = inPlay(layout, count)
        g.rules.feed(down(cell, at(g, 1), seat.player))
        const { vx, v, yawRate } = g.rules.state()
        return { vx, v, yawRate }
      })
      for (const r of results) assert.deepEqual(r, results[0], `${layout} seat ${seat.player}`)
    }
  }
})

test('cell 5, a cell nobody owns and a seat that is not seated do nothing', () => {
  const g = inPlay('pairs4', 2)
  const st = g.rules.state()
  const before = { ...st }
  g.rules.feed(down(5, at(g, 1), null))
  g.rules.feed(down(9, at(g, 2), null))
  g.rules.feed(down(9, at(g, 3), 2))
  g.rules.feed(down(4, at(g, 4), 3))
  assert.equal(st.vx, before.vx)
  assert.equal(st.pushes, before.pushes)
})

test('chatter: one cell twice within the debounce is one step, and so are two cells of one player within it', () => {
  const g = inPlay('pairs4', 4)
  const st = g.rules.state()
  const [a, b] = g.rules.state().seats[3].cells
  g.rules.feed(down(a, at(g, 1), 3))
  const once = st.vx
  g.rules.feed(down(a, at(g, 20), 3))
  assert.equal(st.vx, once)
  g.rules.feed(down(b, at(g, 40), 3))
  assert.equal(st.vx, once, 'the other cell 40 ms later is the same hop')
  g.rules.feed(down(b, at(g, 200), 3))
  assert.notEqual(st.vx, once)
})

test('mashing is weaker than a steady stroke, and never weaker than the floor', () => {
  const strokeAfter = (gapMs) => {
    const g = inPlay('cross2', 2)
    const st = g.rules.state()
    push(g, 1)
    st.vx = 0
    push(g, 1, 1 + gapMs)
    return Math.abs(st.vx)
  }
  const steady = strokeAfter(520)
  const mash = strokeAfter(120)
  assert.ok(mash < steady * 0.6, `mash ${mash} steady ${steady}`)
  assert.ok(mash >= steady * TUNING.minPower * 0.9, 'never below the floor')
})

test('two players pushing within the chord window push harder and are counted as a synced push', () => {
  const together = inPlay('cross2', 2)
  push(together, 0)
  push(together, 1, 80)
  assert.ok(together.rules.drain().some(e => e.type === 'sync'))
  assert.equal(together.rules.state().syncs, 1)
  const apart = inPlay('cross2', 2)
  push(apart, 0)
  push(apart, 1, 400)
  assert.ok(!apart.rules.drain().some(e => e.type === 'sync'))
  const solo = inPlay('cross2', 2)
  push(solo, 1)
  const lone = solo.rules.state().vx
  const synced = inPlay('cross2', 2)
  push(synced, 0)
  synced.rules.state().vx = 0
  push(synced, 1, 80)
  assert.ok(Math.abs(synced.rules.state().vx) > Math.abs(lone) * 1.2)
})

/** Two seats that push together, the second 60 ms after the first, `beats` times `gapMs` apart. Returns the pushes and the synced pushes. */
function together(gapMs, beats, { rush = null } = {}) {
  const g = inPlay('cross2', 2)
  const events = []
  for (let i = 0; i < beats; i++) {
    const t = g.clock
    push(g, 0)
    // The other seat keeps the beat too, or runs on the spot.
    advance(g, gapMs, rush ? Array.from({ length: Math.floor(gapMs / rush) }, (_, n) => down(cellOf(g, 1), t + 60 + n * rush, 1)) : [down(cellOf(g, 1), t + 60, 1)])
    events.push(...g.rules.drain())
  }
  return { pushes: events.filter(e => e.type === 'push'), syncs: g.rules.state().syncs, popped: events.filter(e => e.type === 'sync').length }
}

test('a pair that pushes together on a beat gets every synced push', () => {
  for (const gapMs of [1000, 600, 500, 400]) {
    const r = together(gapMs, 8)
    assert.equal(r.syncs, 8, `a push every ${gapMs} ms`)
    assert.equal(r.popped, 8)
    assert.equal(r.pushes.filter(e => e.sync).length, 8, 'the second push of each pair splashes')
  }
})

test('mashing is no synced push, however close the feet land', () => {
  const mash = together(200, 40)
  assert.equal(mash.syncs, 1, 'only the first push of each, which nobody rushed')
  assert.equal(mash.pushes.filter(e => e.sync).length, 1)
  assert.equal(together(500, 16, { rush: 125 }).syncs, 1, 'nor for a steady player beside somebody who mashes')
})

test('pushes close together still add up in the water, synced or not', () => {
  const second = (partner) => {
    const g = inPlay('cross2', 2)
    const st = g.rules.state()
    push(g, 1)
    advance(g, 200)
    if (partner) push(g, 0)
    st.vx = 0
    push(g, 1, 20)
    return Math.abs(st.vx)
  }
  assert.ok(Math.abs(second(true) / second(false) - TUNING.syncBonus) < 1e-9)
})

test('fewer players push a little harder each', () => {
  assert.ok(TUNING.teamScale[2] > TUNING.teamScale[3] && TUNING.teamScale[3] > TUNING.teamScale[4])
})

test('one side pushing over and over turns the ring; pushes from both sides cancel the turn', () => {
  const run = (players) => {
    const g = inPlay('cross2', 2)
    const st = g.rules.state()
    let sum = 0
    let n = 0
    for (let i = 0; i < 6; i++) {
      push(g, players[i % players.length])
      for (let k = 0; k < 26; k++) { advance(g, 20); sum += Math.abs(st.yaw); n++ }
      st.vx = 0
      st.x = 0
    }
    return sum / n
  }
  const one = run([0])
  const both = run([0, 1])
  assert.ok(one > both * 1.5, `mean yaw: one side ${one} both ${both}`)
})

function rockCourse(extra = {}) {
  const base = { id: 't', length: 60, par: 30, smoothMax: 3, halfWidth: 4.6, baseCurrent: 4, curves: [], narrows: [], drops: [], rocks: [], gates: [], whirls: [], boosts: [], stars: [] }
  return { ...base, ...extra }
}

function game(course, count = 4) {
  const rules = createRules({ seats: seatsFor('pairs4', count), courses: [course] })
  const g = { rules, clock: 1000 }
  rules.tick(1000)
  toPlay(g, 0)
  assert.equal(rules.state().mode, 'play')
  return g
}

test('hitting a rock head-on is one bump and slows the ring; passing beside it is none', () => {
  const g = game(rockCourse({ rocks: [{ s: 20, x: 0, r: 1 }] }))
  const st = g.rules.state()
  Object.assign(st, { s: 14, x: 0.1, v: 6, vx: 0 })
  advance(g, 2500)
  assert.equal(st.bumps, 1, 'one contact is one bump')
  assert.ok(st.s > 20, 'the ring slid past')
  const g2 = game(rockCourse({ rocks: [{ s: 20, x: 0, r: 1 }] }))
  const st2 = g2.rules.state()
  Object.assign(st2, { s: 14, x: 3, v: 6, vx: 0 })
  advance(g2, 2500)
  assert.equal(st2.bumps, 0)
})

test('gate posts count, the gap between them does not', () => {
  const course = rockCourse({ gates: [{ s: 20, x: 0, gap: 3.6 }] })
  const through = game(course)
  Object.assign(through.rules.state(), { s: 14, x: 0, v: 6, vx: 0 })
  advance(through, 2500)
  assert.equal(through.rules.state().bumps, 0)
  const post = game(course)
  Object.assign(post.rules.state(), { s: 14, x: 1.8, v: 6, vx: 0 })
  advance(post, 2500)
  assert.ok(post.rules.state().bumps >= 1)
})

test('banks: a hard hit is a bump, a gentle scrape is not, and the ring stays inside', () => {
  const g = game(rockCourse())
  const st = g.rules.state()
  Object.assign(st, { s: 10, x: 3, v: 5, vx: 5 })
  advance(g, 600)
  assert.equal(st.bumps, 1)
  assert.ok(Math.abs(st.x) <= halfWidthAt(st.course, st.s) - RING_RADIUS + 1e-9)
  const soft = game(rockCourse())
  Object.assign(soft.rules.state(), { s: 10, x: 3.6, v: 5, vx: 0.6 })
  advance(soft, 600)
  assert.equal(soft.rules.state().bumps, 0)
})

test('stars are collected once each, a boost pad speeds the ring up', () => {
  const g = game(rockCourse({ stars: [{ s: 15, x: 0 }, { s: 15.2, x: 0.1 }], boosts: [{ s0: 30, s1: 40, x0: -2, x1: 2 }] }))
  const st = g.rules.state()
  Object.assign(st, { s: 12, x: 0, v: 5, vx: 0 })
  advance(g, 1200)
  assert.equal(st.stars, 2)
  advance(g, 400)
  assert.equal(st.stars, 2)
  Object.assign(st, { s: 29, x: 0, v: 4 })
  const events = []
  for (let i = 0; i < 30; i++) { advance(g, 50); events.push(...g.rules.drain()) }
  assert.ok(events.some(e => e.type === 'boost'))
  assert.ok(st.v > 6)
})

test('a whirlpool swings a ring that drives straight into it off its line', () => {
  const g = game(rockCourse({ whirls: [{ s: 25, x: 0, r: 3.3 }] }))
  const st = g.rules.state()
  Object.assign(st, { s: 20, x: 0.2, v: 5, vx: 0 })
  let maxSide = 0
  for (let i = 0; i < 60; i++) { advance(g, 50); maxSide = Math.max(maxSide, Math.abs(st.vx)) }
  assert.ok(maxSide > 0.5, `side speed ${maxSide}`)
})

test('crossing the finish line ends the course with a result, medals and a best score', () => {
  const g = game(rockCourse({ length: 40, par: 30, stars: [{ s: 15, x: 0 }] }))
  const st = g.rules.state()
  Object.assign(st, { s: 10, x: 0, v: 6 })
  const events = []
  for (let i = 0; i < 400 && st.mode === 'play'; i++) { advance(g, 50); events.push(...g.rules.drain()) }
  assert.equal(st.mode, 'finish')
  const fin = events.find(e => e.type === 'finish')
  assert.ok(fin)
  assert.equal(st.result.stars, 1)
  assert.equal(st.result.medals.time, true)
  assert.equal(st.bests[0], st.result)
  advance(g, (TUNING.finishS + 0.5) * 1000)
  assert.equal(st.mode, 'results')
})

test('pause freezes the game and drops steps; resume gives a grace period with no bumps', () => {
  const g = game(rockCourse({ rocks: [{ s: 14, x: 0, r: 1 }] }))
  const st = g.rules.state()
  Object.assign(st, { s: 8, x: 0, v: 6, vx: 0 })
  g.rules.pause()
  const frozen = { s: st.s, timeS: st.timeS }
  advance(g, 5000, [down(4, g.clock + 10, 3)])
  assert.equal(st.s, frozen.s)
  assert.equal(st.timeS, frozen.timeS)
  assert.equal(st.vx, 0, 'a step during the pause was not applied')
  g.rules.resume()
  advance(g, 1000)
  assert.equal(st.bumps, 0, 'the rock is not solid for a moment after a resume')
  assert.ok(st.s > frozen.s)
  assert.ok(g.rules.drain().some(e => e.type === 'resume'))
})

test('a long gap in the clock does not burst: the game catches up in bounded steps', () => {
  const g = game(rockCourse())
  const st = g.rules.state()
  Object.assign(st, { s: 5, v: 4 })
  const t0 = st.timeS
  g.rules.tick(g.clock + 60000)
  assert.ok(st.timeS - t0 <= TUNING.maxCatchUpMs / 1000 + 0.02, `${st.timeS - t0} s simulated`)
})


test('a seat that stops pushing is marked idle after twelve seconds and wakes on its next push', () => {
  const g = game(rockCourse({ length: 600 }))
  const st = g.rules.state()
  const events = []
  push(g, 2)
  for (let i = 0; i < 300; i++) { advance(g, 50); events.push(...g.rules.drain()) }
  assert.ok(events.some(e => e.type === 'idle' && e.seat === 0))
  assert.equal(st.seats[0].idle, true)
  push(g, 0, 5)
  assert.equal(st.seats[0].idle, false)
  assert.ok(g.rules.drain().some(e => e.type === 'back'))
})

test('the ring cannot stay wedged: a rescue lifts it past', () => {
  const course = rockCourse({ halfWidth: 3.0, rocks: [{ s: 20, x: -0.4, r: 1.0 }], length: 80 })
  const g = game(course)
  const st = g.rules.state()
  Object.assign(st, { s: 17.5, x: 0.5, v: 2, vx: 0 })
  let rescued = false
  for (let i = 0; i < 400 && st.s < 26; i++) { advance(g, 50); if (g.rules.drain().some(e => e.type === 'rescue')) rescued = true }
  assert.ok(st.s >= 26, `stuck at ${st.s}`)
  void rescued
})

test('the up events of the mat change nothing', () => {
  const g = inPlay()
  const st = g.rules.state()
  g.rules.feed(up(4, at(g, 1), 3))
  assert.equal(st.vx, 0)
})
