import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey, META_FILE } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { exportGame } from '../src/core/export.js'
import { exportFlow } from '../src/handoff/flows.js'
import { unattendedPrompts } from '../src/handoff/prompts.js'
import { readPackage } from '../src/core/zip-read.js'
import { answer, chrome, cleanProject, pageOf, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-af-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })

test.after(() => stopEsbuild())

test('export without a terminal and without a key makes a key, writes the package, prints the next steps and never overwrites', { skip }, () => {
  const env = envFor()
  const dir = cleanProject()
  const first = run(['export', dir], env, '')
  assert.equal(first.status, 0, first.stderr + first.stdout)
  assert.ok(existsSync(join(env.MPSTUDIO_KEY_DIR, 'author-ed25519.pem')), 'the key was created in the key folder')
  assert.match(first.stdout, /^exported: clean\.mpsg$/m)
  assert.match(first.stdout, /notice: An author key was created .*mpstudio key backup/)
  assert.doesNotMatch(first.stdout, /key export/)
  assert.match(first.stdout, /next: Upload clean\.mpsg yourself on a compatible publishing service/)
  assert.match(first.stdout, /next: .*mpstudio pair clean\.mpsg/)
  assert.ok(!/waiting-for-person/.test(first.stdout), 'no page was needed')
  for (const text of [first.stdout, first.stderr]) assert.ok(!text.includes(env.MPSTUDIO_KEY_DIR) && !text.includes(tmpdir()), 'no folder path in agent-facing output')
  const before = readFileSync(join(dir, 'clean.mpsg'))
  assert.equal(readPackage(before).ok, true)

  const second = run(['export', dir], env, '')
  assert.equal(second.status, 0, second.stderr)
  assert.match(second.stdout, /^exported: clean-2\.mpsg$/m)
  assert.match(second.stdout, /clean\.mpsg already exists and was not replaced/)
  assert.deepEqual(readFileSync(join(dir, 'clean.mpsg')), before)
  assert.equal(readPackage(readFileSync(join(dir, 'clean-2.mpsg'))).ok, true)

  const json = run(['export', dir, '--json'], env, '')
  assert.equal(json.status, 0, json.stderr)
  const doc = JSON.parse(json.stdout)
  assert.equal(doc.ok, true)
  assert.equal(doc.file, 'clean-3.mpsg')
  assert.match(doc.sha256, /^[0-9a-f]{64}$/)
  assert.ok(doc.next.upload && doc.next.pair)
})

test('exportFlow with overwrite replaces the named file once the person confirms on the page, and says nothing about renaming', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = cleanProject()
  const out = join(dir, 'g.mpsg')
  writeFileSync(out, 'old')
  const asked = []
  const r = await exportFlow({ projectDir: dir, keyFolder: keys, stateFolder: temp('state'), out, overwrite: true, openBrowser: false, onWaiting: async ({ what, url }) => { asked.push(what); assert.equal((await answer(pageOf(url), { replace: true })).status, 200) } })
  assert.equal(r.ok, true)
  assert.deepEqual(asked, ['replace'])
  assert.equal(r.file, 'g.mpsg')
  assert.equal(readPackage(readFileSync(out)).ok, true)
  assert.ok(!r.notices.some((n) => /already exists/.test(n)))
  assert.equal(r.pageOpened, false)
})

test('unattended export stops when the key was not the one the summary showed, and writes nothing', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = cleanProject()
  const out = join(temp('out'), 'g.mpsg')
  const prompts = unattendedPrompts({ keyFolder: keys, openBrowser: false })
  const swapped = await exportGame({
    projectDir: dir, keyFolder: keys, stateFolder: temp('state'), out,
    confirm: async (lines, options) => {
      const yes = await prompts.confirm(lines, options)
      await createAuthorKey(keys, { force: true })
      return yes
    },
    askPassphrase: prompts.askPassphrase,
    confirmNoBackup: prompts.confirmNoBackup,
  })
  assert.equal(swapped.ok, false)
  assert.match(swapped.reason, /the key that opened is not the one that was shown/)
  assert.equal(existsSync(out), false)

  // A key whose fingerprint was not on record when the summary was shown: the second confirmation is refused.
  const other = join(temp('keys'), 'k')
  await createAuthorKey(other)
  rmSync(join(other, META_FILE), { force: true })
  const r = await exportFlow({ projectDir: dir, keyFolder: other, stateFolder: temp('state'), out, openBrowser: false })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'stopped')
  assert.match(r.message, /key that opened was not the one shown/)
  assert.equal(existsSync(out), false)
  assert.ok(r.notices.some((n) => /Signing stopped/.test(n)))
})

test('the confirmation passes the summary as separate fields', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  let seen
  await exportGame({ projectDir: cleanProject(), keyFolder: keys, stateFolder: temp('state'), out: join(temp('out'), 'g.mpsg'), confirm: async (_lines, options) => { seen = options.summary; return false } })
  assert.equal(seen.id, 'clean')
  assert.equal(seen.version, '0.1.0')
  assert.equal(seen.output, 'g.mpsg')
  assert.ok(Number.isInteger(seen.files) && Number.isInteger(seen.sizeBytes))
  assert.deepEqual(seen.tags, ['arcade'])
  assert.equal(seen.replacing, false)
})
