import assert from 'node:assert/strict'
import { test } from 'node:test'
import { COURSES } from '../src/courses.js'
import { createAutopilot, menuMove, rng } from '../src/autopilot.js'
import { ATTRACT, COURSE_IDS, followHostCaptain } from '../src/flow.js'
import { introKeys, tipFits } from '../src/hud.js'
import { POSITION_CELLS, seatsFor } from '../src/pad-map.js'
import { TUNING } from '../src/rules.js'
import { createSession } from './session.mjs'

const titleReady = (s) => { s.adv(1000); return s }

test('showing itself: a run that is under way at once, and the next one after its finish, with no page in between', () => {
  const s = createSession('cross2', { count: 2, attract: true })
  s.adv(100)
  s.flow.show()
  assert.deepEqual([s.st.mode, s.st.courseIndex, s.st.s, s.flow.page], ['play', ATTRACT.course, ATTRACT.from, null])
  assert.ok(s.st.course.stars.every(star => star.s > ATTRACT.from), 'no star lies behind the start')
  const pilot = createAutopilot({ skill: 'good', seed: 1 })
  const runs = []
  for (let i = 0; i < 60 * 150; i++) {
    const before = s.st.mode
    for (const { player, cell } of pilot(s.st, s.clock)) s.rules.feed({ type: 'down', player, cell, t: s.clock, strength: 1 })
    s.adv(1000 / 60)
    assert.ok(['play', 'finish'].includes(s.st.mode), s.st.mode)
    if (before === 'finish' && s.st.mode === 'play') runs.push(s.clock)
  }
  assert.ok(runs.length >= 2, `${runs.length} runs begun again`)
  assert.deepEqual([...new Set(s.routes.slice(1))], ['game'])
})

test('before anyone steps nobody leads, the hint says so, and the first step only claims the lead', () => {
  const s = titleReady(createSession('cross2', { count: 2 }))
  assert.equal(s.flow.menu.captain, null)
  assert.match(s.flow.menu.hint, /first player to step/i)
  const out = s.step(1, 'right')
  assert.deepEqual(out.map(e => e.type), ['captain'])
  assert.equal(s.flow.menu.captain, 1)
  assert.equal(s.flow.menu.focus, 'course0', 'the claiming step did not move the focus')
  assert.equal(s.st.mode, 'title')
})

test('cross2: the captain has four tiles and uses the d-pad; a second seat only waves', () => {
  const s = titleReady(createSession('cross2', { count: 2 }))
  s.step(1, 'front')
  assert.equal(s.flow.menu.scheme, 'dpad')
  assert.match(s.flow.menu.hint, /left = previous · right = next · front = OK/)
  const other = s.step(0, 'right')
  assert.deepEqual(other.map(e => e.type), ['wave'])
  assert.equal(s.flow.menu.focus, 'course0', 'a non-captain never moves the focus')
  assert.deepEqual(s.waves, [0])
  s.step(1, 'right')
  assert.equal(s.flow.menu.focus, 'course1')
  s.step(1, 'left')
  s.step(1, 'left')
  assert.equal(s.flow.menu.focus, 'course2', 'previous on the first option wraps to the last')
  s.step(1, 'front')
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.st.courseIndex, 2)
})

test('pairs4: a captain with two tiles moves with left and right and confirms by stepping both together', () => {
  const s = titleReady(createSession('pairs4', { count: 4 }))
  s.step(2, 'left')
  assert.equal(s.flow.menu.scheme, 'pair')
  assert.match(s.flow.menu.hint, /left = previous · right = next · both together = OK/)
  s.step(2, 'right')
  assert.equal(s.flow.menu.focus, 'course0', 'a single step waits out the chord window before it moves')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'course1')
  s.adv(5000)
  assert.equal(s.st.mode, 'title', 'standing still never confirms')
  s.step(0, 'left')
  s.step(3, 'right')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'course1', 'other seats only wave')
  s.chord(2, ['left', 'right'])
  s.adv(150)
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.st.courseIndex, 1, 'the chord confirms the option focused before it, without moving')
})

