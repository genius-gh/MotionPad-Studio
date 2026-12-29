// The MCP tools that hand a step to a person (pair, preview with sensor, dashboard) and the key tools,
// through a real client on a stdio server. Export is in mcp-flows-export.test.mjs (it needs the browser).
import assert from 'node:assert/strict'
import fs, { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createAuthorKey, KEY_FILE } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { answer, cleanProject, connectMcp, pageOf, request, run } from './helpers.mjs'
import { makeFixtures } from './make-fixtures.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-mf-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
const call = (client, name, args) => client.callTool({ name, arguments: args })
const text = (r) => r.content.map((c) => c.text).join('\n')
const refused = (port) => request({ port }, { path: '/' }).then(() => false, () => true)
const pageState = async (page) => JSON.parse((await request(page, { path: '/api/state', token: true })).text)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))

test.after(() => stopEsbuild())

// A project with a signed package in it, as an export leaves it.
function projectWithPackage() {
  const dir = cleanProject()
  writeFileSync(join(dir, 'clean.mpsg'), makeFixtures().valid)
  return dir
}

test('the tool list has the new tools, preview takes open and sensor, and the key tools have their page-first names', async () => {
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const { tools } = await client.listTools()
    const names = tools.map((t) => t.name)
    for (const n of ['export', 'pair', 'dashboard', 'keygen', 'key_show', 'handoff_status']) assert.ok(names.includes(n), n)
    assert.ok(!names.some((n) => /^key[_ -]?(export|import)$/.test(n)), names.join(','))
    const preview = tools.find((t) => t.name === 'preview')
    assert.equal(preview.inputSchema.properties.open.type, 'boolean')
    assert.equal(preview.inputSchema.properties.sensor.type, 'boolean')
    for (const t of tools) {
      assert.equal(t.inputSchema.additionalProperties, false)
      // No tool takes a key folder, a key or a passphrase as an argument.
      assert.ok(!Object.keys(t.inputSchema.properties).some((k) => /keyDir|key-dir|passphrase|privateKey|secret/i.test(k)), t.name)
    }
    for (const n of ['export', 'pair', 'preview']) assert.match(tools.find((t) => t.name === n).description, /waiting-for-person/, n)
    assert.match(tools.find((t) => t.name === 'handoff_status').description, /after the person says they are done/)
  } finally { await close() }
})

test('the key tools without a key, and the command line names of two of them, fail clearly and change nothing', async () => {
  const env = envFor()
  const { client, close } = await connectMcp({ env })
  try {
    for (const name of ['key_protect', 'key_unprotect', 'key_backup', 'key_replace']) {
      const r = await call(client, name, {})
      assert.equal(r.isError, true, name)
      assert.match(text(r), /no author key/)
    }
    for (const name of ['key_export', 'key_import']) {
      const r = await call(client, name, { file: 'x' })
      assert.equal(r.isError, true, name)
      assert.match(text(r), /E_ARGS.*the tool is called key_(backup|restore)/)
    }
    assert.ok(!existsSync(env.MPSTUDIO_KEY_DIR), 'no key folder was made')
  } finally { await close() }
})

test('keygen creates a key without a passphrase, tells what losing it means, and never replaces one', async () => {
  const env = envFor()
  const { client, close, stderr } = await connectMcp({ env })
  try {
    const made = await call(client, 'keygen', {})
    assert.ok(!made.isError, text(made))
    assert.equal(made.structuredContent.created, true)
    assert.equal(made.structuredContent.protected, false)
    assert.match(made.structuredContent.fingerprint, /^[0-9a-f ]+$/)
    const said = text(made)
    assert.match(said, /author identity of every game signed with it/)
    assert.match(said, /different author/)
    assert.match(said, /separate game/)
    assert.match(said, /Back it up now: the key_backup tool opens a page/)
    assert.doesNotMatch(said, /mpstudio|key export/)
    assert.ok(!said.includes(env.MPSTUDIO_KEY_DIR) && !JSON.stringify(made.structuredContent).includes(env.MPSTUDIO_KEY_DIR))
    const file = join(env.MPSTUDIO_KEY_DIR, KEY_FILE)
    const before = readFileSync(file)
    assert.ok(!said.includes('PRIVATE KEY') && !said.includes(before.toString('base64').slice(0, 40)))

    const again = await call(client, 'keygen', {})
    assert.equal(again.isError, true)
    assert.match(text(again), /already exists and keygen never replaces it; key_replace does/)
    assert.ok(!text(again).includes(env.MPSTUDIO_KEY_DIR))
    assert.deepEqual(readFileSync(file), before, 'the key is the same bytes')

    const shown = await call(client, 'key_show', {})
    assert.ok(!shown.isError, text(shown))
    assert.equal(shown.structuredContent.present, true)
    assert.equal(shown.structuredContent.fingerprint, made.structuredContent.fingerprint)
    assert.ok(!text(shown).includes(env.MPSTUDIO_KEY_DIR))
    assert.ok(!stderr().includes(env.MPSTUDIO_KEY_DIR))
  } finally { await close() }
})

