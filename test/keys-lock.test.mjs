// Third outside review, items G1.1 to G1.7: each test pins one finding (see docs/keys.md).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { syncBuiltinESMExports } from 'node:module'
import fs from 'node:fs'
import { authorKeyInfo, authorKeyRecord, createAuthorKey, exportAuthorKey, importAuthorKey, KEY_FILE, loadAuthorKey, META_FILE, protectAuthorKey, unprotectAuthorKey, noteAuthorKey } from '../src/core/authorkey.js'
import { runDoctor } from '../src/core/doctor.js'
import { fingerprint, generateKey, privateKeyToPem, rawPublicKey } from '../src/core/keys.js'
import * as lockfile from '../src/core/lockfile.js'
import { readSecret } from '../src/cli/secret.mjs'
import { cleanProject } from './helpers.mjs'

const { withLock } = lockfile
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-g1-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const sleep = (ms) => new Promise(ok => setTimeout(ok, ms))
const posix = process.platform !== 'win32' && process.getuid?.() !== 0
const printOf = (key) => fingerprint(rawPublicKey(key))
const STOLEN = /the key changed while this was running; nothing was replaced/

function tracker() {
  let inside = 0
  const t = { max: 0, entered: 0, work: (ms) => async () => { inside++; t.entered++; t.max = Math.max(t.max, inside); await sleep(ms); inside-- } }
  return t
}

// G1.1
test('G1.1 a live holder that works longer than the stale age keeps the lock', async () => {
  const path = join(temp('lock'), 'f')
  const t = tracker()
  const opts = { staleMs: 200, waitMs: 5000 }
  await Promise.all([withLock(path, t.work(900), opts), sleep(50).then(() => withLock(path, t.work(10), opts))])
  assert.equal(t.entered, 2)
  assert.equal(t.max, 1)
})

test('G1.1 several waiters on a stale lock left by a crashed process: one proceeds at a time', async () => {
  for (let round = 0; round < 4; round++) {
    const path = join(temp('lock'), 'f')
    writeFileSync(`${path}.lock`, 'dead-owner')
    const old = new Date(Date.now() - 60000)
    utimesSync(`${path}.lock`, old, old)
    const t = tracker()
    const opts = { staleMs: 200, waitMs: 5000 }
    await Promise.all([1, 2, 3, 4].map(() => withLock(path, t.work(40), opts)))
    assert.equal(t.entered, 4)
    assert.equal(t.max, 1, `round ${round}`)
  }
})

test('G1.1 the stale age is shorter than the wait window, and a lock just left by a crash is breakable within it', async () => {
  assert.ok(lockfile.LOCK_STALE_MS < lockfile.LOCK_WAIT_MS, `${lockfile.LOCK_STALE_MS} < ${lockfile.LOCK_WAIT_MS}`)
  const path = join(temp('lock'), 'f')
  writeFileSync(`${path}.lock`, 'dead-owner')
  const started = Date.now()
  await withLock(path, async () => {}, { staleMs: 300, waitMs: 1500 })
  assert.ok(Date.now() - started < 1500)
})

test('G1.1 the holder does not delete a lock a successor owns now', async () => {
  const path = join(temp('lock'), 'f')
  await withLock(path, async () => {
    writeFileSync(`${path}.lock`, 'successor-token')
  })
  assert.equal(readFileSync(`${path}.lock`, 'utf8'), 'successor-token')
})

test('G1.1 a lock that cannot be removed after the work succeeded is a note, not a failure', { skip: !posix && 'POSIX modes' }, async () => {
  const dir = temp('lock')
  const path = join(dir, 'f')
  const notes = []
  const result = await withLock(path, async () => { chmodSync(dir, 0o500); return 'done' }, { onNote: (n) => notes.push(n) })
  chmodSync(dir, 0o700)
  assert.equal(result, 'done')
  assert.equal(notes.length, 1)
  assert.match(notes[0], /could not be removed/)
})

// G1.2
test('G1.2 protect of key A that finds key B stored at its commit aborts and leaves B', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const b = generateKey()
  const err = await protectAuthorKey(dir, {
    passphrase: 'correct horse battery',
    _hooks: { beforeCommit: async () => { writeFileSync(join(dir, KEY_FILE), privateKeyToPem(b), { mode: 0o600 }) } },
  }).catch(e => e)
  assert.match(err.message, STOLEN)
  assert.equal(printOf(await loadAuthorKey(dir)), printOf(b))
  assert.deepEqual(readdirSync(dir).filter(n => n.endsWith('.tmp')), [])
})

