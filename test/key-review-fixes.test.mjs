// What a person approves on a page is what happens: a batch is never larger than the page can list,
// a cancel or timeout that arrives while a key change is being written reports what was written,
// and a backup is recorded only once the person says the file was saved.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyState, createAuthorKey } from '../src/core/authorkey.js'
import { exportMany, MAX_BATCH_GAMES } from '../src/core/export.js'
import { exportManyFlow } from '../src/handoff/flows.js'
import { keyPageFlow, keyResultLines } from '../src/handoff/key-flows.js'
import { startHandoff } from '../src/handoff/server.js'
import { answer, pageOf, request, run } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-krf-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const noOpen = { MPSTUDIO_NO_OPEN: '1' }
const state = async (page) => JSON.parse((await request(page, { path: '/api/state', token: true })).text)
const post = async (page, body) => JSON.parse((await answer(page, body)).text)
const gate = () => { let open; const shut = new Promise((r) => { open = r }); return { shut, open } }
const later = (ms) => new Promise((r) => setTimeout(r, ms))

const keyPage = (submit, extra = {}) => startHandoff({ model: { kind: 'key', task: 'protect', step: 'form', fingerprint: 'abcd ef01' }, submit, openBrowser: false, env: noOpen, ...extra })
const written = { ok: true, final: { model: { task: 'protect', step: 'done', fingerprint: 'abcd ef01', protected: true }, result: { ok: true, task: 'protect', fingerprint: 'abcd ef01', protected: true } } }

test('a batch larger than the page can list is refused before anything is read or built', async () => {
  const many = Array.from({ length: MAX_BATCH_GAMES + 1 }, (_, i) => join(temp('none'), `game-${i}`))
  const confirm = async () => { throw new Error('nothing may be asked') }
  await assert.rejects(exportMany({ projects: many.map((projectDir) => ({ projectDir })), keyFolder: keyFolder(), confirm }), new RegExp(`at most ${MAX_BATCH_GAMES} games`))
  await assert.rejects(exportManyFlow({ projectDirs: many, keyFolder: keyFolder(), env: noOpen }), (e) => e.studioCode === 'E_ARGS' && new RegExp(`at most ${MAX_BATCH_GAMES} games`).test(e.message))
  await assert.rejects(startHandoff({ model: { kind: 'passphrase', items: Array(MAX_BATCH_GAMES + 1).fill({}) }, verify: async () => true, openBrowser: false, env: noOpen }), new RegExp(`at most ${MAX_BATCH_GAMES}`))
  const r = run(['export', ...many], { MPSTUDIO_KEY_DIR: keyFolder(), MPSTUDIO_STATE_DIR: temp('state') })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stderr, new RegExp(`at most ${MAX_BATCH_GAMES} games`))
})

test('a cancel while a key change is being written waits for it and reports the change that was written', async () => {
  const g = gate()
  const h = await keyPage(async () => { await g.shut; return written })
  const sent = answer(h, { next: 'abcdefgh', again: 'abcdefgh' })
  await later(50)
  assert.equal((await post(h, { cancel: true })).ok, true)
  assert.equal((await state(h)).outcome, null, 'nothing is reported while the write runs')
  g.open()
  assert.equal(JSON.parse((await sent).text).ok, true)
  assert.deepEqual(await h.done, { outcome: 'answered', final: true, result: written.final.result })
  await h.close()
})

test('a cancel while a key change is being tried, and the change fails, reports cancelled', async () => {
  const g = gate()
  const h = await keyPage(async () => { await g.shut; return { ok: false, error: 'failed' } })
  const sent = answer(h, { next: 'abcdefgh', again: 'abcdefgh' })
  await later(50)
  await post(h, { cancel: true })
  g.open()
  assert.equal((await sent).status, 409)
  assert.deepEqual(await h.done, { outcome: 'cancelled', reason: 'cancelled-by-person' })
  await h.close()
})

test('the idle limit reached while a key change is being written reports the change that was written', async () => {
  const g = gate()
  const h = await keyPage(async () => { await g.shut; return written }, { timeoutMs: 100 })
  answer(h, { next: 'abcdefgh', again: 'abcdefgh' }).catch(() => {})
  await later(300)
  assert.equal((await state(h)).outcome, null, 'the limit waits for the write')
  g.open()
  assert.deepEqual(await h.done, { outcome: 'answered', final: true, result: written.final.result })
  await h.close()
})

test('close() while a key change is being written waits for it', async () => {
  const g = gate()
  const h = await keyPage(async () => { await g.shut; return written })
  answer(h, { next: 'abcdefgh', again: 'abcdefgh' }).catch(() => {})
  await later(50)
  const closing = h.close()
  g.open()
  await closing
  assert.deepEqual(await h.done, { outcome: 'answered', final: true, result: written.final.result })
})

test('a backup is recorded only after the person says the file was saved; a download alone records nothing', async () => {
  const keys = keyFolder()
  await createAuthorKey(keys)
  const flow = await keyPageFlow({ task: 'backup', keyFolder: keys, openBrowser: false, env: noOpen })
  const page = pageOf(flow.url)
  const r = await post(page, { backup: 'backup passphrase 1', again: 'backup passphrase 1' })
  const got = await request(page, { path: r.download, headers: { 'sec-fetch-site': 'same-origin' } })
  assert.equal(got.status, 200)
  await later(100)
  const asked = await state(page)
  assert.equal(asked.outcome, null, 'the page waits for the person')
  assert.equal(`${asked.task}/${asked.step}`, 'backup/confirm')
  assert.match(asked.fileName, /^motionpad-key-[0-9a-f]{4}\.mpkey$/)
  assert.equal((await authorKeyState(keys)).backedUp, false, 'a sent download is not a backup')
  assert.equal((await post(page, { saved: true })).ok, true)
  const done = await flow.done
  assert.equal(done.ok, true)
  assert.equal(done.backedUp, true)
  assert.equal((await authorKeyState(keys)).backedUp, true)
  assert.match(keyResultLines(done)[0], /^backed up: the person confirmed on the page that they saved the encrypted backup/)
})

test('a backup downloaded but not confirmed as saved is not recorded when the person cancels', async () => {
  const keys = keyFolder()
  await createAuthorKey(keys)
  const flow = await keyPageFlow({ task: 'backup', keyFolder: keys, openBrowser: false, env: noOpen })
  const page = pageOf(flow.url)
  const r = await post(page, { backup: 'backup passphrase 1', again: 'backup passphrase 1' })
  await request(page, { path: r.download, headers: { 'sec-fetch-site': 'same-origin' } })
  await later(100)
  assert.equal((await post(page, { cancel: true })).ok, true)
  const done = await flow.done
  assert.equal(done.reason, 'cancelled')
  assert.equal((await authorKeyState(keys)).backedUp, false)
})
