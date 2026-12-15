// Second outside review, author key and doctor: each test pins one finding (see docs/keys.md).
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { chmodSync, chmodSync as chmod, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { authorKeyInfo, authorKeyRecord, createAuthorKey, describeAuthorKey, exportAuthorKey, importAuthorKey, KEY_FILE, loadAuthorKey, META_FILE, protectAuthorKey, readFully, unprotectAuthorKey } from '../src/core/authorkey.js'
import { runDoctor } from '../src/core/doctor.js'
import { exportGame } from '../src/core/export.js'
import { fingerprint, privateKeyToPem, rawPublicKey } from '../src/core/keys.js'
import { checkPassphrase } from '../src/core/keyvault.js'
import { readSecret } from '../src/cli/secret.mjs'
import { cleanProject } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const PASS = 'correct horse battery'
const BACKUP_PASS = 'another long passphrase'
const posix = process.platform !== 'win32'
const tmpFiles = (dir) => readdirSync(dir).filter(n => n.endsWith('.tmp'))
const SRC = (p) => new URL(`../src/${p}`, import.meta.url).href

function fifo(path) {
  const r = spawnSync('mkfifo', [path])
  assert.equal(r.status, 0)
}

function inChild(code, timeout = 5000) {
  return spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout })
}

test('K1: two concurrent creates, exactly one wins and its key survives intact', async () => {
  const dir = keyFolder()
  const results = await Promise.allSettled([createAuthorKey(dir), createAuthorKey(dir)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  const lost = results.find(r => r.status === 'rejected')
  assert.match(lost.reason.message, /already exists/)
  const winner = results.find(r => r.status === 'fulfilled').value
  assert.deepEqual(rawPublicKey(await loadAuthorKey(dir)), rawPublicKey(winner.key))
  assert.equal((await authorKeyInfo(dir)).fingerprint, fingerprint(rawPublicKey(winner.key)))
  assert.deepEqual(tmpFiles(dir), [])
})

test('K1: a key that appears between the check and the commit is never replaced (create and import)', async () => {
  const dir = keyFolder()
  const planted = 'planted by someone else'
  const plant = () => writeFileSync(join(dir, KEY_FILE), planted, { mode: 0o600 })
  await assert.rejects(createAuthorKey(dir, { _hooks: { beforeCommit: plant } }), /already exists/)
  assert.equal(readFileSync(join(dir, KEY_FILE), 'utf8'), planted)
  assert.deepEqual(tmpFiles(dir), [])

  const source = keyFolder()
  const { key } = await createAuthorKey(source)
  const old = join(temp('old'), 'old.pem')
  writeFileSync(old, privateKeyToPem(key), { mode: 0o600 })
  await assert.rejects(importAuthorKey(dir, old, { _hooks: { beforeCommit: plant } }), /already exists/)
  assert.equal(readFileSync(join(dir, KEY_FILE), 'utf8'), planted)
  assert.deepEqual(tmpFiles(dir), [])

  await createAuthorKey(dir, { force: true })
  assert.notEqual(readFileSync(join(dir, KEY_FILE), 'utf8'), planted)
})

test('K2: an existing file at the temporary name is not ours: never removed; no temp left on any failure', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const before = readFileSync(join(dir, KEY_FILE), 'utf8')
  const bystander = join(dir, 'bystander.tmp')
  writeFileSync(bystander, 'not ours', { mode: 0o600 })
  await assert.rejects(createAuthorKey(dir, { force: true, _hooks: { tempName: () => bystander } }))
  assert.equal(readFileSync(bystander, 'utf8'), 'not ours')
  assert.equal(readFileSync(join(dir, KEY_FILE), 'utf8'), before)
  await assert.rejects(createAuthorKey(dir, { force: true, _hooks: { beforeCommit: () => { throw new Error('stop') } } }), /stop/)
  assert.deepEqual(tmpFiles(dir), ['bystander.tmp'])
  assert.equal(readFileSync(join(dir, KEY_FILE), 'utf8'), before)
})

test('K3: the key changed but its status record could not be written: reported apart, with a next step', { skip: !posix }, async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  rmSync(join(dir, META_FILE))
  mkdirSync(join(dir, META_FILE))
  const p = await protectAuthorKey(dir, { passphrase: PASS })
  assert.match(p.recordFailed, /key was changed.*status record could not be written.*mpstudio key show/s)
  assert.equal((await authorKeyInfo(dir)).protected, true)
  const u = await unprotectAuthorKey(dir, { passphrase: PASS })
  assert.ok(u.recordFailed)
  assert.equal((await authorKeyInfo(dir)).protected, false)

  const backup = join(temp('bk'), 'b.json')
  const e = await exportAuthorKey(dir, backup, { backupPassphrase: BACKUP_PASS })
  assert.ok(e.recordFailed)
  assert.ok(existsSync(backup))

  const other = keyFolder()
  await createAuthorKey(other)
  rmSync(join(other, META_FILE))
  mkdirSync(join(other, META_FILE))
  const r = await importAuthorKey(other, backup, { force: true, backupPassphrase: BACKUP_PASS })
  assert.ok(r.recordFailed)
  assert.deepEqual(rawPublicKey(await loadAuthorKey(other)), rawPublicKey(r.key))

  const third = keyFolder()
  mkdirSync(third, { mode: 0o700 })
  mkdirSync(join(third, META_FILE))
  assert.ok((await createAuthorKey(third)).recordFailed)
})

