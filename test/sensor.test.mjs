import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { MAX_LINES_PER_SECOND, parseLine, startSensor } from '../src/core/sensor.js'
import { SENSOR_ROUTE, startGameServer } from '../src/core/server.js'
import { loadRuntime } from './runtime-harness.mjs'

const plain = (v) => JSON.parse(JSON.stringify(v))
const wait = (ms) => new Promise(r => setTimeout(r, ms))

function call(port, method, path, { headers = {}, body } = {}) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const parts = []
      res.on('data', c => parts.push(c))
      res.on('end', () => ok({ status: res.statusCode, text: Buffer.concat(parts).toString('utf8') }))
    })
    req.on('error', fail)
    req.end(body)
  })
}

/** Opens the event stream; write(line) sends one line, closed resolves when the server drops it. */
function openStream(port, token) {
  const req = http.request({ host: '127.0.0.1', port, method: 'POST', path: `/s/${token}/events`, headers: { 'Transfer-Encoding': 'chunked' } })
  let status = null
  const closed = new Promise(r => { req.on('close', () => r(status)); req.on('error', () => {}) })
  req.on('response', (res) => { status = res.statusCode; res.resume() })
  req.flushHeaders()
  return { write: (line) => req.write(`${typeof line === 'string' ? line : JSON.stringify(line)}\n`), end: () => req.end(), closed }
}

async function paired(options = {}) {
  const sensor = await startSensor({ host: '127.0.0.1', ...options })
  const code = new URL(sensor.url).pathname.split('/')[2]
  const messages = []
  sensor.subscribe(m => messages.push(m))
  const r = await call(sensor.port, 'POST', `/s/${code}/pair`)
  return { sensor, code, messages, pair: r, token: r.status === 200 ? JSON.parse(r.text).token : null }
}

test('sensor: the code pairs once and gives a token and the time', async () => {
  const { sensor, code, pair } = await paired({ now: () => 123456 })
  try {
    assert.equal(pair.status, 200)
    const body = JSON.parse(pair.text)
    assert.deepEqual(Object.keys(body).sort(), ['nowUs', 'token', 'v'])
    assert.equal(body.v, 1)
    assert.equal(body.nowUs, 123456)
    assert.match(body.token, /^[A-Za-z0-9_-]{22}$/)
    assert.notEqual(body.token, code)
    assert.equal((await call(sensor.port, 'POST', `/s/${code}/pair`)).status, 404)
    assert.equal((await call(sensor.port, 'GET', `/s/${code}/clock`)).status, 404)
    assert.deepEqual(JSON.parse((await call(sensor.port, 'GET', `/s/${body.token}/clock`)).text), { nowUs: 123456 })
  } finally { await sensor.close() }
})

test('sensor: wrong codes, wrong methods, other paths and pages are refused', async () => {
  const sensor = await startSensor({ host: '127.0.0.1' })
  const code = new URL(sensor.url).pathname.split('/')[2]
  try {
    assert.equal((await call(sensor.port, 'GET', `/s/${code}/pair`)).status, 404)
    assert.equal((await call(sensor.port, 'POST', `/s/${'A'.repeat(code.length)}/pair`)).status, 404)
    assert.equal((await call(sensor.port, 'POST', `/s/${code}/other`)).status, 404)
    assert.equal((await call(sensor.port, 'GET', '/')).status, 404)
    assert.equal((await call(sensor.port, 'GET', '/index.html')).status, 404)
    assert.equal((await call(sensor.port, 'POST', `/s/${code}/pair`, { headers: { Origin: 'http://example.test' } })).status, 403)
    assert.equal((await call(sensor.port, 'POST', `/s/${code}/pair`)).status, 200, 'the refused tries did not spend the code')
  } finally { await sensor.close() }
})

test('sensor: the code expires', async () => {
  const sensor = await startSensor({ host: '127.0.0.1', ttlMs: 30 })
  const code = new URL(sensor.url).pathname.split('/')[2]
  try {
    await wait(80)
    await assert.rejects(call(sensor.port, 'POST', `/s/${code}/pair`), 'the listener closes with the code, it does not keep answering')
  } finally { await sensor.close() }
})

