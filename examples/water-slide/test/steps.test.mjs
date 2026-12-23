// What window.__probe() tells simulated players: `next` by the rules, `shown` from the screen.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CARD_HINT_FROM_S, CARD_HINT_S } from '../src/hud.js'
import { POSITION_CELLS } from '../src/pad-map.js'
import { TUNING } from '../src/rules.js'
import { nextSteps, shownSteps } from '../src/steps.js'
import { createSession } from './session.mjs'

const both = (s, tip = null) => [nextSteps(s.st, s.flow), shownSteps(s.st, s.flow, tip)]
const everyone = (n) => Array.from({ length: n }, (_, player) => ({ player }))
const onTitle = (layout, options) => { const s = createSession(layout, options); s.adv(1000); return s }
/** In a run, `seconds` into it, nobody having pushed. */
function inRun(layout, options, seconds = 0) {
  const s = onTitle(layout, options)
  s.rules.openCourse(0)
  s.adv(50)
  s.rules.startCountdown()
  while (s.st.mode !== 'play') s.adv(20)
  s.adv(seconds * 1000)
  return s
}
const TEAMS = [['cross2', 2], ['pairs4', 2], ['pairs4', 3], ['pairs4', 4]]

test('title: until somebody leads, everybody is asked and any of them helps', () => {
  for (const [layout, count] of TEAMS) assert.deepEqual(both(onTitle(layout, { count })), [everyone(count), everyone(count)], `${layout} ${count}`)
})

test('title: the captain is asked for the step that takes the slide, as the hint bar draws it', () => {
  const plus = onTitle('cross2', { count: 2 })
  plus.step(1, 'left')
  assert.deepEqual(both(plus), [[{ player: 1, key: 'front' }], [{ player: 1, key: 'front' }]])
  const pair = onTitle('pairs4', { count: 4 })
  pair.step(2, 'right')
  const chord = [{ player: 2, key: 'left' }, { player: 2, key: 'right' }]
  assert.deepEqual(both(pair), [chord, chord])
  pair.chord(2, chord.map(step => step.key))
  assert.equal(pair.st.mode, 'intro', 'and that step does start the slide')
})

test('title: the captain the host names is the one asked, before anybody steps', () => {
  const s = createSession('pairs4', { count: 3 })
  s.flow.hostCaptain(1)
  s.adv(2000)
  const chord = [{ player: 1, key: 'left' }, { player: 1, key: 'right' }]
  assert.deepEqual(both(s), [chord, chord])
  s.flow.hostCaptain(2)
  assert.equal(shownSteps(s.st, s.flow, null)[0].player, 2, 'the hint bar changes at once')
  assert.deepEqual(nextSteps(s.st, s.flow), [], 'steps are ignored just after a change')
})

test('title: the hint bar is up while steps are still ignored, and gone while the idle line is', () => {
  const s = createSession('cross2', { count: 2 })
  s.adv(100)
  assert.deepEqual(both(s), [[], everyone(2)])
  s.adv(1000)
  s.step(0, 'left')
  for (let i = 0; i < 24; i++) { s.adv(1000); s.step(1, 'left') }
  assert.equal(s.flow.menu.idleHint, true)
  assert.deepEqual(both(s), [[{ player: 0, key: 'front' }], []])
})

test('ready page: whoever has not ticked is asked; after the wait the captain may start without them', () => {
  const s = onTitle('pairs4', { count: 4 })
  s.step(3, 'left')
  s.chord(3, ['left', 'right'])
  assert.equal(s.flow.page, 'ready')
  assert.deepEqual(both(s), [everyone(4), everyone(4)])
  s.anyStep(0)
  s.anyStep(3)
  assert.deepEqual(both(s), [[{ player: 1 }, { player: 2 }], [{ player: 1 }, { player: 2 }]])
  s.adv(10100)
  assert.match(s.flow.menu.hint, /Captain: step again/)
  assert.deepEqual(shownSteps(s.st, s.flow, null), [{ player: 1 }, { player: 2 }, { player: 3 }])
  s.anyStep(3)
  assert.equal(s.st.mode, 'countdown')
  assert.deepEqual(both(s), [[], []], 'the countdown asks for nothing')
})

test('in a run: off its line the ring needs the seats that turn it back, on it and slow everybody', () => {
  const s = inRun('pairs4', { count: 4 })
  Object.assign(s.st, { x: 0, vx: 4, v: 5 })
  assert.deepEqual(nextSteps(s.st, s.flow), [{ player: 2 }, { player: 3 }], 'drifting right: the right pair')
  s.st.vx = -4
  assert.deepEqual(nextSteps(s.st, s.flow), [{ player: 0 }, { player: 1 }])
  // A sideways speed that needs no correction exists between the two.
  let calm = null
  for (let vx = -4; vx <= 4 && calm === null; vx += 0.05) { s.st.vx = vx; if (nextSteps(s.st, s.flow).length === 4) calm = vx }
  assert.notEqual(calm, null)
  Object.assign(s.st, { vx: calm, v: 9 })
  const fast = nextSteps(s.st, s.flow)
  assert.ok(fast.length < 4, 'a fast ring on its line needs nobody more')
})

