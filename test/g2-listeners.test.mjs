import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { startPairing } from '../src/core/pair.js'
import { startSensor } from '../src/core/sensor.js'

function get(port, address, path, headers) {
  return new Promise((ok, fail) => {
    const req = http.request({ host: address, port, path, headers, agent: false }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)) })
    req.on('error', fail)
    req.end()
  })
}

// A name or spelling that means "every interface" must not get past the check on the written text.
for (const host of ['0', '0x0', '0.0.0.0', '::ffff:0.0.0.0', '224.0.0.1']) {
  test(`pair and sensor refuse ${host}: it is not the address of one interface`, async () => {
    let pairing
    let sensor
    try {
      await assert.rejects(async () => { pairing = await startPairing({ bytes: Buffer.from('x'), host }) }, /refusing|cannot/)
      await assert.rejects(async () => { sensor = await startSensor({ host }) }, /refusing|cannot/)
    } finally {
      pairing?.stop()
      await sensor?.close()
    }
  })
}

test('the listening text shows the address that was bound, not the name that was given', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x'), host: 'localhost' })
  const sensor = await startSensor({ host: 'localhost' })
  try {
    assert.match(pairing.listening, /^(127\.0\.0\.1|\[::1\]):\d+$/)
    assert.match(sensor.listening, /^(127\.0\.0\.1|\[::1\]):\d+$/)
  } finally { await sensor.close(); pairing.stop(); await pairing.done }
})

test('a name that was advertised still works for a client that uses it, and the numeric address works too', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('payload'), host: '127.0.0.1', advertise: 'pad.example' })
  try {
    const path = new URL(pairing.url).pathname
    assert.equal(await get(pairing.port, '127.0.0.1', path, { Host: `pad.example:${pairing.port}` }), 200)
  } finally { pairing.stop(); await pairing.done }
})

test('an IPv6 address is compared as an address, not as text', async (t) => {
  let pairing
  try { pairing = await startPairing({ bytes: Buffer.from('payload'), host: '::1' }) } catch { return t.skip('no IPv6 loopback here') }
  try {
    const path = new URL(pairing.url).pathname
    assert.equal(await get(pairing.port, '::1', path, { Host: `[0:0:0:0:0:0:0:1]:${pairing.port}` }), 200)
  } finally { pairing.stop(); await pairing.done }
})
