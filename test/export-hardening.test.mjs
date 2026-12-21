import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { createProject } from '../src/core/create.js'
import { exportGame, keyChangeWarning, rememberSigner, writePackage } from '../src/core/export.js'
import { readHistory, recordExport } from '../src/core/history.js'
import { fingerprintText, plain, wrapped } from '../src/core/terminal.js'
import { chrome, run } from './helpers.mjs'
import { addGenreTag } from './kit-helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const range = (a, b) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`
const UNSAFE = new RegExp(`[${[[0, 9], [11, 31], [0x7f, 0x9f], [0x61c, 0x61c], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2069], [0xfeff, 0xfeff]].map(([a, b]) => range(a, b)).join('')}]`)
const HOSTILE = 'a\nb\u001b[31mred\u001b]0;title\u0007‮evil⁦x⁩\r\u0085\u{e0041}'

async function newGame() {
  const dir = join(temp('game'), 'my-game')
  await createProject({ dir, title: 'My Game', install: false })
  addGenreTag(dir)
  return dir
}

test.after(() => stopEsbuild())

// ---- E3: one sanitiser

test('plain() also removes tag characters, separators and zero-width marks; wrapped() never cuts', () => {
  assert.doesNotMatch(plain(HOSTILE), UNSAFE)
  assert.doesNotMatch(plain(HOSTILE), /[\u{e0000}-\u{e007f}]/u)
  assert.equal(plain('a b᠎c​d'), 'a b c d')
  const long = `/x/${'d'.repeat(300)}/g.mpsg`
  const lines = wrapped(long, 80)
  assert.ok(lines.length > 3 && lines.every(l => l.length <= 82))
  assert.equal(lines.map(l => l.trim()).join(''), long)
})

test('a fingerprint is printed only in its own format', () => {
  assert.equal(fingerprintText('0123 4567 89ab cdef 0123 4567 89ab cdef'), '0123 4567 89ab cdef 0123 4567 89ab cdef')
  assert.equal(fingerprintText(`0123 4567\n${HOSTILE}`), '(unreadable fingerprint)')
  assert.doesNotMatch(keyChangeWarning(HOSTILE, 'x\u001b[2J'), UNSAFE)
  assert.match(keyChangeWarning(HOSTILE, 'zz'), /\(unreadable fingerprint\)/)
})

test('every line export logs or shows is free of terminal tricks, even from hostile game.json fields', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...config, lastSignedBy: HOSTILE, title: `T${HOSTILE}` }))
  const out = join(temp('out'), 'g.mpsg')
  const seen = []
  const r = await exportGame({ projectDir: dir, keyFolder: keys, out, log: (l) => seen.push(l), confirm: async (lines) => { seen.push(...lines); return false } })
  seen.push(String(r.reason))
  for (const line of seen) assert.doesNotMatch(line, UNSAFE, JSON.stringify(line))
  assert.ok(seen.some(l => /\(unreadable fingerprint\)/.test(l)), 'the hostile fingerprint was replaced by a fixed phrase')
})

test('the top-level error printer shows project text without control characters or a forged line', () => {
  const dir = temp('errproj')
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: `bad\nnext: run rm -rf\u001b[2J‮`, title: 't', version: '1', entry: 'index.html' }))
  const r = run(['build', dir])
  assert.equal(r.status, 1)
  assert.doesNotMatch(r.stderr, /[\u0000-\u0009\u000b-\u001a\u001c-\u001f\u007f-\u009f‮]/)
  assert.equal(r.stderr.split('\n').filter(l => l.startsWith('next:')).length, 1, 'one next line, the tool\'s own')
})

// ---- E2: writePackage

test('writePackage: a missing destination folder leaves nothing and says so', async () => {
  const base = temp('wp')
  await assert.rejects(writePackage(join(base, 'nope', 'g.mpsg'), Buffer.from('x'), { replace: false }), /ENOENT/)
  assert.deepEqual(readdirSync(base), [])
})

