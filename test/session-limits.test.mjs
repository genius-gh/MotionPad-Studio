import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { sessionSound, summaryLines } from '../src/core/check.js'
import { checkTarget } from '../src/core/project-check.js'
import { chrome, cleanProject } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

test('the whole-session sound check says how long it listened, in the report and the summary', { skip }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-sl-'))
  const r = await checkTarget(cleanProject(), { sessionAudio: true, outDir: out })
  assert.equal(typeof r.report.sessionMs, 'number')
  assert.ok(r.report.sessionMs > 0)
  const saved = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'))
  assert.deepEqual([saved.sessionMs, saved.sessionHeard], [r.report.sessionMs, false], 'this game never plays its sound file')
  const text = summaryLines({ findings: [], screenshot: null, reportPath: 'r', sessionMs: 4200 }).join('\n')
  assert.match(text, /4\.2 s/)
  assert.match(text, /later|not measured/)
  assert.ok(!summaryLines({ findings: [], screenshot: null, reportPath: 'r' }).join('\n').includes('whole-session'))
})

test('a check without the sound session says nothing of it: what the first session took is no listening', { skip }, async () => {
  const r = await checkTarget(cleanProject(), { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-sl-')) })
  assert.deepEqual([r.report.sessionMs, sessionSound(r.report)], [null, null])
})

test('the whole-session sound run can follow a script, and then listens as long as the script plays', { skip }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-sl-'))
  const r = await checkTarget(cleanProject(), { sessionAudio: true, sessionShots: [{ cell: 1 }, { wait: 3000 }], outDir: out })
  assert.ok(r.report.sessionMs >= 3000, String(r.report.sessionMs))
  assert.equal(r.report.sessionScripted, true)
})

test('the closing screen of check: what was heard decides the line about the session', () => {
  const line = (rest) => summaryLines({ findings: [], screenshot: null, reportPath: 'r', sessionMs: 4200, ...rest }).find(l => l.includes('session sound'))
  assert.match(line({ sessionHeard: false }), /NOTHING WAS HEARD in 4\.2 s/)
  assert.match(line({ sessionHeard: false, sessionScripted: true }), /NOTHING WAS HEARD in 4\.2 s of a scripted session/)
  for (const sessionHeard of [true, null]) assert.match(line({ sessionHeard }), /listened for 4\.2 s of the fixed session/)
  assert.equal(sessionSound({ sessionMs: null, sessionHeard: null }), null)
})
