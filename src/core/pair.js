// `mpstudio pair`: offers one package once over the local network. The pairing code
// is 128 random bits; it dies after the first complete download, after ttlMs, or after
// PAIR_MAX_WRONG wrong codes (the person runs `pair` again). The listener is bound to the one
// address the person chose, answers only a Host header that names it, and refuses any request a
// web page made (those carry an Origin).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'

export const PAIR_TTL_MS = 5 * 60 * 1000
export const PAIR_MAX_WRONG = 5
export const PAIR_MAX_CONNECTIONS = 16
export const PAIR_IDLE_MS = 10 * 1000

/** Every non-internal IPv4 address of this computer, in the order the system lists them. */
export function lanAddresses() {
  const found = []
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) found.push(a.address)
  }
  return found
}

/** The first non-internal IPv4 address, or null. */
export function lanAddress() {
  return lanAddresses()[0] ?? null
}

/**
 * The address a command listens on: the person's --host, else the one LAN address there is. With
 * several the person must choose (a VPN or a virtual adapter may be listed first); with none there is nothing to offer.
 */
export function chooseAddress(host, found = lanAddresses()) {
  if (host !== undefined) return host
  if (found.length === 1) return found[0]
  if (found.length === 0) throw new Error('no LAN address found; pass --host <address>')
  throw new Error(`this computer has several LAN addresses (${found.join(', ')}); pass --host <the one the phone can reach>`)
}

const WILDCARDS = new Set(['0.0.0.0', '::', '0:0:0:0:0:0:0:0', ''])

/** Listening on every interface is never what these commands want: the one address must be named. */
export function assertSingleAddress(host) {
  const bare = String(host).replace(/^\[|\]$/g, '').toLowerCase()
  if (WILDCARDS.has(bare) || /^0*(:0*)+$/.test(bare)) throw new Error(`refusing to listen on ${host || 'every interface'}: give the one address of this computer the phone should use (--host <address>)`)
}

// What one interface's own address can never be: "this network", multicast, reserved and broadcast
// (IPv4), the unspecified and multicast addresses (IPv6). An IPv4-mapped IPv6 address is checked as the IPv4 one.
const NOT_ONE_INTERFACE = new BlockList()
NOT_ONE_INTERFACE.addSubnet('0.0.0.0', 8)
NOT_ONE_INTERFACE.addSubnet('224.0.0.0', 4)
NOT_ONE_INTERFACE.addSubnet('240.0.0.0', 4)
NOT_ONE_INTERFACE.addAddress('::', 'ipv6')
NOT_ONE_INTERFACE.addSubnet('ff00::', 8, 'ipv6')

/**
 * The numeric address a command binds: a name is resolved first, and an address that is not the
 * one address of one interface (the unspecified, multicast, reserved or broadcast ones, however
 * they were written or reached) is refused.
 */
