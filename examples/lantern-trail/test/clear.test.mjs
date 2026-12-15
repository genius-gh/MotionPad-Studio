import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/core/game.js'
import { STAGE } from '../src/core/params.js'
import { createBot, playRun } from './bot.mjs'
import { startFromTitle } from './helpers.mjs'

const KEYS = new Set(['front', 'left', 'right', 'back'])

/** Counts what a pair of feet is asked to do: events per second, keys held together, and key names used. */
function watch(g) {
  const stat = { downs: [0, 0], maxHeld: [0, 0], bothWalk: 0, badKey: 0, jumpWhileWalking: 0 }
  const held = [new Set(), new Set()]
  const feed = g.feed
  g.feed = (e) => {
    if (g.s.mode === 'stage') {
      if (!KEYS.has(e.key)) stat.badKey++
      if (e.type === 'down') {
        stat.downs[e.player]++
        held[e.player].add(e.key)
        if (e.key === 'front' && (held[e.player].has('left') || held[e.player].has('right'))) stat.jumpWhileWalking++
      } else held[e.player].delete(e.key)
      stat.maxHeld[e.player] = Math.max(stat.maxHeld[e.player], held[e.player].size)
      if (held[e.player].has('left') && held[e.player].has('right')) stat.bothWalk++
    }
    return feed(e)
  }
  return stat
}

function playthrough(players, seed) {
  const g = createGame({ players, seed })
  const stat = watch(g)
  const bots = [createBot(g, 0), ...(players === 2 ? [createBot(g, 1, { plateDuty: true })] : [])]
  const r = playRun(g, { bots })
  return { g, stat, ...r }
}

test('scripted position-name events clear all three stages with one player', () => {
  const { g, snap, ticks, stat } = playthrough(1, 5)
  assert.equal(snap.mode, 'results')
  assert.equal(g.s.stageResults.length, 3)
  assert.ok(g.s.stageResults.every((r) => !r.guided), 'no stage needed the lantern guide')
  assert.ok(ticks < 60 * 60 * 6)
  assert.ok(snap.score > 3000 && snap.rank >= 2, `score ${snap.score}`)
  assert.ok(g.s.stats !== null)
  humanFeet(stat, ticks, 1)
})

test('scripted position-name events clear all three stages with two players, using team strikes', () => {
  const { g, snap, ticks, stat } = playthrough(2, 7)
  assert.equal(snap.mode, 'results')
  assert.equal(g.s.stageResults.length, 3)
  assert.ok(g.s.stageResults.every((r) => !r.guided))
  assert.ok(g.s.stageResults.reduce((a, r) => a + r.team, 0) >= 3, 'the pair struck together')
  assert.ok(snap.score > 3000)
  humanFeet(stat, ticks, 2)
})

/** Two feet only, steps at a pace a person can keep, and jumping while walking is part of play. */
function humanFeet(stat, ticks, players) {
  for (let seat = 0; seat < players; seat++) {
    assert.ok(stat.maxHeld[seat] <= 2, `seat ${seat} held ${stat.maxHeld[seat]} tiles at once`)
    assert.ok(stat.downs[seat] / (ticks / 60) < 4, `seat ${seat} stepped ${(stat.downs[seat] / (ticks / 60)).toFixed(2)} times a second`)
  }
  assert.equal(stat.badKey, 0)
  assert.equal(stat.bothWalk, 0)
  assert.ok(stat.jumpWhileWalking > 0, 'the run needed a jump taken while a walk tile was held')
}

test('the run is deterministic: same seed, same events, same result', () => {
  const a = playthrough(2, 11)
  const b = playthrough(2, 11)
  assert.equal(a.ticks, b.ticks)
  assert.equal(a.snap.score, b.snap.score)
})

test('even with no input at all a stage ends: the lantern guide completes it', () => {
  const g = createGame({ players: 2, seed: 2 })
  startFromTitle(g)
  let n = 0
  while (g.s.mode !== 'results' && n < 3 * (STAGE.capTicks + STAGE.clearTicks + 200)) { g.tick(); g.drain(); n++ }
  assert.equal(g.s.mode, 'results')
  assert.ok(g.s.stageResults.some((r) => r.guided))
})
