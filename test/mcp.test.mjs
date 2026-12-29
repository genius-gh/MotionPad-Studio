import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { chrome, CLI, cleanEnv, followRuns } from './helpers.mjs'
import { addGenreTag } from './kit-helpers.mjs'

const BIN = fileURLToPath(new URL('../src/mcp/bin.mjs', import.meta.url))
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-mcp-${name}-`))
const skip = chrome ? false : 'no system Chrome'

async function connect({ args = [], env = {}, capabilities = {} } = {}) {
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, ...args], env: cleanEnv(env), stderr: 'pipe' })
  const client = followRuns(new Client({ name: 'test', version: '0' }, { capabilities }))
  await client.connect(transport)
  return client
}
const call = (client, name, args, options) => client.callTool({ name, arguments: args }, undefined, options)
const text = (r) => r.content.map(c => c.text).join('\n')

test('lists the tools with schemas; export and pair are among them, the four key operations are not', async () => {
  const client = await connect()
  try {
    const { tools } = await client.listTools()
    const names = tools.map(t => t.name)
    assert.deepEqual([...names].sort(), ['build', 'check', 'create', 'dashboard', 'doctor', 'export', 'export_many', 'handoff_status', 'history', 'init', 'key_backup', 'key_protect', 'key_replace', 'key_restore', 'key_show', 'key_unprotect', 'keygen', 'listing', 'pair', 'perf_report', 'playtest', 'preview', 'review', 'skill', 'status', 'tags', 'upgrade', 'video'])
    const withoutProject = ['skill', 'handoff_status', 'key_show', 'keygen', 'key_protect', 'key_unprotect', 'key_backup', 'key_restore', 'key_replace']
    for (const t of tools) {
      assert.equal(t.inputSchema.type, 'object')
      assert.equal(t.inputSchema.additionalProperties, false)
      if (!withoutProject.includes(t.name)) assert.ok(t.inputSchema.required.includes(t.name === 'export_many' ? 'projectDirs' : 'projectDir'), t.name)
      assert.equal(t.annotations.destructiveHint, t.name === 'key_replace' || t.name === 'key_restore', t.name)
      assert.equal(t._meta, undefined)
    }
    assert.equal(tools.find(t => t.name === 'status').annotations.readOnlyHint, true)
    // No tool takes a key folder, a key, or a passphrase as an argument (descriptions may say the person types one).
    assert.ok(!tools.some(t => Object.keys(t.inputSchema.properties).some(k => /keyDir|key-dir|passphrase|privateKey/i.test(k))))
    assert.ok(!names.some(n => /^key[_ -]?(export|import)$/.test(n)))
  } finally { await client.close() }
})

test('create, build, check, preview and status round trip in a temp folder', { skip }, async () => {
  const dir = join(temp('game'), 'my-game')
  const client = await connect()
  try {
    const made = await call(client, 'create', { projectDir: dir, title: 'My Game' })
    assert.ok(!made.isError, text(made))
    assert.equal(made.structuredContent.id, 'my-game')
    assert.ok(existsSync(join(dir, 'game.json')))
    addGenreTag(dir)

    const built = await call(client, 'build', { projectDir: dir })
    assert.ok(!built.isError, text(built))
    assert.ok(built.structuredContent.files.includes('index.html'))

    const checked = await call(client, 'check', { projectDir: dir })
    assert.ok(!checked.isError, text(checked))
    assert.equal(checked.structuredContent.pass, true)
    assert.match(text(checked), /PASS/)
    assert.ok(existsSync(join(dir, checked.structuredContent.screenshot)), 'the screenshot is named relative to the project')

    const status = await call(client, 'status', { projectDir: dir })
    assert.equal(status.structuredContent.lastCheck.ok, true)

    const preview = await call(client, 'preview', { projectDir: dir, action: 'start' })
    assert.ok(!preview.isError, text(preview))
    const url = preview.structuredContent.addresses[0].url
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\//)
    assert.equal((await fetch(url)).status, 200)
    await call(client, 'preview', { projectDir: dir, action: 'stop' })
    await assert.rejects(fetch(url))

  } finally { await client.close() }
})

test('a shots file takes screenshots at chosen states through playtest', { skip }, async () => {
  const dir = join(temp('game'), 'shots-game')
  const client = await connect()
  try {
    await call(client, 'create', { projectDir: dir })
    writeFileSync(join(dir, 'src', 'main.js'), `let n = 0
