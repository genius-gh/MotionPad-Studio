// The rules of a shots file: what a step may say, and whose tile a seat's step means.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { explainError, SHOTS_EXAMPLE } from '../src/core/findings.js'
import { followShots } from '../src/core/shots-run.js'
import { parseShots, parseShotsText, seatShots, shotsView } from '../src/core/shots.js'
import { noTrail } from '../src/core/trail.js'

const PAIRS = { layouts: ['pairs4', 'full'], players: { min: 2, max: 4 } }
const bad = (steps, says, options) => assert.throws(() => parseShots({ steps }, options), (e) => e.studioCode === 'E_SHOTS_FILE' && says.test(e.message) && explainError(e).next.includes(SHOTS_EXAMPLE), JSON.stringify(steps))
const badSeat = (steps, says, pad = PAIRS, layout) => assert.throws(() => seatShots(parseShots({ steps }), pad, layout), (e) => e.studioCode === 'E_SHOTS_FILE' && says.test(e.message) && explainError(e).next.includes(SHOTS_EXAMPLE), JSON.stringify(steps))

test('a file written for the first four kinds of step parses to the very steps it holds', () => {
  const steps = [{ shot: 'title' }, { cell: 1, holdMs: 0 }, { cell: 5 }, { wait: 500 }, { waitFor: { state: 'play' }, timeoutMs: 8000 }]
  assert.deepEqual(parseShots({ steps, comment: 'kept out of the way' }), steps)
  assert.deepEqual(seatShots(parseShots({ steps }), undefined), steps, 'nothing in it depends on a layout')
  assert.deepEqual(shotsView(steps), {}, 'the page opens as without a file')
})

test('several tiles at once: one hold time for all, or one for each', () => {
  const steps = [{ cells: [4, 6], holdMs: 900 }, { cells: [1, { cell: 3, holdMs: 1200 }, { player: 1, key: 'left', holdMs: 0 }] }, { down: [4, 6] }, { shot: 'held' }, { up: [6] }, { up: [4] }]
  assert.equal(parseShots({ steps }).length, 6)
  bad([{ cells: [] }], /step 1: cells is a list of 1 to 9 tiles/)
  bad([{ cells: 4 }], /step 1: cells is a list/)
  bad([{ cell: [4, 6] }], /step 1: cell is 1 to 9; several tiles at once are \{ "cells": \[4, 6\] \}/)
  bad([{ cells: [4, 10] }], /step 1: a tile is a cell from 1 to 9/)
  bad([{ cells: [4, 4] }], /step 1: cell 4 is there twice/)
  bad([{ cells: [{ cell: 4, player: 0, key: 'left' }] }], /step 1: a tile is a cell from 1 to 9, .*\{ "player": 0, "key": "left" \}/)
  bad([{ cells: [{ cell: 4, hold: 5 }] }], /step 1: a tile .* unknown key "hold"/)
  bad([{ cells: [{ player: -1, key: 'left' }] }], /step 1: a tile is/)
  bad([{ cells: [{ cell: 4, holdMs: 10001 }] }], /step 1: holdMs is 0 to 10000/)
  bad([{ down: [{ cell: 4, holdMs: 10 }] }], /step 1: .*holdMs.*cells/)
  bad([{ down: [4], holdMs: 10 }], /step 1: unknown key "holdMs"/)
})

test('a tile is put down once and lifted once, as a foot does it', () => {
  bad([{ down: [4] }, { wait: 10 }, { down: [6, 4] }], /step 3: cell 4 is already down since step 1/)
  bad([{ down: [4] }, { cell: 4 }], /step 2: cell 4 is already down since step 1/)
  bad([{ up: [4] }], /step 1: cell 4 is not down/)
  bad([{ down: [4] }, { reload: true }, { up: [4] }], /step 3: cell 4 is not down/)
  assert.equal(parseShots({ steps: [{ down: [4] }, { reload: true }, { down: [4] }] }).length, 3, 'a page that loads again has no foot on it')
})

test('open names the language, the screen and the players; a wrong value says what is right', () => {
  const steps = [{ open: { language: 'zh-Hant', screen: '915x412', players: 2 } }, { shot: 'a' }, { open: {} }, { shot: 'b' }]
  assert.deepEqual(parseShots({ steps }), steps)
  assert.deepEqual(shotsView(steps), { language: 'zh-Hant', screen: { width: 915, height: 412 }, players: 2 })
  bad([{ open: true }], /step 1: open is an object/)
  bad([{ open: { language: 'Chinese (Taiwan)' } }], /step 1: language is a language tag such as "en" or "zh-Hant"/)
  bad([{ open: { screen: 'phone' } }], /step 1: screen is a size such as "915x412"/)
  bad([{ open: { screen: '100x100' } }], /step 1: screen .* 240 to 3840/)
  bad([{ open: { players: 9 } }], /step 1: players is 1 to 8/)
  bad([{ open: { size: '915x412' } }], /step 1: open: unknown key "size"/)
  bad([{ reload: 1 }], /step 1: reload is true/)
})

