import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { readPackage } from '../src/core/zip-read.js'
import { answer, chrome, cleanProject, pageOf, request, spawnCli } from './helpers.mjs'

// The page opens after the build and both checks of the game, which take over a minute on a busy computer.
const CHECKED_MS = 240000

const skip = chrome ? false : 'no system Chrome'
const PASS = 'a throwaway passphrase for the page'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-afp-${name}-`))
const state = async (page) => JSON.parse((await request(page, { path: '/api/state', token: true })).text)

test.after(() => stopEsbuild())

async function protectedSetup() {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys, { passphrase: PASS })
  return { env: { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: temp('state') }, dir: cleanProject(), keys }
}

const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]))
const waitingUrl = (line) => line.slice(line.indexOf('http'))

test('a protected key: the waiting line comes first, the passphrase is typed on the page only, and the export completes', { skip }, async () => {
  const { env, dir } = await protectedSetup()
  const cli = spawnCli(['export', dir], env)
  try {
    const line = await cli.waitFor(/^waiting-for-person: passphrase; open this page in a browser: http:\/\/127\.0\.0\.1:\d+\/#t=/, CHECKED_MS)
    assert.equal(cli.child.exitCode, null, 'the line is printed while the command still waits')
    const page = pageOf(waitingUrl(line))
    const shown = await state(page)
    assert.equal(shown.kind, 'passphrase')
    assert.equal(shown.summary.id, 'clean')
    assert.equal(shown.summary.output, 'clean.mpsg')
    assert.equal(JSON.parse((await answer(page, { passphrase: 'not it' })).text).error, 'wrong')
    assert.equal((await answer(page, { passphrase: PASS })).status, 200)
    for (let i = 0; i < 100; i++) {
      const s = await state(page).catch(() => null)
      if (!s || s.final) break
      await new Promise((r) => setTimeout(r, 200))
    }
    assert.equal(await cli.exited, 0, cli.err() + cli.out())
    assert.match(cli.out(), /^exported: clean\.mpsg$/m)
    assert.match(cli.out(), /^next: Upload clean\.mpsg yourself/m)
    assert.ok(!/An author key was created/.test(cli.out()), 'the key already existed')
  } finally { cli.child.kill() }
  const bytes = readFileSync(join(dir, 'clean.mpsg'))
  assert.equal(readPackage(bytes).ok, true)
  for (const text of [cli.out(), cli.err(), bytes.toString('latin1'), ...filesUnder(env.MPSTUDIO_STATE_DIR).map((f) => readFileSync(f, 'latin1'))]) {
    assert.ok(!text.includes(PASS) && !text.includes('not it'))
  }
})

test('three wrong passphrases end the export as cancelled and write nothing', { skip }, async () => {
  const { env, dir } = await protectedSetup()
  const cli = spawnCli(['export', dir], env)
  try {
    const page = pageOf(waitingUrl(await cli.waitFor(/^waiting-for-person: passphrase; /, CHECKED_MS)))
    for (let i = 0; i < 3; i++) await answer(page, { passphrase: `wrong ${i}` })
    assert.equal(await cli.exited, 3)
    assert.match(cli.out(), /export stopped: cancelled: too many wrong passphrases/)
  } finally { cli.child.kill() }
  assert.equal(existsSync(join(dir, 'clean.mpsg')), false)
})

test('--wait 1 ends the export with the timeout code and the page is gone', { skip }, async () => {
  const { env, dir } = await protectedSetup()
  const cli = spawnCli(['export', dir, '--wait', '1'], env)
  try {
    const page = pageOf(waitingUrl(await cli.waitFor(/^waiting-for-person: passphrase; /, CHECKED_MS)))
    assert.equal(await cli.exited, 4)
    assert.match(cli.out(), /export stopped: nobody answered/)
    await assert.rejects(request(page, { path: '/' }))
  } finally { cli.child.kill() }
  assert.equal(existsSync(join(dir, 'clean.mpsg')), false)
})

test('with --json the waiting line goes to stderr and stdout stays one document', { skip }, async () => {
  const { env, dir } = await protectedSetup()
  const cli = spawnCli(['export', dir, '--json', '--wait', '1'], env)
  assert.equal(await cli.exited, 4)
  assert.match(cli.err(), /^waiting-for-person: passphrase; /m)
  const doc = JSON.parse(cli.out())
  assert.equal(doc.ok, false)
  assert.equal(doc.reason, 'timeout')
  assert.ok(statSync(env.MPSTUDIO_KEY_DIR).isDirectory())
})