test('key_show reports a missing key plainly', async () => {
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const shown = await call(client, 'key_show', {})
    assert.equal(shown.structuredContent.present, false)
    assert.match(text(shown), /author key: none/)
  } finally { await close() }
})

test('key_show opens no key file, whether the key has a passphrase or not, and keygen opens none to refuse', async () => {
  const keysPlain = join(temp('keys'), 'k')
  const keysSealed = join(temp('keys'), 'k')
  await createAuthorKey(keysPlain)
  await createAuthorKey(keysSealed, { passphrase: 'correct horse battery' })
  const opened = []
  const originals = { open: fs.promises.open, readFile: fs.promises.readFile, readFileSync: fs.readFileSync, openSync: fs.openSync }
  const note = (p) => { if (String(p).endsWith(KEY_FILE)) opened.push(String(p)) }
  fs.promises.open = function (p, ...r) { note(p); return originals.open.call(this, p, ...r) }
  fs.promises.readFile = function (p, ...r) { note(p); return originals.readFile.call(this, p, ...r) }
  fs.readFileSync = function (p, ...r) { note(p); return originals.readFileSync.call(this, p, ...r) }
  fs.openSync = function (p, ...r) { note(p); return originals.openSync.call(this, p, ...r) }
  syncBuiltinESMExports()
  const previous = process.env.MPSTUDIO_KEY_DIR
  const { server, close } = createMotionPadServer({})
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
  try {
    await Promise.all([server.connect(a), client.connect(b)])
    for (const keys of [keysPlain, keysSealed]) {
      process.env.MPSTUDIO_KEY_DIR = keys
      const shown = await call(client, 'key_show', {})
      assert.equal(shown.structuredContent.present, true)
      assert.equal(shown.structuredContent.protected, null, 'whether it has a passphrase is not read')
      assert.equal((await call(client, 'keygen', {})).isError, true)
    }
    assert.deepEqual(opened, [], 'no key file was opened')
  } finally {
    Object.assign(fs.promises, { open: originals.open, readFile: originals.readFile })
    Object.assign(fs, { readFileSync: originals.readFileSync, openSync: originals.openSync })
    syncBuiltinESMExports()
    if (previous === undefined) delete process.env.MPSTUDIO_KEY_DIR
    else process.env.MPSTUDIO_KEY_DIR = previous
    await client.close()
    await close()
  }
})

test('pair answers waiting at once, keeps the network address and the code from the agent, and handoff_status says done after the download', async () => {
  const dir = projectWithPackage()
  const { client, close, stderr } = await connectMcp({ env: envFor() })
  try {
    const started = Date.now()
    const r = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
    assert.ok(Date.now() - started < 5000, 'the call did not wait for the person')
    assert.ok(!r.isError, text(r))
    const s = r.structuredContent
    assert.equal(s.state, 'waiting-for-person')
    assert.equal(s.what, 'scan')
    assert.ok(s.handoff)
    assert.match(s.tellThePerson, /scan/)
    assert.match(text(r), /handoff_status/)
    // MPSTUDIO_NO_OPEN keeps the browser closed, so the page address is given for the person.
    assert.equal(s.opened, false)
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/#t=/)

    const page = pageOf(s.url)
    const shown = await pageState(page)
    const pairing = new URL(shown.url)
    const code = pairing.pathname.split('/').filter(Boolean).pop()
    const everything = JSON.stringify(r) + stderr()
    assert.ok(!everything.includes(pairing.pathname) && !everything.includes(code), 'the pairing code is not given to the agent')
    assert.ok(!everything.includes(`${pairing.host}`), 'the pairing address is not given to the agent')
    assert.ok(!everything.includes(dir), 'no absolute project folder')

    const pending = await call(client, 'handoff_status', { handoff: s.handoff, waitSeconds: 0 })
    assert.equal(pending.structuredContent.state, 'waiting-for-person')

    const got = await fetch(`http://127.0.0.1:${pairing.port}${pairing.pathname}`)
    assert.equal(got.status, 200)
    await got.arrayBuffer()
    const done = await call(client, 'handoff_status', { handoff: s.handoff, waitSeconds: 10 })
    assert.equal(done.structuredContent.state, 'done', text(done))
    assert.equal(done.structuredContent.result.outcome, 'downloaded')
    assert.ok(!JSON.stringify(done).includes(code))

    const again = await call(client, 'handoff_status', { handoff: s.handoff })
    assert.equal(again.isError, true, 'a finished answer is given once')
    assert.match(text(again), /no such handoff/)
  } finally { await close() }
})

