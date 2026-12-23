// Several games signed with one passphrase (what is refused before anything is built), the done
// page's key buttons that go on into a key page on the same page, and the CI refusal of every page
// that would wait for a person. The signing itself runs in export-many-flows.test.mjs (full tier).
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyState, createAuthorKey } from '../src/core/authorkey.js'
import { exportMany } from '../src/core/export.js'
import { exportFlow, exportManyFlow, followDonePage, pairFlow, sensorFlow } from '../src/handoff/flows.js'
import { keyPageFlow } from '../src/handoff/key-flows.js'
import { refuseInCI, startHandoff } from '../src/handoff/server.js'
import { validateArgs } from '../src/mcp/tools.mjs'
import { answer, cleanProject, connectMcp, request, run } from './helpers.mjs'

const KEY_PASS = 'row three sentinel passphrase'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-many-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const CI = { CI: 'true', MPSTUDIO_NO_OPEN: '1' }
const state = async (h) => JSON.parse((await request(h, { path: '/api/state', token: true })).text)
const post = async (h, body) => JSON.parse((await answer(h, body)).text)
const never = () => { throw new Error('no page may be started') }

function project(id) {
  const dir = cleanProject()
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id, title: id, version: '0.1.0', entry: 'index.html', tags: ['arcade'], assets: { groups: { boot: ['assets/tone.wav'] } } }))
  return dir
}

test('several games: no key, an existing output, or two games with one output file stop before anything is built', async () => {
  const a = project('alpha')
  const b = project('beta')
  const confirm = async () => { throw new Error('nothing may be asked') }
  await assert.rejects(exportMany({ projects: [{ projectDir: a }, { projectDir: b }], keyFolder: keyFolder(), confirm }), /no author key/)
  const folder = keyFolder()
  await createAuthorKey(folder)
  const out = temp('out')
  writeFileSync(join(out, 'beta.mpsg'), 'an earlier package')
  const logged = []
  const existing = await exportMany({ projects: [{ projectDir: a, out: join(out, 'alpha.mpsg') }, { projectDir: b, out: join(out, 'beta.mpsg') }], keyFolder: folder, confirm, log: (l) => logged.push(l) })
  assert.equal(existing.ok, false)
  assert.match(existing.reason, /beta\.mpsg already exists; nothing was built or signed/)
  assert.deepEqual(logged, [], 'nothing was built')
  const twice = await exportMany({ projects: [{ projectDir: a, out: join(out, 'same.mpsg') }, { projectDir: b, out: join(out, 'same.mpsg') }], keyFolder: folder, confirm })
  assert.match(twice.reason, /two games would be written to same\.mpsg/)
  await assert.rejects(exportManyFlow({ projectDirs: [], keyFolder: folder }), /at least one project/)
})

test('the command line: several games refuse -o and --overwrite', () => {
  const env = { MPSTUDIO_KEY_DIR: keyFolder(), MPSTUDIO_STATE_DIR: temp('state') }
  for (const extra of [['-o', 'x.mpsg'], ['--overwrite']]) {
    const r = run(['export', project('alpha'), project('beta'), ...extra], env)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stderr, /-o and --overwrite are for one game/)
  }
})

test('the passphrase page lists one summary per game; the done page lists several files', async () => {
  const items = [{ title: 'Alpha', id: 'alpha', version: '1.0.0', files: 3, sizeBytes: 10, output: 'alpha.mpsg', keyFingerprint: 'ab12 cd34' }, { title: 'Beta', id: 'beta', version: '2.0.0', files: 4, sizeBytes: 20, output: 'beta.mpsg', keyFingerprint: 'ab12 cd34' }]
  const h = await startHandoff({ model: { kind: 'passphrase', summary: {}, items }, verify: async () => true, openBrowser: false, continues: true })
  try {
    const s = await state(h)
    assert.deepEqual(s.items.map((i) => [i.id, i.version, i.files, i.output, i.keyFingerprint]), [['alpha', '1.0.0', 3, 'alpha.mpsg', 'ab12 cd34'], ['beta', '2.0.0', 4, 'beta.mpsg', 'ab12 cd34']])
    assert.equal((await post(h, { passphrase: 'anything' })).ok, true)
    await h.done
    h.settle({ kind: 'done', file: '', files: [{ file: 'alpha.mpsg', sizeBytes: 5 }, { file: 'beta.mpsg', sizeBytes: 6 }] })
    assert.deepEqual((await state(h)).files, [{ file: 'alpha.mpsg', sizeBytes: 5 }, { file: 'beta.mpsg', sizeBytes: 6 }])
  } finally { await h.close() }
})

