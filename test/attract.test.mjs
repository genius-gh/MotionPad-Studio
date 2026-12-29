// A game that shows itself: what the runtime does with __mpBoot.attract, and the page's own player
// (contracts/motionpad-web/motionpad-attract.js) under a fake clock. attract-frame.test.mjs has both in Chrome.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as esbuild from 'esbuild-wasm'
import { createFollower, createJudge, NO_NEXT_MS, standingOf, STILL_MS } from '../src/core/attract.js'
import { ATTRACT_FILE, RUNTIME_ROUTE, startGameServer } from '../src/core/server.js'
import { makeAttract } from '../tools/make-attract.mjs'
import { loadRuntime, RUNTIME_SOURCE } from './runtime-harness.mjs'

const PLAYER = readFileSync(ATTRACT_FILE, 'utf8')
const SITE = 'https://plaza.example.com'
const CROSS2 = { id: 'cross2', groups: [{ cells: { front: 1, left: 7, right: 3, back: 9 } }, { cells: { front: 2, left: 4, right: 6, back: 8 } }] }
const plain = (value) => JSON.parse(JSON.stringify(value))
test.after(() => esbuild.stop())

test('the player in contracts/ is the one `npm run make:attract` makes', async () => {
  assert.equal(PLAYER, await makeAttract())
})

/**
 * A page with the runtime and the player in it. game: { state, score, next, ready, route }, changed by
 * the tests as it goes; next may be a function. says: what the page around the frame was sent.
 * served: the two scripts as one, as a server sent them.
 */
function open({ boot = { attract: true, attractOrigin: SITE }, game = {}, framed = true, hidden = false, probe, readyState = 'loading', served } = {}) {
  const says = []
  const keys = []
  const seen = {}
  const document = {
    hidden, readyState, activeElement: null,
    body: { dispatchEvent: (event) => { keys.push([event.type, event.code, rt.now()]); rt.key(event.type, event.code, { key: event.key }); return true } },
    addEventListener: (type, fn) => { seen[type] = fn },
  }
  class KeyboardEvent { constructor(type, init) { Object.assign(this, init, { type }) } }
  const page = { document, KeyboardEvent, ...(framed ? { parent: { postMessage: (data, origin) => says.push({ data: plain(data), origin, at: rt.now() }) } } : {}) }
  const rt = loadRuntime({ boot, page, source: served })
  if (!framed) rt.window.parent = rt.window
  const steps = []
  rt.MotionPad.on('down', (e) => steps.push([e.player, e.key, e.t]))
  const lifts = []
  rt.MotionPad.on('up', (e) => lifts.push([e.player, e.key, e.t]))
  Object.assign(game, { state: 'play', score: 0, next: [], ...game })
  if (probe !== null) rt.window.__probe = probe ?? (() => ({ state: game.state, score: game.score, next: typeof game.next === 'function' ? game.next() : game.next }))
  if (game.ready !== false) rt.MotionPad.ready()
  if (served === undefined) rt.run(PLAYER, 'motionpad-attract.js')
  return {
    ...rt, game, says, keys, steps, lifts, document,
    states: () => says.map(({ data }) => data.state),
    seen: () => plain(rt.window.__mpAttract),
    show: (visible) => { document.hidden = !visible; seen.visibilitychange() },
  }
}
const LEFT = [{ player: 0, key: 'left' }]
const seated = (extra) => ({ attract: true, attractOrigin: SITE, layout: CROSS2, seats: [0], ...extra })

test('without `attract: true` in the boot the player does nothing at all', () => {
  for (const boot of [null, {}, { attract: false }, { attract: 1 }, { attract: 'true', attractOrigin: SITE }]) {
    const page = open({ boot: boot && { ...boot }, game: { next: [{ cell: 4 }] } })
    page.advance(60000)
    assert.deepEqual([page.keys, page.says, page.timers.size, page.window.__mpAttract, page.window.__mpAttractGame, page.MotionPad.attract], [[], [], 0, undefined, undefined, false], JSON.stringify(boot))
  }
})

