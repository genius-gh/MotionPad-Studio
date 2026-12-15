// Unattended export, end to end: the overwrite rule lets a package in the project be replaced, and a
// key from a non-default key folder is said so in the output, the result and the history.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { readProjectConfig } from '../src/core/package.js'
import { readHistory } from '../src/core/history.js'
import { readPackage } from '../src/core/zip-read.js'
import { exportFlow } from '../src/handoff/flows.js'
import { answer, chrome, cleanProject, pageOf, request, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-ug-${name}-`))

test.after(() => stopEsbuild())

test('unattended overwrite replaces a package in the project folder only after the person confirms on the summary page', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = cleanProject()
  const out = join(dir, 'g.mpsg')
  writeFileSync(out, 'old')
  const cancelled = await exportFlow({ projectDir: dir, keyFolder: keys, stateFolder: temp('state'), out, overwrite: true, openBrowser: false, onWaiting: async ({ url }) => { await answer(pageOf(url), { cancel: true }) } })
  assert.equal(cancelled.ok, false)
  assert.equal(cancelled.reason, 'cancelled')
  assert.equal(readFileSync(out, 'utf8'), 'old', 'a cancel keeps the file')

  let shown
  const r = await exportFlow({ projectDir: dir, keyFolder: keys, stateFolder: temp('state'), out, overwrite: true, openBrowser: false, onWaiting: async ({ what, url }) => {
    const page = pageOf(url)
    shown = { what, state: JSON.parse((await request(page, { path: '/api/state', token: true })).text) }
    assert.equal((await answer(page, { replace: 'yes' })).status, 400, 'only the replace answer counts')
    await answer(page, { replace: true })
  } })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(shown.what, 'replace')
  assert.equal(shown.state.kind, 'confirm')
  assert.equal(shown.state.summary.output, 'g.mpsg')
  assert.equal(shown.state.summary.replacing, true)
  assert.equal(r.file, 'g.mpsg')
  assert.equal(readPackage(readFileSync(out)).ok, true)
})

test('an export with a key from a non-default key folder says so and records a flag, not a path', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  const state = temp('state')
  const dir = cleanProject()
  const cli = run(['export', dir], { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: state }, '')
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /^notice: signed with a key from a non-default key folder/m)
  assert.ok(!cli.stdout.includes(keys))
  const json = run(['export', dir, '--json'], { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: state }, '')
  assert.ok(JSON.parse(json.stdout).notices.some((n) => /non-default key folder/.test(n)))
  const history = await readHistory('clean', { folder: state, keyFolder: keys, projectDir: (await readProjectConfig(dir)).projectDir })
  assert.equal(history.length, 2)
  assert.ok(history.every((e) => e.keyFolder === 'non-default'))
  assert.ok(!JSON.stringify(history).includes(keys))
})
