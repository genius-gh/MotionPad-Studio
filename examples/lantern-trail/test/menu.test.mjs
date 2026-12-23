import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, followHostCaptain, RESULTS_LOCK_TICKS } from '../src/core/game.js'
import { mulberry32 } from '../src/core/rng.js'
import { down, run, up } from './helpers.mjs'

const step = (g, seat, key) => { g.feed(down(seat, key, g.s.tick)); g.feed(up(seat, key, g.s.tick)) }
const types = (events) => events.map((e) => e.type)

/** A game on the results screen, past the lock, with `captain` already claimed on the title. */
function atResults({ players = 2, captain = 0 } = {}) {
  const g = createGame({ players, seed: 3 })
  step(g, captain, 'front')
  if (players === 2) step(g, captain, 'front')
  assert.equal(g.s.mode, 'stage')
  g.s.mode = 'results'
  g.s.phaseT = 0
  g.s.stageResults = []
  g.menu.setPage({ options: ['again', 'title'] })
  run(g, RESULTS_LOCK_TICKS + 2)
  return g
}

test('title: two players, the first stepper becomes captain; the first step only claims', () => {
  const g = createGame({ players: 2, seed: 1 })
  step(g, 1, 'front')
  assert.equal(g.menu.captain, 1)
  assert.equal(g.s.mode, 'title')
  step(g, 1, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('title: a non-captain cannot start; their step only waves', () => {
  const g = createGame({ players: 2, seed: 1 })
  step(g, 0, 'front')
  const waves = []
  for (let i = 0; i < 6; i++) { g.feed(down(1, 'front', g.s.tick)); g.feed(up(1, 'front', g.s.tick)); run(g, 5); waves.push(...g.drain()) }
  assert.equal(g.s.mode, 'title')
  assert.ok(waves.some((e) => e.type === 'wave' && e.player === 1))
  assert.ok(g.s.wave[1] >= 0)
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('title: one human plus the helper has one seat: no marker, the human leads from the first step', () => {
  const g = createGame({ players: 1, seed: 1 })
  assert.deepEqual(g.menu.seated, [0])
  assert.equal(g.menu.showMarker, false)
  assert.equal(g.menu.captain, 0)
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('title: the helper seat is never fed to the menu, a step for seat 1 with one player is dropped', () => {
  const g = createGame({ players: 1, seed: 1 })
  g.feed(down(1, 'front', 0)); g.feed(down(1, 'left', 0))
  assert.equal(g.s.mode, 'title')
  assert.deepEqual(g.menu.seated, [0])
  assert.equal(g.drain().length, 0)
})

test('title: left, right and back do not start; only front does', () => {
  const g = createGame({ players: 1, seed: 1 })
  for (const key of ['left', 'right', 'back']) step(g, 0, key)
  assert.equal(g.s.mode, 'title')
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('title: a touch on the option starts, from anyone, with one or two players', () => {
  for (const players of [1, 2]) {
    const g = createGame({ players, seed: 1 })
    g.pointer('start')
    assert.equal(g.s.mode, 'stage', `${players} player(s)`)
  }
})

test('title: a hand can change the captain; steps are ignored for a moment after', () => {
  const g = createGame({ players: 2, seed: 1 })
  step(g, 0, 'front')
  g.setCaptain(1)
  assert.equal(g.menu.captain, 1)
  step(g, 1, 'front')
  assert.equal(g.s.mode, 'title', 'ignored right after the change')
  for (let i = 0; i < 100; i++) g.tick()
  step(g, 1, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('results: steps in the first moments are ignored so a late foot cannot restart', () => {
  const g = createGame({ players: 1, seed: 1 })
  step(g, 0, 'front')
  g.s.mode = 'results'; g.s.phaseT = 0
  g.menu.setPage({ options: ['again', 'title'] })
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'results')
  run(g, RESULTS_LOCK_TICKS)
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
  assert.equal(g.s.score, 0)
})

test('results: the captain plays again with front; a non-captain cannot', () => {
  const g = atResults({ captain: 0 })
  for (let i = 0; i < 5; i++) { step(g, 1, 'front'); step(g, 1, 'right') }
  assert.equal(g.s.mode, 'results')
  assert.equal(g.menu.focus, 'again')
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('results: the captain picks "Back to title" with right then front; others cannot move the focus', () => {
  const g = atResults({ captain: 0 })
  step(g, 1, 'right')
  assert.equal(g.menu.focus, 'again')
  step(g, 0, 'right')
  assert.equal(g.menu.focus, 'title')
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'title')
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage', 'the same captain starts again from the title')
})

test('results: touch picks either option', () => {
  const again = atResults()
  again.pointer('again')
  assert.equal(again.s.mode, 'stage')
  const title = atResults()
  title.pointer('title')
  assert.equal(title.s.mode, 'title')
})

test('results: a tap on back goes to the title, only from the captain', () => {
  const g = atResults({ captain: 1 })
  step(g, 0, 'back')
  assert.equal(g.s.mode, 'results')
  step(g, 1, 'back')
  assert.equal(g.s.mode, 'title')
})

test('results: holding back for the leave time asks to exit, only for the captain, and letting go cancels', () => {
  const g = atResults({ captain: 0 })
  g.feed(down(1, 'back', g.s.tick))
  run(g, 200)
  assert.equal(g.s.exitRequested, false, 'a non-captain hold does nothing')
  g.feed(up(1, 'back', g.s.tick))
  g.feed(down(0, 'back', g.s.tick))
  run(g, 60)
  assert.ok(g.menu.holdProgress > 0.4 && g.menu.holdProgress < 0.6, `bar ${g.menu.holdProgress}`)
  g.feed(up(0, 'back', g.s.tick))
  run(g, 120)
  assert.equal(g.s.exitRequested, false)
  assert.equal(g.s.mode, 'title', 'the short hold was a plain back')
})

test('results: the long hold exits without going back first', () => {
  const g = atResults({ captain: 0 })
  g.feed(down(0, 'back', g.s.tick))
  run(g, 125)
  assert.equal(g.s.exitRequested, true)
  assert.ok(g.drain().some((e) => e.type === 'exit'))
  g.feed(up(0, 'back', g.s.tick))
  assert.equal(g.s.mode, 'results')
})

test('the hint text names the real tiles, in both languages', () => {
  const g = createGame({ players: 1, seed: 1, lang: 'en' })
  assert.equal(g.menu.hint, 'left = previous · right = next · front = OK · back = back (hold 2 s = leave)')
  g.setLang('zh-TW')
  assert.equal(g.menu.hint, '左＝上一個 · 右＝下一個 · 前＝確定 · 後＝返回 (按住 2 秒＝離開)')
})

test('seeded fuzz of menu steps, touches and captain changes keeps the menu sound', () => {
  const rng = mulberry32(77)
  const g = createGame({ players: 2, seed: 5 })
  const keys = ['front', 'left', 'right', 'back', null, 'step']
  let starts = 0
  let before = 'title'
  for (let i = 0; i < 20000; i++) {
    const r = rng()
    if (r < 0.2) g.feed({ type: rng() < 0.5 ? 'down' : 'up', player: [0, 1, null, 2][Math.floor(rng() * 4)], key: keys[Math.floor(rng() * keys.length)], t: i })
    else if (r < 0.205) g.pointer(['start', 'again', 'title', 'nope'][Math.floor(rng() * 4)])
    else if (r < 0.207) g.setCaptain(Math.floor(rng() * 3) - 1)
    g.tick(); g.drain()
    if (g.s.mode === 'stage' && before !== 'stage') starts++
    before = g.s.mode
    if (g.s.mode === 'stage' && rng() < 0.01) { g.s.mode = 'results'; g.s.phaseT = 0; g.menu.setPage({ options: ['again', 'title'] }) }
    assert.ok(['title', 'stage', 'results'].includes(g.s.mode))
    assert.ok(g.menu.captain === null || [0, 1].includes(g.menu.captain))
    assert.ok(g.menu.holdProgress >= 0 && g.menu.holdProgress <= 1)
  }
  assert.ok(starts >= 3, `starts ${starts}`)
})

test('events by a non-captain never change the focus in a fuzz of steps', () => {
  const rng = mulberry32(5)
  const g = atResults({ captain: 0 })
  g.drain()
  for (let i = 0; i < 3000; i++) {
    g.feed({ type: rng() < 0.5 ? 'down' : 'up', player: 1, key: ['front', 'left', 'right', 'back'][Math.floor(rng() * 4)], t: i })
    g.tick()
    assert.equal(g.s.mode, 'results')
    assert.equal(g.menu.focus, 'again')
    assert.equal(g.s.exitRequested, false)
  }
  assert.ok(types(g.drain()).every((t) => t === 'wave' || t === 'captain'))
})

test('a lone player on the second group is hero 2: second marker, and their steps play them', () => {
  const g = createGame({ players: 1, seed: 1, groups: [1] })
  assert.deepEqual(g.menu.seated, [0])
  assert.deepEqual(g.menu.marker(0), { number: 2, colour: '#f2b300', shape: 'square', ring: false })
  assert.equal(g.look(0), 1)
  assert.equal(g.look(1), 0, 'the helper takes the look nobody stands on')
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'stage')
  g.feed(down(0, 'right', g.s.tick))
  assert.equal(g.s.players[0].held.right, true)
  assert.equal(g.s.players[1].held.right, false)
})

test('seats 1,0: each player keeps their own group look, in player order', () => {
  const g = createGame({ players: 2, seed: 1, groups: [1, 0] })
  assert.deepEqual(g.menu.seated, [0, 1])
  assert.deepEqual([0, 1].map((p) => g.menu.marker(p).number), [2, 1])
  assert.deepEqual([0, 1].map((p) => g.menu.marker(p).shape), ['square', 'circle'])
  assert.deepEqual([0, 1].map((p) => g.look(p)), [1, 0])
  step(g, 0, 'front')
  step(g, 0, 'front')
  g.feed(down(1, 'left', g.s.tick))
  assert.equal(g.s.players[1].held.left, true)
  assert.equal(g.s.players[0].held.left, false)
})

test('without groups (an older host) the look is the player index', () => {
  const g = createGame({ players: 2, seed: 1 })
  assert.deepEqual([0, 1].map((p) => g.menu.marker(p).number), [1, 2])
  assert.deepEqual([0, 1].map((p) => g.look(p)), [0, 1])
})

// The captain the host names.
/** The part of window.MotionPad the captain needs, the way a host with a captain behaves. */
function fakeHost(captain) {
  const listeners = []
  return {
    captain,
    on(type, fn) { assert.equal(type, 'captainchange'); listeners.push(fn) },
    name(player) { this.captain = player; for (const fn of listeners) fn({ type: 'captainchange', player }) },
  }
}
/** A runtime from before the captain: no such member, and it throws for an event name it does not know. */
const oldHost = () => ({ on(type) { throw new TypeError(`unknown event ${type}`) } })
const leader = (g) => [g.menu.captain, g.menu.showMarker]

test('the captain the host names leads from the start: they start the run, the other hero only waves', () => {
  for (const captain of [0, 1]) {
    const g = createGame({ players: 2, seed: 1 })
    followHostCaptain(fakeHost(captain), g)
    assert.deepEqual(leader(g), [captain, true])
    step(g, 1 - captain, 'front')
    step(g, 1 - captain, 'front')
    assert.equal(g.s.mode, 'title')
    assert.ok(types(g.drain()).includes('wave'))
    step(g, captain, 'front')
    assert.equal(g.s.mode, 'stage')
  }
})

test('the host\'s captain is a player index; the number and shape drawn are those of their group', () => {
  const g = createGame({ players: 2, seed: 1, groups: [1, 0] })
  followHostCaptain(fakeHost(0), g)
  const { number, shape } = g.menu.marker(g.menu.captain)
  assert.deepEqual([number, shape], [2, 'square'])
})

test('the host changes the captain on a menu while no tick runs (the game is paused): it holds at once', () => {
  const g = createGame({ players: 2, seed: 1 })
  const host = fakeHost(0)
  followHostCaptain(host, g)
  host.name(1)
  assert.deepEqual(leader(g), [1, true])
  run(g, 100)
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'title')
  step(g, 1, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('the host changes the captain in the middle of a stage: the stage goes on, the results are the new captain\'s', () => {
  const g = createGame({ players: 2, seed: 1 })
  const host = fakeHost(0)
  followHostCaptain(host, g)
  step(g, 0, 'front')
  run(g, 60)
  assert.equal(g.s.mode, 'stage')
  const { stageIndex, stageTick, score } = g.s
  host.name(1)
  assert.deepEqual(leader(g), [1, true])
  assert.deepEqual([g.s.mode, g.s.stageIndex, g.s.stageTick, g.s.score], ['stage', stageIndex, stageTick, score])
  g.s.mode = 'results'
  g.s.phaseT = 0
  g.menu.setPage({ options: ['again', 'title'] })
  run(g, 100)
  step(g, 0, 'front')
  assert.equal(g.s.mode, 'results')
  step(g, 1, 'front')
  assert.equal(g.s.mode, 'stage')
})

test('while the host names the captain a touch on a badge changes nothing; once it names nobody it does again', () => {
  const g = createGame({ players: 2, seed: 1 })
  const host = fakeHost(0)
  followHostCaptain(host, g)
  assert.deepEqual(g.setCaptain(1), [])
  assert.deepEqual(leader(g), [0, true])
  host.name(null)
  assert.deepEqual(leader(g), [null, false])
  step(g, 1, 'left')
  assert.deepEqual(leader(g), [1, true], 'nobody named: the first to step leads')
  g.setCaptain(0)
  assert.deepEqual(leader(g), [0, true])
})

test('when the captain stands still the bar says where they are changed: in the app while the host names them, else by hand', () => {
  const g = createGame({ players: 2, seed: 1 })
  const host = fakeHost(0)
  followHostCaptain(host, g)
  run(g, 60 * 21)
  step(g, 1, 'left')
  assert.equal(g.menu.idleHint, true)
  assert.match(g.menu.idleText, /in the app/)
  host.name(null)
  assert.match(g.menu.idleText, /by hand/)
})

test('the idle hint of the title does not come up again on the results, nor stay when the host takes its captain back', () => {
  const g = createGame({ players: 2, seed: 1, startStage: 2 })
  const host = fakeHost(0)
  followHostCaptain(host, g)
  const quietCaptain = () => { run(g, 60 * 21); step(g, 1, 'left'); assert.equal(g.menu.idleHint, true) }
  quietCaptain()
  step(g, 0, 'front')
  run(g, 60 * 5)
  assert.equal(g.s.mode, 'stage')
  for (let i = 0; i < 60 * 1200 && g.s.mode !== 'results'; i++) { g.tick(); g.drain() }
  assert.equal(g.s.mode, 'results')
  assert.equal(g.menu.idleHint, false)
  quietCaptain()
  host.name(null)
  assert.equal(g.menu.idleHint, false)
})

for (const [what, host] of [['a runtime without the captain', oldHost()], ['a host that names nobody', fakeHost(null)]]) {
  test(`${what}: the first to step leads, a badge changes it, a lone player leads from the start`, () => {
    const g = createGame({ players: 2, seed: 1 })
    followHostCaptain(host, g)
    assert.deepEqual(leader(g), [null, false])
    step(g, 1, 'left')
    assert.deepEqual(leader(g), [1, true])
    g.setCaptain(0)
    assert.deepEqual(leader(g), [0, true])
    const lone = createGame({ players: 1, seed: 1 })
    followHostCaptain(host, lone)
    assert.deepEqual(leader(lone), [0, false])
    step(lone, 0, 'front')
    assert.equal(lone.s.mode, 'stage')
  })
}