test('it steps on the tile the game names, for each seat, with keys that come up again, and the same way every time', () => {
  const run = () => {
    const page = open({ boot: seated({ seats: [1, 0] }), game: { next: [{ player: 0, key: 'left' }, { player: 1, key: 'back' }] } })
    page.advance(5000)
    return page
  }
  const [a, b] = [run(), run()]
  assert.ok(a.steps.length > 10)
  assert.deepEqual([...new Set(a.steps.map(([player, key]) => `${player} ${key}`))].sort(), ['0 left', '1 back'])
  assert.deepEqual(new Set(a.keys.map(([, code]) => code)), new Set(['KeyA', 'KeyC']))
  assert.ok(a.lifts.length >= a.steps.length - 2 && a.lifts.every(([, , t], i) => t > a.steps[i][2]))
  assert.deepEqual([a.steps, a.lifts], [b.steps, b.lifts])
  assert.equal(a.seen().steps, a.steps.length)
})

test('every cell of the whole mat is reached, a timed step lands on its moment and a long one is held', () => {
  for (const cell of [1, 2, 3, 4, 6, 7, 8, 9]) {
    const page = open({ game: { next: [{ cell }] } })
    page.advance(600)
    assert.deepEqual(page.steps[0].slice(0, 2), [0, String(cell)])
  }
  const due = 3000
  const timed = open()
  timed.game.next = () => (timed.now() < due + 100 ? [{ cell: 6, inMs: due - timed.now() }] : [])
  timed.advance(4000)
  assert.equal(timed.steps.length, 1)
  assert.ok(Math.abs(timed.steps[0][2] - due) < 150, `${timed.steps[0][2]}`)
  const long = open({ game: { next: [{ cell: 6, holdMs: 1200 }] } })
  long.advance(2500)
  assert.ok(long.lifts[0][2] - long.steps[0][2] >= 1200)
})

test('a layout the runtime did not take is played as the runtime plays it, on the whole mat', () => {
  const page = open({ boot: { attract: true, layout: { id: 'broken', groups: [] }, seats: [0] }, game: { next: [{ key: '9' }] } })
  page.advance(1000)
  assert.equal(page.steps[0][1], '9')
})

test('playing: once, to the one origin, when the score or the state changed after a step', () => {
  for (const change of [{ score: 1 }, { state: 'boss' }]) {
    const page = open({ game: { next: [{ cell: 4 }] } })
    page.advance(100)
    assert.equal(page.steps.length, 0)
    Object.assign(page.game, change.score ? { score: 5 } : { state: 'intro' })
    page.advance(100)
    assert.deepEqual(page.says, [], 'what changes before anybody stepped is not its doing')
    page.advance(500)
    assert.ok(page.steps.length > 0)
    assert.deepEqual(page.says, [])
    Object.assign(page.game, change)
    page.advance(40)
    assert.deepEqual(page.says.map(({ data, origin }) => ({ data, origin })), [{ data: { motionpad: 'attract', v: 1, state: 'playing' }, origin: SITE }])
    for (let i = 0; i < 20; i++) { page.game.score += 1; page.advance(1000) }
    assert.deepEqual(page.states(), ['playing'])
    assert.equal(page.seen().stuck, null)
  }
})

test('playing is not said while the game loads or shows a menu, and is said as soon as it does neither', () => {
  const loading = open({ game: { ready: false, next: [{ cell: 4 }] } })
  loading.advance(600)
  loading.game.state = 'warm'
  loading.advance(400)
  assert.deepEqual(loading.says, [])
  loading.MotionPad.ready()
  loading.advance(40)
  assert.deepEqual(loading.states(), ['playing'])

  const menu = open({ game: { state: 'title', next: [{ cell: 4 }] } })
  menu.MotionPad.setRoute('menu')
  menu.advance(600)
  menu.game.state = 'select'
  menu.advance(2000)
  assert.deepEqual(menu.says, [])
  menu.game.state = 'play'
  menu.MotionPad.setRoute('game')
  menu.advance(40)
  assert.deepEqual(menu.states(), ['playing'])
})

// One look at a time, at exact moments: the page itself looks every 40 ms.
const still = { standing: standingOf({ state: 'play', score: 1 }), listed: true }
const on = { ready: true, menu: false }

