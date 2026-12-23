import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { leftToDo } from '../src/handoff/flows.js'
import { unattendedPrompts } from '../src/handoff/prompts.js'
import { answer, MP, request } from './helpers.mjs'

const state = async (h) => JSON.parse((await request(h, { path: '/api/state', token: true })).text)

const SECRET = 'a passphrase for the test only'
const LINES = ['Game (game-id) 1.0.0: 3 files, 0.01 MiB unpacked', 'signing key: not known until it is opened']
const SUMMARY = { title: 'Game', id: 'game-id', version: '1.0.0', files: 3, sizeBytes: 10000, output: 'g.mpsg', keyFingerprint: null, cover: null, tags: [], notes: [], replacing: false }
const noOpen = { openBrowser: false }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function make(options) {
  let found
  const waiting = new Promise((r) => { found = r })
  const prompts = unattendedPrompts({ ...noOpen, ...options, onWaiting: found })
  return { prompts, waiting }
}

/** Reaches the running page from the url that onWaiting gave. */
function page(info) {
  const url = new URL(info.url)
  return { port: Number(url.port), origin: url.origin, token: url.hash.slice(3) }
}

test('confirm: the first call is yes, every later call (the key changed after the summary) is no', async () => {
  const { prompts } = make({ verify: async () => true })
  assert.equal(await prompts.confirm(LINES, { replace: false, summary: SUMMARY }), true)
  assert.equal(await prompts.confirm(['signing key: abc', 'This key was not known when the summary was shown.'], { replace: false }), false)
  assert.equal(await prompts.confirm(LINES, { summary: SUMMARY }), false)
  assert.equal(prompts.notices.length, 2)
})

test('confirmNoBackup is yes and leaves the reminder to the list of what is left to do', async () => {
  const { prompts } = make({ verify: async () => true })
  assert.equal(await prompts.confirmNoBackup(['this author key has never been backed up.', 'Make one with: mpstudio key export <file>']), true)
  assert.deepEqual(prompts.notices, [])
  const { backup } = leftToDo({ info: { backup: null }, folder: defaultKeyFolder(), files: ['g.mpsg'] })
  assert.match(backup, new RegExp(`no backup of it is recorded.*\`${MP} key backup\``))
})

test('askPassphrase shows the remembered summary, tells the caller where to go and returns what was typed', async () => {
  const { prompts, waiting } = make({ verify: async (p) => p === SECRET })
  await prompts.confirm(LINES, { replace: false, summary: SUMMARY })
  const pending = prompts.askPassphrase()
  const info = await waiting
  assert.equal(info.what, 'passphrase')
  assert.match(info.url, /^http:\/\/127\.0\.0\.1:\d+\/#t=/)
  const h = page(info)
  const shown = JSON.parse((await request(h, { path: '/api/state', token: true })).text)
  assert.deepEqual(shown.summary, { title: 'Game', id: 'game-id', version: '1.0.0', files: 3, sizeBytes: 10000, output: 'g.mpsg', keyFingerprint: null, cover: null, tags: [], notes: [] })
  assert.equal(JSON.parse((await answer(h, { passphrase: 'wrong' })).text).error, 'wrong')
  assert.equal((await answer(h, { passphrase: SECRET })).status, 200)
  assert.equal(await pending, SECRET)
  assert.ok(prompts.page(), 'the page stays open, showing that Studio works')
  assert.equal((await state(h)).kind, 'working')
  await prompts.page().close()
})

test('askPassphrase throws "cancelled" like the terminal prompt when the person cancels or is out of tries', async () => {
  const a = make({ verify: async () => false })
  const first = assert.rejects(a.prompts.askPassphrase(), (e) => e.message === 'cancelled' && e.code === 'HANDOFF_CANCELLED')
  const h1 = page(await a.waiting)
  await answer(h1, { cancel: true })
  await first

  const b = make({ verify: async () => false })
  const second = assert.rejects(b.prompts.askPassphrase(), /^Error: cancelled: too many wrong passphrases/)
  const h2 = page(await b.waiting)
  for (let i = 0; i < 3; i++) await answer(h2, { passphrase: `bad${i}` })
  await second
})

test('askPassphrase gives up when nobody answers and frees the port', async () => {
  const { prompts, waiting } = make({ verify: async () => true, timeoutMs: 80 })
  const pending = assert.rejects(prompts.askPassphrase(), (e) => e.code === 'HANDOFF_TIMEOUT')
  const h = page(await waiting)
  await pending
  await wait(400)
  await assert.rejects(request(h, { path: '/' }))
})

test('with a key folder the typed passphrase is checked against the real key', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-handoff-key-'))
  await createAuthorKey(dir, { passphrase: SECRET })
  const { prompts, waiting } = make({ keyFolder: dir })
  const pending = prompts.askPassphrase()
  const h = page(await waiting)
  assert.equal(JSON.parse((await answer(h, { passphrase: 'not the one' })).text).error, 'wrong')
  assert.equal((await answer(h, { passphrase: SECRET })).status, 200)
  assert.equal(await pending, SECRET)
  await prompts.page().close()
})

test('nothing the adapter writes or reports contains the passphrase', async () => {
  const written = []
  const out = process.stdout.write
  const err = process.stderr.write
  process.stdout.write = (c, ...rest) => { written.push(String(c)); return out.call(process.stdout, c, ...rest) }
  process.stderr.write = (c, ...rest) => { written.push(String(c)); return err.call(process.stderr, c, ...rest) }
  const infos = []
  let state
  try {
    const { prompts, waiting } = make({ verify: async (p) => p === SECRET })
    await prompts.confirm(LINES, { summary: SUMMARY })
    const pending = prompts.askPassphrase()
    const info = await waiting
    infos.push(info)
    const h = page(info)
    await answer(h, { passphrase: 'wrong-guess' })
    await answer(h, { passphrase: SECRET })
    await pending
    await prompts.page().close()
    state = prompts.notices
  } finally {
    process.stdout.write = out
    process.stderr.write = err
  }
  for (const text of [written.join(''), JSON.stringify(infos), JSON.stringify(state)]) {
    assert.ok(!text.includes(SECRET) && !text.includes('wrong-guess'))
  }
})

test('a verify that is not given and no key folder: the page refuses to check, nothing is accepted', async () => {
  const { prompts, waiting } = make({})
  const pending = assert.rejects(prompts.askPassphrase(), /cancelled/)
  const h = page(await waiting)
  assert.equal((await answer(h, { passphrase: 'anything' })).status, 500)
  await answer(h, { cancel: true })
  await pending
})
