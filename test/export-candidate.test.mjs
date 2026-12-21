import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { createProject } from '../src/core/create.js'
import { candidateDigest, exportGame, plain } from '../src/core/export.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome } from './helpers.mjs'
import { addGenreTag } from './kit-helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const PASS = 'a throwaway passphrase'

async function newGame() {
  const dir = join(temp('game'), 'my-game')
  await createProject({ dir, title: 'My Game', install: false })
  addGenreTag(dir)
  return dir
}

test.after(() => stopEsbuild())

test('plain() removes line breaks, escapes and direction marks from project text', () => {
  assert.equal(plain('a\nb\r\nc\u001b[2Jd\u0007e‮f g'), 'a b c [2Jd e f g')
  assert.equal(plain('x'.repeat(500)).length, 203)
  assert.notEqual(candidateDigest({ files: [{ path: 'a' }] }, new Map([['a', Buffer.from('1')]])), candidateDigest({ files: [{ path: 'a' }] }, new Map([['a', Buffer.from('2')]])))
})

test('the key is opened only after the person has seen the summary and said yes', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys, { passphrase: PASS })
  const dir = await newGame()
  const order = []
  const shown = []
  const out = join(temp('out'), 'g.mpsg')
  const declined = await exportGame({
    projectDir: dir, keyFolder: keys, out,
    askPassphrase: async () => { order.push('passphrase'); return PASS },
    confirm: async (lines) => { order.push('confirm'); shown.push(...lines); return false },
  })
  assert.deepEqual([declined.ok, declined.reason], [false, 'cancelled'])
  assert.deepEqual(order, ['confirm'], 'declining never opens the key')
  assert.equal(existsSync(out), false)
  const summary = shown.join('\n')
  assert.match(summary, /My Game \(my-game\) 0\.1\.0: \d+ files, [\d.]+ MiB unpacked/)
  assert.match(summary, /content digest: [0-9a-f]{64}/)
  assert.match(summary, /cover: .*; tags: arcade/)
  assert.ok(summary.includes(`output: ${out} (new file)`))

  order.length = 0
  shown.length = 0
  const r = await exportGame({
    projectDir: dir, keyFolder: keys, out, confirmNoBackup: async () => true,
    askPassphrase: async () => { order.push('passphrase'); return PASS },
    confirm: async (lines) => { order.push('confirm'); shown.push(...lines); return true },
  })
  assert.equal(r.ok, true)
  assert.deepEqual(order, ['confirm', 'passphrase'])
  assert.equal(shown.join('\n').match(/content digest: ([0-9a-f]{64})/)[1], r.contentDigest)
  assert.equal(readPackage(readFileSync(out)).ok, true)
})

test('an existing output is not replaced without --overwrite and a yes, and nothing is built first', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const out = join(temp('out'), 'g.mpsg')
  writeFileSync(out, 'precious')
  const log = []
  const refused = await exportGame({ projectDir: dir, keyFolder: keys, out, confirm: async () => assert.fail('asked'), log: (l) => log.push(l) })
  assert.equal(refused.ok, false)
  assert.match(refused.reason, /already exists.*--overwrite/)
  assert.deepEqual(log, [])
  assert.equal(readFileSync(out, 'utf8'), 'precious')

  const seen = []
  const no = await exportGame({ projectDir: dir, keyFolder: keys, out, overwrite: true, confirm: async (lines, o) => { seen.push(lines.join('\n'), o); return false } })
  assert.equal(no.reason, 'cancelled')
  assert.match(seen[0], /EXISTS and will be replaced/)
  assert.equal(seen[1].replace, true)
  assert.equal(seen[1].summary.replacing, true, 'the structured summary says the file is replaced')
  assert.equal(readFileSync(out, 'utf8'), 'precious')

  const yes = await exportGame({ projectDir: dir, keyFolder: keys, out, overwrite: true, confirmNoBackup: async () => true, confirm: async () => true })
  assert.equal(yes.ok, true)
  assert.equal(readPackage(readFileSync(out)).ok, true)
})

test('project text cannot break up or repaint the confirmation', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...config, title: 'Fun\nsigning key: 0000\u001b[2J‮' }))
  const shown = []
  const r = await exportGame({ projectDir: dir, keyFolder: keys, out: join(temp('out'), 'g.mpsg'), confirm: async (lines) => { shown.push(...lines); return false } })
  if (r.reason !== 'cancelled') { assert.match(r.errors?.join('\n') ?? r.reason, /title/); return }
  for (const line of shown) assert.doesNotMatch(line, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮]/)
  assert.equal(shown.filter(l => l.startsWith('signing key: ')).length, 1)
})

test('the package is kept when game.json cannot record the signing key, and the result says so', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = await newGame()
  const outside = join(temp('outside'), 'other.json')
  writeFileSync(outside, '{"keep":true}')
  const out = join(temp('out'), 'g.mpsg')
  const r = await exportGame({
    projectDir: dir, keyFolder: keys, out, confirmNoBackup: async () => true,
    confirm: async () => { rmSync(join(dir, 'game.json')); symlinkSync(outside, join(dir, 'game.json')); return true },
  })
  assert.equal(r.ok, true)
  assert.match(r.recordFailed, /not a regular file/)
  assert.ok(r.notices.some(n => /package was written, but game\.json could not record/.test(n)))
  assert.equal(readPackage(readFileSync(out)).ok, true)
  assert.equal(readFileSync(outside, 'utf8'), '{"keep":true}', 'nothing was written through the link')
  assert.equal(existsSync(`${out}.tmp`), false)
})