test('pairs4: two steps on different tiles further apart than the chord window are two moves', () => {
  const s = titleReady(createSession('pairs4', { count: 2 }))
  s.step(0, 'left')
  s.adv(300)
  s.step(0, 'left')
  s.adv(120)
  assert.equal(s.flow.menu.focus, 'course2')
  s.step(0, 'right')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'course0')
  assert.equal(s.st.mode, 'title')
})

test('seats that are not the first groups work: captain is whoever stepped first', () => {
  const s = titleReady(createSession('pairs4', { players: [1, 3] }))
  s.step(1, 'left')
  assert.equal(s.flow.menu.captain, 1)
  assert.equal(s.flow.menu.showMarker, true)
  s.step(0, 'right')
  assert.equal(s.flow.menu.focus, 'course0')
  s.step(1, 'right')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'course1')
})

test('a cell nobody owns and cell 5 do nothing on a menu', () => {
  const s = titleReady(createSession('pairs4', { count: 2 }))
  s.step(0, 'left')
  const before = [s.flow.menu.focus, s.flow.menu.captain]
  s.flow.feed({ type: 'down', player: null, key: null, cell: 5, t: s.clock })
  s.flow.feed({ type: 'down', player: null, key: null, cell: 7, t: s.clock })
  s.flow.feed({ type: 'down', player: 3, key: 'left', cell: 7, t: s.clock })
  assert.deepEqual([s.flow.menu.focus, s.flow.menu.captain], before)
})

test('a touch on an option works for anyone, even before anyone has stepped', () => {
  const s = createSession('cross2', { count: 2 })
  s.flow.pointer('course1')
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.st.courseIndex, 1)
})

test('with one player there is no crown and that player leads from the first step', () => {
  const s = createSession('cross2', { count: 1 })
  assert.equal(s.flow.menu.captain, 0)
  assert.equal(s.flow.menu.showMarker, false)
})

test('the title ignores steps for the first moments, then the captain picks', () => {
  const s = createSession('cross2', { count: 2 })
  s.adv(100)
  assert.deepEqual(s.step(1, 'right'), [])
  assert.equal(s.flow.menu.captain, null)
  s.adv(1000)
  assert.deepEqual(s.step(1, 'right').map(e => e.type), ['captain'])
})

test('a hand changes the captain; steps are ignored for 1.5 s; feet never change it', () => {
  const s = titleReady(createSession('cross2', { count: 2 }))
  s.step(0, 'back')
  for (let i = 0; i < 24; i++) { s.adv(1000); s.step(1, 'right') }
  assert.equal(s.flow.menu.captain, 0, 'a quiet captain keeps the lead')
  assert.equal(s.flow.menu.idleHint, true, 'and the others are told a hand can change it')
  const out = s.flow.setCaptain(1)
  assert.deepEqual(out.map(e => [e.type, e.player, e.changed]), [['captain', 1, true]])
  assert.equal(s.flow.menu.changed, true)
  s.step(1, 'right')
  assert.equal(s.flow.menu.focus, 'course0', 'ignored right after the change')
  s.adv(1600)
  s.step(1, 'right')
  assert.equal(s.flow.menu.focus, 'course1')
})

