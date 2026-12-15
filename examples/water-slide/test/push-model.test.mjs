// The push model and the two things it has to prove: a lone pusher drives the ring into the bank,
// and a team that shares the pushing goes straight and can steer both ways, whichever groups sat down.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURSES } from '../src/courses.js'
import { PUSH_DEG, directionsFor, pushVector } from '../src/pad-map.js'
import { TUNING } from '../src/rules.js'
import { advance, cellOf, createAutopilot, down, newGame, playPolicy, runCourse, toPlay } from './helpers.mjs'

const EMPTY = { id: 'empty', length: 4000, par: 600, smoothMax: 3, halfWidth: 4.6, baseCurrent: 3.6, curves: [], narrows: [], drops: [], rocks: [], gates: [], whirls: [], boosts: [], stars: [] }
const BANK = 4.6 - 0.95 // the most the ring can sit off the middle of the lazy course

/** Every set of seated groups the lobby can produce: two to four of the four groups of pairs4. */
const SUBSETS = []
for (let mask = 0; mask < 16; mask++) {
  const players = [0, 1, 2, 3].filter(i => (mask >> i) & 1)
  if (players.length >= 2) SUBSETS.push(players)
}

function started(layout, count, players, course = 0, courses) {
  const g = newGame(layout, count, { players, courses })
  g.clock = 1000
  advance(g, 1000)
  toPlay(g, course)
  return g
}

/** Seats push at fixed rates (steps per second), staggered, for `seconds` or until onFrame returns true. */
function rhythm(g, rates, seconds, onFrame = () => {}) {
  const seats = g.rules.state().seats
  const gaps = seats.map((s) => 1000 / (rates[s.group] ?? 0))
  const next = seats.map((s, i) => g.clock + (i * gaps[i]) / seats.length)
  for (let t = 0; t < seconds * 60; t++) {
    seats.forEach((s, i) => {
      if (rates[s.group] && g.clock >= next[i]) { g.rules.feed(down(cellOf(g, s.player), g.clock + 1, s.player)); next[i] += gaps[i] }
    })
    advance(g, 1000 / 60)
    if (onFrame(g.rules.state()) === true) break
  }
  return g
}

test('push directions: outer seats sideways, inner seats forward, mirrored left to right', () => {
  assert.deepEqual(PUSH_DEG[2], [40, -40])
  assert.deepEqual(PUSH_DEG[3], [55, 0, -55])
  assert.deepEqual(PUSH_DEG[4], [60, 20, -20, -60])
  for (const deg of Object.values(PUSH_DEG)) {
    assert.equal(deg.reduce((a, b) => a + Math.sin((b * Math.PI) / 180), 0).toFixed(9), (0).toFixed(9), 'equal rhythm goes straight')
    deg.slice(1).forEach((d, i) => assert.ok(d < deg[i], 'angles fall from the left seat to the right seat'))
  }
  assert.deepEqual([...directionsFor([3, 0])], [[0, 40], [3, -40]], 'seats are ranked by position, not by number')
  const v = pushVector(60)
  assert.ok(v.x > v.f, 'an outer seat pushes more sideways than forward')
  const w = pushVector(20)
  assert.ok(w.f > w.x, 'an inner seat pushes more forward than sideways')
})

test('every seated subset can steer both ways, and its own equal rhythm goes straight', () => {
  for (const players of SUBSETS) {
    const deg = [...directionsFor(players).values()]
    assert.ok(deg.some(d => d > 0) && deg.some(d => d < 0), `${players}: a seat on each side`)
    const g = started('pairs4', players.length, players, 0, [EMPTY])
    const rates = Object.fromEntries(players.map(p => [p, 2]))
    let widest = 0
    rhythm(g, rates, 15, (st) => { widest = Math.max(widest, Math.abs(st.x)) })
    assert.ok(widest < 1.2, `${players}: equal rhythm wanders ${widest.toFixed(2)} m`)
    for (const sign of [1, -1]) {
      const side = players.filter(p => directionsFor(players).get(p) * sign > 0)
      assert.ok(side.length > 0)
      const h = started('pairs4', players.length, players, 0, [EMPTY])
      let reached = null
      rhythm(h, Object.fromEntries(side.map(p => [p, 2])), 6, (st) => { if (reached === null && Math.abs(st.x) >= 3) reached = h.clock })
      assert.notEqual(reached, null, `${players}: the ${sign > 0 ? 'left' : 'right'} side alone should carry the ring to 3 m in 6 s`)
      assert.ok(Math.sign(h.rules.state().x) === sign, `${players}: ring went the wrong way`)
    }
  }
})