test('G1.2 restore of key B racing protect of key A: the sidecar always describes the stored key', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const other = join(temp('other'), 'k')
  const { key: b } = await createAuthorKey(other)
  const backupDir = temp('backup')
  chmodSync(backupDir, 0o700)
  const file = join(backupDir, 'b.bak')
  await exportAuthorKey(other, file, { backupPassphrase: 'another long passphrase' })
  await Promise.allSettled([
    protectAuthorKey(dir, { passphrase: 'correct horse battery' }),
    importAuthorKey(dir, file, { force: true, backupPassphrase: 'another long passphrase' }),
  ])
  const info = await authorKeyInfo(dir)
  const rec = await authorKeyRecord(dir)
  assert.equal(rec.fingerprint, info.fingerprint)
  assert.ok(info.fingerprint === printOf(b) || info.protected)
  const stored = readFileSync(join(dir, KEY_FILE), 'utf8')
  if (!info.protected) assert.equal(printOf(await loadAuthorKey(dir)), printOf(b))
  assert.ok(stored.length > 0)
})

test('G1.2 a backup record written after the key changed is not attributed to the new key', async () => {
  const dir = keyFolder()
  const { key: a } = await createAuthorKey(dir)
  const b = generateKey()
  const backupDir = temp('backup')
  chmodSync(backupDir, 0o700)
  const done = await exportAuthorKey(dir, join(backupDir, 'a.bak'), {
    backupPassphrase: 'another long passphrase',
    _hooks: { beforeCommit: async () => { writeFileSync(join(dir, KEY_FILE), privateKeyToPem(b), { mode: 0o600 }) } },
  })
  assert.ok(done.recordFailed, 'the record was refused')
  const rec = await authorKeyRecord(dir)
  assert.equal(rec.backup, null)
  assert.ok(a)
  assert.equal((await authorKeyInfo(dir)).backup, null)
})

test('G1.2 dropping a stale record keeps a record another operation wrote for the current key', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const result = await createAuthorKey(dir, {
    force: true,
    _hooks: {
      beforeRecord: async () => {
        const real = printOf(await loadAuthorKey(dir))
        writeFileSync(join(dir, META_FILE), JSON.stringify({ version: 1, fingerprint: real, source: 'recorded-at-sign' }))
      },
      failRecord: async () => { throw new Error('disk full') },
    },
  })
  assert.ok(result.recordFailed)
  assert.equal((await authorKeyRecord(dir)).fingerprint, printOf(await loadAuthorKey(dir)))
})

// G1.3
test('G1.3 a temporary copy that cannot be removed after the key was published is a warning naming the file', async () => {
  const dir = keyFolder()
  let tries = 0
  const result = await createAuthorKey(dir, { _hooks: { unlink: async () => { tries++; throw new Error('EBUSY') } } })
  assert.equal(tries, 2, 'retried once')
  assert.ok(existsSync(join(dir, KEY_FILE)))
  const left = readdirSync(dir).filter(n => n.endsWith('.tmp'))
  assert.equal(left.length, 1)
  assert.ok(result.warnings?.some(w => w.includes(left[0]) && /temporary copy of the key could not be removed/.test(w) && /delete/.test(w)), JSON.stringify(result.warnings))
  assert.ok(!JSON.stringify(result.warnings).includes('PRIVATE'))
  const info = await authorKeyInfo(dir)
  assert.equal(info.leftoverTemps, 1)
  const doc = await runDoctor({ keyFolder: dir, cwd: temp('cwd') })
  assert.ok(doc.items.some(i => i.id === 'author-key-temp' && i.status === 'warn' && /1/.test(i.message)))
})

// G1.5
test('G1.5 a plaintext key with a self-consistent sidecar and no recorded source is not backed up for sure', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  const print = printOf(key)
  writeFileSync(join(dir, META_FILE), JSON.stringify({ version: 1, fingerprint: print, lastBackup: { at: '2026-01-01T00:00:00.000Z', fingerprint: print } }))
  const info = await authorKeyInfo(dir)
  assert.equal(info.backup, null)
  assert.equal(info.backupKnown, false)
  assert.equal((await authorKeyRecord(dir)).backup, null)
})