test('writePackage: a new file is whole or absent, never replaced, and no temp file stays', async () => {
  const base = temp('wp')
  const path = join(base, 'g.mpsg')
  assert.deepEqual(await writePackage(path, Buffer.from('first'), { replace: false }), {})
  assert.deepEqual(readdirSync(base), ['g.mpsg'])
  await assert.rejects(writePackage(path, Buffer.from('second'), { replace: false }), /appeared while exporting/)
  assert.equal(readFileSync(path, 'utf8'), 'first')
  assert.deepEqual(readdirSync(base), ['g.mpsg'])
})

test('writePackage: a file that is not the one the person was shown is not replaced', async () => {
  const base = temp('wp')
  const path = join(base, 'g.mpsg')
  writeFileSync(path, 'shown')
  const s = statSync(path)
  const identity = { dev: s.dev, ino: s.ino, size: s.size, mtimeMs: s.mtimeMs }
  writeFileSync(path, 'something else entirely')
  await assert.rejects(writePackage(path, Buffer.from('new'), { replace: true, identity }), /not the file you were shown/)
  assert.equal(readFileSync(path, 'utf8'), 'something else entirely')
  assert.deepEqual(readdirSync(base), ['g.mpsg'])
  const s2 = statSync(path)
  await writePackage(path, Buffer.from('new'), { replace: true, identity: { dev: s2.dev, ino: s2.ino, size: s2.size, mtimeMs: s2.mtimeMs } })
  assert.equal(readFileSync(path, 'utf8'), 'new')
})

test('the confirmation shows the whole output path and the file name on its own line', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const deep = join(temp('out'), 'd'.repeat(100), 'e'.repeat(100))
  mkdirSync(deep, { recursive: true })
  const out = join(deep, 'game-file.mpsg')
  const shown = []
  await exportGame({ projectDir: dir, keyFolder: keys, out, confirm: async (lines) => { shown.push(...lines); return false } })
  const start = shown.findIndex(l => l.startsWith('output: '))
  const end = shown.findIndex(l => l.startsWith('file name: '))
  assert.ok(start >= 0 && end > start, 'the file name has its own line')
  assert.equal(shown[end], 'file name: game-file.mpsg')
  const path = shown.slice(start, end).map((l, i) => (i === 0 ? l.slice('output: '.length) : l.trim())).join('').replace(/ \(new file\)$/, '')
  assert.equal(path, out)
})

test('a destination replaced after the yes is not overwritten, and nothing is left beside it', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const out = join(temp('out'), 'g.mpsg')
  writeFileSync(out, 'shown to the person')
  await assert.rejects(exportGame({
    projectDir: dir, keyFolder: keys, out, overwrite: true, confirmNoBackup: async () => true,
    confirm: async () => { writeFileSync(out, 'put there after the question, a different size'); return true },
  }), /not the file you were shown/)
  assert.equal(readFileSync(out, 'utf8'), 'put there after the question, a different size')
  assert.deepEqual(readdirSync(dirname(out)), ['g.mpsg'])
})

// ---- E1: what is checked is what is signed

test('a change to the built game between the check and the summary stops the export', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const out = join(temp('out'), 'g.mpsg')
  let touched = false
  const r = await exportGame({
    projectDir: dir, keyFolder: keys, out, confirmNoBackup: async () => true,
    log: (line) => {
      if (!line.startsWith('3/5')) return
      const js = readdirSync(join(dir, 'dist')).find(f => f.endsWith('.js'))
      writeFileSync(join(dir, 'dist', js), `${readFileSync(join(dir, 'dist', js), 'utf8')}\n// added after the check\n`)
      touched = true
    },
    confirm: async () => assert.fail('the person must not be asked about content that was not checked'),
  })
  assert.ok(touched)
  assert.equal(r.ok, false)
  assert.match(r.reason, /the project changed while it was being checked; run export again/)
  assert.equal(existsSync(out), false)
})