test('pair refuses a file outside the project, a link, a missing file and a file that is not a package', async () => {
  const dir = projectWithPackage()
  const outside = temp('outside')
  writeFileSync(join(outside, 'x.mpsg'), makeFixtures().valid)
  symlinkSync(join(outside, 'x.mpsg'), join(dir, 'link.mpsg'))
  writeFileSync(join(dir, 'bad.mpsg'), 'not a package')
  const root = temp('root')
  const inRoot = join(root, 'game')
  mkdirSync(inRoot)
  writeFileSync(join(inRoot, 'game.json'), readFileSync(join(dir, 'game.json')))
  writeFileSync(join(inRoot, 'x.mpsg'), makeFixtures().valid)
  const { client, close } = await connectMcp({ env: envFor(), args: ['--root', root] })
  try {
    for (const [args, pattern] of [
      [{ projectDir: inRoot, file: '../../x.mpsg' }, /outside the project folder/],
      [{ projectDir: inRoot, file: join(outside, 'x.mpsg') }, /outside the project folder/],
      [{ projectDir: dir, file: 'clean.mpsg' }, /outside the project folder/],
      [{ projectDir: inRoot, file: 'missing.mpsg' }, /regular file/],
    ]) {
      const r = await call(client, 'pair', { ...args, host: '127.0.0.1' })
      assert.equal(r.isError, true, JSON.stringify(args))
      assert.match(text(r), pattern)
    }
  } finally { await close() }
  const second = await connectMcp({ env: envFor() })
  try {
    const link = await call(second.client, 'pair', { projectDir: dir, file: 'link.mpsg', host: '127.0.0.1' })
    assert.equal(link.isError, true)
    const bad = await call(second.client, 'pair', { projectDir: dir, file: 'bad.mpsg', host: '127.0.0.1' })
    assert.equal(bad.isError, true)
    assert.match(text(bad), /REJECTED/)
    assert.equal(bad.structuredContent.result.next, 'Export the package again from its project (the export tool).')
    // A package from a newer Studio: exporting again does not mend it, updating Studio does.
    writeFileSync(join(dir, 'newer.mpsg'), makeFixtures().cases.find(c => c.code === 'manifest_version').bytes)
    const newer = await call(second.client, 'pair', { projectDir: dir, file: 'newer.mpsg', host: '127.0.0.1' })
    assert.equal(newer.isError, true)
    assert.match(text(newer), /^REJECTED manifest_version: formatVersion 3 not supported\nnext: .*Update MotionPad Studio/)
    assert.match(newer.structuredContent.result.next, /Update MotionPad Studio/)
  } finally { await second.close() }
})

test('a person cancelling the pair page ends it as cancelled', async () => {
  const dir = projectWithPackage()
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const r = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
    assert.equal((await answer(pageOf(r.structuredContent.url), { cancel: true })).status, 200)
    const done = await call(client, 'handoff_status', { handoff: r.structuredContent.handoff, waitSeconds: 10 })
    assert.equal(done.structuredContent.state, 'cancelled', text(done))
  } finally { await close() }
})

test('at most four steps wait for a person at once, and an unknown handoff is an error', async () => {
  const dir = projectWithPackage()
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const handoffs = []
    for (let i = 0; i < 4; i++) {
      const r = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
      assert.equal(r.structuredContent.state, 'waiting-for-person', text(r))
      handoffs.push(r.structuredContent)
    }
    const fifth = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
    assert.equal(fifth.isError, true)
    assert.match(text(fifth), /already waiting for a person/)
    const unknown = await call(client, 'handoff_status', { handoff: 'nope' })
    assert.equal(unknown.isError, true)
    assert.match(text(unknown), /no such handoff/)
    // Cancelling one frees a place.
    await answer(pageOf(handoffs[0].url), { cancel: true })
    await call(client, 'handoff_status', { handoff: handoffs[0].handoff, waitSeconds: 10 })
    const again = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
    assert.equal(again.structuredContent.state, 'waiting-for-person', text(again))
  } finally { await close() }
})