test('K4: reads honour bytesRead; a FIFO as the key file or the import file cannot hang', { skip: !posix }, async () => {
  const chunks = [Buffer.from('ab'), Buffer.from('cd'), Buffer.alloc(0)]
  const fake = { read: async (buf, off) => { const c = chunks.shift(); c.copy(buf, off); return { bytesRead: c.length } } }
  const buf = Buffer.alloc(6)
  assert.equal(await readFully(fake, buf, 0), 4)
  assert.equal(buf.subarray(0, 4).toString(), 'abcd')

  const dir = keyFolder()
  await createAuthorKey(dir)
  rmSync(join(dir, KEY_FILE))
  fifo(join(dir, KEY_FILE))
  const r = inChild(`import { authorKeyInfo } from '${SRC('core/authorkey.js')}'; const i = await authorKeyInfo(${JSON.stringify(dir)}); console.log(JSON.stringify(i))`)
  assert.equal(r.status, 0, r.stderr || 'hung')
  assert.equal(JSON.parse(r.stdout).readable, false)

  const f = join(temp('fifo'), 'in')
  fifo(f)
  const r2 = inChild(`import { importAuthorKey } from '${SRC('core/authorkey.js')}'; try { await importAuthorKey(${JSON.stringify(keyFolder())}, ${JSON.stringify(f)}) } catch (e) { console.log(e.code) }`)
  assert.equal(r2.status, 0, r2.stderr || 'hung')
  assert.equal(r2.stdout.trim(), 'KEY_BACKUP_UNREADABLE')
})

test('K5: import opens the file once and decides from those bytes; the passphrase is asked only for a sealed backup', async () => {
  const src = keyFolder()
  const { key } = await createAuthorKey(src)
  const backup = join(temp('bk'), 'b.json')
  await exportAuthorKey(src, backup, { backupPassphrase: BACKUP_PASS })
  let asked = 0
  const r = await importAuthorKey(keyFolder(), backup, { askBackupPassphrase: async () => { asked++; return BACKUP_PASS } })
  assert.equal(asked, 1)
  assert.deepEqual(rawPublicKey(r.key), rawPublicKey(key))
  const pem = join(temp('pem'), 'k.pem')
  writeFileSync(pem, privateKeyToPem(key), { mode: 0o600 })
  const p = await importAuthorKey(keyFolder(), pem, { askBackupPassphrase: async () => { asked++; return 'x' } })
  assert.equal(p.plaintext, true)
  assert.equal(asked, 1)
  const cli = readFileSync(new URL('../src/cli/mpstudio.mjs', import.meta.url), 'utf8')
  const cmdKey = cli.slice(cli.indexOf('async function cmdKey('), cli.indexOf('async function main('))
  assert.ok(!/readFile\(/.test(cmdKey))
})

test('K6: a backup is published without clobbering, only after read-back; project folders are found by walking up', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const out = temp('out')
  const final = join(out, 'b.json')
  await assert.rejects(exportAuthorKey(dir, final, { backupPassphrase: BACKUP_PASS, _hooks: { beforeCommit: () => writeFileSync(final, 'planted', { mode: 0o600 }) } }), /already exists/)
  assert.equal(readFileSync(final, 'utf8'), 'planted')
  assert.deepEqual(tmpFiles(out), [])
  assert.equal((await authorKeyInfo(dir)).backup, null)
  await assert.rejects(exportAuthorKey(dir, join(out, 'c.json'), { backupPassphrase: BACKUP_PASS, _hooks: { beforeCommit: () => { throw new Error('disk full') } } }), /disk full/)
  assert.ok(!existsSync(join(out, 'c.json')))
  assert.deepEqual(tmpFiles(out), [])

  const project = temp('proj')
  writeFileSync(join(project, 'game.json'), '{}')
  mkdirSync(join(project, 'a', 'b'), { recursive: true })
  await assert.rejects(exportAuthorKey(dir, join(project, 'a', 'b', 'k.json'), { backupPassphrase: BACKUP_PASS }), /game\.json|project/)
  assert.ok(!existsSync(join(project, 'a', 'b', 'k.json')))
})

