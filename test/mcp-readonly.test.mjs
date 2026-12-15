import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createAuthorKey } from '../src/core/authorkey.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { cleanProject } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-ro-${name}-`))
const text = (r) => r.content.map(c => c.text).join('\n')

async function inProcess() {
  const { server, close } = createMotionPadServer({})
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '0' }, { capabilities: { elicitation: {} } })
  await Promise.all([server.connect(a), client.connect(b)])
  return { client, close: async () => { await client.close(); await close() } }
}

test('the tool list has export, pair and the page-first key tools, no upload, and no tool that asks the host for approval', async () => {
  const { client, close } = await inProcess()
  try {
    const { tools } = await client.listTools()
    const names = tools.map(t => t.name)
    assert.ok(names.includes('export') && names.includes('pair'), names.join(','))
    assert.ok(!names.some(n => /key[_ -]?(export|import)|upload|publish/i.test(n)), names.join(','))
    for (const n of ['key_protect', 'key_unprotect', 'key_backup', 'key_restore', 'key_replace']) assert.ok(names.includes(n), n)
    assert.ok(!JSON.stringify(tools).match(/requiresUserInteraction/i))
    assert.match(tools.find(t => t.name === 'export').description, /Studio never uploads/)
    assert.ok(tools.every(t => t.annotations.openWorldHint === false), 'no tool claims to reach beyond this computer')
    assert.deepEqual(tools.filter(t => t.annotations.destructiveHint).map(t => t.name).sort(), ['key_replace', 'key_restore'])
    assert.ok(!(client.getInstructions() ?? '').match(/approval|approve/i))
  } finally { await close() }
})

test('the dashboard tool listens on loopback only, and starting a server is the only socket any tool here opens', async () => {
  const listened = []
  const original = net.Server.prototype.listen
  net.Server.prototype.listen = function (...args) { listened.push(args); return original.apply(this, args) }
  const dir = cleanProject()
  const keys = join(temp('keys'), 'k')
  const previous = { key: process.env.MPSTUDIO_KEY_DIR, state: process.env.MPSTUDIO_STATE_DIR, open: process.env.MPSTUDIO_NO_OPEN }
  process.env.MPSTUDIO_KEY_DIR = keys
  process.env.MPSTUDIO_STATE_DIR = temp('state')
  process.env.MPSTUDIO_NO_OPEN = '1'
  const { client, close } = await inProcess()
  try {
    const r = await client.callTool({ name: 'dashboard', arguments: { projectDir: dir } })
    assert.ok(!r.isError, text(r))
    assert.match(r.structuredContent.url, /^http:\/\/127\.0\.0\.1:\d+\//)
    assert.ok(listened.length >= 1)
    for (const [first, second] of listened) assert.ok([first?.host, first, second].some(v => v === '127.0.0.1'), `listens on ${JSON.stringify([first, second])}`)
    assert.ok(!JSON.stringify(r).includes(dir), 'no absolute folder in the result')
  } finally {
    net.Server.prototype.listen = original
    for (const [name, value] of [['MPSTUDIO_KEY_DIR', previous.key], ['MPSTUDIO_STATE_DIR', previous.state], ['MPSTUDIO_NO_OPEN', previous.open]]) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
    await close()
  }
})

test('calling a key operation by its command line name is refused, loads no key and opens no socket', async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const previousKeyDir = process.env.MPSTUDIO_KEY_DIR
  process.env.MPSTUDIO_KEY_DIR = keys
  const touched = []
  const listened = []
  const originals = { readFile: fs.promises.readFile, open: fs.promises.open, readFileSync: fs.readFileSync, openSync: fs.openSync, listen: net.Server.prototype.listen }
  const note = (path) => { if (String(path).startsWith(keys)) touched.push(String(path)) }
  fs.promises.readFile = function (path, ...rest) { note(path); return originals.readFile.call(this, path, ...rest) }
  fs.promises.open = function (path, ...rest) { note(path); return originals.open.call(this, path, ...rest) }
  fs.readFileSync = function (path, ...rest) { note(path); return originals.readFileSync.call(this, path, ...rest) }
  fs.openSync = function (path, ...rest) { note(path); return originals.openSync.call(this, path, ...rest) }
  net.Server.prototype.listen = function (...args) { listened.push(args); return originals.listen.apply(this, args) }
  syncBuiltinESMExports()
  const { client, close } = await inProcess()
  try {
    for (const [name, args, pattern] of [
      ['key_export', { file: 'x' }, /called key_backup/],
      ['key-export', {}, /called key_backup/],
      ['key_import', { file: 'x', force: true }, /called key_restore/],
      ['key import', {}, /called key_restore/],
    ]) {
      const r = await client.callTool({ name, arguments: args })
      assert.equal(r.isError, true, name)
      assert.match(text(r), /E_ARGS/)
      assert.match(text(r), pattern)
      assert.match(text(r), /nothing was changed or opened/)
    }
    assert.deepEqual(touched, [], 'no key file was opened')
    assert.deepEqual(listened, [], 'no socket was opened')
  } finally {
    Object.assign(fs.promises, { readFile: originals.readFile, open: originals.open })
    Object.assign(fs, { readFileSync: originals.readFileSync, openSync: originals.openSync })
    net.Server.prototype.listen = originals.listen
    syncBuiltinESMExports()
    if (previousKeyDir === undefined) delete process.env.MPSTUDIO_KEY_DIR
    else process.env.MPSTUDIO_KEY_DIR = previousKeyDir
    await close()
  }
})

test('the packaged skills teach the waiting-for-person protocol for export and pair and leave the key steps to the person on a page', () => {
  const files = ['README.md', 'plugin/README.md', 'plugin/.claude-plugin/plugin.json', 'plugin/.codex-plugin/plugin.json', 'skills/export-game/SKILL.md', 'skills/motionpad-game/SKILL.md', 'skills/README.md']
  for (const f of files) {
    const body = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
    assert.ok(!/status, export, pair|status`, `export` and `pair`|through a tool call the person approves|requiresUserInteraction"\]`, so the host asks/.test(body), f)
  }
  const skill = fs.readFileSync(new URL('../skills/export-game/SKILL.md', import.meta.url), 'utf8')
  assert.match(skill, /waiting-for-person/)
  assert.match(skill, /`handoff_status`/)
  assert.match(skill, /Studio never uploads/)
  assert.match(skill, /are finished by the person: you may start them/)
  assert.match(skill, /A passphrase, the key and the backup never pass through you/)
  assert.ok(!/There is no MCP tool for them: if you try `export`/.test(skill))
})