test('stuck: 8 s without a change, counted from the first `next` list, an empty one too, and from every change after it', () => {
  const judge = createJudge()
  judge.loaded(0)
  judge.look(100, { ...on, reading: { ...still, listed: false } })
  judge.look(19000, { ...on, reading: { ...still, listed: true } })
  assert.deepEqual(judge.look(19000 + STILL_MS - 1, { ...on, reading: still }), [], 'the time before the first list does not count')
  assert.deepEqual(judge.look(19000 + STILL_MS, { ...on, reading: still }), ['stuck'])
  assert.deepEqual(judge.seen, { playing: null, stuck: 27000, why: 'no-change' })
  assert.deepEqual(judge.look(60000, { ...on, reading: { ...still, standing: 'x' } }), [], 'nothing comes after it')

  const moving = createJudge()
  moving.look(0, { ...on, reading: still })
  assert.deepEqual(moving.look(7999, { ...on, reading: { ...still, standing: standingOf({ state: 'play', score: 2 }) } }), [])
  assert.deepEqual(moving.look(15998, { ...on, reading: { ...still, standing: standingOf({ state: 'play', score: 2 }) } }), [])
  assert.deepEqual(moving.look(15999, { ...on, reading: null }), ['stuck'], 'a reading that failed is no change')
  assert.equal(STILL_MS, 8000)
})

test('stuck: no `next` list 20 s after the load event, and not before it, however long the page loads', () => {
  const judge = createJudge()
  const none = { ...still, listed: false }
  assert.deepEqual(judge.look(90000, { ...on, reading: null }), [])
  judge.loaded(90000)
  judge.loaded(95000)
  assert.deepEqual(judge.look(90000 + NO_NEXT_MS - 1, { ...on, reading: { ...none, standing: 'other' } }), [], 'a change without the list')
  assert.deepEqual(judge.look(90000 + NO_NEXT_MS, { ...on, reading: none }), ['stuck'])
  assert.deepEqual([judge.seen.why, NO_NEXT_MS], ['no-next', 20000])
})

test('stuck in the page: said once, after playing too, and then nobody steps or looks any more', () => {
  const page = open({ game: { next: [{ cell: 4, holdMs: 9000 }] } })
  page.fire('load')
  page.advance(500)
  page.game.score = 1
  page.advance(40)
  const moved = page.now()
  page.advance(STILL_MS - 40)
  assert.deepEqual(page.states(), ['playing'])
  page.advance(40)
  assert.deepEqual(page.states(), ['playing', 'stuck'])
  assert.ok(Math.abs(page.says[1].at - moved - STILL_MS) <= 40, `${page.says[1].at - moved}`)
  assert.equal(page.MotionPad.isHeld(4), false, 'no foot is left on the mat')
  assert.equal(page.timers.size, 0)
  const { length } = page.keys
  page.game.score = 2
  page.advance(60000)
  assert.deepEqual([page.keys.length, page.states()], [length, ['playing', 'stuck']])
  assert.deepEqual([page.seen().why, page.seen().stuck], ['no-change', page.says[1].at])
})

test('a game that never has a probe, one that throws and one whose list comes late', () => {
  const none = open({ probe: null })
  none.advance(30000)
  assert.deepEqual(none.says, [], 'the page is still loading')
  none.fire('load')
  none.advance(NO_NEXT_MS - 40)
  assert.deepEqual(none.says, [])
  none.advance(80)
  assert.deepEqual([none.states(), none.seen().why], [['stuck'], 'no-next'])

  const complete = open({ probe: null, readyState: 'complete' })
  complete.advance(NO_NEXT_MS + 80)
  assert.deepEqual(complete.states(), ['stuck'])

  let broken = false
  const throwing = open({ probe: () => { if (broken) throw new Error('boom'); return { state: 'play', score: 0, next: [{ cell: 4 }] } } })
  throwing.advance(1000)
  broken = true
  throwing.advance(STILL_MS)
  assert.deepEqual([throwing.states(), throwing.reported], [['stuck'], []])
  assert.ok(throwing.steps.length > 0)

  const odd = open({ probe: () => ({ state: 'play', score: 1n, next: [{ cell: 4 }] }) })
  odd.fire('load')
  odd.advance(NO_NEXT_MS + 80)
  assert.deepEqual([odd.states(), odd.steps, odd.reported], [['stuck'], [], []])

  const late = open({ probe: null })
  late.fire('load')
  late.advance(15000)
  late.window.__probe = () => ({ state: 'play', score: late.steps.length, next: [{ cell: 4 }] })
  late.advance(10000)
  assert.deepEqual(late.states(), ['playing'])
})

