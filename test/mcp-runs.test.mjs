// Long steps over MCP: a call answers before a host gives up on it, the work goes on, a second call
// does not start it twice, and nothing is left running when the server ends.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { describe, test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { ANSWER_MS, createRuns } from '../src/mcp/runs.mjs'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { chrome, cleanProject, connectMcp } from './helpers.mjs'

const windows = process.platform === 'win32'
const temp = (name) => realpathSync(mkdtempSync(join(tmpdir(), `mpstudio-runs-${name}-`)))
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
const keys = (dir) => ({ MPSTUDIO_KEY_DIR: join(dir, 'keys'), MPSTUDIO_STATE_DIR: join(dir, 'state') })
const words = (r) => r.content[0].text

async function until(test, ms, what) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await test()) return; await sleep(100) }
  assert.fail(`${what} within ${ms} ms`)
}

/** A client on a server in this process whose calls answer after `answerMs`. */
async function near(options) {
  const { server, close } = createMotionPadServer(options)
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
  const [here, there] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(there), client.connect(here)])
  const call = async (name, args, more) => { const began = Date.now(); const r = await client.callTool({ name, arguments: args }, undefined, more); return Object.assign(r, { took: Date.now() - began }) }
  return { client, call, close: async () => { await client.close(); await close() } }
}

test('the usual wait leaves room below the 60 s after which a host gives up', () => {
  assert.ok(ANSWER_MS <= 45000 && ANSWER_MS >= 30000, `${ANSWER_MS}`)
})

describe('runs', () => {
  const about = { tool: 'check', about: '/g', names: 'projectDir', asked: 'a' }

  test('the wait counts from when the call came in, says how far the work is, and is asked again', async () => {
    const runs = createRuns({ answerMs: 300 })
    let end
    let said
    const run = runs.start({ ...about, step: 'waiting' }, (progress) => { said = progress; return new Promise((ok) => { end = ok }) })
    const began = Date.now()
    assert.match((await runs.answer(run, { since: began - 250 })).text, /^still working \(waiting\), \d+ s so far: call check again with the same projectDir and run: "check-1"/)
    assert.ok(Date.now() - began < 200, 'the time the call had already waited counts')
    said('building')
    const heard = []
    const asking = runs.answer(runs.get('check-1', about), { progress: (m) => heard.push(m) })
    said('built, checking')
    const second = (await asking).structured
    assert.deepEqual([second.state, second.run, second.step, heard], ['working', 'check-1', 'built, checking', ['built, checking']])
    said('later')
    assert.equal(heard.length, 1, 'an answered call hears nothing more')
    end({ text: 'PASS' })
    assert.equal((await runs.answer(run)).text, 'PASS')
    assert.equal((await runs.answer(runs.get('check-1', about))).text, 'PASS', 'an answer that got lost can be asked for again')
    for (const [id, other] of [['check-9', about], ['check-1', { ...about, about: '/other' }], ['check-1', { ...about, tool: 'build' }]]) assert.throws(() => runs.get(id, other), /no such run/)
  })

  test('the same call joins what goes on; one that makes a thing also gets an end nobody has read', async () => {
    const runs = createRuns({ answerMs: 50 })
    const ends = []
    const start = (more) => runs.start({ ...about, ...more }, () => new Promise((ok) => ends.push(() => ok({ text: 'done' }))))
    const check = start()
    const made = start({ tool: 'export' })
    const same = (tool, asked = 'a') => runs.same({ tool, asked, once: tool === 'export' })
    assert.deepEqual([same('check'), same('export'), same('check', 'b')], [check, made, undefined])
    for (const end of ends) end()
    await runs.answer(made, { signal: AbortSignal.abort() })
    assert.equal(same('check'), undefined, 'the files may have changed since: a new check')
    assert.equal(same('export'), made, 'the host had given up on that answer')
    await runs.answer(made)
    assert.equal(same('export'), undefined)
  })

  test('only a few ended runs are kept, and never at the cost of one that goes on', async () => {
    const runs = createRuns({ answerMs: 10 })
    const going = runs.start(about, () => new Promise(() => {}))
    for (let i = 0; i < 9; i++) await runs.start({ ...about, asked: `${i}` }, async () => ({ text: '' })).done
    assert.equal(runs.get('check-1', about), going)
    assert.throws(() => runs.get('check-2', about), /no such run/)
    assert.equal(runs.get('check-10', about).id, 'check-10')
  })
})