class FakeTty extends EventEmitter {
  constructor(isRaw) { super(); this.isTTY = true; this.isRaw = isRaw; this.calls = [] }
  setRawMode(v) { this.calls.push(v); this.isRaw = v }
  setEncoding() {}
  resume() {}
  pause() {}
}
const quiet = { write() {} }

test('K7: the terminal goes back to the state it was in; end of input and Ctrl-D cancel; signals cancel', async () => {
  for (const was of [true, false]) {
    const input = new FakeTty(was)
    const p = readSecret('p: ', { input, output: quiet })
    input.emit('data', 'secret1\r')
    assert.equal(await p, 'secret1')
    assert.equal(input.calls.at(-1), was)
  }
  let input = new FakeTty(false)
  let p = readSecret('p: ', { input, output: quiet })
  input.emit('data', 'half')
  input.emit('end')
  await assert.rejects(p, /cancelled/)
  assert.equal(input.calls.at(-1), false)
  input = new FakeTty(true)
  p = readSecret('p: ', { input, output: quiet })
  input.emit('data', 'half\u0004')
  await assert.rejects(p, /cancelled/)
  assert.equal(input.calls.at(-1), true)
  input = new FakeTty(false)
  p = readSecret('p: ', { input, output: quiet })
  input.emit('close')
  await assert.rejects(p, /cancelled/)
  for (const sig of ['SIGINT', 'SIGTERM']) {
    const before = process.listenerCount(sig)
    input = new FakeTty(true)
    p = readSecret('p: ', { input, output: quiet })
    assert.equal(process.listenerCount(sig), before + 1)
    process.emit(sig)
    await assert.rejects(p, /cancelled/)
    assert.equal(input.calls.at(-1), true)
    assert.equal(process.listenerCount(sig), before)
  }
})

test('K8: the length is counted after normalisation; a backup is not a usable key; no file text in errors; unknown fields refused', async () => {
  assert.throws(() => checkPassphrase('é'.repeat(4)), { code: 'KEY_PASSPHRASE_SHORT' })
  checkPassphrase('é'.repeat(8))

  const dir = keyFolder()
  await createAuthorKey(dir, { passphrase: PASS })
  const backup = join(temp('bk'), 'b.json')
  await exportAuthorKey(dir, backup, { passphrase: PASS, backupPassphrase: BACKUP_PASS })
  const file = join(dir, KEY_FILE)
  const good = readFileSync(file, 'utf8')
  writeFileSync(file, readFileSync(backup), { mode: 0o600 })
  const info = await authorKeyInfo(dir)
  assert.equal(info.readable, false)
  assert.match(describeAuthorKey(info).join('\n'), /not readable/)
  await assert.rejects(loadAuthorKey(dir, { passphrase: BACKUP_PASS }), (e) => e.code === 'KEY_WRONG_KIND' || e.code === 'KEY_CORRUPT')

  const o = JSON.parse(good)
  writeFileSync(file, JSON.stringify({ ...o, kind: 'SECRETTEXT' }), { mode: 0o600 })
  await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }), (e) => !e.message.includes('SECRETTEXT'))
  writeFileSync(file, JSON.stringify({ ...o, extra: 'x' }), { mode: 0o600 })
  await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }), { code: 'KEY_CORRUPT' })
  writeFileSync(file, good, { mode: 0o600 })
  await loadAuthorKey(dir, { passphrase: PASS })
})

test('K9: sidecar values are validated; an open key file is not usable; a legacy key has no known fingerprint', { skip: !posix }, async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  const print = fingerprint(rawPublicKey(key))
  const meta = join(dir, META_FILE)
  writeFileSync(meta, JSON.stringify({ version: 1, fingerprint: '\u001b[2JEVIL', lastBackup: { at: 'x', fingerprint: '\u001b[2JEVIL' } }), { mode: 0o600 })
  let info = await authorKeyInfo(dir)
  assert.equal(info.fingerprint, null)
  assert.equal(info.backup, null)
  writeFileSync(meta, JSON.stringify({ version: 1, fingerprint: print, lastBackup: { at: 'yesterday\u001b[2J', fingerprint: print } }), { mode: 0o600 })
  info = await authorKeyInfo(dir)
  assert.equal(info.fingerprint, print)
  assert.equal(info.backup, null)
  assert.deepEqual(await authorKeyRecord(dir), { fingerprint: print, backup: null })

  rmSync(meta)
  assert.match(describeAuthorKey(await authorKeyInfo(dir)).join('\n'), /unknown until it next signs/)

  chmodSync(join(dir, KEY_FILE), 0o644)
  info = await authorKeyInfo(dir)
  assert.equal(info.present, true)
  assert.equal(info.readable, false)
  assert.match(describeAuthorKey(info).join('\n'), /readable by others/)
})

