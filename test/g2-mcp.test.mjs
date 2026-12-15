import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createMotionPadServer } from '../src/mcp/server.mjs'
import { cleanProject } from './helpers.mjs'

const ESC = String.fromCharCode(27)
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‮⁦]/

async function connect(options = {}) {
  const [a, b] = InMemoryTransport.createLinkedPair()
  const { server, close } = createMotionPadServer({ ...options })
  await server.connect(b)
  const client = new Client({ name: 'test', version: '0' }, {})
  await client.connect(a)
  return { client, close: async () => { await client.close(); await close() } }
}
const call = (client, name, args) => client.callTool({ name, arguments: args })

function get(port, path) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path, agent: false }, (res) => { res.resume(); res.on('end', ok) })
    req.on('error', fail)
    req.end()
  })
}

test('the preview server\'s log lines reach stderr sanitised and bounded', async () => {
  const dir = cleanProject()
  const { client, close } = await connect({ root: join(dir, '..') })
  const written = []
  const original = process.stderr.write
  process.stderr.write = (chunk, ...rest) => { written.push(String(chunk)); return true }
  try {
    const started = await call(client, 'preview', { projectDir: dir, action: 'start' })
    assert.ok(!started.isError, JSON.stringify(started.content))
    const port = new URL(started.structuredContent.addresses[0].url).port
    await get(port, `/%1b%5b31mred%0aforged%e2%80%aeline/${'a'.repeat(3000)}.png`)
    await call(client, 'preview', { projectDir: dir, action: 'stop' })
  } finally {
    process.stderr.write = original
    await close()
  }
  const lines = written.join('').split('\n').filter(Boolean)
  assert.ok(lines.some(l => l.startsWith('404')), 'the 404 was logged')
  for (const line of lines) {
    assert.doesNotMatch(line, CONTROL)
    assert.ok(line.length <= 400, `a log line is at most 400 characters (was ${line.length})`)
  }
  assert.equal(lines.filter(l => l.startsWith('forged')).length, 0)
})

test('tags and history return typed fields only: unknown tags are counted, not echoed', async () => {
  const dir = cleanProject()
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...config, version: `1.0${ESC}[2J-EVIL-VERSION`, tags: ['puzzle', `${ESC}[31mEVIL-TAG`, 'x'.repeat(4000)] }))
  const { client, close } = await connect({ root: join(dir, '..') })
  try {
    for (const name of ['tags', 'history']) {
      const r = await call(client, name, { projectDir: dir })
      assert.ok(!r.isError, JSON.stringify(r.content))
      const all = JSON.stringify(r.structuredContent) + r.content.map(c => c.text).join('\n')
      assert.doesNotMatch(all, /EVIL-TAG|xxxxxxxx/, `${name}: an unknown tag is not echoed`)
      assert.doesNotMatch(all, /\\u001b|\u001b/, `${name}: no escape character`)
    }
    const tags = await call(client, 'tags', { projectDir: dir })
    assert.equal(tags.structuredContent.project.unknownCount, 2)
    assert.ok(tags.structuredContent.project.tags.every(t => typeof t === 'string' && t.length <= 40))
    const history = await call(client, 'history', { projectDir: dir })
    assert.doesNotMatch(JSON.stringify(history.structuredContent), /EVIL-VERSION[^"]{100,}/)
  } finally { await close() }
})
