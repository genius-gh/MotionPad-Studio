import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import http from 'node:http'
import { connect } from 'node:net'
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { PAIR_MAX_WRONG, hostHeaders, lanAddress, startPairing } from '../src/core/pair.js'
import { readConfinedFile } from '../src/core/confine.js'
import { FOLDER_LINKS, linkFolder, linkTitle, noLinks } from './link-kit.mjs'
import { SENSOR_MAX_WRONG, startSensor } from '../src/core/sensor.js'
import { folderSource, startGameServer } from '../src/core/server.js'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-l-${name}-`))
const wait = (ms) => new Promise(r => setTimeout(r, ms))

function call(port, method, path, headers = {}) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers, agent: false }, (res) => {
      const parts = []
      res.on('data', c => parts.push(c))
      res.on('end', () => ok({ status: res.statusCode, text: Buffer.concat(parts).toString('utf8') }))
    })
    req.on('error', fail)
    req.end()
  })
}
const refused = (port) => new Promise(ok => { const s = connect(port, '127.0.0.1'); s.once('error', () => ok(true)); s.once('connect', () => { s.destroy(); ok(false) }) })
const codeOf = (url) => new URL(url).pathname.split('/')[2]

test('hostHeaders names the address and the advertised name with the port', () => {
  assert.deepEqual([...hostHeaders(['192.0.2.7', 'Pad.Example', undefined], 4000)].sort(), ['192.0.2.7:4000', 'pad.example:4000'])
  assert.deepEqual([...hostHeaders(['::1'], 80)].sort(), ['[::1]', '[::1]:80'], 'port 80 may be left out of Host')
  assert.deepEqual([...hostHeaders(['::1'], 8080)], ['[::1]:8080'])
})

test('pair and sensor listen on the one address they are given; the default is loopback', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x') })
  const sensor = await startSensor({})
  try {
    assert.match(pairing.listening, /^127\.0\.0\.1:\d+$/)
    assert.match(sensor.listening, /^127\.0\.0\.1:\d+$/)
    const lan = lanAddress()
    if (lan) {
      const reach = (port) => new Promise(ok => { const s = connect(port, lan); s.once('error', () => ok(false)); s.once('connect', () => { s.destroy(); ok(true) }) })
      assert.equal(await reach(pairing.port), false, 'not reachable on the network address')
      assert.equal(await reach(sensor.port), false)
    }
  } finally { await sensor.close(); pairing.stop(); await pairing.done }
})

test('pair: a wrong Host or any Origin is refused without spending the code or the wrong-code budget', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('payload'), host: '127.0.0.1', advertise: '127.0.0.1' })
  const url = `/p/${pairing.code}`
  try {
    for (let i = 0; i < PAIR_MAX_WRONG + 2; i++) {
      assert.equal((await call(pairing.port, 'GET', `/p/wrong${i}x`, { Host: 'evil.example' })).status, 404)
      assert.equal((await call(pairing.port, 'GET', url, { Origin: 'http://evil.example' })).status, 404)
    }
    assert.equal((await call(pairing.port, 'GET', url, { Host: 'evil.example' })).status, 404)
    assert.equal((await call(pairing.port, 'GET', url, { Origin: 'null' })).status, 404)
    for (let i = 0; i < PAIR_MAX_WRONG + 2; i++) assert.equal((await call(pairing.port, 'GET', i % 2 ? '/' : '/other/path')).status, 404, 'code-less requests are free')
    const ok = await call(pairing.port, 'GET', url)
    assert.deepEqual([ok.status, ok.text], [200, 'payload'])
    assert.equal(await pairing.done, 'downloaded')
  } finally { pairing.stop() }
})

test('pair: the advertised name is accepted as Host', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('p'), host: '127.0.0.1', advertise: 'pad.example' })
  try {
    const port = pairing.port
    assert.equal((await call(port, 'GET', `/p/${pairing.code}`, { Host: `pad.example:${port}` })).status, 200)
  } finally { pairing.stop() }
})

test('sensor: wrong Host is refused and spends nothing; wrong codes lock it; code-less requests do not', async () => {
  const sensor = await startSensor({ host: '127.0.0.1' })
  const code = codeOf(sensor.url)
  for (let i = 0; i < SENSOR_MAX_WRONG + 2; i++) {
    assert.equal((await call(sensor.port, 'POST', `/s/${code}/pair`, { Host: 'evil.example' })).status, 404)
    assert.equal((await call(sensor.port, 'GET', i % 2 ? '/' : '/x/y/z')).status, 404)
  }
  for (let i = 0; i < SENSOR_MAX_WRONG; i++) assert.equal((await call(sensor.port, 'POST', `/s/${'B'.repeat(21)}${i}/pair`)).status, 404)
  assert.equal(await sensor.done, 'locked')
  assert.equal(await refused(sensor.port), true, 'the listener is closed, not only the code')
  await sensor.close()
})

test('sensor: the listener closes when the code expires unused', async () => {
  const sensor = await startSensor({ host: '127.0.0.1', ttlMs: 40 })
  assert.equal(await sensor.done, 'expired')
  assert.equal(await refused(sensor.port), true)
  await sensor.close()
})

test('sensor: the token has its own lifetime; the listener closes when it ends', async () => {
  const sensor = await startSensor({ host: '127.0.0.1', tokenTtlMs: 150 })
  const paired = await call(sensor.port, 'POST', `/s/${codeOf(sensor.url)}/pair`)
  const token = JSON.parse(paired.text).token
  assert.equal((await call(sensor.port, 'GET', `/s/${token}/clock`)).status, 200)
  assert.equal(await sensor.done, 'token expired')
  assert.equal(await refused(sensor.port), true)
  await sensor.close()
})

test('sensor: connections are capped, idle ones are dropped, an open event stream is not', async () => {
  const sensor = await startSensor({ host: '127.0.0.1', maxConnections: 3, idleMs: 250 })
  const code = codeOf(sensor.url)
  const token = JSON.parse((await call(sensor.port, 'POST', `/s/${code}/pair`)).text).token
  const stream = http.request({ host: '127.0.0.1', port: sensor.port, method: 'POST', path: `/s/${token}/events`, headers: { 'Transfer-Encoding': 'chunked' }, agent: false })
  let streamClosed = false
  stream.on('close', () => { streamClosed = true }).on('error', () => {})
  stream.flushHeaders()
  await wait(50)
  const open = () => new Promise((ok, fail) => { const s = connect(sensor.port, '127.0.0.1', () => ok(s)); s.once('error', fail) })
  const closed = (s) => new Promise(ok => s.once('close', ok))
  try {
    const held = [await open(), await open()]
    const extra = await open().catch(() => null)
    if (extra) await Promise.race([closed(extra), wait(300).then(() => { throw new Error('the connection over the cap stayed open') })])
    await Promise.race([Promise.all(held.map(closed)), wait(3000).then(() => { throw new Error('idle connections stayed open') })])
    assert.equal(streamClosed, false, 'a quiet event stream is kept')
  } finally { stream.destroy(); await sensor.close() }
})

test('sensor: neither the code nor the token reaches the log', async () => {
  const lines = []
  const sensor = await startSensor({ host: '127.0.0.1', log: (l) => lines.push(l) })
  const code = codeOf(sensor.url)
  const token = JSON.parse((await call(sensor.port, 'POST', `/s/${code}/pair`)).text).token
  await call(sensor.port, 'POST', `/s/${token}/bye`)
  await sensor.close()
  assert.ok(lines.length > 0)
  for (const l of lines) assert.ok(!l.includes(code) && !l.includes(token), l)
})

// ---- preview server

async function served(options = {}) {
  return startGameServer({ source: async (p) => (p === 'index.html' ? Buffer.from('<html><head></head><body>game</body></html>') : p === 'a.png' ? Buffer.from('png') : null), manifest: async () => Buffer.from('{}'), ...options })
}

test('preview: the game loads for the browser the way it asks (no metadata, a typed address, same origin)', async () => {
  const s = await served()
  try {
    const u = new URL(s.url)
    const port = Number(u.port)
    for (const headers of [{}, { 'Sec-Fetch-Site': 'none', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }, { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'image' }, { 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'empty', Origin: s.origin }, { Origin: `http://localhost:${port}` }]) {
      assert.equal((await call(port, 'GET', '/', { Host: `127.0.0.1:${port}`, ...headers })).status, 200, JSON.stringify(headers))
    }
    assert.equal((await call(port, 'GET', '/a.png', { Host: `127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin', 'Sec-Fetch-Dest': 'image' })).text, 'png')
  } finally { await s.close() }
})

test('preview: another site cannot load, fetch, embed or image anything; neither can a wrong Host or Origin', async () => {
  const s = await served()
  try {
    const port = Number(new URL(s.url).port)
    const host = { Host: `127.0.0.1:${port}` }
    for (const dest of ['document', 'iframe', 'image', 'script', 'empty', 'style', 'font', 'audio', 'video', 'worker', 'embed', 'object', 'frame']) {
      assert.equal((await call(port, 'GET', '/a.png', { ...host, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': dest })).status, 403, `cross-site ${dest}`)
    }
    assert.equal((await call(port, 'GET', '/a.png', { ...host, 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image' })).status, 403, 'a page on another port of this machine')
    assert.equal((await call(port, 'GET', '/', { ...host, 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' })).status, 403)
    assert.equal((await call(port, 'GET', '/', { ...host, 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' })).status, 200, 'a link followed from another local page still opens the game')
    for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:${port + 1}`, `https://127.0.0.1:${port}`]) {
      assert.equal((await call(port, 'GET', '/a.png', { ...host, Origin: origin })).status, 403, origin)
    }
    assert.equal((await call(port, 'GET', '/', { Host: 'evil.example' })).status, 403)
    assert.equal((await call(port, 'GET', '/', { Host: `127.0.0.1:${port + 1}` })).status, 403)
  } finally { await s.close() }
})

