// `mpstudio preview --sensor`: a phone on the same network pairs once and streams step events here. This
// listener is the only one that faces the network; the game server stays on loopback. The phone
// sends which cell was stepped and when, nothing else, and gets back only a token and the time.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { performance } from 'node:perf_hooks'
import { bracketed, hostCheck, resolveListenHost } from './pair.js'

export const SENSOR_TTL_MS = 5 * 60 * 1000
export const SENSOR_TOKEN_TTL_MS = 4 * 60 * 60 * 1000
export const SENSOR_MAX_WRONG = 5
export const SENSOR_MAX_WRONG_TOKEN = 50
export const SENSOR_MAX_CONNECTIONS = 8
export const SENSOR_IDLE_MS = 10 * 1000
export const MAX_LINE_BYTES = 200
export const MAX_LINES_PER_SECOND = 200

/** Microseconds since the Unix epoch, on the clock a page of this machine can reproduce. */
export const epochUs = () => Math.round((performance.timeOrigin + performance.now()) * 1000)

const SECRET = /^[A-Za-z0-9_-]{1,64}$/
const isInt = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max
const same = (given, secret) => given.length === secret.length && timingSafeEqual(given, secret)

/** One event line as the message for the page, or null when it breaks the protocol. */
export function parseLine(text, lastN) {
  let m
  try { m = JSON.parse(text) } catch { return null }
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return null
  if (m.k === 'live') return typeof m.on === 'boolean' ? { live: m.on } : null
  if (m.k !== 'down' && m.k !== 'up') return null
  if (!isInt(m.c, 1, 9) || !isInt(m.tUs, 0, Number.MAX_SAFE_INTEGER) || !isInt(m.n, lastN + 1, Number.MAX_SAFE_INTEGER)) return null
  const strength = m.k === 'down' ? m.s : 0
  if (typeof strength !== 'number' || !(strength >= 0 && strength <= 1)) return null
  return { n: m.n, edge: { t: 'edge', kind: m.k, cell: m.c, strength, tUs: m.tUs } }
}

/**
 * Starts the listener on the one address `host` (the person's choice); `advertise` is the name put
 * in the URL (it defaults to `host`) and the only other Host header it answers to. Resolves to
 * { url, port, listening, done, subscribe(fn), close() }; `done` resolves with why the listener
 * closed on its own ('expired': the code ran out unused, 'locked': too many wrong codes, 'token expired').
 * Subscribers get the messages for the page: { t: 'edge', … } and { t: 'sensor', state: 'connected' | 'disconnected' }.
 */
