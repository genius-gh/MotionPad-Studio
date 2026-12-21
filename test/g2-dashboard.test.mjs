import assert from 'node:assert/strict'
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { createProject } from '../src/core/create.js'
import { recordExport } from '../src/core/history.js'
import { fixRoot, newBudget, readBounded } from '../src/dashboard/safe-read.js'
import { takeSnapshot } from '../src/dashboard/snapshot.js'
import { FOLDER_LINKS, linkFolder, linkTitle, noLinks } from './link-kit.mjs'

const temps = []
const temp = (name) => { const d = mkdtempSync(join(tmpdir(), `mpstudio-g2d-${name}-`)); temps.push(d); return d }
after(() => { for (const d of temps) rmSync(d, { recursive: true, force: true }) })

const doctor = { ok: true, items: [] }
const REPORT = (extra = {}) => JSON.stringify({ errors: ['x'], warnings: [], findings: [{ code: 'E_CONSOLE_ERROR', severity: 'error', message: 'm' }], ...extra })

async function sample() {
  const dir = join(temp('proj'), 'game')
  await createProject({ dir, kit: 'webgl-2d', id: 'g2-test', title: 'G2 Test', install: false })
  return dir
}
const snap = (dir, extra = {}) => takeSnapshot({ projectDir: dir, keyFolder: join(temp('keys'), 'k'), doctor, ...extra })

for (const kind of FOLDER_LINKS) test(linkTitle('a state folder that is a link out of the project: both views say there is no usable report', kind), { skip: noLinks }, async () => {
  const dir = await sample()
  const outside = temp('outside')
  writeFileSync(join(outside, 'report.json'), REPORT())
  mkdirSync(join(dir, '.mpstudio'), { recursive: true })
  linkFolder(outside, join(dir, '.mpstudio', 'check'), kind)
  const s = await snap(dir)
  assert.equal(s.check.present, false)
  assert.equal(s.project.lastCheck, null, 'the home summary does not use the report either')
})

for (const kind of FOLDER_LINKS) test(linkTitle('a state folder that is a link inside the project is refused as well', kind), { skip: noLinks }, async () => {
  const dir = await sample()
  mkdirSync(join(dir, 'elsewhere'))
  writeFileSync(join(dir, 'elsewhere', 'report.json'), REPORT())
  mkdirSync(join(dir, '.mpstudio'), { recursive: true })
  linkFolder(join(dir, 'elsewhere'), join(dir, '.mpstudio', 'check'), kind)
  const s = await snap(dir)
  assert.equal(s.check.present, false)
  assert.equal(s.project.lastCheck, null)
})

test('one report read gives both views the same counts; an ok that is not a boolean is never a pass', async () => {
  const dir = await sample()
  const state = join(dir, '.mpstudio', 'check')
  mkdirSync(state, { recursive: true })
  writeFileSync(join(state, 'report.json'), JSON.stringify({ ok: true, errors: [], warnings: [], findings: [{ code: 'E_CONSOLE_ERROR', severity: 'error', message: 'm' }, { code: 'W_LANG_UNDECLARED', message: 'w' }] }))
  let s = await snap(dir)
  assert.deepEqual([s.project.lastCheck.errors, s.project.lastCheck.warnings, s.project.lastCheck.ok], [1, 1, false], 'counts come from the validated findings, not the report\'s own totals')
  assert.deepEqual(s.check.counts, { errors: 1, warnings: 1 })
  writeFileSync(join(state, 'report.json'), REPORT({ ok: 'yes', errors: [], findings: [] }))
  s = await snap(dir)
  assert.notEqual(s.project.lastCheck?.ok, 'yes')
  assert.ok(!s.project.lastCheck || s.project.lastCheck.ok === false)
  assert.equal(s.check.present, false)
  assert.equal(s.project.lastCheck, null)
})

test('a game.json beyond the read cap is refused by the snapshot', async () => {
  const dir = await sample()
  const file = join(dir, 'game.json')
  const config = JSON.parse((await import('node:fs')).readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...config, notes: 'x'.repeat(1.5 * 1024 * 1024) }))
  await assert.rejects(snap(dir))
})

test('the content digest of the history is read inside the snapshot budget', async () => {
  const dir = await sample()
  mkdirSync(join(dir, 'dist'), { recursive: true })
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html>')
  writeFileSync(join(dir, 'dist', 'big.js'), 'x'.repeat(5000))
  const keyFolder = join(temp('keys'), 'k')
  const digest = 'a'.repeat(64)
  await recordExport('g2-test', { version: '0.1.0', sha256: digest, contentDigest: digest, fingerprint: 'f' }, { keyFolder })
  // Room for game.json (with its kit record, about 1.3 KB) and index.html, not for big.js.
  const s = await takeSnapshot({ projectDir: dir, keyFolder, doctor, limits: { readBytesTotal: 2000 } })
  assert.equal(s.project.changedSinceExport, 'unknown')
})

test('a read abandoned over the cap still counts against the budget', async () => {
  const dir = temp('read')
  const file = join(dir, 'grow.bin')
  writeFileSync(file, Buffer.alloc(100))
  const root = await fixRoot(dir)
  const budget = newBudget({ bytes: 10_000, files: 10 })
  const r = await readBounded(root, file, 100, budget, { afterStat: () => appendFileSync(file, Buffer.alloc(500)) })
  assert.equal(r.reason, 'too-large')
  assert.ok(budget.bytes < 10_000, 'what was read before it was abandoned is counted')
})