test('cross2 is the same two-seat team: seat 0 sends the ring right, seat 1 left, equal rhythm straight', () => {
  const widest = (rates) => { let w = 0; rhythm(started('cross2', 2, null, 0, [EMPTY]), rates, 15, (st) => { w = Math.max(w, Math.abs(st.x)) }); return w }
  assert.ok(widest({ 0: 2, 1: 2 }) < 1.2)
  assert.ok(widest({ 0: 2 }) > BANK - 0.1)
  assert.ok(widest({ 1: 2 }) > BANK - 0.1)
})

test('one seat pushing alone drives the ring into the bank within 3 s on the lazy course', () => {
  const seconds = []
  for (const [layout, count, players] of [['cross2', 2, null], ['pairs4', 2, null], ['pairs4', 3, null], ['pairs4', 4, null]]) {
    const outer = [0, (count === 4 ? 3 : count - 1)]
    for (const player of outer) {
      if (player === 1 && count === 3) continue
      const g = started(layout, count, players, 0)
      const st = g.rules.state()
      const t0 = st.timeS
      let hit = null
      for (const rate of [3]) {
        rhythm(g, { [player]: rate }, 6, (s) => { if (hit === null && Math.abs(s.x) >= BANK - 0.05) hit = s.timeS - t0 })
      }
      assert.notEqual(hit, null, `${layout}/${count} seat ${player} never reached the bank`)
      assert.ok(hit <= 3, `${layout}/${count} seat ${player}: ${hit.toFixed(1)} s`)
      seconds.push(hit)
    }
  }
  assert.ok(seconds.length >= 6)
})

test('an inner seat of four pushing alone also reaches the bank, only more slowly', () => {
  for (const player of [1, 2]) {
    const g = started('pairs4', 4, null, 0)
    const t0 = g.rules.state().timeS
    let hit = null
    rhythm(g, { [player]: 3 }, 10, (s) => { if (hit === null && Math.abs(s.x) >= BANK - 0.05) hit = s.timeS - t0 })
    assert.ok(hit !== null && hit <= 7, `inner seat ${player}: ${hit}`)
  }
})

test('a lone pusher keeps colliding: the nudge away from rocks does not rescue the team', () => {
  const g = started('cross2', 2, null, 0)
  const st = g.rules.state()
  let atBank = 0
  rhythm(g, { 0: 2.5 }, 30, (s) => { if (Math.abs(s.x) >= BANK - 0.05) atBank++ })
  assert.ok(atBank > 30 * 60 * 0.6, `at the bank ${atBank} of 1800 frames`)
  assert.ok(st.assist <= TUNING.assistMax)
  assert.ok(TUNING.assistMax <= 0.35 && TUNING.assistGain <= 1.4 && TUNING.assistPerBump <= 0.06)
})

test('two seats alternating evenly finish the lazy course, mostly off the banks and under par', () => {
  const g = started('cross2', 2, null, 0)
  const st = g.rules.state()
  let wall = 0
  let atBank = 0
  let frames = 0
  rhythm(g, { 0: 2, 1: 2 }, 200, (s) => {
    frames++
    if (Math.abs(s.x) >= BANK - 0.05) atBank++
    for (const e of g.rules.drain()) if (e.type === 'bump' && e.kind === 'wall') wall++
    return s.mode !== 'play'
  })
  assert.ok(['finish', 'results'].includes(st.mode), `mode ${st.mode} at s ${st.s.toFixed(0)}`)
  assert.ok(st.timeS <= COURSES[0].par, `${st.timeS.toFixed(1)} s`)
  assert.ok(wall <= 4, `${wall} bank hits (the curves push a blind team outward a little)`)
  assert.ok(atBank < frames * 0.1, `at the bank ${atBank} of ${frames} frames`)
})

