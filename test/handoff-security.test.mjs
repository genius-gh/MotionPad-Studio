// Findings of the independent review of the agent-run flow: what the waiting line gives away, an
// opener that is not there, the Windows opener's arguments, the unattended overwrite rule, the
// non-default key folder notice, a path in a race error and the keygen --force message.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { exportFlow, waitingLine } from '../src/handoff/flows.js'
import { openInBrowser } from '../src/handoff/open.js'
import { startHandoff } from '../src/handoff/server.js'
import { cleanEnv, cleanProject, CLI, connectMcp, run } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-hs-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
const URL_IN_LINE = /https?:\/\//

test.after(() => stopEsbuild())

test('the waiting line carries no address when a browser was started, and does when none was', () => {
  const opened = waitingLine({ what: 'passphrase', url: 'http://127.0.0.1:1/#t=secret', opened: true })
  assert.equal(opened, 'waiting-for-person: passphrase; the page is open in the person\'s browser')
  assert.ok(!URL_IN_LINE.test(opened) && !opened.includes('secret'))
  assert.match(waitingLine({ what: 'scan', url: 'http://127.0.0.1:1/#t=u', opened: false }), /open this page in a browser: http:\/\/127\.0\.0\.1:1\/#t=u$/)
})

test('an opener program that is missing is reported as not opened, so the address is given', async () => {
  const missing = (_command, args, options) => spawn('mpstudio-no-such-opener', args, options)
  const r = await openInBrowser('http://127.0.0.1:1/#t=x', { env: {}, platform: 'linux', spawnFn: missing })
  assert.equal(r.opened, false)
  assert.ok(r.reason)
  const real = await openInBrowser('http://127.0.0.1:1/#t=x', { env: {}, platform: 'linux', spawnFn: (_c, args, options) => spawn(process.execPath, ['-e', '0'], { ...options, args }) })
  assert.equal(real.opened, true)
  const handoff = await startHandoff({ model: { kind: 'scan', url: 'http://127.0.0.1:9/p/c', status: 'waiting' }, env: {}, opener: async () => ({ opened: false, reason: 'x' }) })
  assert.equal(handoff.opened, false)
  await handoff.close()
})

test('the Windows opener passes the address as one argument to a program that does no shell parsing', async () => {
  let seen
  const spawnFn = (command, args, options) => {
    seen = [command, args]
    return { on() {}, once(event, fn) { if (event === 'spawn') fn() }, unref() {} }
  }
  const url = 'http://127.0.0.1:5000/?layout=full&players=2#t=abc&calc'
  const r = await openInBrowser(url, { env: { SystemRoot: 'C:\\Windows' }, platform: 'win32', spawnFn })
  assert.equal(r.opened, true)
  assert.match(seen[0], /rundll32\.exe$/i)
  assert.deepEqual(seen[1], ['url.dll,FileProtocolHandler', url])
  assert.ok(!/(^|[\\/])cmd(\.exe)?$/i.test(seen[0]) && !seen[1].includes('/c'))
})

test('a lost race to create the key does not print the key folder', async () => {
  const keys = join(temp('keys'), 'k')
  const dir = cleanProject()
  const makeKey = async (folder) => { throw new Error(`${join(folder, 'author-ed25519.pem')} already exists; pass --force to replace it`) }
  await assert.rejects(exportFlow({ projectDir: dir, keyFolder: keys, stateFolder: temp('state'), openBrowser: false, makeKey }), (error) => {
    assert.ok(!error.message.includes(keys) && !error.message.includes(tmpdir()), error.message)
    assert.match(error.message, /already exists/)
    return true
  })
})

test('keygen without a terminal says the key was made in a non-default key folder, without its path', () => {
  const env = envFor()
  const r = run(['keygen'], env, '')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /signed with a key from a non-default key folder|created in a non-default key folder/)
  assert.ok(!r.stdout.includes(env.MPSTUDIO_KEY_DIR) && !r.stdout.includes(tmpdir()))
})

test('the MCP keygen result carries the non-default key folder notice', async () => {
  const env = envFor()
  const { client, close } = await connectMcp({ env: { ...env, MPSTUDIO_NO_OPEN: '1' } })
  try {
    const r = await client.callTool({ name: 'keygen', arguments: {} })
    assert.ok(r.structuredContent.notices.some((n) => /non-default key folder/.test(n)), JSON.stringify(r.structuredContent))
    assert.ok(!JSON.stringify(r).includes(env.MPSTUDIO_KEY_DIR))
  } finally { await close() }
})