test('done page: only the key actions it offers are accepted; close ends it showing the plain done page', async () => {
  const h = await startHandoff({ model: { kind: 'done', file: 'g.mpsg', sizeBytes: 5, keyActions: ['backup', 'delete-everything'] }, openBrowser: false })
  try {
    assert.deepEqual((await state(h)).keyActions, ['backup'])
    for (const body of [{ action: 'protect' }, { action: 'pair' }, { action: 'delete-everything' }, { action: 'backup', extra: 1 }]) assert.equal((await answer(h, body)).status, 400, JSON.stringify(body))
    assert.equal((await post(h, { action: 'close' })).ok, true)
    assert.deepEqual(await h.done, { outcome: 'answered', final: true, action: 'close' })
    const after = await state(h)
    assert.equal(after.keyActions, undefined)
    assert.equal(after.final, true)
  } finally { await h.close() }
  const plain = await startHandoff({ model: { kind: 'done', file: 'g.mpsg' }, openBrowser: false })
  try {
    assert.equal((await answer(plain, { action: 'close' })).status, 400, 'a done page without key buttons has no close either')
  } finally { await plain.close() }
})

test('done page: "Set a passphrase" goes on, on the same page, into the key page; the passphrase never reaches the result', async () => {
  const folder = keyFolder()
  await createAuthorKey(folder)
  const page = await startHandoff({ model: { kind: 'done', file: 'g.mpsg', sizeBytes: 5, keyActions: ['protect', 'backup'] }, openBrowser: false })
  try {
    const following = followDonePage(page, { done: { kind: 'done', file: 'g.mpsg', sizeBytes: 5, keyActions: ['protect', 'backup'] }, shown: true, keyFolder: folder })
    assert.equal((await post(page, { action: 'protect' })).ok, true)
    let s
    for (let i = 0; i < 50 && (s = await state(page)).kind !== 'key'; i++) await new Promise((ok) => setTimeout(ok, 20))
    assert.equal(s.kind, 'key')
    assert.equal(s.task, 'protect')
    assert.equal((await post(page, { next: KEY_PASS, again: KEY_PASS })).ok, true)
    const result = await following
    assert.equal(result.ok, true)
    assert.equal(result.task, 'protect')
    assert.ok(!JSON.stringify(result).includes(KEY_PASS))
    assert.equal((await authorKeyState(folder)).protected, true)
  } finally { await page.close() }
})

test('done page: nobody pressing a button ends it after the limit with the plain done page', async () => {
  const page = await startHandoff({ model: { kind: 'done', file: 'g.mpsg', keyActions: ['backup'] }, openBrowser: false })
  try {
    const result = await followDonePage(page, { done: { kind: 'done', file: 'g.mpsg', keyActions: ['backup'] }, shown: true, keyFolder: keyFolder(), lingerMs: 200 })
    assert.equal(result, null)
    const s = await state(page)
    assert.equal(s.final, true)
    assert.equal(s.keyActions, undefined)
  } finally { await page.close() }
})

test('done page: a page no tab asks about any more ends soon, without waiting for the whole limit', async () => {
  const page = await startHandoff({ model: { kind: 'done', file: 'g.mpsg', keyActions: ['backup'] }, openBrowser: false })
  try {
    // It was open in a tab, which is now closed; a page that never started is another case (blank-page.test.mjs).
    await state(page)
    const began = Date.now()
    const result = await followDonePage(page, { done: { kind: 'done', file: 'g.mpsg', keyActions: ['backup'] }, shown: true, keyFolder: keyFolder(), quietMs: 300 })
    assert.equal(result, null)
    assert.ok(Date.now() - began < 5000)
    assert.equal((await state(page)).final, true)
  } finally { await page.close() }
})