test('a captain who leaves hands the lead to the next player to step', () => {
  const s = titleReady(createSession('pairs4', { count: 3 }))
  s.step(1, 'left')
  assert.equal(s.flow.menu.captain, 1)
  s.flow.setPlayers([0, 2].map(player => ({ player, cells: s.st.seats.find(x => x.player === player)?.cells ?? [] })).filter(x => x.cells.length))
  assert.equal(s.flow.menu.captain, null)
  s.step(2, 'left')
  assert.equal(s.flow.menu.captain, 2)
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
const leader = (s) => { const { captain, showMarker } = s.flow.menu; return [captain, showMarker] }

test('the captain the host names leads from the start: their steps run the menu, the first to step does not', () => {
  const s = createSession('cross2', { count: 2 })
  followHostCaptain(fakeHost(1), s.flow)
  assert.deepEqual(leader(s), [1, true])
  titleReady(s)
  assert.deepEqual(s.step(0, 'right').map(e => e.type), ['wave'])
  s.step(1, 'right')
  assert.equal(s.flow.menu.focus, 'course1')
})

test('player 0 can be the captain the host names', () => {
  const s = createSession('pairs4', { count: 3 })
  followHostCaptain(fakeHost(0), s.flow)
  titleReady(s)
  s.step(2, 'left')
  assert.deepEqual(leader(s), [0, true])
})

test('the host\'s captain is a player index; the number and shape drawn are those of their group', () => {
  const s = createSession('pairs4', { players: [3, 1] })
  followHostCaptain(fakeHost(0), s.flow)
  const { number, shape } = s.flow.menu.marker(s.flow.menu.captain)
  assert.deepEqual([number, shape], [4, 'diamond'])
})

test('the host changes the captain while the game is paused, on a menu: it holds at once', () => {
  const s = createSession('cross2', { count: 2 })
  const host = fakeHost(0)
  followHostCaptain(host, s.flow)
  titleReady(s)
  s.rules.pause()
  host.name(1)
  assert.deepEqual(leader(s), [1, true])
  s.rules.resume()
  s.adv(1600)
  s.step(1, 'right')
  assert.equal(s.flow.menu.focus, 'course1')
})

test('the host changes the captain in the middle of a run, playing or paused: the run goes on, the results are the new captain\'s', () => {
  const s = createSession('pairs4', { count: 3 })
  const host = fakeHost(0)
  followHostCaptain(host, s.flow)
  titleReady(s)
  s.flow.pointer('course0')
  s.flow.pointer('start')
  s.adv(5000)
  assert.equal(s.st.mode, 'play')
  host.name(2)
  assert.deepEqual(leader(s), [2, true])
  s.rules.pause()
  host.name(1)
  assert.deepEqual(leader(s), [1, true])
  s.rules.resume()
  s.adv(100)
  assert.equal(s.st.mode, 'play')
  assert.equal(s.st.seats.length, 3)
  s.st.mode = 'results'
  s.st.modeT = 0
  s.adv(3000)
  assert.deepEqual(s.step(0, 'left').map(e => e.type), ['wave'])
  s.step(1, 'right')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'next')
})

test('while the host names the captain a touch on a badge changes nothing; once it names nobody it does again', () => {
  const s = createSession('cross2', { count: 2 })
  const host = fakeHost(0)
  followHostCaptain(host, s.flow)
  titleReady(s)
  assert.deepEqual(s.flow.setCaptain(1), [])
  assert.deepEqual(leader(s), [0, true])
  host.name(null)
  assert.deepEqual(leader(s), [null, false])
  s.step(1, 'front')
  assert.deepEqual(leader(s), [1, true], 'nobody named: the first to step leads')
  s.flow.setCaptain(0)
  assert.deepEqual(leader(s), [0, true])
})

test('when the captain stands still the bar says where they are changed: in the app while the host names them, else by hand', () => {
  const s = createSession('cross2', { count: 2 })
  const host = fakeHost(0)
  followHostCaptain(host, s.flow)
  titleReady(s)
  for (let i = 0; i < 24; i++) { s.adv(1000); s.step(1, 'right') }
  assert.equal(s.flow.menu.idleHint, true)
  assert.match(s.flow.menu.idleText, /in the app/)
  host.name(null)
  assert.match(s.flow.menu.idleText, /by hand/)
})

test('a captain the host named who leaves loses the lead; the one it names next has it', () => {
  const s = createSession('pairs4', { count: 3 })
  const host = fakeHost(2)
  followHostCaptain(host, s.flow)
  s.flow.setPlayers(seatsFor('pairs4', 2))
  assert.equal(s.flow.menu.captain, null)
  host.name(1)
  assert.deepEqual(leader(s), [1, true])
})

test('the host names the captain among players the game has not taken in yet: it holds once it has', () => {
  const s = createSession('pairs4', { count: 2 })
  const host = fakeHost(0)
  followHostCaptain(host, s.flow)
  host.name(2)
  s.flow.setPlayers(seatsFor('pairs4', 3))
  assert.deepEqual(leader(s), [2, true])
})

for (const [what, host] of [['a runtime without the captain', oldHost()], ['a host that names nobody', fakeHost(null)]]) {
  test(`${what}: the first to step leads, a badge changes it, a lone player leads from the start`, () => {
    const s = createSession('cross2', { count: 2 })
    followHostCaptain(host, s.flow)
    titleReady(s)
    assert.deepEqual(leader(s), [null, false])
    s.step(1, 'front')
    assert.deepEqual(leader(s), [1, true])
    s.flow.setCaptain(0)
    assert.deepEqual(leader(s), [0, true])
    const lone = createSession('cross2', { count: 1 })
    followHostCaptain(host, lone.flow)
    assert.deepEqual(leader(lone), [0, false])
  })
}

// The ready page.
function toReady(layout, options) {
  const s = titleReady(createSession(layout, options))
  s.flow.pointer('course0')
  s.adv(100)
  return s
}

test('the first intro is an everyone-ready page: each player ticks with any tile, then the countdown starts', () => {
  const s = toReady('pairs4', { count: 3 })
  assert.equal(s.flow.page, 'ready')
  assert.equal(s.flow.menu.mode, 'ready')
  s.anyStep(2)
  assert.deepEqual(s.flow.menu.ticks, [2])
  assert.equal(s.flow.menu.captain, 2, 'the first to step leads')
  s.adv(300)
  s.step(0, 'right')
  assert.equal(s.st.mode, 'intro')
  s.adv(200)
  s.step(1, 'left')
  assert.equal(s.st.mode, 'countdown')
  assert.equal(s.flow.page, null)
})

test('ready page: after the wait the captain steps again to start with those who are ready; touch also starts', () => {
  const s = toReady('cross2', { count: 2 })
  s.step(0, 'front')
  s.adv(3000)
  assert.equal(s.st.mode, 'intro')
  s.step(0, 'front')
  assert.equal(s.st.mode, 'intro', 'too early')
  s.adv(8000)
  assert.match(s.flow.menu.hint, /step again to start with those who are ready/i)
  s.step(0, 'front')
  assert.equal(s.st.mode, 'countdown')
  const t = toReady('cross2', { count: 2 })
  t.flow.pointer('start')
  assert.equal(t.st.mode, 'countdown')
})

test('later intros are short and need no ticking', () => {
  const s = toReady('cross2', { count: 2 })
  s.anyStep(0); s.adv(200); s.anyStep(1)
  s.adv(8000)
  assert.equal(s.st.mode, 'play')
  s.st.mode = 'results'
  s.st.modeT = 5
  s.adv(20)
  s.flow.pointer('again')
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.flow.page, null, 'no ready page the second time')
  s.adv((TUNING.introShortS + TUNING.countdownS + 0.5) * 1000)
  assert.equal(s.st.mode, 'play')
})

