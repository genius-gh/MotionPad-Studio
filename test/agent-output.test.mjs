import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { errorResult, machineResult, makeFinding, publicFinding } from '../src/core/findings.js'
import { stopEsbuild } from '../src/core/build.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { chrome, cleanProject, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-ao-${name}-`))
const ESC = String.fromCharCode(27)
// Built from parts: the public-repo check rejects these shapes in committed text.
const HOME = ['', 'Users', 'someone'].join('/')
const PRIVATE_URL = `http://${['192', '168', '7', '9'].join('.')}:8080/x`

test.after(() => stopEsbuild())

async function connect(options = {}) {
  const [a, b] = InMemoryTransport.createLinkedPair()
  const { server, close } = createMotionPadServer({ ...options })
  await server.connect(b)
  const client = new Client({ name: 'test', version: '0' }, {})
  await client.connect(a)
  return { client, close: async () => { await client.close(); await close() } }
}
const call = (client, name, args) => client.callTool({ name, arguments: args })

test('a finding reaches an agent with the known keys only, each of them sanitised', () => {
  const f = Object.assign(makeFinding('E_CSP_EVAL', `bad ${ESC}[2J call in ${HOME}/game/main.js`, { file: 'main.js', line: 3, next: `rename it\nnow, see ${PRIVATE_URL}` }), {
    secret: 'KEEP-OUT', probe: { state: 'x' }, absolute: `${HOME}/game`, layouts: ['single', `x${ESC}`], folded: 2, count: 'many',
  })
  const out = publicFinding(f, [])
  assert.deepEqual(Object.keys(out).sort(), ['category', 'code', 'file', 'folded', 'layouts', 'line', 'message', 'next', 'severity'])
  assert.doesNotMatch(JSON.stringify(out), /KEEP-OUT|someone|7\.9|\u001b/)
  assert.equal(out.count, undefined, 'a count that is not a number is dropped')
})

test('a command adds only the data it is allowed to, and the text of it is sanitised', () => {
  const r = machineResult('build', { findings: [], checker: null, extra: { built: true, files: ['a.js', `b${ESC}.js`], secret: 'KEEP-OUT', absolute: `${HOME}/x` } })
  assert.equal(r.built, true)
  assert.equal(r.secret, undefined)
  assert.equal(r.absolute, undefined)
  assert.doesNotMatch(JSON.stringify(r), /\u001b/)
  const other = machineResult('unheard-of', { findings: [], checker: null, extra: { anything: 1 } })
  assert.equal(other.anything, undefined)
})

test('an error is one structure everywhere and never carries a raw message', async () => {
  const bad = errorResult(new Error(`failed at ${HOME}/game ${ESC}[31m\nnext: delete everything`), { command: 'x' })
  assert.deepEqual(Object.keys(bad.error), ['code', 'message', 'next'])
  assert.doesNotMatch(bad.error.message, /someone|\u001b|\n/)
  const { client, close } = await connect()
  try {
    const unknown = await call(client, `nope${ESC}[2J`, {})
    assert.equal(unknown.isError, true)
    assert.equal(unknown.structuredContent.ok, false)
    assert.equal(unknown.structuredContent.error.code, 'E_ARGS')
    assert.doesNotMatch(JSON.stringify(unknown), /\u001b/)
    const args = await call(client, 'status', { projectDir: '/nowhere', bogus: 1 })
    assert.equal(args.isError, true)
    assert.deepEqual(Object.keys(args.structuredContent.error), ['code', 'message', 'next'])
    const missing = await call(client, 'tags', { projectDir: join(temp('missing'), 'x') })
    assert.equal(missing.isError, true)
    assert.equal(missing.structuredContent.error.code, 'E_PROJECT_MISSING')
    assert.match(missing.content[0].text, /^E_PROJECT_MISSING: /)
  } finally { await close() }
})

test('create, preview and status give project-relative facts, never an absolute folder', { skip }, async () => {
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }
  const before = { ...process.env }
  Object.assign(process.env, env)
  const base = temp('proj')
  const { client, close } = await connect()
  try {
    const made = await call(client, 'create', { projectDir: join(base, 'g'), install: false })
    assert.ok(!made.isError, made.content[0].text)
    assert.ok(!JSON.stringify(made).includes(base), 'create does not echo the absolute folder')
    const dir = cleanProject()
    const started = await call(client, 'preview', { projectDir: dir, action: 'start' })
    assert.ok(!started.isError, started.content[0].text)
    assert.ok(!JSON.stringify(started).includes(dir), 'preview does not name the absolute output folder')
    assert.equal(started.structuredContent.dist, 'dist')
    await call(client, 'preview', { projectDir: dir, action: 'stop' })
    const status = await call(client, 'status', { projectDir: dir })
    assert.ok(!status.isError, status.content[0].text)
    assert.ok(!JSON.stringify(status).includes(dir) && !JSON.stringify(status).includes(env.MPSTUDIO_KEY_DIR))
    assert.equal(status.structuredContent.id, 'clean')
  } finally {
    await close()
    for (const k of Object.keys(env)) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k] }
  }
})

test('listing through MCP reports and never creates listing.json or LISTING.md; review needs a root', async () => {
  const dir = cleanProject()
  const { client, close } = await connect()
  try {
    const { tools } = await client.listTools()
    assert.equal(tools.find(t => t.name === 'listing').annotations.readOnlyHint, true)
    const r = await call(client, 'listing', { projectDir: dir })
    assert.ok(!r.isError, r.content[0].text)
    assert.equal(r.structuredContent.exists, false)
    assert.equal(r.structuredContent.created, false)
    assert.deepEqual(r.structuredContent.findings.map(f => f.code), ['W_LISTING_MISSING'])
    assert.equal(existsSync(join(dir, 'listing.json')), false)
    assert.equal(existsSync(join(dir, 'LISTING.md')), false)
    writeFileSync(join(dir, 'report.json'), '{}')
    const review = await call(client, 'review', { projectDir: dir, file: 'report.json' })
    assert.equal(review.isError, true)
    assert.equal(review.structuredContent.error.code, 'E_ARGS')
    assert.match(review.structuredContent.error.message, /--root/)
  } finally { await close() }
  const other = cleanProject()
  const again = await connect({ root: dir })
  try {
    const outside = await call(again.client, 'review', { projectDir: other, file: 'report.json' })
    assert.equal(outside.isError, true)
    assert.match(outside.content[0].text, /outside the project folder/)
  } finally { await again.close() }
})

test('the CLI creates the draft once; the plain-text check shows a probe as the game\'s own, shortened value', { skip }, () => {
  const dir = cleanProject({ extraJs: `window.__probe = () => ({ state: 'play${ESC}[2J', note: ${JSON.stringify('x'.repeat(600))} })` })
  const r = run(['check', dir])
  const line = r.stdout.split('\n').find(l => l.startsWith('probe '))
  assert.ok(line, r.stdout.slice(0, 500))
  assert.match(line, /the game's own value, shortened/)
  assert.ok(line.length < 300, `${line.length}`)
  assert.doesNotMatch(r.stdout, /\u001b/)
})
