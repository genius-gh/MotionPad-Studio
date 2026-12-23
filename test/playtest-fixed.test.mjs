// What a playtest without a shots file hands back, and that the whole check does none of it.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { playtestProject } from '../src/core/project-check.js'
import { feeling } from './evidence-game.mjs'
import { chrome, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

test('without a script: the fixed steps, told one by one, and nine pictures from the first screen to a phone and a tablet', { skip }, async () => {
  const dir = feeling()
  const { findings, evidence, overview } = await playtestProject(dir)
  assert.deepEqual(findings, [])
  assert.deepEqual([overview.file, overview.shown, overview.of], [join(dir, '.mpstudio', 'check', 'overview.jpg'), 9, 9])
  const { steps } = evidence
  assert.deepEqual(steps.map(s => s.step), Array.from({ length: 16 }, (_, i) => String(i + 1)))
  assert.deepEqual(steps.slice(0, 2).map(s => s.did), ['cell 5, then 1500 ms', 'cell 1, then 250 ms'])
  assert.deepEqual(steps.slice(13).map(s => [s.did, s.moved === null]), [['the app pauses the game, then 500 ms', true], ['the app resumes the game, then 500 ms', true], ['cell 1 for 2500 ms', false]])
  assert.ok(steps.every(s => !s.after.includes('"state":"play"')), 'the fixed script never holds two tiles, and the evidence says so')
  // What the whole check does is as before: no evidence, no overview, its samples under the names they had.
  rmSync(join(dir, '.mpstudio'), { recursive: true })
  assert.equal(run(['check', dir]).status, 0)
  assert.equal(existsSync(join(dir, '.mpstudio', 'check', 'overview.jpg')), false)
  const report = JSON.parse(readFileSync(join(dir, '.mpstudio', 'check', 'report.json'), 'utf8'))
  assert.deepEqual(report.probes.map(p => p.at), ['ready', 'step 30', 'step 33', 'step 37'])
})
