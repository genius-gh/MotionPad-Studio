import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { assertSingleAddress, bracketed, chooseAddress, hostHeaders, startPairing } from '../src/core/pair.js'
import { startSensor } from '../src/core/sensor.js'

const get = (port, path, headers = {}, host = '127.0.0.1') => new Promise((ok, fail) => {
  const req = http.request({ host, port, path, headers }, (res) => { const parts = []; res.on('data', c => parts.push(c)); res.on('end', () => ok({ status: res.statusCode, body: Buffer.concat(parts) })) })
  req.on('error', fail)
  req.end()
})

test('pair and sensor refuse a wildcard address instead of listening on every interface', async () => {
  for (const host of ['0.0.0.0', '::', '[::]', '0:0:0:0:0:0:0:0', '']) {
    await assert.rejects(startPairing({ bytes: Buffer.from('x'), host }), /refusing to listen/, `pair ${host}`)
    await assert.rejects(startSensor({ host }), /refusing to listen/, `sensor ${host}`)
  }
  assert.doesNotThrow(() => assertSingleAddress('192.0.2.7'))
  assert.doesNotThrow(() => assertSingleAddress('::1'))
})

test('an IPv6 literal is bracketed in the URL and in the Host comparison', async (t) => {
  assert.equal(bracketed('::1'), '[::1]')
  assert.equal(bracketed('[::1]'), '[::1]')
  assert.equal(bracketed('192.0.2.7'), '192.0.2.7')
  let pairing
  try { pairing = await startPairing({ bytes: Buffer.from('payload'), host: '::1' }) } catch { return t.skip('no IPv6 loopback here') }
  try {
    assert.match(pairing.url, /^http:\/\/\[::1\]:\d+\/p\//)
    const path = new URL(pairing.url).pathname
    const r = await get(pairing.port, path, { Host: `[::1]:${pairing.port}` }, '::1')
    assert.equal(r.status, 200)
    assert.equal(r.body.toString(), 'payload')
  } finally { pairing.stop(); await pairing.done }
  const sensor = await startSensor({ host: '::1' })
  try { assert.match(sensor.url, /^http:\/\/\[::1\]:\d+\/s\//) } finally { await sensor.close() }
})

test('a Host header without the port is accepted only where the port is the default one', () => {
  assert.deepEqual([...hostHeaders(['192.0.2.7'], 80)].sort(), ['192.0.2.7', '192.0.2.7:80'])
  assert.deepEqual([...hostHeaders(['192.0.2.7'], 4000)], ['192.0.2.7:4000'])
})

test('several LAN addresses are listed and the person must choose; one is taken; none is an error', () => {
  assert.equal(chooseAddress('192.0.2.9', ['198.51.100.1', '198.51.100.2']), '192.0.2.9')
  assert.equal(chooseAddress(undefined, ['198.51.100.1']), '198.51.100.1')
  assert.throws(() => chooseAddress(undefined, []), /no LAN address/)
  assert.throws(() => chooseAddress(undefined, ['198.51.100.1', '198.51.100.2']), (e) => /several LAN addresses \(198\.51\.100\.1, 198\.51\.100\.2\).*--host/.test(e.message))
})

test('when the pairing time is up, a download still running is cut and done resolves', async () => {
  const bytes = Buffer.alloc(32 * 1024 * 1024, 7)
  const pairing = await startPairing({ bytes, host: '127.0.0.1', ttlMs: 150, idleMs: 60000 })
  const path = new URL(pairing.url).pathname
  const req = http.get({ host: '127.0.0.1', port: pairing.port, path, headers: { Host: `127.0.0.1:${pairing.port}` } }, (res) => { res.pause() })
  req.on('error', () => {})
  const outcome = await Promise.race([pairing.done, new Promise(r => setTimeout(() => r('still open'), 5000))])
  req.destroy()
  assert.equal(outcome, 'expired', 'the stalled download did not keep the listener open')
})