test('sensor: event lines reach subscribers in order, with connect and disconnect around them', async () => {
  const { sensor, token, messages } = await paired()
  try {
    const s = openStream(sensor.port, token)
    s.write({ k: 'live', on: true })
    s.write({ k: 'down', c: 3, s: 0.5, tUs: 1000, n: 1 })
    s.write({ k: 'up', c: 3, tUs: 2000, n: 2 })
    s.end()
    assert.equal(await s.closed, 204)
    assert.deepEqual(messages, [
      { t: 'sensor', state: 'connected' },
      { t: 'sensor', state: 'connected' },
      { t: 'edge', kind: 'down', cell: 3, strength: 0.5, tUs: 1000 },
      { t: 'edge', kind: 'up', cell: 3, strength: 0, tUs: 2000 },
      { t: 'sensor', state: 'disconnected' },
    ])
  } finally { await sensor.close() }
})

test('sensor: a malformed, repeated, oversized or too fast stream is dropped', async () => {
  const bad = [
    'not json',
    '{"k":"down","c":0,"s":1,"tUs":1,"n":1}',
    '{"k":"down","c":10,"s":1,"tUs":1,"n":1}',
    '{"k":"down","c":1,"s":2,"tUs":1,"n":1}',
    '{"k":"down","c":1,"tUs":1,"n":1}',
    '{"k":"down","c":1,"s":1,"tUs":-1,"n":1}',
    '{"k":"down","c":1,"s":1,"tUs":1.5,"n":1}',
    '{"k":"down","c":1,"s":1,"tUs":1,"n":0}',
    '{"k":"exec","c":1,"s":1,"tUs":1,"n":1}',
    '{"k":"live","on":"yes"}',
    '[]',
    `{"k":"up","c":1,"tUs":1,"n":1,"pad":"${'x'.repeat(300)}"}`,
    'x'.repeat(500),
  ]
  const { sensor, token, messages } = await paired()
  try {
    for (const line of bad) {
      messages.length = 0
      const s = openStream(sensor.port, token)
      s.write(line)
      assert.equal(await s.closed, null, line.slice(0, 40))
      assert.deepEqual(messages.filter(m => m.t === 'edge'), [], line.slice(0, 40))
    }
    const repeat = openStream(sensor.port, token)
    repeat.write({ k: 'down', c: 1, s: 1, tUs: 1, n: 5 })
    repeat.write({ k: 'up', c: 1, tUs: 2, n: 5 })
    assert.equal(await repeat.closed, null)
    messages.length = 0
    const flood = openStream(sensor.port, token)
    for (let n = 1; n <= MAX_LINES_PER_SECOND + 50; n++) flood.write({ k: n % 2 ? 'down' : 'up', c: 1, s: 1, tUs: n, n })
    assert.equal(await flood.closed, null)
    assert.ok(messages.filter(m => m.t === 'edge').length <= MAX_LINES_PER_SECOND)
  } finally { await sensor.close() }
})

test('sensor: a new stream replaces the old one; bye ends the session', async () => {
  const { sensor, token, messages } = await paired()
  try {
    const first = openStream(sensor.port, token)
    first.write({ k: 'down', c: 1, s: 1, tUs: 1, n: 1 })
    await wait(30)
    const second = openStream(sensor.port, token)
    assert.equal(await first.closed, null)
    second.write({ k: 'down', c: 2, s: 1, tUs: 2, n: 1 })
    await wait(30)
    assert.deepEqual(messages.filter(m => m.t === 'edge').map(m => m.cell), [1, 2])
    assert.equal((await call(sensor.port, 'POST', `/s/${token}/bye`)).status, 204)
    assert.equal(await second.closed, null)
    assert.equal(await sensor.done, 'phone ended the session', 'bye closes the listener too')
    await assert.rejects(call(sensor.port, 'GET', `/s/${token}/clock`), /ECONNREFUSED|socket hang up|ECONNRESET/)
    assert.equal(messages.at(-1).state, 'disconnected')
  } finally { await sensor.close() }
})

test('parseLine keeps only the documented fields', () => {
  assert.deepEqual(parseLine('{"k":"down","c":9,"s":0.25,"tUs":7,"n":3,"extra":"x"}', 2), { n: 3, edge: { t: 'edge', kind: 'down', cell: 9, strength: 0.25, tUs: 7 } })
  assert.equal(parseLine('{"k":"down","c":9,"s":0.25,"tUs":7,"n":2}', 2), null)
})