test('check answers in time, a second call joins it, another build waits its turn and says so', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const [one, two] = [cleanProject(), cleanProject()]
  const { call, close } = await near({ answerMs: 700 })
  try {
    const [first, second, other] = await Promise.all([call('check', { projectDir: one }), call('check', { projectDir: one }), call('check', { projectDir: two })])
    for (const r of [first, second, other]) assert.ok(r.took < 2500 && r.structuredContent.state === 'working' && r.isError === undefined, JSON.stringify(r))
    assert.deepEqual([first.structuredContent.run, second.structuredContent.run, other.structuredContent.run], ['check-1', 'check-1', 'check-2'])
    assert.equal(first.structuredContent.step, 'built, checking it (one headless session per layout)')
    assert.match(words(other), /^still working \(waiting for another build, check or export to end\)/)
    assert.equal(words(first), first.structuredContent.tell, 'a host that shows its model only one of the two loses nothing')
    assert.match(words(await call('check', { projectDir: two, run: 'check-1' })), /no such run/)
    assert.equal((await call('status', { projectDir: two })).structuredContent.id, 'clean', 'a tool that is not heavy answers beside them')
    for (const [dir, run] of [[one, 'check-1'], [two, 'check-2']]) {
      let r
      await until(async () => (r = await call('check', { projectDir: dir, run })).structuredContent.state === undefined, 120000, 'the end of the check')
      assert.match(words(r), /^PASS/)
      assert.equal(r.structuredContent.pass, true)
    }
  } finally { await close() }
})

test('an export whose end nobody read is not made a second time, and says that it is the earlier one', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const root = temp('once')
  const dir = cleanProject()
  const { client, close } = await connectMcp({ args: ['--root', dirname(dir)], env: keys(root) })
  const call = (args, more) => client.callTool({ name: 'export', arguments: { projectDir: dir, ...args } }, undefined, more)
  const packages = () => readdirSync(dir).filter(f => f.endsWith('.mpsg'))
  try {
    // A host that gives up early: it never sees the run id.
    await assert.rejects(call({}, { timeout: 500 }), /timed out/i)
    await until(() => packages().length === 1, 120000, 'the export went on')
    // The package is written a little before the export has ended: the history comes last.
    await until(async () => (await client.callTool({ name: 'history', arguments: { projectDir: dir } })).structuredContent.exports.length === 1, 30000, 'the export was recorded')
    await sleep(2000)
    const again = await call({})
    assert.match(words(again), /^exported: [^]*\nnote: this is the end of export-1, started \d+ s ago/)
    assert.deepEqual([again.structuredContent.state, packages().length], ['done', 1])
    assert.equal((await call({})).structuredContent.note, undefined)
    assert.equal(packages().length, 2, 'once it was read, a new call is a new export')
  } finally { await close() }
})

// What this is about is that they end, not how fast; the stand-in for npm would stay for 120 s.
const ENDED_MS = 60000

// Stands in for npm: it writes its process id into the folder it was started in and stays.
function slowNpm(root) {
  const bin = join(root, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'stay.mjs'), "import { writeFileSync } from 'node:fs'\nwriteFileSync('npm.pid', String(process.pid))\nsetTimeout(() => {}, 120000)\n")
  if (windows) writeFileSync(join(bin, 'npm.cmd'), `@"${process.execPath}" "%~dp0stay.mjs"\r\n`)
  else { writeFileSync(join(bin, 'npm'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'stay.mjs')}"\n`); chmodSync(join(bin, 'npm'), 0o755) }
  return bin
}
const lives = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

// How a host ends the server. On Windows a signal of any name ends it outright: nothing of ours runs then.
const closes = ['closes its input', (server) => server.client.close(), false]
const signals = (signal) => [`sends ${signal}`, (server) => process.kill(server.client.transport.pid, signal), windows && 'on Windows a signal ends the server outright']

