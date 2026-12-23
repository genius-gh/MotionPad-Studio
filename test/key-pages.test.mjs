// The key pages an agent starts and a person finishes (passphrase, backup, restore, replace): the
// page server's guards, and the refusals that keep a key from being lost. No slow key derivation
// here: keys without a passphrase and old plain key files only (key-pages-flows.test.mjs has the rest).
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyState, createAuthorKey, KEY_FILE, recordAuthorKeyBackup } from '../src/core/authorkey.js'
import { generateKey } from '../src/core/keys.js'
import { keyPageFlow } from '../src/handoff/key-flows.js'
import { MAX_KEY_BODY, startHandoff } from '../src/handoff/server.js'
import { answer, connectMcp, pageOf, request, run } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-kp-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const noOpen = { MPSTUDIO_NO_OPEN: '1' }
const state = async (page) => JSON.parse((await request(page, { path: '/api/state', token: true })).text)
const post = async (page, body) => JSON.parse((await answer(page, body)).text)
const first4 = (print) => print.replace(/ /g, '').slice(0, 4)
const plainKeyFile = () => {
  const file = join(temp('file'), 'old-key.pem')
  writeFileSync(file, generateKey().export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  return file
}
const flowPage = (flow) => pageOf(flow.url)
// A file that looks like an old plain key file but holds no key; built in parts so it is not taken for a real one.
const brokenPem = ['-----BEGIN', 'PRIVATE', 'KEY-----\nAAAA\n-----END', 'PRIVATE', 'KEY-----\n'].join(' ')

async function keyPage(submit, extra = {}) {
  return startHandoff({ model: { kind: 'key', task: 'protect', step: 'form', fingerprint: 'abcd ef01' }, submit, openBrowser: false, env: noOpen, ...extra })
}

test('a key page answers only its own code, host, origin and site; the download id is one-time and GET only', async () => {
  let served = 0
  const h = await keyPage(async () => ({ ok: true, download: { name: 'motionpad-key-abcd.mpkey', bytes: Buffer.from('sealed bytes'), served: async () => { served++; return { model: { task: 'protect', step: 'done' }, result: { ok: true } } } } }))
  try {
    assert.equal((await request(h, { path: '/api/state' })).status, 401, 'no code')
    assert.equal((await request(h, { path: '/api/state', headers: { 'x-handoff-token': 'x'.repeat(43) } })).status, 401, 'a wrong code')
    const body = JSON.stringify({ next: 'abcdefgh', again: 'abcdefgh' })
    assert.equal((await answer(h, body, { origin: 'http://evil.example' })).status, 403, 'another origin')
    assert.equal((await request(h, { method: 'POST', path: '/api/answer', token: true, headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }, body })).status, 403, 'another site')
    assert.equal((await request(h, { path: '/api/state', token: true, host: 'localhost' })).status, 403, 'another host')
    assert.equal((await request(h, { method: 'POST', path: '/api/answer', headers: { 'content-type': 'application/json', origin: h.origin }, body })).status, 401, 'a POST without the code')
    assert.equal((await request(h, { path: '/download/nothing' })).status, 404)

    const r = await post(h, { next: 'abcdefgh', again: 'abcdefgh' })
    assert.equal(r.ok, true)
    assert.match(r.download, /^\/download\/[A-Za-z0-9_-]{43}$/)
    assert.equal(r.name, 'motionpad-key-abcd.mpkey')
    assert.equal((await request(h, { method: 'HEAD', path: r.download })).status, 405, 'HEAD does not spend the download')
    assert.equal((await request(h, { path: r.download, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403, 'another site cannot fetch it')
    assert.equal((await request(h, { path: r.download, headers: { origin: 'http://evil.example' } })).status, 403)
    assert.equal((await request(h, { path: r.download.slice(0, -1) + (r.download.endsWith('A') ? 'B' : 'A') })).status, 404, 'a wrong id')
    assert.equal((await post(h, { cancel: true })).ok, true, 'a download not yet taken can still be cancelled')
  } finally { await h.close() }
  assert.equal(served, 0)

  const g = await keyPage(async () => ({ ok: true, download: { name: 'a b"c.mpkey', bytes: Buffer.from('sealed bytes'), served: async () => { served++; return { model: { task: 'backup', step: 'confirm', fileName: 'a b"c.mpkey' } } } } }))
  const r = await post(g, { next: 'abcdefgh', again: 'abcdefgh' })
  const got = await request(g, { path: r.download, headers: { 'sec-fetch-site': 'same-origin' } })
  assert.equal(got.status, 200)
  assert.equal(got.text, 'sealed bytes')
  assert.equal(got.headers['content-disposition'], 'attachment; filename="a_b_c.mpkey"')
  assert.equal(got.headers['content-type'], 'application/octet-stream')
  assert.equal(got.headers['cache-control'], 'no-store')
  await new Promise((r) => setTimeout(r, 100))
  const after = await state(g)
  assert.deepEqual([after.task, after.step, after.outcome], ['backup', 'confirm', null], 'a sent download moves the page on and ends nothing')
  assert.equal(served, 1, 'called once, after the download was sent')
  assert.equal((await request(g, { path: r.download })).status, 404, 'the id is spent')
  await g.close()
})

test('a key page takes only the fields of its task, bounded, and counts wrong passphrases', async () => {
  const seen = []
  const h = await keyPage(async (fields) => { seen.push(Object.keys(fields).sort().join(',')); return { ok: false, error: 'wrong', attempt: true } }, { maxAttempts: 2 })
  try {
    assert.equal((await answer(h, { next: 'abcdefgh', file: 'x' })).status, 400, 'a field of another task')
    assert.equal((await answer(h, { next: 1 })).status, 400, 'not a string')
    assert.equal((await post(h, { next: 'x'.repeat(1025) })).error, 'too-long')
    assert.equal((await answer(h, 'x'.repeat(MAX_KEY_BODY + 1))).status, 413)
    assert.deepEqual(seen, [])
    const one = await post(h, { current: 'nope-nope', next: 'abcdefgh', again: 'abcdefgh' })
    assert.deepEqual(one, { ok: false, error: 'wrong', attemptsLeft: 1 })
    assert.equal((await state(h)).attemptsLeft, 1)
    assert.equal((await post(h, { current: 'nope-nope' })).error, 'too-many-attempts')
    assert.deepEqual(await h.done, { outcome: 'cancelled', reason: 'too-many-attempts' })
    assert.deepEqual(seen, ['again,current,next', 'current'])
  } finally { await h.close() }
})

test('a key page closes when nobody answers in time, and nothing changes', async () => {
  const keys = keyFolder()
  await createAuthorKey(keys)
  const before = readFileSync(join(keys, KEY_FILE))
  const flow = await keyPageFlow({ task: 'protect', keyFolder: keys, openBrowser: false, env: noOpen, timeoutMs: 300 })
  const page = flowPage(flow)
  assert.equal((await state(page)).kind, 'key')
  const r = await flow.done
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'timeout')
  await assert.rejects(request(page, { path: '/' }), 'the listener is gone')
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before)
})

test('replacing a key is blocked without a recorded backup and needs the first 4 characters of its fingerprint', async () => {
  const keys = keyFolder()
  await createAuthorKey(keys)
  const before = readFileSync(join(keys, KEY_FILE))
  const blocked = await keyPageFlow({ task: 'replace', keyFolder: keys, openBrowser: false, env: noOpen, start: () => { throw new Error('no page before a backup') } })
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'blocked')
  assert.match(blocked.message, /no recorded backup.*back it up first/)

  const { fingerprint: print } = await authorKeyState(keys)
  await recordAuthorKeyBackup(keys, print)
  const flow = await keyPageFlow({ task: 'replace', keyFolder: keys, openBrowser: false, env: noOpen })
  const page = flowPage(flow)
  const shown = await state(page)
  assert.equal(shown.task, 'replace')
  assert.equal(shown.fingerprint, print)
  assert.equal((await post(page, {})).error, 'confirm', 'nothing typed')
  assert.equal((await post(page, { confirm: 'ffff' === first4(print) ? '0000' : 'ffff' })).error, 'confirm')
  assert.equal((await post(page, { confirm: first4(print), next: 'abcdefgh', again: 'abcdefgX' })).error, 'mismatch')
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before, 'nothing was replaced yet')
  assert.equal((await post(page, { confirm: ` ${first4(print).toUpperCase()} ` })).ok, true)
  const r = await flow.done
  assert.equal(r.ok, true)
  assert.equal(r.replaced, print)
  assert.notEqual(r.fingerprint, print)
  assert.equal((await authorKeyState(keys)).fingerprint, r.fingerprint)
  assert.equal((await authorKeyState(keys)).backedUp, false, 'a new key starts with no backup')
})