test('menu and game routes follow the screens', () => {
  const s = toReady('cross2', { count: 2 })
  assert.equal(s.routes.at(-1), 'menu', 'the ready page can be touched')
  s.anyStep(0); s.adv(200); s.anyStep(1); s.adv(200)
  assert.equal(s.st.mode, 'countdown')
  assert.equal(s.routes.at(-1), 'game')
  assert.deepEqual([...new Set(s.routes)], ['menu', 'game'])
})

// Results and summary.
function toResults(layout, options, course = 0) {
  const s = titleReady(createSession(layout, options))
  s.flow.pointer(COURSE_IDS[course])
  s.flow.pointer('start')
  s.adv(5000)
  const pilot = createAutopilot({ skill: 'good', seed: 4 })
  while (s.st.mode !== 'results') {
    for (const p of pilot(s.st, s.clock)) s.flow.feed({ type: 'down', player: p.player, key: 'x', cell: p.cell, t: s.clock, strength: 1 })
    s.adv(50)
    if (s.clock > 400000) throw new Error('no result')
  }
  return s
}

test('results: a captain menu with same course again, next course, back to the title; a non-captain cannot pick', () => {
  const s = toResults('pairs4', { count: 2 })
  assert.deepEqual(s.flow.menu.options, ['again', 'next', 'title'])
  assert.equal(s.flow.page, 'results')
  assert.equal(s.flow.menu.captain, null, 'the run was started by a touch: nobody leads yet')
  s.adv(3000)
  s.step(1, 'left')
  const captain = s.flow.menu.captain
  assert.equal(captain, 1, 'the first player to step on the results page leads')
  const other = 0
  s.adv(300)
  assert.deepEqual(s.step(other, 'right').map(e => e.type), ['wave'])
  assert.equal(s.flow.menu.focus, 'again', 'the other player only waves')
  s.step(captain, 'right')
  s.adv(150)
  assert.equal(s.flow.menu.focus, 'next')
  s.chord(captain, ['left', 'right'])
  s.adv(150)
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.st.courseIndex, 1, 'next course')
})