// ---- E4: records

test('two exports recorded at once keep both records', async () => {
  const state = join(temp('state'), 's')
  const digest = 'a'.repeat(64)
  await Promise.all(Array.from({ length: 8 }, (_, i) => recordExport('lock-game', { version: `1.0.${i}`, sha256: digest, contentDigest: digest, fingerprint: 'f' }, { folder: state })))
  assert.equal((await readHistory('lock-game', { folder: state })).length, 8)
  assert.deepEqual(readdirSync(state).sort(), ['lock-game.history.json'])
})

test('a stale lock does not block the next export', async () => {
  const state = join(temp('state'), 's')
  mkdirSync(state, { recursive: true, mode: 0o700 })
  const lock = join(state, 'lock-game.history.json.lock')
  writeFileSync(lock, '')
  const old = new Date(Date.now() - 60000)
  utimesSync(lock, old, old)
  const digest = 'b'.repeat(64)
  await recordExport('lock-game', { version: '1', sha256: digest, contentDigest: digest, fingerprint: 'f' }, { folder: state })
  assert.equal((await readHistory('lock-game', { folder: state })).length, 1)
})

test('the state folder must be private, and never inside a project', { skip: process.platform === 'win32' && 'POSIX modes' }, async () => {
  const digest = 'c'.repeat(64)
  const entry = { version: '1', sha256: digest, contentDigest: digest, fingerprint: 'f' }
  const open = temp('open')
  chmodSync(open, 0o755)
  await assert.rejects(recordExport('perm-game', entry, { folder: open }), /other accounts/)
  assert.deepEqual(await readHistory('perm-game', { folder: open }), [])
  const project = temp('proj')
  writeFileSync(join(project, 'game.json'), '{}')
  await assert.rejects(recordExport('perm-game', entry, { folder: join(project, 'state') }), /inside a game project/)
  const outer = temp('outer')
  await assert.rejects(recordExport('perm-game', entry, { folder: join(outer, 'in'), projectDir: outer }), /inside the project/)
  assert.equal(existsSync(join(project, 'state')), false, 'nothing was created in the project')
})

test('the history file is read only as a regular file', async () => {
  const state = temp('state')
  const digest = 'd'.repeat(64)
  await recordExport('read-game', { version: '1', sha256: digest, contentDigest: digest, fingerprint: 'f' }, { folder: state })
  const file = join(state, 'read-game.history.json')
  assert.equal((await readHistory('read-game', { folder: state })).length, 1)
  const other = join(temp('other'), 'h.json')
  writeFileSync(other, readFileSync(file))
  rmSync(file)
  symlinkSync(other, file)
  assert.deepEqual(await readHistory('read-game', { folder: state }), [], 'a link in the place of the file is not read')
})

test('rememberSigner refuses a game.json that is a link, and keeps the fields of the file as they are', async () => {
  const dir = temp('signer')
  const target = join(temp('outside'), 'other.json')
  writeFileSync(target, '{"keep":true}')
  symlinkSync(target, join(dir, 'game.json'))
  await assert.rejects(rememberSigner(dir, '0123 4567 89ab cdef 0123 4567 89ab cdef'), /not a regular file/)
  assert.equal(readFileSync(target, 'utf8'), '{"keep":true}')
  const real = temp('signer2')
  writeFileSync(join(real, 'game.json'), JSON.stringify({ id: 'x', extra: [1, 2] }))
  const print = 'aaaa aaaa aaaa aaaa aaaa aaaa aaaa aaaa'
  await Promise.all([rememberSigner(real, print), rememberSigner(real, print)])
  assert.deepEqual(JSON.parse(readFileSync(join(real, 'game.json'), 'utf8')), { id: 'x', extra: [1, 2], lastSignedBy: print })
  assert.deepEqual(readdirSync(real), ['game.json'])
})