MotionPad.on('down', () => { n += 1 })
window.__probe = () => ({ n })
MotionPad.ready()
`)
    writeFileSync(join(dir, 'shots.json'), JSON.stringify({ steps: [{ shot: 'before' }, { cell: 1 }, { cell: 2 }, { waitFor: { n: 2 }, timeoutMs: 5000 }, { shot: 'after' }] }))
    const r = await call(client, 'playtest', { projectDir: dir, shots: 'shots.json' })
    assert.ok(!r.isError, text(r))
    const shots = [...text(r).matchAll(/^shot: (.+)$/gm)].map(m => m[1])
    assert.deepEqual(shots.map(f => f.split('/').pop()), ['before.png', 'after.png'])
    for (const f of shots) assert.ok(existsSync(join(dir, f)) && !isAbsolute(f))
    writeFileSync(join(dir, 'never.json'), JSON.stringify({ steps: [{ waitFor: { n: 99 }, timeoutMs: 300 }] }))
    const never = await call(client, 'playtest', { projectDir: dir, shots: 'never.json' })
    assert.equal(never.isError, true)
    assert.match(text(never), /never held/)
    writeFileSync(join(dir, 'bad.json'), JSON.stringify({ steps: [{ shot: 'Bad Name' }] }))
    assert.match(text(await call(client, 'playtest', { projectDir: dir, shots: 'bad.json' })), /shot name is lower-case/)
  } finally { await client.close() }
})

test('paths outside the project, unknown arguments and non-projects are refused', async () => {
  const outside = temp('outside')
  const dir = join(temp('game'), 'g')
  const client = await connect({ args: ['--root', dirOf(dir)] })
  try {
    const made = await call(client, 'create', { projectDir: dir, install: false })
    assert.ok(!made.isError, text(made))
    const refused = (r, re) => { assert.equal(r.isError, true); assert.match(text(r), re) }
    refused(await call(client, 'create', { projectDir: join(outside, 'x') }), /outside the project folder/)
    refused(await call(client, 'build', { projectDir: outside }), /outside the project folder/)
    refused(await call(client, 'build', { projectDir: join(dir, '..') }), /outside|no game\.json/)
    refused(await call(client, 'playtest', { projectDir: dir, shots: '../../etc/passwd' }), /outside the project folder/)
    refused(await call(client, 'playtest', { projectDir: dir, layout: '../../escape' }), /not declared in game\.json/)
    refused(await call(client, 'status', { projectDir: dir, extra: 1 }), /unknown argument/)
    refused(await call(client, 'status', {}), /"projectDir" is required/)
    refused(await call(client, 'create', { projectDir: join(dir, 'sub'), kit: 'nope' }), /must be one of/)
    // A symbolic link inside the project cannot lead out of it.
    symlinkSync(outside, join(dir, 'link'))
    writeFileSync(join(outside, 'leak.json'), '{"steps":[]}')
    refused(await call(client, 'playtest', { projectDir: dir, shots: 'link/leak.json' }), /outside the project folder/)
    // A folder with no game.json is not a project.
    const bare = join(dirOf(dir), 'bare')
    mkdirSync(bare)
    refused(await call(client, 'status', { projectDir: bare }), /not a game project/)
  } finally { await client.close() }
})
const dirOf = (p) => join(p, '..')

test('the server starts, lists its tools and closes cleanly (a stray line on stdout would break the client)', async () => {
  const client = await connect()
  await client.listTools()
  await client.close()
})

test('mpstudio mcp starts the same server', async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: [CLI, 'mcp', '--disable', 'status'], env: cleanEnv(), stderr: 'pipe' })
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} })
  await client.connect(transport)
  try {
    const names = (await client.listTools()).tools.map(t => t.name)
    assert.ok(names.includes('check') && !names.includes('status'))
  } finally { await client.close() }
})