test('closing the server closes every page and listener it started', async () => {
  const dir = projectWithPackage()
  const { client, close } = await connectMcp({ env: envFor() })
  const r = await call(client, 'pair', { projectDir: dir, file: 'clean.mpsg', host: '127.0.0.1' })
  const page = pageOf(r.structuredContent.url)
  const pairing = new URL((await pageState(page)).url)
  const dash = await call(client, 'dashboard', { projectDir: dir })
  const dashPort = Number(new URL(dash.structuredContent.url).port)
  assert.equal(await refused(page.port), false)
  assert.equal(await refused(Number(pairing.port)), false)
  assert.equal(await refused(dashPort), false)
  await close()
  for (let i = 0; i < 50 && !(await refused(page.port)); i++) await sleep(100)
  assert.equal(await refused(page.port), true, 'the page stopped answering')
  assert.equal(await refused(Number(pairing.port)), true, 'the pairing listener stopped answering')
  assert.equal(await refused(dashPort), true, 'the dashboard stopped answering')
})

test('dashboard opens in the browser; its address is returned only when no browser could be started', async () => {
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const r = await call(client, 'dashboard', { projectDir: dir })
    assert.ok(!r.isError, text(r))
    assert.equal(r.structuredContent.opened, false)
    assert.match(r.structuredContent.url, /^http:\/\/127\.0\.0\.1:\d+\/#/)
    const again = await call(client, 'dashboard', { projectDir: dir })
    assert.equal(again.structuredContent.url, r.structuredContent.url, 'the same dashboard is reused')
    assert.ok(!JSON.stringify(r).includes(dir))
  } finally { await close() }
})

test('preview with sensor waits for the phone, keeps the code from the agent, and stop closes the listener', async () => {
  const dir = cleanProject()
  const { client, close, stderr } = await connectMcp({ env: envFor() })
  try {
    const r = await call(client, 'preview', { projectDir: dir, action: 'start', sensor: true, host: '127.0.0.1', open: true })
    assert.ok(!r.isError, text(r))
    const s = r.structuredContent
    assert.equal(s.state, 'waiting-for-person')
    assert.equal(s.what, 'scan')
    assert.match(s.preview.addresses[0].url, /^http:\/\/127\.0\.0\.1:\d+\//)
    assert.equal((await fetch(s.preview.addresses[0].url)).status, 200)
    const page = pageOf(s.url)
    const sensorUrl = new URL((await pageState(page)).url)
    assert.ok(!(JSON.stringify(r) + stderr()).includes(sensorUrl.pathname), 'the sensor code is not given to the agent')
    const pending = await call(client, 'handoff_status', { handoff: s.handoff, waitSeconds: 0 })
    assert.equal(pending.structuredContent.state, 'waiting-for-person')
    assert.equal(pending.structuredContent.detail, 'waiting')

    const second = await call(client, 'preview', { projectDir: dir, action: 'start', sensor: true, host: '127.0.0.1' })
    assert.equal(second.structuredContent.handoff, s.handoff, 'the same start answers with the same handoff')

    await call(client, 'preview', { projectDir: dir, action: 'stop' })
    await assert.rejects(fetch(s.preview.addresses[0].url))
    for (let i = 0; i < 50 && !(await refused(Number(sensorUrl.port))); i++) await sleep(100)
    assert.equal(await refused(Number(sensorUrl.port)), true, 'the sensor listener stopped')
  } finally { await close() }
})

test('preview without sensor is as before, and open reports whether a browser was started', async () => {
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env: envFor() })
  try {
    const r = await call(client, 'preview', { projectDir: dir, action: 'start', open: true })
    assert.ok(!r.isError, text(r))
    assert.equal(r.structuredContent.running, true)
    assert.equal(r.structuredContent.opened, false)
    assert.equal(r.structuredContent.state, undefined)
    assert.match(r.structuredContent.addresses[0].url, /^http:\/\/127\.0\.0\.1:\d+\//)
  } finally { await close() }
})

test('keygen --force without a terminal is blocked without a backup and leaves the key as it was; a first keygen says what the key is', () => {
  const env = envFor()
  const made = run(['keygen'], env, '')
  assert.equal(made.status, 0, made.stderr)
  assert.match(made.stdout, /author identity of every game signed with it/)
  assert.match(made.stdout, /separate game/)
  const file = join(env.MPSTUDIO_KEY_DIR, KEY_FILE)
  const before = readFileSync(file)
  const forced = run(['keygen', '--force'], env, '')
  assert.equal(forced.status, 1)
  assert.match(forced.stdout, /^blocked: .*no recorded backup/m)
  assert.deepEqual(readFileSync(file), before, 'the key was not replaced')
})
