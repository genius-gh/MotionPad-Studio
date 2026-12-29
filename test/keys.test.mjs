import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyInfo, createAuthorKey, describeAuthorKey, exportAuthorKey, importAuthorKey, KEY_FILE, loadAuthorKey, META_FILE, noteAuthorKey, protectAuthorKey, unprotectAuthorKey } from '../src/core/authorkey.js'
import { exportGame } from '../src/core/export.js'
import { fingerprint, privateKeyToPem, rawPublicKey, signManifest, verifyManifestSig } from '../src/core/keys.js'
import { askNewPassphrase } from '../src/cli/secret.mjs'
import { projectStatus } from '../src/core/project-check.js'
import { cleanProject, MP, run } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const PASS = 'correct horse battery'
const BACKUP_PASS = 'another long passphrase'
const BODY = (pem) => pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')

async function withPlatform(platform, fn) {
  const real = Object.getOwnPropertyDescriptor(process, 'platform')
  Object.defineProperty(process, 'platform', { value: platform })
  try { return await fn() } finally { Object.defineProperty(process, 'platform', real) }
}

test('protect, sign and verify; wrong passphrase and a missing one are different errors', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  const pem = privateKeyToPem(key)
  assert.equal((await authorKeyInfo(dir)).protected, false)
  await protectAuthorKey(dir, { passphrase: PASS })
  const info = await authorKeyInfo(dir)
  assert.equal(info.protected, true)
  assert.equal(info.fingerprint, fingerprint(rawPublicKey(key)))
  const stored = readFileSync(join(dir, KEY_FILE), 'utf8')
  assert.ok(!stored.includes(BODY(pem).slice(10, 40)) && !stored.includes('BEGIN'))
  // Windows reports 0666 for every file; the product calls permissions 'not verified' there (tested below).
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, KEY_FILE)).mode & 0o777, 0o600)

  await assert.rejects(loadAuthorKey(dir), { code: 'KEY_PASSPHRASE_REQUIRED' })
  await assert.rejects(loadAuthorKey(dir, { passphrase: 'not the passphrase' }), { code: 'KEY_WRONG_PASSPHRASE' })
  const opened = await loadAuthorKey(dir, { passphrase: PASS })
  const sig = signManifest(Buffer.from('{"a":1}'), opened)
  const ok = verifyManifestSig(sig, Buffer.from('{"a":1}'))
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.publicKey, rawPublicKey(key))

  await assert.rejects(protectAuthorKey(dir, { passphrase: 'newer passphrase' }), { code: 'KEY_PASSPHRASE_REQUIRED' })
  await protectAuthorKey(dir, { passphrase: 'newer passphrase', currentPassphrase: PASS })
  await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }), { code: 'KEY_WRONG_PASSPHRASE' })
  await unprotectAuthorKey(dir, { passphrase: 'newer passphrase' })
  assert.equal((await authorKeyInfo(dir)).protected, false)
  assert.deepEqual(rawPublicKey(await loadAuthorKey(dir)), rawPublicKey(key))
  await assert.rejects(protectAuthorKey(dir, { passphrase: 'short' }), { code: 'KEY_PASSPHRASE_SHORT' })
})

test('a damaged key file is reported as damaged, never as a wrong passphrase', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir, { passphrase: PASS })
  const file = join(dir, KEY_FILE)
  const good = readFileSync(file, 'utf8')
  const o = JSON.parse(good)
  const flip = (s) => `${s[0] === 'A' ? 'B' : 'A'}${s.slice(1)}`
  for (const [name, text] of [
    ['flipped ciphertext', JSON.stringify({ ...o, ct: flip(o.ct) })],
    ['flipped tag', JSON.stringify({ ...o, tag: flip(o.tag) })],
    ['changed parameter', JSON.stringify({ ...o, N: 16384 })],
    ['truncated', good.slice(0, good.length >> 1)],
    ['garbage', 'hello'],
    ['empty', ''],
  ]) {
    writeFileSync(file, text, { mode: 0o600 })
    await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }), { code: 'KEY_CORRUPT' }, name)
    const info = await authorKeyInfo(dir)
    assert.equal(info.present, true, name)
    assert.equal(info.readable, false, name)
    assert.match(describeAuthorKey(info).join('\n'), /not readable/)
  }
  writeFileSync(file, good, { mode: 0o600 })
  await loadAuthorKey(dir, { passphrase: PASS })
})

