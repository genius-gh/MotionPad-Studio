// Whether steps moved a game on, from its probe values alone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { movesAlone, progressOf } from '../src/core/progress.js'

const probes = (...values) => values.map(value => ({ value }))

test('the pause flag and the menu captain are not progress, whichever way the game reports a pause', () => {
  const title = { state: 'title', score: 0, captain: null }
  assert.deepEqual(progressOf([{ value: title }, { value: { ...title, state: 'paused' }, paused: true }, { value: { ...title, captain: 0 } }]), { moved: false, left: false })
  assert.deepEqual(progressOf(probes({ state: 'title', paused: false }, { state: 'title', paused: true })), { moved: false, left: false })
  assert.deepEqual(progressOf(probes(title, { ...title, state: 'play' })), { moved: true, left: true })
})

test('a prompt that changes on a title nobody can leave is not progress: what a game names for simulated players never reaches the check', () => {
  const title = (key) => ({ state: 'title', next: [{ player: 0, key }], shown: [{ player: 0, key }] })
  assert.deepEqual(progressOf(probes(title('left'), title('right'), { state: 'title', next: [] })), { moved: false, left: false })
  assert.deepEqual(progressOf(probes(title('left'), { ...title('right'), state: 'play' })), { moved: true, left: true })
  assert.equal(progressOf(probes({ state: 'play', queue: { next: 'T' } }, { state: 'play', queue: { next: 'L' } })).moved, true, "a game's own `next` deeper down still counts")
})

test('a value that changes while nobody steps is not progress; the same value stepped on is', () => {
  const at = (timeS, state = 'title', x = 0) => ({ state, timeS, car: { x, frameMs: timeS * 3 } })
  const alone = movesAlone([at(0), at(1), at(2)])
  assert.deepEqual([...alone].sort(), ['car/frameMs', 'timeS'])
  assert.deepEqual(progressOf(probes(at(2), at(9)), alone), { moved: false, left: false })
  assert.deepEqual(progressOf(probes(at(2), at(9, 'title', 4)), alone), { moved: true, left: false })
  assert.deepEqual(progressOf(probes(at(2), at(9, 'play')), alone), { moved: true, left: true })
  assert.equal(progressOf(probes(at(0), at(9))).moved, true, 'without the idle values a clock looks like progress')
})

test('a game that stays in one state and scores has moved; one that changes state by itself cannot be judged', () => {
  assert.deepEqual(progressOf(probes({ state: 'play', score: 0 }, { state: 'play', score: 3 })), { moved: true, left: false })
  assert.deepEqual(progressOf(probes({ state: 'demo' }, { state: 'title' }), movesAlone([{ state: 'title' }, { state: 'demo' }])), { moved: null, left: null })
})

test('a probe without a state is judged by all it reports; lists count by what is in them', () => {
  assert.deepEqual(progressOf(probes({ line: 0, held: [] }, { line: 0, held: [] })), { moved: false, left: false })
  assert.deepEqual(progressOf(probes({ line: 0, held: [] }, { line: 0, held: [4] })), { moved: true, left: true })
  assert.deepEqual(progressOf(probes(3, 4)), { moved: true, left: true })
  assert.deepEqual(progressOf(probes({ line: 0 })), { moved: null, left: null })
  assert.deepEqual(progressOf([]), { moved: null, left: null })
})