export async function resolveListenHost(host) {
  assertSingleAddress(host)
  const bare = String(host).replace(/^\[|\]$/g, '')
  let address = bare
  if (isIP(bare) === 0) {
    try { address = (await lookup(bare)).address } catch { throw new Error(`cannot resolve ${JSON.stringify(String(host).slice(0, 80))} to an address of this computer; pass --host <address>`) }
  }
  if (NOT_ONE_INTERFACE.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')) throw new Error(`refusing to listen on ${JSON.stringify(String(host).slice(0, 80))}: it is ${address}, not the one address of one interface (--host <address>)`)
  return address
}

/** A Host header value or an address with its port in one fixed form, or null: written differently, the same address compares equal. */
export function canonicalHost(value) {
  const text = String(value).toLowerCase()
  if (!/^[a-z0-9._:[\]-]+$/.test(text)) return null
  try {
    const url = new URL(`http://${text}`)
    return url.port ? `${url.hostname}:${url.port}` : url.hostname
  } catch { return null }
}

/** The Host header check of a listener: the bound address and the advertised name, at the port, in canonical form. */
export function hostCheck(names, port) {
  const allowed = new Set(names.filter(Boolean).map(n => canonicalHost(`${bracketed(n)}:${port}`)).filter(Boolean))
  return (header) => { const h = canonicalHost(header); return h !== null && allowed.has(h) }
}

/** A host as it is written in a URL or a Host header: an IPv6 literal in square brackets. */
export const bracketed = (name) => (name.includes(':') && !name.startsWith('[') ? `[${name}]` : name)

/** The Host header values a client that reached `name` at `port` sends; port 80 may be left out. */
export function hostHeaders(names, port) {
  const out = new Set()
  for (const n of names.filter(Boolean).map(x => bracketed(x).toLowerCase())) {
    out.add(`${n}:${port}`)
    if (port === 80) out.add(n)
  }
  return out
}

// One res.end(bytes) lets the Windows network stack take the whole payload at once, so 'finish' (and 'downloaded')
// would be reported for a phone that has read nothing. Chunks that wait for 'drain' keep the finish tied to the reader.
const SEND_CHUNK = 64 * 1024
function sendWithBackpressure(res, bytes) {
  let at = 0
  const pump = () => {
    while (at < bytes.length) {
      const end = Math.min(at + SEND_CHUNK, bytes.length)
      const room = res.write(bytes.subarray(at, end))
      at = end
      if (!room) { res.once('drain', pump); return }
    }
    res.end()
  }
  pump()
}

/**
 * Starts the server. `host` is the one address it listens on (the person's choice); `advertise`
 * is the name put in the URL (it defaults to `host`). Resolves to { url, code, sha256, port,
 * listening, done } once listening; `done` is a promise for 'downloaded', 'expired' or 'locked',
 * after which the server is closed.
 */
export async function startPairing({ bytes, host = '127.0.0.1', advertise, port = 0, ttlMs = PAIR_TTL_MS, maxConnections = PAIR_MAX_CONNECTIONS, idleMs = PAIR_IDLE_MS }) {
  const address = await resolveListenHost(host)
  const code = randomBytes(16).toString('base64url')
  const codeBytes = Buffer.from(code)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  let state = 'open'
  let inFlight = false
  let wrong = 0
  let finish
  const done = new Promise(r => { finish = r })

  let hostAllowed = () => false
  const server = createServer((req, res) => {
    const refuse = () => {
      res.writeHead(404, { 'Cache-Control': 'no-store', 'Content-Length': 0 })
      return res.end()
    }
    // A web page cannot be the phone, and a name that is not ours is not the phone's address.
    if (req.headers.origin !== undefined || !hostAllowed(req.headers.host)) return refuse()
    let m = null
    try { m = /^\/p\/([A-Za-z0-9_-]{1,64})$/.exec(new URL(req.url, 'http://x').pathname) } catch { /* a request line that is no URL gets the same 404 as a wrong code */ }
    const given = m ? Buffer.from(m[1]) : Buffer.alloc(0)
    const match = given.length === codeBytes.length && timingSafeEqual(given, codeBytes)
    // Only a request that tried a code counts against the budget; one that carries none cannot lock the pairing.
    if (m && !match && state === 'open' && ++wrong >= PAIR_MAX_WRONG) setImmediate(() => end('locked'))
    if (req.method !== 'GET' || !match || state !== 'open' || inFlight) return refuse()
    inFlight = true
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    })
    res.on('finish', () => { inFlight = false; end('downloaded') })
    res.on('close', () => { inFlight = false })
    sendWithBackpressure(res, bytes)
  })

  server.maxConnections = maxConnections
  server.setTimeout(idleMs)
  server.headersTimeout = idleMs
  server.requestTimeout = idleMs
  server.on('timeout', socket => socket.destroy())

  const timer = setTimeout(() => end('expired'), ttlMs)
  function end(reason) {
    if (state !== 'open') return
    state = reason
    clearTimeout(timer)
    server.close(() => finish(reason))
    // A download still running when the time is up or the code is locked is cut; a finished one is let go.
    if (reason === 'downloaded') server.closeIdleConnections?.()
    else server.closeAllConnections?.()
  }

  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, address, ok) })
  const bound = server.address()
  const actualPort = bound.port
  hostAllowed = hostCheck([bound.address, advertise ?? host], actualPort)
  const url = `http://${bracketed(advertise ?? host)}:${actualPort}/p/${code}#sha256=${sha256}`
  return { url, code, sha256, port: actualPort, listening: `${bracketed(bound.address)}:${actualPort}`, done, stop: () => end('expired') }
}