test('encrypted backup round trip, sidecar, and the old plaintext format warns', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir, { passphrase: PASS })
  const print = fingerprint(rawPublicKey(key))
  assert.equal((await authorKeyInfo(dir)).backup, null)
  const backup = join(temp('bk'), 'backup.json')
  await assert.rejects(exportAuthorKey(dir, backup, { passphrase: PASS }), { code: 'KEY_PASSPHRASE_SHORT' })
  await assert.rejects(exportAuthorKey(dir, backup, { backupPassphrase: BACKUP_PASS }), { code: 'KEY_PASSPHRASE_REQUIRED' })
  await exportAuthorKey(dir, backup, { passphrase: PASS, backupPassphrase: BACKUP_PASS })
  if (process.platform !== 'win32') assert.equal(statSync(backup).mode & 0o777, 0o600)
  const text = readFileSync(backup, 'utf8')
  assert.ok(!text.includes('BEGIN') && !text.includes(BODY(privateKeyToPem(key)).slice(10, 40)))

  const meta = readFileSync(join(dir, META_FILE), 'utf8')
  const parsed = JSON.parse(meta)
  assert.equal(parsed.lastBackup.fingerprint, print)
  assert.ok(!Number.isNaN(Date.parse(parsed.lastBackup.at)))
  assert.ok(!meta.includes(backup) && !meta.includes('backup.json') && !meta.includes('PRIVATE'))
  const info = await authorKeyInfo(dir)
  assert.equal(info.backup.at, parsed.lastBackup.at)
  assert.match(describeAuthorKey(info).join('\n'), /backed up: yes \(/)

  const other = keyFolder()
  await assert.rejects(importAuthorKey(other, backup), { code: 'KEY_PASSPHRASE_REQUIRED' })
  await assert.rejects(importAuthorKey(other, backup, { backupPassphrase: 'wrong wrong wrong' }), { code: 'KEY_BACKUP_UNREADABLE', message: 'cannot open the backup; check the file and the passphrase' })
  assert.equal(existsSync(join(other, KEY_FILE)), false)
  const r = await importAuthorKey(other, backup, { backupPassphrase: BACKUP_PASS })
  assert.equal(r.plaintext, false)
  assert.equal((await authorKeyInfo(other)).fingerprint, print)
  assert.equal((await authorKeyInfo(other)).protected, false)
  assert.deepEqual(rawPublicKey(await loadAuthorKey(other)), rawPublicKey(key))
  await assert.rejects(importAuthorKey(other, backup, { backupPassphrase: BACKUP_PASS }), /already exists/)

  const damaged = join(temp('bk'), 'damaged.json')
  writeFileSync(damaged, text.replace(/"ct": "(.)/, (_, first) => `"ct": "${first === '_' ? 'A' : '_'}`))
  await assert.rejects(importAuthorKey(keyFolder(), damaged, { backupPassphrase: BACKUP_PASS }), { code: 'KEY_BACKUP_UNREADABLE' })

  const old = join(temp('bk'), 'old.pem')
  writeFileSync(old, privateKeyToPem(key))
  const third = keyFolder()
  const imported = await importAuthorKey(third, old, { passphrase: PASS })
  assert.equal(imported.plaintext, true)
  assert.equal((await authorKeyInfo(third)).backup, null)
  assert.equal((await authorKeyInfo(third)).protected, true)

  // a replaced key forgets the backup of the old one
  await createAuthorKey(dir, { force: true })
  assert.equal((await authorKeyInfo(dir)).backup, null)
})

test('the backup is refused inside a repository or a project folder', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const repo = temp('repo')
  mkdirSync(join(repo, '.git'))
  await assert.rejects(exportAuthorKey(dir, join(repo, 'b.json'), { backupPassphrase: BACKUP_PASS }), /inside the git repository/)
  const project = temp('project')
  await assert.rejects(exportAuthorKey(dir, join(project, 'sub', 'b.json'), { backupPassphrase: BACKUP_PASS, projectDirs: [project] }), /inside the project folder/)
  assert.equal((await authorKeyInfo(dir)).backup, null)
})

const hostIsWindows = process.platform === 'win32'

test('permissions: POSIX rejects an open key, Windows is not judged by mode bits', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir)
  const { chmodSync } = await import('node:fs')
  chmodSync(join(dir, KEY_FILE), 0o644)
  if (process.platform !== 'win32') {
    await assert.rejects(loadAuthorKey(dir), /readable by others/)
    assert.equal((await authorKeyInfo(dir)).permissions, 'too open')
  }
  await withPlatform('win32', async () => {
    await loadAuthorKey(dir)
    const info = await authorKeyInfo(dir)
    assert.equal(info.permissions, 'not verified on this platform')
    assert.match(describeAuthorKey(info).join('\n'), /file permissions: not verified on this platform/)
  })
  // Inside withPlatform the stub hides the host: on a real Windows host the file system has no mode bits to judge, whatever the stub says.
  if (!hostIsWindows) {
    await withPlatform('linux', async () => { await assert.rejects(loadAuthorKey(dir), /readable by others/) })
  }
})

test('status shows the key, protection and backup state and nothing secret', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir, { passphrase: PASS })
  const project = cleanProject()
  const status = await projectStatus(project, { keyFolder: dir })
  assert.equal(status.authorKeyPresent, true)
  const lines = describeAuthorKey(status.authorKey)
  assert.match(lines.join('\n'), /fingerprint ([0-9a-f]{4} ){7}[0-9a-f]{4}/)
  assert.match(lines.join('\n'), /passphrase: protected/)
  assert.match(lines.join('\n'), /backed up: never\nIf the key is lost .* mpstudio key backup \(it opens a page\)/)
  await exportAuthorKey(dir, join(temp('bk'), 'b.json'), { passphrase: PASS, backupPassphrase: BACKUP_PASS })
  const after = await projectStatus(project, { keyFolder: dir })
  const all = JSON.stringify(after) + describeAuthorKey(after.authorKey).join('\n')
  assert.match(all, /backed up: yes/)
  for (const secret of [PASS, BACKUP_PASS, BODY(privateKeyToPem(key)).slice(10, 40), 'PRIVATE KEY', dir]) assert.ok(!all.includes(secret))

  const none = await projectStatus(project, { keyFolder: keyFolder() })
  assert.equal(none.authorKeyPresent, false)
  assert.match(describeAuthorKey(none.authorKey)[0], /none/)

  const r = run(['status', project], { MPSTUDIO_KEY_DIR: dir })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /author key: present, fingerprint/)
  assert.match(r.stdout, /passphrase: protected/)
  assert.match(r.stdout, /backed up: yes \(/)
  assert.ok(!r.stdout.includes(PASS) && !r.stdout.includes(BODY(privateKeyToPem(key)).slice(10, 40)))
})

test('export: a protected key asks for its passphrase (three tries), an unbacked key asks for a confirmation', async () => {
  const dir = keyFolder()
  await createAuthorKey(dir, { passphrase: PASS })
  const project = cleanProject()
  const out = join(temp('out'), 'g.mpsg')
  await assert.rejects(exportGame({ projectDir: project, keyFolder: dir, out, confirm: async () => true }), { code: 'KEY_PASSPHRASE_REQUIRED' })
  let tries = 0
  await assert.rejects(exportGame({ projectDir: project, keyFolder: dir, out, confirm: async () => true, askPassphrase: async () => { tries++; return 'wrong wrong wrong' } }), { code: 'KEY_WRONG_PASSPHRASE' })
  assert.equal(tries, 3)

  let warned = null
  const declined = await exportGame({ projectDir: project, keyFolder: dir, out, confirm: async () => true, askPassphrase: async () => PASS, confirmNoBackup: async (l) => { warned = l; return false } })
  assert.equal(declined.ok, false)
  assert.match(declined.reason, /back the key up/)
  assert.match(warned.join('\n'), /never been backed up/)
  assert.match(warned.join('\n'), /mpstudio key export/)

  await exportAuthorKey(dir, join(temp('bk'), 'b.json'), { passphrase: PASS, backupPassphrase: BACKUP_PASS })
  let asked = false
  const again = await exportGame({ projectDir: project, keyFolder: dir, out: join(temp('out'), 'g2.mpsg'), confirm: async () => true, askPassphrase: async () => PASS, confirmNoBackup: async () => { asked = true; return false } })
  assert.equal(again.ok, true)
  assert.equal(asked, false)

  // without a terminal to ask (the agent tool route) the warning travels as a notice
  const plain = keyFolder()
  await createAuthorKey(plain)
  const notice = await exportGame({ projectDir: project, keyFolder: plain, out: join(temp('out'), 'g3.mpsg'), confirm: async () => true })
  assert.equal(notice.ok, true)
  assert.match(notice.notices.join('\n'), /never been backed up/)
})

test('passphrase entry: asked twice, mismatch changes nothing, empty means none only when optional', async () => {
  const answers = (...a) => async () => a.shift()
  assert.equal(await askNewPassphrase('x', { read: answers('abcdefgh', 'abcdefgh') }), 'abcdefgh')
  await assert.rejects(askNewPassphrase('x', { read: answers('abcdefgh', 'abcdefgX') }), /not the same/)
  assert.equal(await askNewPassphrase('x', { optional: true, read: answers('') }), undefined)
})

test('the key commands that change or move the key do not ask on the terminal without one and print no secret', () => {
  const dir = keyFolder()
  for (const args of [['key', 'protect'], ['key', 'unprotect'], ['key', 'export', join(temp('x'), 'b.json')], ['key', 'import', join(temp('x'), 'b.json')]]) {
    const r = run([...args, '--wait', '1'], { MPSTUDIO_KEY_DIR: dir, MPSTUDIO_PASSPHRASE: PASS }, '')
    assert.notEqual(r.status, 0, args.join(' '))
    assert.doesNotMatch(r.stdout + r.stderr, /assphrase: /, 'no terminal prompt')
    assert.ok(!(r.stdout + r.stderr).includes(PASS))
  }
})

test('status takes the fingerprint from the sidecar and does not parse the private key', async () => {
  const dir = keyFolder()
  const { key } = await createAuthorKey(dir)
  const print = fingerprint(rawPublicKey(key))
  const file = join(dir, KEY_FILE)
  const real = readFileSync(file, 'utf8')
  writeFileSync(file, `${'-'.repeat(5)}BEGIN PRIVATE KEY${'-'.repeat(5)}\nnot a key at all\n`, { mode: 0o600 })
  assert.equal((await authorKeyInfo(dir)).fingerprint, print)
  await assert.rejects(loadAuthorKey(dir), { code: 'KEY_CORRUPT' })
  writeFileSync(file, real, { mode: 0o600 })
  const { rmSync } = await import('node:fs')
  rmSync(join(dir, META_FILE))
  const legacy = await authorKeyInfo(dir)
  assert.equal(legacy.present && legacy.readable, true)
  assert.equal(legacy.fingerprint, null)
  assert.match(describeAuthorKey(legacy).join('\n'), /unknown until it next signs/)
  await noteAuthorKey(dir, await loadAuthorKey(dir))
  assert.equal((await authorKeyInfo(dir)).fingerprint, print)
})

test('file handling: private folder required, links refused, backup created owner-only, failed conversions keep the original', { skip: process.platform === 'win32' && 'POSIX modes' }, async () => {
  const dir = keyFolder()
  await createAuthorKey(dir, { passphrase: PASS })
  const file = join(dir, KEY_FILE)
  const original = readFileSync(file)

  const backupDir = temp('bk')
  const backup = join(backupDir, 'b.json')
  await exportAuthorKey(dir, backup, { passphrase: PASS, backupPassphrase: BACKUP_PASS })
  assert.equal(statSync(backup).mode & 0o777, 0o600)
  assert.deepEqual(readdirSync(dir).sort(), [META_FILE, KEY_FILE].sort())
  const shared = temp('shared')
  chmodSync(shared, 0o777)
  await assert.rejects(exportAuthorKey(dir, join(shared, 'b.json'), { passphrase: PASS, backupPassphrase: BACKUP_PASS }), /can be written by other users/)
  assert.equal(existsSync(join(shared, 'b.json')), false)

  // a failed conversion (the folder cannot take a new file) leaves the original byte for byte
  chmodSync(dir, 0o500)
  try {
    await assert.rejects(unprotectAuthorKey(dir, { passphrase: PASS }))
    await assert.rejects(protectAuthorKey(dir, { passphrase: 'newer passphrase', currentPassphrase: PASS }))
  } finally { chmodSync(dir, 0o700) }
  assert.deepEqual(readFileSync(file), original)
  await assert.rejects(unprotectAuthorKey(dir, { passphrase: 'wrong wrong wrong' }), { code: 'KEY_WRONG_PASSPHRASE' })
  assert.deepEqual(readFileSync(file), original)
  assert.deepEqual(readdirSync(dir).sort(), [META_FILE, KEY_FILE].sort())

  chmodSync(dir, 0o755)
  await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }), /accessible to others.*chmod 700/)
  chmodSync(dir, 0o700)

  const { symlinkSync, renameSync } = await import('node:fs')
  renameSync(file, `${file}.real`)
  symlinkSync(`${file}.real`, file)
  await assert.rejects(loadAuthorKey(dir, { passphrase: PASS }))
  assert.equal((await authorKeyInfo(dir)).readable, false)
})

test('the notice after creating a key says whether it has a passphrase', async () => {
  const { keyCreatedNotice } = await import('../src/handoff/flows.js')
  assert.match(keyCreatedNotice('aa'), /It has no passphrase/)
  const protectedText = keyCreatedNotice('aa', { passphrase: true })
  assert.doesNotMatch(protectedText, /no passphrase|key protect/)
  assert.match(protectedText, new RegExp(`protected by the passphrase you chose.*${MP} key backup`))
  assert.match(keyCreatedNotice('aa', { passphrase: true, terminal: true }), /mpstudio key export <file>/)
})
