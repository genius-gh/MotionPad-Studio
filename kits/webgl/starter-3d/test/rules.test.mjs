import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRules, ROUND_MS, TARGET_CELLS } from '../src/rules.js'

const down = (cell) => ({ type: 'down', cell })

test('a round starts when the menu says so, with a target that is not the centre; a step before that does nothing', () => {
  const rules = createRules({ seed: 3 })
  assert.equal(rules.state().mode, 'start')
  assert.equal(rules.feed(down(2)), null)
  assert.equal(rules.state().mode, 'start')
  rules.start()
  const { mode, target } = rules.state()
  assert.equal(mode, 'play')
  assert.ok(TARGET_CELLS.includes(target) && target !== 5)
})

test('a hit scores and moves the target; a miss changes nothing; the centre is ignored', () => {
  const rules = createRules({ seed: 3 })
  rules.start()
  const first = rules.state().target
  assert.equal(rules.feed(down(5)), null)
  assert.equal(rules.feed(down(first === 1 ? 2 : 1)), 'miss')
  assert.equal(rules.state().score, 0)
  assert.equal(rules.feed(down(first)), 'hit')
  assert.equal(rules.state().score, 1)
  assert.notEqual(rules.state().target, first)
})

test('the round ends after its time; a step then does nothing until the menu starts the next one', () => {
  const rules = createRules({ seed: 3 })
  rules.tick(1000)
  rules.start()
  rules.tick(1000 + ROUND_MS - 1)
  assert.equal(rules.state().mode, 'play')
  rules.tick(1000 + ROUND_MS)
  assert.equal(rules.state().mode, 'over')
  assert.equal(rules.feed(down(4)), null)
  rules.start(5000)
  assert.deepEqual([rules.state().mode, rules.state().score, rules.state().remainingMs], ['play', 0, 5000])
})

test('the same seed gives the same targets', () => {
  const run = () => {
    const rules = createRules({ seed: 9 })
    rules.start()
    const seen = []
    for (let i = 0; i < 6; i++) { seen.push(rules.state().target); rules.feed(down(rules.state().target)) }
    return seen
  }
  assert.deepEqual(run(), run())
})
