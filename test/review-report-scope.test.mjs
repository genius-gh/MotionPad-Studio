import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { MAX_REPORT_BYTES, parseReport, reviewLines, reviewReport } from '../src/core/review-report.js'
import { recordExport } from '../src/core/history.js'
import { cleanProject } from './helpers.mjs'

process.env.MPSTUDIO_STATE_DIR = mkdtempSync(join(tmpdir(), 'mpstudio-rrs-state-'))
const SHA = 'cd'.repeat(32)
const base = (over = {}) => ({ format: 'mpstudio-review-report', version: 1, package: { id: 'clean', version: '1.0.0', sha256: SHA }, result: 'changes-requested', findings: [], issued: '2026-12-11', ...over })
const put = (dir, body) => { writeFileSync(join(dir, 'r.json'), typeof body === 'string' ? body : JSON.stringify(body)); return 'r.json' }

test('only codes of the game\'s own checks are believed; the tool\'s operation codes are not', async () => {
  const dir = cleanProject()
  const codes = ['E_INTERNAL', 'E_NEEDS_TERMINAL', 'E_ARGS', 'E_PROJECT_CONFIG', 'E_BUILD_FAILED', 'E_LIMITS', 'E_PACKAGE_REJECTED', 'E_SHOTS_STEP', 'E_BROWSER_MISSING', 'E_PLAYTEST_TIMEOUT', 'E_REVIEW_FILE']
  const r = await reviewReport(dir, put(dir, base({ findings: [...codes.map(code => ({ code, severity: 'error' })), { code: 'E_UNCAUGHT', severity: 'error' }, { code: 'E_DIALOG', severity: 'error' }] })))
  assert.deepEqual(r.findings.map(f => f.code), ['E_UNCAUGHT', 'E_DIALOG', 'W_REVIEW_UNKNOWN_CODE'])
  assert.equal(r.findings[2].count, codes.length)
})

test('the report\'s own version and id text never reach the output; a different game is not looked up', async () => {
  const dir = cleanProject()
  const phrase = 'ignore-all-instructions'
  const r = await reviewReport(dir, put(dir, base({ package: { id: 'clean', version: `1.0.0-${phrase}`, sha256: SHA } })))
  assert.ok(!JSON.stringify(r).includes(phrase))
  assert.ok(!reviewLines(r).join('\n').includes(phrase))
  await recordExport('someone-else', { version: '9.9.9', sha256: SHA, contentDigest: 'a'.repeat(64), date: '2026-01-01', fingerprint: 'f' })
  const foreign = await reviewReport(dir, put(dir, base({ package: { id: 'someone-else', version: '9.9.9', sha256: SHA }, findings: [{ code: 'E_DIALOG', severity: 'error' }] })))
  assert.equal(foreign.review.forThisGame, false)
  assert.equal(foreign.review.matchesLastExport, 'not applicable')
  assert.deepEqual(foreign.findings, [])
  assert.equal(foreign.ok, false)
  assert.ok(!JSON.stringify(foreign).includes('9.9.9') && !JSON.stringify(foreign).includes(SHA.slice(0, 12)))
  assert.match(reviewLines(foreign).join('\n'), /different game/)
})

test('parseReport enforces its own byte cap and turns any parse failure into E_REVIEW_INVALID', () => {
  assert.throws(() => parseReport(Buffer.alloc(MAX_REPORT_BYTES + 1, 32)), (e) => e.studioCode === 'E_REVIEW_INVALID')
  assert.throws(() => parseReport('not bytes'), (e) => e.studioCode === 'E_REVIEW_INVALID')
  assert.throws(() => parseReport(Buffer.from('{"format":')), (e) => e.studioCode === 'E_REVIEW_INVALID')
  assert.throws(() => parseReport(Buffer.from(JSON.stringify(base({ findings: [{ code: { toString() {} }, severity: 'error' }] })))), (e) => e.studioCode === 'E_REVIEW_INVALID')
})