test('CI set: every page that waits for a person refuses at once, before a listener or a build', async () => {
  assert.doesNotThrow(() => refuseInCI({ CI: '' }), 'an empty CI is not CI')
  await assert.rejects(startHandoff({ model: { kind: 'done', file: 'g' }, openBrowser: false, env: CI }), (e) => e.studioCode === 'E_NEEDS_TERMINAL' && /CI is set/.test(e.message))
  const folder = keyFolder()
  await createAuthorKey(folder, { passphrase: KEY_PASS })
  for (const task of ['protect', 'unprotect', 'backup', 'restore', 'replace']) {
    await assert.rejects(keyPageFlow({ task, keyFolder: folder, env: CI, start: never }), /CI is set/, task)
  }
  await assert.rejects(pairFlow({ file: join(temp('x'), 'none.mpsg'), env: CI, start: never, startPage: never }), /pairing a phone needs a person/)
  await assert.rejects(sensorFlow({ env: CI, start: never, startPage: never }), /phone as the mat needs a person/)
  const logged = []
  await assert.rejects(exportFlow({ projectDir: project('alpha'), keyFolder: folder, env: CI, startPage: never, log: (l) => logged.push(l) }), /passphrase-protected key needs a person/)
  await assert.rejects(exportManyFlow({ projectDirs: [project('alpha'), project('beta')], keyFolder: folder, env: CI, startPage: never, log: (l) => logged.push(l) }), /passphrase-protected key needs a person/)
  assert.deepEqual(logged, [], 'refused before anything was built')
  const plainKey = keyFolder()
  await createAuthorKey(plainKey)
  const dir = project('alpha')
  writeFileSync(join(dir, 'alpha.mpsg'), 'an earlier package')
  await assert.rejects(exportFlow({ projectDir: dir, keyFolder: plainKey, overwrite: true, env: CI, startPage: never, log: (l) => logged.push(l) }), /replacing an existing package needs a person/)
  assert.deepEqual(logged, [])
  // Interactive (a person at a terminal) is not a page: the flows do not refuse it.
  await assert.rejects(pairFlow({ file: join(temp('x'), 'none.mpsg'), interactive: true, env: CI }), /ENOENT/)
})

test('CI set: the command line refuses the key commands, pair and preview --sensor at once, without a waiting line', async () => {
  const folder = keyFolder()
  await createAuthorKey(folder)
  const env = { MPSTUDIO_KEY_DIR: folder, MPSTUDIO_STATE_DIR: temp('state'), CI: 'true' }
  const dir = project('alpha')
  for (const args of [['key', 'backup'], ['key', 'protect'], ['keygen', '--force'], ['pair', join(dir, 'none.mpsg')], ['preview', dir, '--sensor']]) {
    const r = run(args, env)
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`)
    assert.doesNotMatch(r.stdout, /waiting-for-person/)
    assert.match(r.stderr, /CI is set/)
  }
})

test('the MCP argument check takes a bounded list of strings', () => {
  const schema = { properties: { projectDirs: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 2 } }, required: ['projectDirs'] }
  validateArgs(schema, { projectDirs: ['a', 'b'] })
  for (const bad of [[], ['a', 'b', 'c'], ['a', 1], 'a']) assert.throws(() => validateArgs(schema, { projectDirs: bad }), /must be a list/)
})

test('CI set: the MCP tools that need a person refuse at once', async () => {
  const folder = keyFolder()
  await createAuthorKey(folder, { passphrase: KEY_PASS })
  const dir = project('alpha')
  writeFileSync(join(dir, 'alpha.mpsg'), 'not a package')
  const mcp = await connectMcp({ env: { MPSTUDIO_KEY_DIR: folder, MPSTUDIO_STATE_DIR: temp('state'), CI: 'true' } })
  try {
    for (const [name, args] of [['key_backup', {}], ['key_protect', {}], ['pair', { projectDir: dir, file: 'alpha.mpsg' }], ['preview', { projectDir: dir, action: 'start', sensor: true }], ['export', { projectDir: dir }], ['export_many', { projectDirs: [dir, project('beta')] }]]) {
      const r = await mcp.client.callTool({ name, arguments: args })
      const text = r.content.map((c) => c.text).join('\n')
      assert.equal(r.isError, true, `${name}: ${text}`)
      assert.match(text, /^E_NEEDS_TERMINAL: .*CI is set/, name)
      assert.doesNotMatch(text, /waiting-for-person/, name)
    }
  } finally { await mcp.close() }
})