test('K9: a key whose fingerprint was not known before unlocking is shown and confirmed once more, before signing', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  rmSync(join(dir, META_FILE))
  const project = cleanProject()
  const calls = []
  const out = join(temp('out'), 'g.mpsg')
  const r = await exportGame({ projectDir: project, keyFolder: dir, out, confirmNoBackup: async () => true, confirm: async (lines) => { calls.push(lines.join('\n')); return calls.length < 2 } })
  assert.equal(calls.length, 2)
  assert.ok(calls[1].includes(fingerprint(rawPublicKey(key))))
  assert.equal(r.ok, false)
  assert.ok(!existsSync(out))
})

const marker = (name) => join(temp(name), 'ran')
function script(path, markerFile) {
  writeFileSync(path, `#!/bin/sh\necho x > ${markerFile}\necho "4.7.stable"\n`, { mode: 0o755 })
  chmodSync(path, 0o755)
}

test('D1: doctor runs no program: not the Godot named by MPSTUDIO_GODOT, not a godot or ffmpeg on the PATH', { skip: !posix }, async () => {
  const m = marker('m1')
  const bin = temp('bin')
  script(join(bin, 'godot'), m)
  script(join(bin, 'ffmpeg'), m)
  const named = join(temp('named'), 'mygodot')
  script(named, m)
  const cwd = temp('cwd')
  const a = await runDoctor({ env: { PATH: bin, MPSTUDIO_GODOT: named }, cwd, keyFolder: keyFolder() })
  const b = await runDoctor({ env: { PATH: bin }, cwd, keyFolder: keyFolder() })
  assert.equal(existsSync(m), false)
  for (const r of [a, b]) {
    assert.match(r.items.find(i => i.id === 'godot').message, /version not probed \(doctor never runs programs\)/)
    assert.match(r.items.find(i => i.id === 'ffmpeg').message, /not probed/)
  }
  const dirOnly = temp('dirs')
  const notFile = await runDoctor({ env: { PATH: '', MPSTUDIO_GODOT: dirOnly }, cwd, keyFolder: keyFolder() })
  assert.equal(notFile.items.find(i => i.id === 'godot').status, 'warn')
})

test('D2: doctor never opens the key file; the backup status comes from the sidecar alone', { skip: !posix }, async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const meta = readFileSync(join(dir, META_FILE), 'utf8')
  rmSync(join(dir, KEY_FILE))
  fifo(join(dir, KEY_FILE))
  chmod(join(dir, KEY_FILE), 0o600)
  const r = inChild(`import { runDoctor } from '${SRC('core/doctor.js')}'; const r = await runDoctor({ env: { PATH: '' }, cwd: ${JSON.stringify(temp('c'))}, keyFolder: ${JSON.stringify(dir)} }); console.log(JSON.stringify(r.items.filter(i => i.id.startsWith('author-key'))))`)
  assert.equal(r.status, 0, r.stderr || 'hung')
  const items = JSON.parse(r.stdout)
  assert.match(items.find(i => i.id === 'author-key-backup').message, /unknown|shows no backup/)

  const d2 = keyFolder()
  await createAuthorKey(d2)
  const backup = join(temp('bk'), 'b.json')
  await exportAuthorKey(d2, backup, { backupPassphrase: BACKUP_PASS })
  assert.ok(statSync(join(d2, META_FILE)).isFile())
  const yes = (await runDoctor({ env: { PATH: '' }, cwd: temp('c'), keyFolder: d2 })).items.find(i => i.id === 'author-key-backup')
  assert.match(yes.message, /written and verified/)
  rmSync(join(d2, META_FILE))
  const unknown = (await runDoctor({ env: { PATH: '' }, cwd: temp('c'), keyFolder: d2 })).items.find(i => i.id === 'author-key-backup')
  assert.match(unknown.message, /unknown/)
  assert.ok(meta.length > 0)
})