test('a list that is far too long, or no list, holds no step and is not worked through at every look', () => {
  const huge = Array.from({ length: 2e6 }, () => ({ cell: 4 }))
  for (const next of [huge, 'x'.repeat(2e7), JSON.stringify(Array(300).fill({ cell: 4, inMs: 100 })), 'not JSON', 7, [{ cell: 5 }, null, { player: 3 }]]) {
    const page = open({ game: { next } })
    const began = performance.now()
    page.advance(STILL_MS + 80)
    assert.ok(performance.now() - began < 2000, `${performance.now() - began} ms`)
    assert.deepEqual([page.states(), page.steps, page.reported], [['stuck'], [], []])
  }
  // Seventeen are one more than are read; the first ones still count.
  const some = open({ game: { next: Array(17).fill({ cell: 4 }) } })
  some.advance(1000)
  assert.ok(some.steps.length > 0)
})

test('while the page is hidden or the game is paused nobody steps and no time counts', () => {
  for (const [stop, go] of [
    [(page) => page.show(false), (page) => page.show(true)],
    [(page) => page.deliver({ t: 'pause' }), (page) => page.deliver({ t: 'resume' })],
  ]) {
    const page = open({ game: { next: [{ cell: 4, holdMs: 3000 }] } })
    page.fire('load')
    page.advance(1000)
    assert.equal(page.MotionPad.isHeld(4), true)
    stop(page)
    assert.equal(page.MotionPad.isHeld(4), false)
    const { length } = page.steps
    page.advance(60000)
    assert.deepEqual([page.steps.length, page.says, page.timers.size], [length, [], 0])
    go(page)
    page.advance(1000)
    assert.ok(page.steps.length > length, 'it goes on with the tile that is still asked for')
    assert.deepEqual(page.says, [])
    page.advance(STILL_MS)
    assert.deepEqual(page.states(), ['stuck'])
    assert.ok(page.seen().stuck < 11000, `${page.seen().stuck}`)
  }
  const hidden = open({ hidden: true, game: { next: [{ cell: 4 }] } })
  hidden.fire('load')
  hidden.advance(60000)
  assert.deepEqual([hidden.steps, hidden.says], [[], []])
  hidden.show(true)
  hidden.advance(1000)
  assert.ok(hidden.steps.length > 0)
})

test('a page that loses the focus lifts every foot, and the player steps again', () => {
  const page = open({ game: { next: [{ cell: 4, holdMs: 6000 }] } })
  page.advance(1000)
  assert.equal(page.MotionPad.isHeld(4), true)
  page.blur()
  assert.equal(page.MotionPad.isHeld(4), false)
  page.advance(1000)
  assert.equal(page.MotionPad.isHeld(4), true)
  assert.equal(page.steps.length, 2)
})

/** What a follower makes of looks: [moment, state, score, what the page's player says besides]. */
const followed = (...looks) => {
  const follower = createFollower()
  let facts
  for (const [at, state, score, says] of looks) facts = { ...follower.look(at, { seen: { playing: null, stuck: null, why: null, steps: 5, ...says }, value: { state, ...(score === undefined ? {} : { score }) } }) }
  return facts
}
const PLAYS = { playing: 1 }