test('restoring over a key without a recorded backup is blocked; with one it needs the typed confirmation; an old plain file is not a backup', async () => {
  const keys = keyFolder()
  await createAuthorKey(keys)
  const before = readFileSync(join(keys, KEY_FILE))
  const file = readFileSync(plainKeyFile(), 'utf8')

  const blocked = await keyPageFlow({ task: 'restore', keyFolder: keys, openBrowser: false, env: noOpen })
  assert.equal((await post(flowPage(blocked), { file })).ok, true)
  const b = await blocked.done
  assert.equal(b.reason, 'blocked')
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before)

  const { fingerprint: print } = await authorKeyState(keys)
  await recordAuthorKeyBackup(keys, print)
  const flow = await keyPageFlow({ task: 'restore', keyFolder: keys, openBrowser: false, env: noOpen })
  const page = flowPage(flow)
  assert.equal((await post(page, { file })).ok, true)
  const shown = await state(page)
  assert.equal(shown.step, 'confirm')
  assert.equal(shown.plaintext, true)
  assert.equal(shown.confirmWith, 'current')
  assert.equal(shown.fingerprint, print)
  assert.notEqual(shown.incoming, print)
  assert.equal((await answer(page, { file })).status, 400, 'the file is not sent again at this step')
  assert.equal((await post(page, { confirm: first4(shown.incoming) })).error, 'confirm', 'the new key\'s characters do not confirm replacing the old one')
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before)
  assert.equal((await post(page, { confirm: first4(print) })).ok, true)
  const r = await flow.done
  assert.equal(r.ok, true)
  assert.equal(r.plaintext, true)
  assert.equal(r.replaced, print)
  const after = await authorKeyState(keys)
  assert.equal(after.fingerprint, shown.incoming)
  assert.equal(after.backedUp, false, 'an old unencrypted key file is not recorded as a backup')
  assert.ok(r.notices.some((n) => /not counted as a backup/.test(n)))
})