export async function startSensor({ host = '127.0.0.1', advertise, port = 0, ttlMs = SENSOR_TTL_MS, tokenTtlMs = SENSOR_TOKEN_TTL_MS, maxConnections = SENSOR_MAX_CONNECTIONS, idleMs = SENSOR_IDLE_MS, now = epochUs, log = () => {} } = {}) {
  const address = await resolveListenHost(host)
  const code = randomBytes(16).toString('base64url')
  let codeBytes = Buffer.from(code)
  let token = null
  let stream = null
  let connected = false
  const subscribers = new Set()
  const publish = (message) => { for (const fn of subscribers) fn(message) }
  let wrongCodes = 0
  let wrongTokens = 0
  let hostAllowed = () => false
  let finish
  let ended = null
  const done = new Promise(r => { finish = r })
  const expiry = setTimeout(() => { if (!token) closeFor('expired') }, ttlMs)
  expiry.unref?.()
  let tokenTimer = null

  function closeFor(reason) {
    if (ended) return
    ended = reason
    codeBytes = null
    token = null
    clearTimeout(expiry)
    clearTimeout(tokenTimer)
    endStream(null)
    log(`sensor: listener closed (${reason})`)
    server.closeAllConnections?.()
    server.close(() => finish(reason))
  }

  function setConnected(value) {
    if (connected === value) return
    connected = value
    publish({ t: 'sensor', state: value ? 'connected' : 'disconnected' })
    log(value ? 'sensor: phone connected' : 'sensor: phone disconnected')
  }

  function endStream(reason) {
    if (!stream) return
    const { req } = stream
    stream = null
    if (reason) log(`sensor: stream closed (${reason})`)
    req.destroy()
    setConnected(false)
  }

  function takeEvents(req, res) {
    endStream('replaced by a new stream')
    const mine = { req }
    req.socket.setTimeout(0)
    stream = mine
    let pending = Buffer.alloc(0)
    let lastN = 0
    let windowStart = Date.now()
    let inWindow = 0
    setConnected(true)
    req.on('data', (chunk) => {
      if (stream !== mine) return
      pending = Buffer.concat([pending, chunk])
      for (;;) {
        const at = pending.indexOf(0x0a)
        if (at < 0) break
        const line = pending.subarray(0, at)
        pending = pending.subarray(at + 1)
        if (line.length === 0) continue
        if (line.length > MAX_LINE_BYTES) return endStream('line too long')
        const t = Date.now()
        if (t - windowStart >= 1000) { windowStart = t; inWindow = 0 }
        if (++inWindow > MAX_LINES_PER_SECOND) return endStream('too many events')
        const parsed = parseLine(line.toString('utf8'), lastN)
        if (!parsed) return endStream('malformed event')
        if (parsed.edge) { lastN = parsed.n; publish(parsed.edge) }
        else publish({ t: 'sensor', state: parsed.live ? 'connected' : 'disconnected' })
      }
      if (pending.length > MAX_LINE_BYTES) endStream('line too long')
    })
    req.on('end', () => {
      if (stream !== mine) return
      stream = null
      res.writeHead(204, { 'Cache-Control': 'no-store' })
      res.end()
      setConnected(false)
    })
    req.on('close', () => { if (stream === mine) endStream(null) })
  }

  const server = createServer((req, res) => {
    const reply = (status, body) => {
      const bytes = body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body))
      res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Length': bytes.length, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) })
      res.end(bytes)
    }
    // A web page must never be able to act as the sensor, whatever network it was loaded from.
    if (req.headers.origin !== undefined) return reply(403)
    // A name that is not ours is not the phone's address.
    if (!hostAllowed(req.headers.host)) return reply(404)
    let m = null
    try { m = /^\/s\/([^/]+)\/(pair|clock|events|bye)$/.exec(new URL(req.url, 'http://x').pathname) } catch { /* a request line that is no URL gets the same 404 as a wrong code */ }
    if (!m || !SECRET.test(m[1])) return reply(404)
    const given = Buffer.from(m[1])
    const action = m[2]
    if (action === 'pair') {
      if (req.method !== 'POST') return reply(404)
      if (!codeBytes || !same(given, codeBytes)) {
        if (codeBytes && ++wrongCodes >= SENSOR_MAX_WRONG) setImmediate(() => closeFor('locked'))
        return reply(404)
      }
      codeBytes = null
      clearTimeout(expiry)
      token = Buffer.from(randomBytes(16).toString('base64url'))
      tokenTimer = setTimeout(() => closeFor('token expired'), tokenTtlMs)
      tokenTimer.unref?.()
      log('sensor: paired; the code is spent')
      return reply(200, { v: 1, token: token.toString(), nowUs: now() })
    }
    if (!token || !same(given, token)) {
      if (token && ++wrongTokens >= SENSOR_MAX_WRONG_TOKEN) setImmediate(() => closeFor('locked'))
      return reply(404)
    }
    if (action === 'clock') return req.method === 'GET' ? reply(200, { nowUs: now() }) : reply(404)
    if (req.method !== 'POST') return reply(404)
    if (action === 'bye') {
      token = null
      endStream('phone ended the session')
      reply(204)
      // The session is over: the listener goes with it, so no later request finds an open port.
      setImmediate(() => closeFor('phone ended the session'))
      return
    }
    takeEvents(req, res)
  })
  // The event stream is one request that stays open for the whole session; everything else is
  // short. A connection that has said nothing for idleMs is dropped, except while it carries the stream.
  server.requestTimeout = 0
  server.headersTimeout = idleMs
  server.maxConnections = maxConnections
  server.setTimeout(idleMs)
  server.on('timeout', socket => socket.destroy())

  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, address, ok) })
  const bound = server.address()
  const actualPort = bound.port
  hostAllowed = hostCheck([bound.address, advertise ?? host], actualPort)
  return {
    url: `http://${bracketed(advertise ?? host)}:${actualPort}/s/${code}`,
    port: actualPort,
    listening: `${bracketed(bound.address)}:${actualPort}`,
    done,
    subscribe: (fn) => { subscribers.add(fn); return () => subscribers.delete(fn) },
    close: () => new Promise(ok => { clearTimeout(expiry); clearTimeout(tokenTimer); endStream(null); server.closeAllConnections?.(); if (!server.listening) return ok(); server.close(() => ok()) }),
  }
}
