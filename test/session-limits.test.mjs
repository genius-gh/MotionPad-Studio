import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { summaryLines } from '../src/core/check.js'
import { checkTarget } from '../src/core/project-check.js'
import { chrome, cleanProject } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

test('the whole-session sound check says how long it listened, in the report and the summary', { skip }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-sl-'))
  const r = await checkTarget(cleanProject(), { sessionAudio: true, outDir: out })
  assert.equal(typeof r.report.sessionMs, 'number')
  assert.ok(r.report.sessionMs > 0)
  assert.equal(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')).sessionMs, r.report.sessionMs)
  const text = summaryLines({ findings: [], screenshot: null, reportPath: 'r', sessionMs: 4200 }).join('\n')
  assert.match(text, /4\.2 s/)
  assert.match(text, /later|not measured/)
  assert.ok(!summaryLines({ findings: [], screenshot: null, reportPath: 'r' }).join('\n').includes('whole-session'))
})

test('the whole-session sound run can follow a script, and then listens as long as the script plays', { skip }, async () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-sl-'))
  const r = await checkTarget(cleanProject(), { sessionAudio: true, sessionShots: [{ cell: 1 }, { wait: 3000 }], outDir: out })
  assert.ok(r.report.sessionMs >= 3000, String(r.report.sessionMs))
  assert.equal(r.report.sessionScripted, true)
})
