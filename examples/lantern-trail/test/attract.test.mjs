// The game showing itself with nobody on the mat: the rules, and src/main.js on a page that is not one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/core/game.js'
import { STAGE } from '../src/core/params.js'
import { openPage } from './fake-page.mjs'
import { run } from './helpers.mjs'

/** Ends the stage as the last blow on the boss does, and lets its bonuses show for `ticks`. */
function clearLast(g, ticks) {
  g.s.stageIndex = 2
  g.s.phase = 'play'
  g.s.bossDefeated = true
  run(g, ticks + 1)
}

test('a demonstration opens in play and a new run follows the last stage; for people the results come', () => {
  const g = createGame({ players: 1, seed: 1, startStage: 2, attract: true })
  g.startRun()
  assert.deepEqual([g.s.mode, g.s.stageIndex, g.s.phase], ['stage', 2, 'play'])
  const first = g.s
  clearLast(g, STAGE.attractClearTicks)
  assert.notEqual(g.s, first)
  assert.deepEqual([g.s.mode, g.s.stageIndex, g.s.score], ['stage', 2, 0])
  const played = createGame({ players: 1, seed: 1, startStage: 2 })
  played.startRun()
  assert.equal(played.s.phase, 'intro')
  clearLast(played, STAGE.clearTicks)
  assert.equal(played.s.mode, 'results')
})

test('the page: in the last stage from the first picture, with nobody stepping, and never in a menu', async () => {
  const page = await openPage({ attract: true })
  assert.equal(page.probe().state, 'stage/2/play')
  assert.ok(page.probe().next.length > 0)
  page.frames(60 * 20)
  assert.match(page.probe().state, /^stage\/2\//)
})