test('settings written beside "steps" are refused with the place they belong, not ignored', () => {
  for (const key of ['language', 'screen', 'players', 'layout']) {
    assert.throws(() => parseShots({ [key]: 'x', steps: [{ wait: 1 }] }), (e) => e.message.includes(`"${key}"`) && (key === 'layout' ? /--layout/ : /\{ "open": \{/).test(e.message))
  }
})

test('a sound session listens to one page: a file that opens or loads it again is refused for it', () => {
  bad([{ wait: 1 }, { reload: true }], /step 2: a sound session listens to one page from start to end/, { onePage: true })
  bad([{ open: {} }, { wait: 1 }, { open: {} }], /step 3: a sound session/, { onePage: true })
  assert.equal(parseShots({ steps: [{ open: { language: 'ja' } }, { cells: [1, 2] }] }, { onePage: true }).length, 2)
  assert.throws(() => parseShotsText('{ "steps": [ { "reload": true } ] }', { onePage: true }), /sound session/)
})

test('a tile named by its player is that seat\'s tile in the layout played', () => {
  const steps = parseShots({ steps: [{ cells: [{ player: 0, key: 'left' }, { player: 1, key: 'right', holdMs: 300 }, 9] }, { down: [{ player: 3, key: 'right' }] }, { up: [4] }] })
  const seated = seatShots(steps, PAIRS)
  assert.deepEqual(seated[0].cells, [{ cell: 1, player: 0, key: 'left' }, { cell: 6, player: 1, key: 'right', holdMs: 300 }, 9])
  assert.deepEqual(seated[1].down, [{ cell: 4, player: 3, key: 'right' }])
  assert.deepEqual(steps[0].cells[0], { player: 0, key: 'left' }, 'the file\'s own steps are left as they were')
  assert.deepEqual(seatShots(parseShots({ steps: [{ cells: [{ player: 0, key: 7 }] }] }), undefined)[0].cells, [{ cell: 7, player: 0, key: '7' }], 'the whole mat names its tiles by number')
})

test('a seat that is not there, or a tile it does not have, is answered with the ones it has', () => {
  badSeat([{ cells: [{ player: 0, key: 'front' }] }], /step 1: player 0 has no tile "front" in layout pairs4; it has left, right/)
  badSeat([{ open: { players: 2 } }, { cells: [{ player: 2, key: 'left' }] }], /step 2: there is no player 2 in layout pairs4 with 2 players; the first is player 0/)
  badSeat([{ cells: [{ player: 1, key: 'left' }] }], /there is no player 1 in layout full with 1 player/, PAIRS, 'full')
  badSeat([{ open: { players: 1 } }], /step 1: players is 2 to 4 in layout pairs4/)
  badSeat([{ cells: [1, { player: 0, key: 'left' }] }], /step 1: cell 1 is there twice/)
  badSeat([{ down: [{ player: 0, key: 'left' }] }, { cell: 1 }], /step 2: cell 1 is already down since step 1/)
})

test('the example every refusal carries shows each kind of step and is one the reader takes', () => {
  const steps = parseShotsText(SHOTS_EXAMPLE)
  const kinds = new Set(steps.flatMap(s => Object.keys(s)))
  for (const kind of ['open', 'cell', 'cells', 'down', 'up', 'wait', 'waitFor', 'shot', 'reload']) assert.ok(kinds.has(kind), kind)
  assert.deepEqual(seatShots(steps, undefined), steps, 'it runs on any layout')
})

test('every whole example in the skill and the command list is one the reader takes, on any layout', () => {
  let found = 0
  for (const file of ['skills/playtest-and-check/SKILL.md', 'docs/commands.md']) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    for (const [, block] of text.matchAll(/```json\n(\{ "steps"[\s\S]*?)```/g)) {
      const steps = parseShotsText(block)
      assert.deepEqual(seatShots(steps, undefined), steps, file)
      found++
    }
  }
  assert.equal(found, 2)
})

test('on a slow browser each tile is still held for its own time: one delay does not add to the next', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 })
  const late = (ms) => { t.mock.timers.tick(ms); return Promise.resolve() }
  const lifted = {}
  // Every wait ends 30 ms late and every key takes 40 ms, as measured on a machine with much else to do.
  const page = { waitForTimeout: (ms) => late(ms + 30), keyboard: { down: () => late(1), up: (key) => { lifted[key] = Date.now(); return late(40) } } }
  const stage = { page }
  await followShots([{ cells: [1, { cell: 2, holdMs: 300 }, { cell: 3, holdMs: 600 }] }], { stage, trail: noTrail(stage) })
  for (const [key, ms] of [['KeyQ', 80], ['KeyW', 300], ['KeyE', 600]]) assert.ok(lifted[key] >= ms && lifted[key] <= ms + 40, `${key}: ${lifted[key]} ms for ${ms}`)
})
