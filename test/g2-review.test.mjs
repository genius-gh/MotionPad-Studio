import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { recordExport } from '../src/core/history.js'
import { reviewLines, reviewReport } from '../src/core/review-report.js'
import { cleanProject } from './helpers.mjs'

process.env.MPSTUDIO_STATE_DIR = mkdtempSync(join(tmpdir(), 'mpstudio-g2r-state-'))

const SHA = 'cd'.repeat(32)
const report = (id = 'clean') => ({ format: 'mpstudio-review-report', version: 1, package: { id, version: '0.1.0', sha256: SHA }, result: 'accepted', findings: [], issued: '2026-12-11' })
const put = (dir, body) => { writeFileSync(join(dir, 'review.json'), JSON.stringify(body)); return 'review.json' }

test('a project whose id cannot be read is not called a different game', async () => {
  const dir = cleanProject()
  writeFileSync(join(dir, 'game.json'), '{ broken')
  const r = await reviewReport(dir, put(dir, report()))
  const text = reviewLines(r).join('\n')
  assert.match(text, /could not read this project's id/)
  assert.doesNotMatch(text, /different game/)
  assert.equal(r.ok, false)
  assert.deepEqual(r.findings, [])
})

test('a package that does not match the last export is called different, without the report\'s sha256 prefix', async () => {
  const dir = cleanProject()
  await recordExport('clean', { version: '0.1.0', sha256: 'f'.repeat(64), contentDigest: 'a'.repeat(64), date: '2026-01-02', fingerprint: 'test' })
  const r = await reviewReport(dir, put(dir, report()))
  assert.equal(r.review.matchesLastExport, 'no')
  assert.ok(!JSON.stringify(r).includes(SHA.slice(0, 12)))
  const text = reviewLines(r).join('\n')
  assert.match(text, /different package/)
  assert.ok(!text.includes(SHA.slice(0, 12)))
})