// Cooperating bots at a human foot rate (at most 3 steps a second per player).
for (const skill of ['good', 'brisk']) {
  test(`${skill} bots finish every course, on cross2 and with every seated subset of pairs4`, () => {
    const worst = new Map()
    const runs = [['cross2', 2, null], ...SUBSETS.map(players => ['pairs4', players.length, players])]
    for (const [layout, count, players] of runs) {
      for (const [index, course] of COURSES.entries()) {
        for (const seed of [1, 2]) {
          const r = runCourse(layout, count, index, { skill, players, seed })
          assert.equal(r.state.mode, 'results', `${layout} ${players ?? count} ${course.id} seed ${seed}`)
          const res = r.state.result
          assert.ok(res.timeS <= course.par * 0.95, `${layout} ${players} ${course.id}: ${res.timeS.toFixed(1)} s against par ${course.par}`)
          assert.ok(res.stars >= res.starsTotal * 0.4, `${res.stars}/${res.starsTotal} stars`)
          assert.ok(res.bumps <= 18, `${res.bumps} bumps`)
          worst.set(course.id, Math.max(worst.get(course.id) ?? 0, res.timeS / course.par))
        }
      }
    }
    assert.ok([...worst.values()].every(v => v < 0.95))
  })
}

test('brisk bots really stay under three steps a second per player', () => {
  const r = runCourse('pairs4', 4, 1, { skill: 'brisk' })
  const per = new Map()
  for (const e of r.events) if (e.type === 'push') per.set(e.player, (per.get(e.player) ?? 0) + 1)
  for (const n of per.values()) assert.ok(n / r.state.result.timeS <= 3, `${n / r.state.result.timeS} steps/s`)
})

test('the same inputs give the same run', () => {
  const run = () => runCourse('pairs4', 3, 1, { skill: 'okay', seed: 9, players: [0, 2, 3] }).state.result
  assert.deepEqual(run(), run())
})

test('a team that hardly steps still finishes, helped by the water', () => {
  for (const [layout, count] of [['cross2', 2], ['pairs4', 4]]) {
    const r = runCourse(layout, count, 0, { skill: 'sleepy', seed: 1 })
    assert.equal(r.state.mode, 'results', layout)
    assert.ok(r.state.result.timeS < COURSES[0].par * 1.6)
  }
})

test('with nobody stepping at all the ring still reaches the finish: the water tows it', () => {
  const g = started('pairs4', 4, null, 1)
  const events = []
  const st = g.rules.state()
  for (let i = 0; i < 4000 && st.mode !== 'results'; i++) { advance(g, 50); events.push(...g.rules.drain()) }
  assert.equal(st.mode, 'results')
  assert.equal(events.filter(e => e.type === 'idle').length, 4, 'every seat went idle')
  assert.ok(st.result.timeS < COURSES[1].par * 2.2)
})

test('a player who leaves mid-run: the others finish and the directions are shared out again', () => {
  const g = started('pairs4', 4, null, 0)
  const pilot = createAutopilot({ skill: 'good', seed: 2 })
  let left = false
  const r = playPolicy(g, (st, t) => {
    if (!left && st.mode === 'play' && st.timeS > 8) {
      left = true
      g.rules.setSeats([0, 1, 3].map(player => ({ player, cells: st.seats.find(s => s.player === player).cells })))
    }
    return pilot(st, t)
  })
  assert.ok(left)
  assert.equal(r.state.mode, 'results')
  assert.deepEqual(r.state.seats.map(s => s.deg), PUSH_DEG[3])
})