test('G1.5 a backup Studio recorded from the real key is reported', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const backupDir = temp('backup')
  chmodSync(backupDir, 0o700)
  await exportAuthorKey(dir, join(backupDir, 'a.bak'), { backupPassphrase: 'another long passphrase' })
  const info = await authorKeyInfo(dir)
  assert.ok(info.backup)
  assert.equal(JSON.parse(readFileSync(join(dir, META_FILE), 'utf8')).source, 'recorded-at-export')
})

test('G1.5 signing with a legacy sidecar upgrades its source', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  writeFileSync(join(dir, META_FILE), JSON.stringify({ version: 1, fingerprint: printOf(key) }))
  await noteAuthorKey(dir, key)
  assert.equal(JSON.parse(readFileSync(join(dir, META_FILE), 'utf8')).source, 'recorded-at-sign')
})

// G1.6
test('G1.6 MCP status and doctor never open the key file, for a plaintext key, a sealed key and a missing sidecar', async () => {
  const { createMotionPadServer } = await import('../src/mcp/server.mjs')
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js')
  const { InMemoryTransport } = await import('@modelcontextprotocol/sdk/inMemory.js')
  const keysPlain = keyFolder()
  const keysSealed = keyFolder()
  const keysNoMeta = keyFolder()
  await createAuthorKey(keysPlain)
  await createAuthorKey(keysSealed, { passphrase: 'correct horse battery' })
  await createAuthorKey(keysNoMeta)
  fs.rmSync(join(keysNoMeta, META_FILE))
  const game = cleanProject()
  const opened = []
  const originals = { open: fs.promises.open, readFile: fs.promises.readFile, readFileSync: fs.readFileSync, openSync: fs.openSync }
  const note = (p) => { if (String(p).endsWith(KEY_FILE)) opened.push(String(p)) }
  fs.promises.open = function (p, ...r) { note(p); return originals.open.call(this, p, ...r) }
  fs.promises.readFile = function (p, ...r) { note(p); return originals.readFile.call(this, p, ...r) }
  fs.readFileSync = function (p, ...r) { note(p); return originals.readFileSync.call(this, p, ...r) }
  fs.openSync = function (p, ...r) { note(p); return originals.openSync.call(this, p, ...r) }
  syncBuiltinESMExports()
  const previous = process.env.MPSTUDIO_KEY_DIR
  try {
    const { server, close } = createMotionPadServer({})
    const [a, b] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
    await Promise.all([server.connect(a), client.connect(b)])
    for (const keys of [keysPlain, keysSealed, keysNoMeta]) {
      process.env.MPSTUDIO_KEY_DIR = keys
      const s = await client.callTool({ name: 'status', arguments: { projectDir: game } })
      assert.ok(!s.isError, JSON.stringify(s.content))
      assert.equal(s.structuredContent.authorKey.present, true)
      const d = await client.callTool({ name: 'doctor', arguments: { projectDir: game } })
      assert.ok(!d.isError)
    }
    await client.close()
    await close()
  } finally {
    Object.assign(fs.promises, { open: originals.open, readFile: originals.readFile })
    Object.assign(fs, { readFileSync: originals.readFileSync, openSync: originals.openSync })
    syncBuiltinESMExports()
    if (previous === undefined) delete process.env.MPSTUDIO_KEY_DIR
    else process.env.MPSTUDIO_KEY_DIR = previous
  }
  assert.deepEqual(opened, [])
})

// G1.7
function fakeTty() {
  const input = new EventEmitter()
  input.isTTY = true
  input.isRaw = false
  input.setRawMode = (v) => { input.isRaw = v }
  input.setEncoding = () => {}
  input.resume = () => {}
  input.pause = () => {}
  return input
}

test('G1.7 a passphrase longer than the buffer is rejected, not cut', async () => {
  const quiet = { write() {} }
  const results = []
  for (const tail of ['a', 'b']) {
    const input = fakeTty()
    const p = readSecret('p: ', { input, output: quiet })
    input.emit('data', `${'x'.repeat(1024)}${tail}\r`)
    results.push(await p.then(v => ({ ok: v }), e => ({ error: e.message })))
    assert.equal(input.isRaw, false, 'terminal restored')
  }
  for (const r of results) assert.match(r.error ?? 'accepted', /too long/)
})