test('dev server with a sensor: the page gets the events on its own origin, and the boot line says so', async () => {
  const { sensor, token } = await paired()
  const served = await startGameServer({ source: async () => Buffer.from('<html><head></head></html>'), manifest: async () => Buffer.from('{}'), sensor })
  const plainServer = await startGameServer({ source: async () => null, manifest: async () => Buffer.from('{}') })
  try {
    const runtime = await (await fetch(`${served.origin}/__motionpad/runtime.js`)).text()
    assert.match(runtime.split('\n')[0], /"sensor":true/)
    assert.doesNotMatch((await (await fetch(`${plainServer.origin}/__motionpad/runtime.js`)).text()).split('\n')[0], /sensor/)
    assert.equal((await fetch(`${plainServer.origin}${SENSOR_ROUTE}`)).status, 404)

    const res = await fetch(`${served.origin}${SENSOR_ROUTE}`)
    assert.equal(res.headers.get('content-type'), 'text/event-stream')
    assert.match(res.headers.get('content-security-policy'), /connect-src 'self'/)
    const reader = res.body.getReader()
    const s = openStream(sensor.port, token)
    s.write({ k: 'down', c: 4, s: 1, tUs: 42, n: 1 })
    let text = ''
    while (!text.includes('"edge"')) text += Buffer.from((await reader.read()).value).toString('utf8')
    const data = text.split('\n').filter(l => l.startsWith('data: ')).map(l => JSON.parse(l.slice(6)))
    assert.deepEqual(data, [{ t: 'sensor', state: 'connected' }, { t: 'edge', kind: 'down', cell: 4, strength: 1, tUs: 42 }])
    await reader.cancel()
  } finally { await served.close(); await plainServer.close(); await sensor.close() }
})

test('runtime: remote steps carry the time they happened, alongside the keyboard', () => {
  const origin = 1_700_000_000_000
  const rt = loadRuntime({ startMs: 5000, timeOrigin: origin, boot: { layout: { id: 'full', groups: [{ cells: { 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, 7: 7, 8: 8, 9: 9 } }] }, seats: [0], sensor: true } })
  assert.equal(rt.eventSources.length, 1)
  assert.equal(rt.eventSources[0].url, '/__motionpad/sensor')
  const events = []
  for (const type of ['down', 'up']) rt.MotionPad.on(type, (e) => events.push(e))
  const remote = (m) => rt.eventSources[0].onmessage({ data: JSON.stringify(m) })

  remote({ t: 'edge', kind: 'down', cell: 3, strength: 0.5, tUs: (origin + 4960) * 1000 })
  rt.key('keydown', 'KeyQ')
  remote({ t: 'edge', kind: 'up', cell: 3, strength: 0, tUs: (origin + 4990) * 1000 })
  assert.deepEqual(plain(events).map(e => [e.type, e.cell, e.t, e.seq]), [['down', 3, 4960, 1], ['down', 1, 5000, 2], ['up', 3, 4990, 3]])

  events.length = 0
  remote({ t: 'edge', kind: 'down', cell: 7, strength: 1, tUs: (origin + 9000) * 1000 })
  assert.equal(events[0].t, 5000, 'a time ahead of the page clock is cut to now')
  remote({ t: 'sensor', state: 'disconnected' })
  assert.deepEqual(plain(events).map(e => [e.type, e.cell]), [['down', 7], ['up', 1], ['up', 7]])

  events.length = 0
  for (const bad of [{ t: 'edge', kind: 'down', cell: 0, strength: 1, tUs: 1 }, { t: 'edge', kind: 'tap', cell: 1, strength: 1, tUs: 1 }, { t: 'config', source: 'mat' }, 'x'.repeat(5000)]) remote(bad)
  rt.eventSources[0].onmessage({ data: 'not json' })
  assert.deepEqual(events, [])
  assert.deepEqual(rt.reported, [])
})

test('runtime: no remote input without the boot flag, and none inside an app', () => {
  assert.equal(loadRuntime({}).eventSources.length, 0)
  assert.equal(loadRuntime({ boot: { sensor: 'yes' } }).eventSources.length, 0)
  for (const mode of ['android', 'ios']) assert.equal(loadRuntime({ mode, boot: { sensor: true } }).eventSources.length, 0, mode)
})
