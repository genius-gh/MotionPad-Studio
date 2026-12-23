// What a coding agent run headless (Claude Code -p, Codex exec) meets: a preview it started in
// the background, a sandbox that refuses local listening, the listing warnings, how long a page
// for the person lives, and which backup command it is told about.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { explainError } from '../src/core/findings.js'
import { LISTING_FORMAT, listingValueFindings } from '../src/core/listing-rules.js'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { keyCreatedNotice, keyReplacedNotice, leftToDo } from '../src/handoff/flows.js'
import { CLI, cleanEnv, cleanProject, connectMcp, MP, run, spawnCli } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-hosts-${name}-`))
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const skill = (name) => readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), 'utf8')

test('a preview started without a terminal names its stop command, and preview --stop ends it', async () => {
  const dir = cleanProject()
  const cli = spawnCli(['preview', dir, '--no-build'])
  try {
    await cli.waitFor(/^open http:\/\/127\.0\.0\.1:\d+/)
    await cli.waitFor(/preview .*--stop/)
    const stopped = run(['preview', dir, '--stop'])
    assert.equal(stopped.status, 0, stopped.stderr)
    assert.match(stopped.stdout, /^preview stopped/m)
    const code = await Promise.race([cli.exited, sleep(10000).then(() => 'still running')])
    assert.notEqual(code, 'still running', 'the preview process ended')
    const again = run(['preview', dir, '--stop'])
    assert.equal(again.status, 0, again.stderr)
    assert.match(again.stdout, /no preview was running/)
  } finally {
    cli.child.kill()
    await cli.exited
  }
})

test('the skills that start a preview tell a one-shot run to stop it before finishing', () => {
  for (const name of ['motionpad-game', 'webgl-game', 'godot-game', 'playtest-and-check']) {
    const text = skill(name)
    assert.match(text, /preview <dir> --stop/, name)
    assert.match(text, /one-shot|headless/, name)
  }
})

test('a listen the environment refuses is reported as a sandbox block, not as something doctor finds', () => {
  for (const code of ['EPERM', 'EACCES']) {
    const error = Object.assign(new Error(`listen ${code}: operation not permitted 127.0.0.1`), { code, syscall: 'listen', address: '127.0.0.1' })
    const r = explainError(error)
    assert.equal(r.code, 'E_LISTEN_BLOCKED', code)
    assert.match(r.next, /sandbox/)
    assert.match(r.next, /MCP/)
    assert.doesNotMatch(r.next, /Run `mpstudio doctor`/)
  }
  assert.equal(explainError(Object.assign(new Error('open EPERM: x'), { code: 'EPERM', syscall: 'open' })).code, 'E_INTERNAL')
})

test('playtest in a sandbox that forbids listening says so (macOS sandbox-exec)', { skip: !existsSync('/usr/bin/sandbox-exec') && 'needs /usr/bin/sandbox-exec' }, () => {
  const dir = cleanProject()
  const r = spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network-bind)', process.execPath, CLI, 'playtest', dir], { encoding: 'utf8', env: cleanEnv(), timeout: 120000 })
  assert.equal(r.status, 1, r.stdout + r.stderr)
  assert.match(r.stderr, /listen EPERM/)
  assert.match(r.stderr, /next: .*sandbox/)
  assert.doesNotMatch(r.stderr, /Run `mpstudio doctor`/)
})

test('a listing in the languages the rules ask for never warns that the game does not declare them', () => {
  const listing = (texts) => ({ format: LISTING_FORMAT, formatVersion: 1, texts })
  const codes = (value, languages) => listingValueFindings(value, { languages }).map(f => f.code)
  assert.deepEqual(codes(listing({ 'zh-Hant': { title: '燈火小徑' }, en: { title: 'Lantern Trail' } }), ['en']), [], 'an English-only game reaches no warning')
  assert.deepEqual(codes(listing({ 'zh-Hant': { title: '燈火小徑' }, 'en-US': { title: 'Lantern Trail' } }), ['zh-Hant']), [], 'a Traditional Chinese game reaches no warning')
  assert.deepEqual(codes(listing({ en: { title: 'Lantern Trail' } }), ['en']), ['W_LISTING_NO_ZH_HANT'])
  assert.deepEqual(codes(listing({ 'zh-Hant': { title: '燈火小徑' }, en: { title: 'Lantern Trail' }, ko: { title: '등불' } }), ['en']), ['W_LISTING_LANG_NOT_DECLARED'])
  assert.deepEqual(codes(listing({ 'zh-Hant': { title: '燈火小徑' }, 'zh-Hans': { title: '灯火小径' }, en: { title: 'Lantern Trail' }, ja: { title: 'ランタン' } }), ['en']), [], 'the four languages of the catalogue reach no warning')
})

test('a waiting page tells the person it lives only while the session runs, for the real wait', async () => {
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env })
  try {
    const r = await client.callTool({ name: 'preview', arguments: { projectDir: dir, action: 'start', sensor: true, host: '127.0.0.1', waitSeconds: 90 } })
    assert.ok(!r.isError, JSON.stringify(r))
    const tell = r.structuredContent.tellThePerson
    assert.equal(r.structuredContent.state, 'waiting-for-person')
    assert.match(tell, /only while this session/)
    assert.match(tell, /90 seconds without an answer/)
    assert.doesNotMatch(tell, /10 minutes/)
    assert.match(tell, /start (it|this step) again/)
    await client.callTool({ name: 'preview', arguments: { projectDir: dir, action: 'stop' } })
  } finally { await close() }
})

test('without a terminal the backup hint names the page command only', async () => {
  for (const text of [keyCreatedNotice('aa'), keyCreatedNotice('aa', { passphrase: true }), keyReplacedNotice('aa')]) {
    assert.match(text, /mpstudio(\.cmd)? key backup/)
    assert.doesNotMatch(text, /key export/)
  }
  for (const text of [keyCreatedNotice('aa', { terminal: true }), keyReplacedNotice('aa', { terminal: true })]) assert.match(text, /mpstudio key export <file>/)
  const { backup } = leftToDo({ info: { backup: null }, folder: defaultKeyFolder(), files: ['g.mpsg'] })
  assert.doesNotMatch(backup, /key export/)
  assert.match(backup, new RegExp(`${MP} key backup`))
})