test('restoring the key that is already there changes nothing; a file that cannot be opened gets the one generic answer', async () => {
  const keys = keyFolder()
  const made = await createAuthorKey(keys)
  const same = made.key.export({ type: 'pkcs8', format: 'pem' })
  const flow = await keyPageFlow({ task: 'restore', keyFolder: keys, openBrowser: false, env: noOpen })
  assert.equal((await post(flowPage(flow), { file: same })).ok, true)
  const r = await flow.done
  assert.equal(r.ok, true)
  assert.equal(r.changed, false)

  const empty = keyFolder()
  const bad = await keyPageFlow({ task: 'restore', keyFolder: empty, openBrowser: false, env: noOpen })
  const page = flowPage(bad)
  const answers = []
  for (const file of ['not a key', '{"format":"mpstudio-key"}', brokenPem]) answers.push(await post(page, { file, backup: 'whatever-1' }))
  assert.deepEqual(answers.map((a) => a.error), ['unreadable', 'unreadable', 'too-many-attempts'])
  assert.equal((await bad.done).reason, 'cancelled')
  assert.equal((await authorKeyState(empty)).present, false)
})

test('a restore into an empty folder needs no confirmation and stores the key', async () => {
  const keys = keyFolder()
  const text = readFileSync(plainKeyFile(), 'utf8')
  const flow = await keyPageFlow({ task: 'restore', keyFolder: keys, openBrowser: false, env: noOpen })
  const page = flowPage(flow)
  assert.equal((await post(page, { file: text })).ok, true)
  const shown = await state(page)
  assert.equal(shown.confirmWith, null)
  assert.equal(shown.fingerprint, null)
  assert.equal((await post(page, {})).ok, true)
  const r = await flow.done
  assert.equal((await authorKeyState(keys)).fingerprint, r.fingerprint)
  assert.equal(r.replaced, null)
})