test('results: "same course again" replays the course', () => {
  const s = toResults('cross2', { count: 2 }, 1)
  s.adv(3000)
  s.navigate('again')
  assert.equal(s.st.mode, 'intro')
  assert.equal(s.st.courseIndex, 1)
})

test('results page is locked for the first moments, and a touch on "back to the title" works', () => {
  const s = toResults('cross2', { count: 2 })
  s.adv(300)
  assert.equal(s.flow.locked, true)
  assert.deepEqual(s.step(0, 'front'), [])
  s.flow.pointer('title')
  assert.equal(s.st.mode, 'title')
  assert.equal(s.flow.page, 'title')
})

test('the last course leads to the all-done page, whose one option goes back to the title', () => {
  const s = toResults('cross2', { count: 2 }, 2)
  s.adv(3000)
  s.flow.pointer('next')
  assert.equal(s.st.mode, 'summary')
  assert.deepEqual(s.flow.menu.options, ['title'])
  s.adv(3200)
  s.step(0, 'front')
  s.adv(300)
  s.step(0, 'front')
  assert.equal(s.st.mode, 'title')
})

test('holding the back tile for two seconds on the title leaves; a quick tap does not end anything', () => {
  const s = titleReady(createSession('cross2', { count: 2 }))
  s.step(0, 'front')
  s.adv(200)
  const tap = s.step(0, 'back', { hold: 300 })
  assert.ok(!tap.some(e => e.type === 'leave'))
  s.step(0, 'back', { hold: 2200 })
  assert.ok(s.routes.includes('exit'))
})

test('the intro lines: the ready page asks everyone to step, a later short intro states the goal, the countdown has only its number', () => {
  const s = toReady('cross2', { count: 2 })
  assert.deepEqual(introKeys(s.st, s.flow.menu.ticks), { head: 'introHelp', sub: 'introWait' })
  s.anyStep(0); s.adv(200); s.anyStep(1)
  assert.equal(s.st.mode, 'countdown')
  assert.equal(introKeys(s.st, s.flow.menu.ticks), null)
  s.adv(8000)
  s.st.mode = 'results'
  s.st.modeT = 5
  s.adv(20)
  s.flow.pointer('again')
  assert.equal(s.st.introShort, true)
  assert.deepEqual(introKeys(s.st, s.flow.menu.ticks), { head: 'introHelp', sub: 'goal' }, 'nobody has to step: it starts by itself')
})

test('a language that changes while the game runs reaches the hint bar, every entry with its tile picture', () => {
  const s = titleReady(createSession('pairs4', { count: 2, lang: 'en' }))
  s.anyStep(0)
  assert.ok(s.flow.menu.hintItems.some((i) => i.word === 'OK'))
  s.flow.setLang('ja')
  const items = s.flow.menu.hintItems
  assert.deepEqual(items.map((i) => i.word), ['前の項目', '次の項目', '決定'])
  assert.ok(items.every((i) => i.glyph && i.glyph.tiles.some((t) => t.lit)), 'each entry lights the tiles to step')
})