// ---- reading files

for (const kind of FOLDER_LINKS) test(linkTitle('a link swapped in for the file between the check and the open is not followed', kind), { skip: noLinks }, async () => {
  const dir = temp('swap')
  const outside = temp('swap-out')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  mkdirSync(join(dir, 'sub'))
  writeFileSync(join(dir, 'a.txt'), 'a')
  writeFileSync(join(dir, 'sub', 'b.txt'), 'b')
  writeFileSync(join(outside, 'b.txt'), 'secret b')

  const lastPart = folderSource(dir, { beforeOpen: (target) => { rmSync(target); symlinkSync(join(outside, 'secret.txt'), target) } })
  assert.equal(await lastPart('a.txt'), null)

  const middle = folderSource(dir, { beforeOpen: () => { renameSync(join(dir, 'sub'), join(dir, 'sub.old')); linkFolder(outside, join(dir, 'sub'), kind) } })
  assert.equal(await middle('sub/b.txt'), null)
  // rmSync refuses a directory link on Windows; unlink removes the link itself everywhere.
  unlinkSync(join(dir, 'sub'))
  renameSync(join(dir, 'sub.old'), join(dir, 'sub'))

  const quiet = folderSource(dir)
  assert.equal(await quiet('a.txt'), null, 'a.txt is now the swapped link')
  assert.equal((await quiet('sub/b.txt')).toString(), 'b')
})

test('only a regular file is read: a directory, a FIFO and a file that grew past the limit are refused', async () => {
  const dir = temp('kinds')
  mkdirSync(join(dir, 'd'))
  writeFileSync(join(dir, 'big.txt'), 'x'.repeat(100))
  assert.equal(await readConfinedFile(dir, join(dir, 'd')), null)
  assert.equal((await readConfinedFile(dir, join(dir, 'big.txt'), { maxBytes: 100 })).length, 100)
  assert.equal(await readConfinedFile(dir, join(dir, 'big.txt'), { maxBytes: 99 }), null)
  try { execFileSync('mkfifo', [join(dir, 'pipe')]) } catch { return }
  assert.equal(await Promise.race([readConfinedFile(dir, join(dir, 'pipe')), wait(2000).then(() => 'hung')]), null)
})