test('from outside: the play is under way with the first point after `playing`, not with a countdown, and without points once a countdown must be over', () => {
  const countdown = [[0, 'title', 0], [4300, 'countdown', 0, PLAYS], [6000, 'countdown', 0, PLAYS], [9400, 'play', 0, PLAYS]]
  assert.equal(followed(...countdown).underWay, null)
  assert.deepEqual([followed(...countdown, [9600, 'play', 100, PLAYS]).playing, followed(...countdown, [9600, 'play', 100, PLAYS]).underWay], [4300, 9600])
  assert.equal(followed([0, 'play', { a: 0, b: 0 }, PLAYS], [100, 'play', { a: 0, b: 3 }, PLAYS]).underWay, 100, 'one number for each player')
  assert.equal(followed([0, 'title', null], [100, 'play', null, PLAYS], [200, 'play', 0, PLAYS], [300, 'play', 50, PLAYS]).underWay, 300, 'a score that appears is no point')
  assert.equal(followed([0, 'play', 90, PLAYS], [100, 'play', 80, PLAYS]).underWay, null, 'nor is one that goes down')
  // The point that makes the page's player say `playing` is often seen from outside before the word is.
  const point = [[0, 'play', 0], [100, 'play', 10]]
  assert.deepEqual([followed(...point).underWay, followed(...point, [140, 'play', 10, PLAYS]).underWay], [null, 140])
  const none = [[1000, 'countdown', undefined, PLAYS], [4000, 'race', undefined, PLAYS]]
  assert.equal(followed(...none, [1000 + STILL_MS - 1, 'race', undefined, PLAYS]).underWay, null)
  assert.equal(followed(...none, [1000 + STILL_MS, 'race', undefined, PLAYS]).underWay, 1000 + STILL_MS)
})

test('from outside: a round begins again when the whole score is back, the state of the beginning comes again without a score, or the page loads once more', () => {
  const round = [[0, 'play', 0, PLAYS], [10000, 'play', 200, PLAYS], [20000, 'play', 150, PLAYS], [30000, 'results', 300, PLAYS]]
  assert.equal(followed(...round, [40000, 'play', 300, PLAYS]).again, null, 'a lost point, and a state that comes again, are no new round while the score stands')
  const back = followed(...round, [40000, 'play', 0, PLAYS])
  assert.deepEqual([back.again, back.goesOn], [40000, null])
  const on = followed(...round, [40000, 'play', 0, PLAYS], [50000, 'play', 0, PLAYS], [60000, 'play', 10, PLAYS])
  assert.deepEqual([on.again, on.goesOn], [40000, 60000])
  assert.equal(followed([0, 'play', { a: 0, b: 0 }, PLAYS], [10000, 'play', { a: 5, b: 5 }, PLAYS], [20000, 'play', { a: 0, b: 5 }, PLAYS]).again, null, 'one of two')
  assert.equal(followed([0, 'play', 1200, PLAYS], [10000, 'play', 1300, PLAYS], [20000, 'play', 1200, PLAYS]).again, 20000, 'a round that does not begin at 0')

  const states = [[0, 'countdown', undefined, PLAYS], [10000, 'race', undefined, PLAYS], [20000, 'finish', undefined, PLAYS]]
  assert.equal(followed(...states).again, null)
  const raced = followed(...states, [30000, 'countdown', undefined, PLAYS], [40000, 'race', undefined, PLAYS])
  assert.deepEqual([raced.again, raced.goesOn], [30000, 40000])
  assert.equal(followed(...states, [30000, 'race', undefined, PLAYS]).again, null, 'a state from the middle of the round')

  const loaded = followed([0, 'play', 0, PLAYS], [1000, 'play', 5, { ...PLAYS, steps: 9 }], [2000, 'play', 5, { steps: 0 }], [3000, 'play', 6, { steps: 2 }])
  assert.deepEqual([loaded.playing, loaded.again, loaded.goesOn], [0, 2000, 3000])
})

test('from outside: where the play began counts, not what a loading screen reported nor the moment between two looks', () => {
  // As the examples report it: a run that begins 22 m down the slide, and a round that begins with 45 points.
  for (const begin of [22, 45]) {
    const run = followed([0, 'loading', 0], [2700, 'play', begin, PLAYS], [2800, 'play', begin + 1, PLAYS], [60000, 'finish', 3194, PLAYS], [63000, 'play', begin, PLAYS], [63100, 'play', begin + 1, PLAYS])
    assert.deepEqual([run.underWay, run.again, run.goesOn], [2700, 63000, 63100], String(begin))
  }
  // The kits score on every step, so the first look at a new round often has a point already, as the look at `playing` had.
  assert.equal(followed([100, 'play', 0], [500, 'play', 1, PLAYS], [15000, 'play', 52, PLAYS], [15100, 'play', 1, PLAYS]).again, 15100)
})

/** Looks every 100 ms from 0 to `end`; at(ms) gives [state, score]. */
const every = (end, at) => Array.from({ length: end / 100 }, (_, i) => [i * 100, ...at(i * 100), PLAYS])