test('Traditional Chinese hint text', () => {
  const s = titleReady(createSession('cross2', { count: 2, lang: 'zh-TW' }))
  s.step(0, 'front')
  assert.match(s.flow.menu.hint, /左＝上一個/)
})

// Whole sessions, driven the way people drive them.
const SESSIONS = [
  ['cross2', { count: 2 }],
  ['pairs4', { count: 2 }],
  ['pairs4', { count: 3 }],
  ['pairs4', { count: 4 }],
  ['pairs4', { players: [0, 2, 3] }],
]
for (const [layout, options] of SESSIONS) {
  test(`full session: ${layout} with ${options.players ? `groups ${options.players}` : `${options.count} seats`}: title, ready, run, results, next, run, title`, () => {
    const s = createSession(layout, options)
    s.adv(1000)
    const seen = []
    const note = () => { if (seen.at(-1) !== s.st.mode) seen.push(s.st.mode) }
    const pilot = createAutopilot({ skill: 'good', seed: 6 })
    const seated = s.st.seats.map(x => x.player)
    const runCourse = () => {
      while (s.st.mode !== 'results') {
        note()
        const steps = pilot({ ...s.st, ticks: s.flow.menu.ticks }, s.clock)
        for (const p of steps) s.flow.feed({ type: 'down', player: p.player, key: 'x', cell: p.cell, t: s.clock, strength: 1 })
        s.adv(50)
        if (s.clock > 500000) throw new Error(`stuck in ${s.st.mode}`)
      }
      note()
    }
    s.navigate('course0')
    assert.equal(s.st.mode, 'intro')
    note()
    assert.equal(s.flow.page, 'ready')
    runCourse()
    assert.equal(s.st.result.id, COURSES[0].id)
    s.adv(2600)
    s.navigate('next')
    assert.equal(s.st.courseIndex, 1)
    assert.equal(s.flow.page, null, 'the second intro is short')
    runCourse()
    s.adv(2600)
    s.navigate('title')
    assert.equal(s.st.mode, 'title')
    assert.deepEqual(seen, ['intro', 'countdown', 'play', 'finish', 'results', 'intro', 'countdown', 'play', 'finish', 'results'])
    assert.ok(s.flow.menu.captain !== null && seated.includes(s.flow.menu.captain))
    assert.equal(s.routes.at(-1), 'menu')
  })
}

// Random events: nothing throws, a non-captain never moves a menu, the ring stays in the channel.
for (const [layout, count, seed] of [['cross2', 2, 11], ['pairs4', 4, 12], ['pairs4', 3, 13]]) {
  test(`fuzz: ${layout}/${count}, seeded random steps, touches, pauses, hand changes and departures`, () => {
    const rand = rng(seed)
    const s = createSession(layout, { count })
    const seats = s.st.seats.map(x => x.player)
    const names = (p) => Object.keys(POSITION_CELLS[layout][p])
    const ids = ['course0', 'course1', 'course2', 'again', 'next', 'title', 'start', 'nope']
    let paused = false
    for (let i = 0; i < 6000; i++) {
      const r = rand()
      const menuPage = ['title', 'results', 'summary'].includes(s.st.mode)
      if (r < 0.55) {
        const p = seats[Math.floor(rand() * seats.length)]
        const name = names(p)[Math.floor(rand() * names(p).length)]
        const lead = s.flow.menu.captain
        const before = { focus: s.flow.menu.focus, mode: s.st.mode, lead, changed: s.flow.menu.changed }
        const out = s.step(p, name)
        if (menuPage && lead !== null && p !== lead && !before.changed) {
          assert.deepEqual(out.filter(e => e.type !== 'wave'), [], `a step by seat ${p} (captain ${lead}) caused ${JSON.stringify(out)}`)
          assert.equal(s.st.mode, before.mode)
          assert.equal(s.flow.menu.focus, before.focus)
        }
      } else if (r < 0.62) s.flow.feed({ type: 'down', player: null, key: null, cell: [5, 1, 9][Math.floor(rand() * 3)], t: s.clock })
      else if (r < 0.68) s.flow.pointer(ids[Math.floor(rand() * ids.length)])
      else if (r < 0.71) s.flow.setCaptain(seats[Math.floor(rand() * seats.length)])
      else if (r < 0.74) { if (paused) s.rules.resume(); else s.rules.pause(); paused = !paused }
      else s.adv(Math.floor(rand() * 1500))
      const st = s.st
      assert.ok(['title', 'intro', 'countdown', 'play', 'finish', 'results', 'summary'].includes(st.mode))
      for (const k of ['s', 'x', 'v', 'vx', 'yaw']) assert.ok(Number.isFinite(st[k]), k)
      assert.ok(Math.abs(st.x) <= 5)
      assert.ok(s.flow.menu.focus === null || typeof s.flow.menu.focus === 'string')
    }
  })
}