test('the command line without a terminal opens the page for the key commands; keygen --force is blocked without a backup', () => {
  const keys = keyFolder()
  const env = { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: temp('state') }
  const none = run(['key', 'backup'], env, '')
  assert.equal(none.status, 1)
  assert.match(none.stdout, /no author key yet/)
  assert.equal(run(['keygen'], env, '').status, 0)
  const before = readFileSync(join(keys, KEY_FILE))
  const forced = run(['keygen', '--force'], env, '')
  assert.equal(forced.status, 1, forced.stderr)
  assert.match(forced.stdout, /^blocked: .*no recorded backup/m)
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before)
  const unprotect = run(['key', 'unprotect'], env, '')
  assert.equal(unprotect.status, 1)
  assert.match(unprotect.stdout, /the key has no passphrase/)
  const waiting = run(['key', 'protect', '--wait', '1'], env, '')
  assert.equal(waiting.status, 4, waiting.stdout + waiting.stderr)
  assert.match(waiting.stdout, /^waiting-for-person: key-protect; open this page in a browser: http:\/\/127\.0\.0\.1:\d+\/#t=/m)
  assert.match(waiting.stdout, /^timeout: nobody answered the page in time; nothing was changed; no browser fetched the page$/m)
  const extra = run(['key', 'import', 'somewhere.mpkey', '--wait', '1'], env, '')
  assert.match(extra.stdout, /^note: the backup file is chosen on the page; the file argument is not used$/m)
  assert.deepEqual(readFileSync(join(keys, KEY_FILE)), before)
})

test('through MCP the key tools answer waiting-for-person or a refusal, and the old names point to the new ones', async () => {
  const env = { MPSTUDIO_KEY_DIR: keyFolder(), MPSTUDIO_STATE_DIR: temp('state') }
  const { client, close } = await connectMcp({ env })
  const text = (r) => r.content.map((c) => c.text).join('\n')
  try {
    const tools = (await client.listTools()).tools
    for (const name of ['key_protect', 'key_unprotect', 'key_backup', 'key_restore', 'key_replace']) {
      const t = tools.find((x) => x.name === name)
      assert.ok(t, name)
      assert.deepEqual(Object.keys(t.inputSchema.properties), ['waitSeconds'], name)
      assert.match(t.description, /waiting-for-person/)
    }
    assert.equal(tools.find((x) => x.name === 'key_replace').annotations.destructiveHint, true)
    const none = await client.callTool({ name: 'key_backup', arguments: {} })
    assert.equal(none.isError, true)
    assert.match(text(none), /no author key yet/)
    await client.callTool({ name: 'keygen', arguments: {} })
    const blocked = await client.callTool({ name: 'key_replace', arguments: {} })
    assert.equal(blocked.isError, true)
    assert.equal(blocked.structuredContent.result.reason, 'blocked')
    const waiting = await client.callTool({ name: 'key_protect', arguments: { waitSeconds: 60 } })
    assert.equal(waiting.structuredContent.state, 'waiting-for-person')
    assert.equal(waiting.structuredContent.what, 'key-protect')
    assert.match(waiting.structuredContent.tellThePerson, /set a passphrase for your author key/)
    const second = await client.callTool({ name: 'key_backup', arguments: {} })
    assert.equal(second.isError, true, 'one key page at a time')
    const page = pageOf(waiting.structuredContent.url)
    assert.equal((await post(page, { cancel: true })).ok, true)
    const status = await client.callTool({ name: 'handoff_status', arguments: { handoff: waiting.structuredContent.handoff } })
    assert.equal(status.structuredContent.state, 'cancelled')
    for (const name of ['key_export', 'key_import']) {
      const r = await client.callTool({ name, arguments: {} })
      assert.equal(r.isError, true)
      assert.match(text(r), name === 'key_export' ? /called key_backup/ : /called key_restore/)
    }
  } finally { await close() }
})