test('the pair tool does not claim a phone did the download, and says what holds when no browser opened', async () => {
  const { client, close } = await connectMcp({ env: { ...envFor(), MPSTUDIO_NO_OPEN: '1' } })
  try {
    const tools = (await client.listTools()).tools
    const pair = tools.find((t) => t.name === 'pair').description
    const status = tools.find((t) => t.name === 'handoff_status').description
    assert.doesNotMatch(pair, /once the phone has downloaded/)
    assert.match(pair, /downloaded/)
    assert.match(pair, /cannot tell/i)
    assert.doesNotMatch(status, /phone/i)
    assert.match(pair, /weaker/i)
  } finally { await close() }
})

async function protectedFree() {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  return { keys, dir: cleanProject(), state: temp('state') }
}
const flowWith = ({ keys, dir, state }, extra) => exportFlow({ projectDir: dir, keyFolder: keys, stateFolder: state, openBrowser: false, ...extra })

test('unattended overwrite never replaces a file outside the project or one that is not a package', async () => {
  const setup = await protectedFree()
  const outside = join(temp('out'), 'victim.txt')
  writeFileSync(outside, 'precious')
  await assert.rejects(flowWith(setup, { out: outside, overwrite: true }), /terminal/)
  assert.equal(readFileSync(outside, 'utf8'), 'precious')

  const notes = join(setup.dir, 'notes.txt')
  writeFileSync(notes, 'keep')
  await assert.rejects(flowWith(setup, { out: notes, overwrite: true }), /terminal/)
  assert.equal(readFileSync(notes, 'utf8'), 'keep')

  const link = join(setup.dir, 'link.mpsg')
  symlinkSync(outside, link)
  await assert.rejects(flowWith(setup, { out: link, overwrite: true }), /terminal/)
  assert.equal(readFileSync(outside, 'utf8'), 'precious')

  const inside = join(setup.dir, 'sub')
  mkdirSync(inside)
  const viaDotDot = join(inside, '..', '..', 'victim.mpsg')
  writeFileSync(join(setup.dir, '..', 'victim.mpsg'), 'precious2')
  await assert.rejects(flowWith(setup, { out: viaDotDot, overwrite: true }), /terminal/)
  assert.equal(readFileSync(join(setup.dir, '..', 'victim.mpsg'), 'utf8'), 'precious2')
})

test('keygen --force at a terminal says the key was replaced, not created because none existed', { skip: process.platform === 'win32' || spawnSync('python3', ['-c', 'import pty']).status !== 0 ? 'needs python3 with pty' : false }, () => {
  const env = envFor()
  const first = run(['keygen'], env, '')
  assert.equal(first.status, 0, first.stderr)
  const script = `import os, pty, sys
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], sys.argv[1:])
import select, time
out = b''
end = time.time() + 60
sent = 0
while time.time() < end:
    r, _, _ = select.select([fd], [], [], 0.5)
    if r:
        try: d = os.read(fd, 4096)
        except OSError: break
        if not d: break
        out += d
        if sent < 2 and (b'assphrase' in out or b'onfirm' in out or b'again' in out):
            os.write(fd, b'\\n'); sent += 1
    elif sent < 2:
        os.write(fd, b'\\n'); sent += 1
sys.stdout.write(out.decode('utf8', 'replace'))
`
  const r = spawnSync('python3', ['-c', script, process.execPath, CLI, 'keygen', '--force'], { encoding: 'utf8', env: cleanEnv(env), timeout: 90000 })
  assert.match(r.stdout, /fingerprint: /, r.stdout + r.stderr)
  assert.doesNotMatch(r.stdout, /because none existed/)
  assert.match(r.stdout, /replaced/i)
})

test('the default key folder in key-folder.js is the one keyDir() uses without an override', async () => {
  const { defaultKeyFolder } = await import('../src/core/key-folder.js')
  const r = spawnSync(process.execPath, ['-e', "import('./src/core/authorkey.js').then((m) => console.log(m.keyDir()))"], { encoding: 'utf8', env: Object.fromEntries(Object.entries(cleanEnv()).filter(([k]) => k !== 'MPSTUDIO_KEY_DIR')), cwd: join(CLI, '..', '..', '..') })
  assert.equal(r.stdout.trim(), defaultKeyFolder(), r.stderr)
})