test('menuMove: what the captain should press', () => {
  const base = { captain: 0, options: ['a', 'b', 'c'], roles: {}, scheme: 'dpad' }
  assert.deepEqual(menuMove({ ...base, captain: null }, 'b'), { claim: true })
  assert.deepEqual(menuMove({ ...base, focus: 'a' }, 'b'), { role: 'next' })
  assert.deepEqual(menuMove({ ...base, focus: 'a' }, 'c'), { role: 'prev' })
  assert.deepEqual(menuMove({ ...base, focus: 'b' }, 'b'), { role: 'confirm' })
  assert.deepEqual(menuMove({ ...base, scheme: 'pair', roles: { prev: 'left', next: 'right' }, focus: 'b' }, 'b'), { chord: ['prev', 'next'] })
  assert.deepEqual(menuMove({ ...base, scheme: 'pair', roles: { prev: 'left', next: 'right' }, focus: 'a' }, 'b'), { role: 'next' })
  assert.deepEqual(menuMove({ ...base, scheme: 'tap', focus: 'b' }, 'b'), { touch: true })
})

test('seats 1,0: markers and push sides follow the mat group, steps follow the player', () => {
  const s = titleReady(createSession('cross2', { players: [1, 0] }))
  const seats = s.st.seats
  assert.deepEqual(seats.map(x => [x.player, x.group]), [[0, 1], [1, 0]])
  assert.deepEqual([0, 1].map(p => s.flow.menu.marker(p).number), [2, 1])
  assert.deepEqual([0, 1].map(p => s.flow.menu.marker(p).shape), ['square', 'circle'])
  assert.ok(seats[1].deg > 0 && seats[0].deg < 0, 'group 0 stands left and pushes right, group 1 the other way')
  s.step(0, 'front')
  assert.equal(s.flow.menu.captain, 0, 'player 0 (group 1) claims by their own step')
})

test('seats 3,1 on pairs4: the dense players keep their groups for number, colour and side', () => {
  const s = createSession('pairs4', { players: [3, 1] })
  assert.deepEqual(s.st.seats.map(x => [x.player, x.group]), [[0, 3], [1, 1]])
  assert.deepEqual([0, 1].map(p => s.flow.menu.marker(p).number), [4, 2])
  assert.deepEqual([0, 1].map(p => s.flow.menu.marker(p).shape), ['diamond', 'square'])
  assert.ok(s.st.seats[1].deg > 0 && s.st.seats[0].deg < 0, 'group 1 is left of group 3')
})

test('no tip lies over the ready page, the countdown or its last word: a tip waits for the run', () => {
  const s = titleReady(createSession('pairs4', { count: 4 }))
  s.flow.pointer('course0')
  assert.equal(tipFits(s.st), false, 'the ready page has its own words there')
  s.flow.pointer('start')
  while (s.st.mode === 'countdown') { assert.equal(tipFits(s.st), false, 'only the number shows'); s.adv(100) }
  assert.equal(s.st.mode, 'play')
  assert.equal(tipFits(s.st), false, 'the last word is still fading')
  s.adv(1000)
  assert.equal(tipFits(s.st), true)
})