for (const [how, end, skip] of [closes, signals('SIGTERM')]) {
  test(`npm under way ends with the server when the host ${how}`, { skip }, async () => {
    const root = temp('npm')
    const env = { ...keys(root), PATH: [slowNpm(root), dirname(process.execPath), process.env.PATH].join(delimiter) }
    const server = await connectMcp({ args: ['--root', root], env })
    const pidFile = join(root, 'cubes', 'npm.pid')
    try {
      server.client.callTool({ name: 'create', arguments: { projectDir: 'cubes', kit: 'webgl-3d' } }).catch(() => {})
      await until(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '', 20000, 'npm was started in the new project')
      const pid = Number(readFileSync(pidFile, 'utf8'))
      assert.ok(lives(pid))
      await end(server)
      await until(() => !lives(pid), ENDED_MS, 'npm ended')
    } finally { await server.close() }
  })
}

/** The command lines of all running processes that mention `text`. */
function processesWith(text) {
  const { stdout } = windows
    ? spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' } | ForEach-Object { $_.CommandLine }"], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    : spawnSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return stdout.split('\n').filter(line => line.includes('--user-data-dir') && line.toLowerCase().includes(text.toLowerCase()))
}

for (const [how, end, skip] of [closes, signals('SIGTERM'), signals('SIGKILL')]) {
  test(`Chrome under way ends with the server when the host ${how}`, { skip: chrome ? skip : 'no system Chrome' }, async () => {
    const root = temp('chrome')
    const own = join(root, 'tmp')
    mkdirSync(own)
    const dir = cleanProject()
    const server = await connectMcp({ env: { ...keys(root), TMPDIR: own, TEMP: own, TMP: own } })
    try {
      server.client.callTool({ name: 'check', arguments: { projectDir: dir } }).catch(() => {})
      await until(() => processesWith(own).length > 0, 30000, 'Chrome was started')
      await end(server)
      await until(() => processesWith(own).length === 0, ENDED_MS, 'Chrome ended')
    } finally { await server.close() }
  })
}

test('a kit that needs npm says so before it makes anything, and a name alone is a folder in the games folder', async () => {
  const root = temp('names')
  const games = join(root, 'my games 遊戲')
  mkdirSync(games)
  const server = await connectMcp({ args: ['--root', games], env: { ...keys(root), PATH: windows ? join(process.env.SystemRoot, 'System32') : '/usr/bin:/bin' } })
  const call = (name, args) => server.client.callTool({ name, arguments: args })
  try {
    assert.match(server.client.getInstructions().slice(0, 512), /never ask the person to do.*inside the games folder.*state "working" has a run id/)
    if (windows || !existsSync('/usr/local/bin/npm') && !existsSync('/opt/homebrew/bin/npm')) {
      const refused = await call('create', { projectDir: 'cubes', kit: 'webgl-3d' })
      assert.match(words(refused), /^E_ARGS: nothing was created: .*npm.*\(next: Ask the person to install Node\.js 24/)
      assert.deepEqual(readdirSync(games), [])
    }
    assert.equal((await call('create', { projectDir: 'my-game' })).isError, undefined)
    assert.doesNotMatch(words(await call('doctor', { projectDir: 'my-game' })), /npm install -g/, 'the command line is not missing for who has the tools')
    assert.ok(existsSync(join(games, 'my-game', 'game.json')))
    // No `node` on that PATH: the bundler must not need one.
    assert.match(words(await call('build', { projectDir: 'my-game' })), /^built \d+ files into dist/)
    writeFileSync(join(games, 'my-game', 'src', 'main.js'), 'let x = ;\n')
    assert.match(words(await call('build', { projectDir: 'my-game' })), /src\/main\.js:1: Unexpected/)
    const outside = await call('build', { projectDir: '../elsewhere' })
    assert.match(words(outside), /outside the project folder \(next: Name a folder inside the games folder/)
  } finally { await server.close() }
})