test('from outside: a score that first appears within the play is where its rounds are measured from, not a new round', () => {
  // A page of instructions and a countdown, both after the first step, then the play with the first score.
  for (const wait of [1000, 8000]) {
    const at = (ms) => 1000 + wait + ms
    const play = [[0, 'title', null], [1000, 'how to', null, PLAYS], [1500, 'countdown', null, PLAYS], [at(0), 'play', 0, PLAYS], [at(500), 'play', 5, PLAYS], [at(12000), 'over', 90, PLAYS]]
    assert.deepEqual([followed(...play).again, followed(...play).goesOn], [null, null], `after ${wait} ms`)
    const next = followed(...play, [at(14000), 'play', 0, PLAYS], [at(15000), 'play', 5, PLAYS])
    assert.deepEqual([next.again, next.goesOn], [at(14000), at(15000)], `the next round, after ${wait} ms`)
  }
})

test('from outside: what is back where it began within a round says nothing of a new one, then or later', () => {
  const none = (what, looks) => assert.deepEqual([followed(...looks).again, followed(...looks).goesOn], [null, null], what)
  none('a point for a step and one taken away again', every(25000, ms => ['play', [0, 1, 2, 1, 0][(ms / 100) % 5]]))
  none('all points lost every four seconds', every(25000, ms => ['play', Math.floor((ms % 4000) / 300)]))
  none('two states that take turns', every(25000, ms => [ms % 600 < 300 ? 'left' : 'right']))
  none('two states that stand almost as long as a state may', every(60000, ms => [ms % 5000 < 4900 ? 'left' : 'right']))
  none('eight states in turns of half a second', every(25000, ms => [`tile ${Math.floor(ms / 500) % 8}`]))
  none('points that run out one by one', every(25000, ms => ['play', Math.max(0, ms < 10000 ? ms / 100 : 200 - ms / 100)]))
  none('once within a round, and after a longer while too', [...every(1000, ms => ['play', ms === 500 ? 0 : ms / 100]), [1100, 'play', 0, PLAYS], [1200, 'play', 9, PLAYS], [20000, 'play', 80, PLAYS], [20100, 'play', 0, PLAYS], [20200, 'play', 5, PLAYS]])
  const kit = every(16000, ms => ['play', Math.floor((ms % 15000) / 300)])
  assert.deepEqual([followed(...kit).again, followed(...kit).goesOn], [15000, 15300], 'the same score, lost once after fifteen seconds')
})

test('from outside: `stuck` with its reason, and looks that could not be read', () => {
  const stopped = followed([0, 'play', 0, PLAYS], [9000, 'play', 0, { ...PLAYS, stuck: 8950, why: 'no-change' }], [9100, 'play', 0, { ...PLAYS, stuck: 8950, why: 'no-change' }])
  assert.deepEqual([stopped.stuck, stopped.why], [9000, 'no-change'])
  const follower = createFollower()
  follower.look(0, { seen: null, value: null })
  assert.deepEqual({ ...follower.look(1, { seen: null, value: undefined }) }, { playing: null, underWay: null, again: null, goesOn: null, stuck: null, why: null })
})

test('attractOrigin: only a whole origin hears anything, and a page that is not in a frame sends nothing; both step all the same', () => {
  const to = (attractOrigin, framed) => {
    const page = open({ boot: { attract: true, attractOrigin }, framed, game: { next: [{ cell: 4 }] } })
    page.advance(600)
    page.game.score = 1
    page.advance(40)
    assert.ok(page.steps.length > 0)
    assert.ok(page.seen().playing > 0, String(attractOrigin))
    return page.says.map(({ origin }) => origin)
  }
  assert.deepEqual(to(SITE), [SITE])
  assert.deepEqual(to(`${SITE}/games?x=1`), [SITE])
  for (const odd of [undefined, null, '', '*', '/', 'null', 'plaza.example.com', 'data:text/html,x', 5, {}]) assert.deepEqual(to(odd), [], JSON.stringify(odd))
  assert.deepEqual(to(SITE, false), [])
})