test('in a run: the screen speaks to everybody for as long as its line is up, never to one side', () => {
  const s = inRun('pairs4', { count: 4 })
  assert.deepEqual(shownSteps(s.st, s.flow, null), [], 'the line waits for the last word of the countdown')
  s.adv(1000)
  assert.deepEqual(shownSteps(s.st, s.flow, null), everyone(4))
  assert.deepEqual(shownSteps(s.st, s.flow, 'mashTip'), [], 'a tip hides the line, and this one asks for no step')
  assert.deepEqual(shownSteps(s.st, s.flow, 'spinTip'), everyone(4))
  s.adv(9500)
  assert.ok(s.st.timeS > CARD_HINT_S)
  assert.deepEqual(shownSteps(s.st, s.flow, null), [])
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')
  assert.match(css, new RegExp(`cardhint-in 0\\.3s ease-out ${CARD_HINT_FROM_S}s backwards`))
})

test('in a run: the wake-up tip is for the seats that stopped', () => {
  const s = inRun('cross2', { count: 2 }, 1)
  for (let i = 0; i < 24; i++) { s.step(0, 'left'); s.adv(600) }
  assert.deepEqual(s.st.seats.map(seat => seat.idle), [false, true])
  assert.deepEqual(shownSteps(s.st, s.flow, 'idleTip'), [{ player: 1 }])
})

test('finish, results and totals: no step helps, and the results ask for what their hint bar draws', () => {
  const s = inRun('cross2', { count: 2 })
  s.flow.setCaptain(0)
  s.st.s = s.st.course.length
  s.adv(50)
  assert.equal(s.st.mode, 'finish')
  assert.deepEqual(both(s), [[], []])
  s.adv(TUNING.finishS * 1000 + 100)
  assert.equal(s.st.mode, 'results')
  assert.deepEqual(both(s), [[], [{ player: 0, key: 'front' }]])
  s.rules.toSummary()
  s.adv(50)
  assert.deepEqual(both(s), [[], [{ player: 0, key: 'front' }]])
})

test('paused, no page and no run asks for anything', () => {
  const title = onTitle('pairs4', { count: 4 })
  const run = inRun('pairs4', { count: 4 }, 2)
  const ready = onTitle('cross2', { count: 2 })
  ready.flow.pointer('course0')
  const results = inRun('cross2', { count: 2 })
  results.st.s = results.st.course.length
  results.adv(TUNING.finishS * 1000 + 3000)
  for (const s of [title, run, ready, results]) {
    s.rules.pause()
    for (const tip of [null, 'idleTip', 'spinTip']) assert.deepEqual(both(s, tip), [[], []], s.st.mode)
  }
})

test('nothing is asked of a seat nobody is on, and every entry is a tile the tool can read', async () => {
  const tool = await import('../../../src/core/play-steps.js').catch(() => null)
  for (const [layout, players] of [['cross2', [1]], ['pairs4', [1, 3]], ['pairs4', [0, 2, 3]], ['pairs4', null], ['cross2', null]]) {
    const s = onTitle(layout, players ? { players } : { count: layout === 'cross2' ? 2 : 4 })
    const seats = s.st.seats.map(seat => POSITION_CELLS[layout][seat.group])
    const seen = new Set()
    for (let i = 0; i < 1200 && s.st.mode !== 'results'; i++) {
      const lists = both(s, i % 7 ? null : 'spinTip')
      for (const list of lists) {
        for (const step of list) { assert.ok(step.player < seats.length); assert.ok(step.key === undefined || step.key in seats[step.player]) }
        if (tool) assert.deepEqual(tool.readSteps(list, seats).problems, [])
      }
      const [chosen] = lists
      seen.add(s.st.mode)
      if (i % 10 === 0 && chosen.length) {
        const named = chosen.filter(step => step.key !== undefined)
        if (named.length) s.chord(named[0].player, named.map(step => step.key))
        else for (const { player } of chosen) s.anyStep(player)
      }
      s.adv(50)
    }
    assert.deepEqual([...seen, s.st.mode], ['title', 'intro', 'countdown', 'play', 'finish', 'results'], `${layout} ${players}: the steps named bring the team from the title to the results`)
  }
})

test('a player who leaves is not asked any more', () => {
  const s = inRun('pairs4', { count: 4 }, 2)
  s.flow.setPlayers(s.st.seats.slice(0, 3))
  assert.deepEqual(shownSteps(s.st, s.flow, null), everyone(3))
  for (const step of nextSteps(s.st, s.flow)) assert.ok(step.player < 3)
})