test('attract: what the page kept for itself is out of reach, and the blank one is a Storage like any other', () => {
  const real = () => { throw new Error('the real one was touched') }
  const page = Object.defineProperties({}, { localStorage: { get: real, configurable: true }, sessionStorage: { get: real, configurable: true } })
  assert.throws(() => loadRuntime({ boot: {}, page }).window.localStorage, /touched/, 'without attract it is left alone')
  const { window } = loadRuntime({ boot: { attract: true }, page })
  for (const store of [window.localStorage, window.sessionStorage]) {
    assert.deepEqual([store.length, store.getItem('best'), store.best, store.key(0), 'best' in store, Object.keys(store)], [0, null, undefined, null, false, []])
    store.setItem('best', 7)
    store.course = { toString: () => 'rock' }
    assert.deepEqual([store.length, store.getItem('best'), store.best, store.getItem('course'), store.key(1), store.key(2), 'best' in store], [2, '7', '7', 'rock', 'course', null, true])
    assert.deepEqual([Object.keys(store), JSON.stringify(store), { ...store }], [['best', 'course'], '{"best":"7","course":"rock"}', { best: '7', course: 'rock' }])
    store.setItem('getItem', 'x')
    assert.equal(store.getItem('getItem'), 'x')
    delete store.course
    store.removeItem('best')
    assert.deepEqual(Object.keys(store), ['getItem'])
    store.clear()
    assert.equal(store.length, 0)
  }
  window.localStorage.setItem('a', '1')
  assert.equal(window.sessionStorage.getItem('a'), null)
})

test('attract: a browser that does not let localStorage be replaced still starts the game', () => {
  const kept = { getItem: () => 'kept' }
  const page = Object.defineProperties({}, { localStorage: { value: kept, configurable: false }, sessionStorage: { value: kept, configurable: true } })
  const { MotionPad, window, reported } = loadRuntime({ boot: { attract: true }, page })
  assert.deepEqual([MotionPad.attract, MotionPad.storage.available, reported], [true, false, []])
  assert.equal(window.localStorage.getItem('best'), 'kept')
  assert.equal(window.sessionStorage.getItem('best'), null)
})

test('the preview server: `attract=1` turns it on for that address alone, with the fewest players and the player after the runtime', async () => {
  const served = await startGameServer({
    source: async (path) => (path === 'index.html' ? Buffer.from('<!doctype html><html><head></head></html>') : null),
    manifest: async () => Buffer.from(JSON.stringify({ pad: { layouts: ['pairs4', 'cross2'], players: { min: 2, max: 4 } } })),
    storage: async () => null,
  })
  const get = async (query) => {
    const src = /<script src="([^"]+)">/.exec(await (await fetch(`${served.url}${query}`)).text())[1]
    const js = await (await fetch(`${served.origin}${src}`)).text()
    return { src, js, boot: JSON.parse(/^window\.__mpBoot=(.*);\n/.exec(js)[1]) }
  }
  try {
    const usual = await get('')
    assert.equal(usual.src, RUNTIME_ROUTE)
    assert.deepEqual([Object.hasOwn(usual.boot, 'attract'), usual.boot.seats], [false, [0, 1, 2, 3]])
    assert.ok(usual.js.endsWith(`\n${RUNTIME_SOURCE}`), 'the boot line and the runtime, nothing else')
    for (const query of ['?attract=', '?attract=0', '?attract=true', '?attract=11']) assert.equal((await get(query)).js, usual.js, query)
    const shown = await get('?attract=1&language=ja')
    assert.deepEqual([shown.boot.attract, shown.boot.seats, shown.boot.language, Object.hasOwn(shown.boot, 'attractOrigin')], [true, [0, 1], 'ja', false])
    assert.ok(shown.js.endsWith(RUNTIME_SOURCE + PLAYER))
    const page = open({ served: shown.js, game: { next: [{ player: 1, key: 'left' }] } })
    page.advance(1000)
    assert.deepEqual(page.steps[0].slice(0, 2), [1, 'left'], 'the two run as the one script they are sent as')
    assert.deepEqual((await get('?attract=1&players=3')).boot.seats, [0, 1, 2])
    assert.deepEqual((await get('?attract=1&layout=pairs4&seats=3,0,1')).boot.seats, [3, 0, 1])
  } finally {
    await served.close()
  }
})
