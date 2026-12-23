// The local dashboard: a read-only page for the person who owns the project. It has its own
// server and origin (never the game preview, never the pairing or sensor listeners), binds the
// loopback address only, and answers a request only when the Host, the Origin, the browser's
// Fetch Metadata and a per-start token all agree. See docs/security.md, "The local dashboard".
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runDoctor } from '../core/doctor.js'
import { watchPage } from '../core/server.js'
import { fixRoot } from './safe-read.js'
import { takeSnapshot } from './snapshot.js'

export const TOKEN_HEADER = 'x-dashboard-token'
const WEB = fileURLToPath(new URL('./web/', import.meta.url))
// The set-up player the preview shares (src/web/), served under /assets/mat/.
const SHARED = fileURLToPath(new URL('../web/', import.meta.url))
const SHARED_FILES = ['mat-shape.js', 'mat-tile.js', 'setup-frames.js', 'setup-player.js', 'setup.css']
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' }
const SHOT_ID = /^\/img\/(shot-\d{1,3})$/
const RELOAD_GAP_MS = 1000
export const MAX_URL_LENGTH = 2048

const CSP = ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'", "worker-src 'none'"].join('; ')
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
})

/** Dashboard files, fixed when the server starts: the request never chooses a file. */
function loadStatic() {
  const files = new Map()
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name)
      if (e.isDirectory()) walk(path)
      else if (e.isFile()) {
        const ext = e.name.slice(e.name.lastIndexOf('.'))
        if (!TYPES[ext]) continue
        const route = '/' + relative(WEB, path).split(sep).join('/')
        files.set(route === '/index.html' ? '/' : route, { type: TYPES[ext], body: readFileSync(path) })
      }
    }
  }
  walk(WEB)
  for (const name of SHARED_FILES) files.set(`/assets/mat/${name}`, { type: TYPES[name.slice(name.lastIndexOf('.'))], body: readFileSync(join(SHARED, name)) })
  return files
}

const digest = (s) => createHash('sha256').update(s).digest()

/**
 * Starts the dashboard. Returns { port, origin, token, url (with the token in the fragment),
 * address, close, reload, page }. The token is returned to the caller only; the server never prints,
 * logs or stores it anywhere else. page is the page's watchPage (src/core/server.js).
 */
export async function startDashboard({ projectDir, keyFolder, doctor, doctorOptions, reloadGapMs = RELOAD_GAP_MS, pageGraceMs } = {}) {
  const watch = watchPage({ graceMs: pageGraceMs })
  const probes = doctor ?? await runDoctor({ keyFolder, ...doctorOptions })
  const statics = loadStatic()
  const token = randomBytes(32).toString('base64url')
  const tokenDigest = digest(token)
  const root = await fixRoot(projectDir)
  let snapshot = await takeSnapshot({ projectDir, keyFolder, doctor: probes, root })
  let lastReload = Date.now()
  let pending = null
  // Resolves with the way the call ended: updated, kept (a reload came less than the gap ago)
  // or failed (the old data stays). Callers that arrive during a run share its answer.
  const reload = () => {
    if (pending) return pending
    if (Date.now() - lastReload < reloadGapMs) return Promise.resolve('kept')
    pending = takeSnapshot({ projectDir, keyFolder, doctor: probes, root })
      .then((next) => { snapshot = next; return 'updated' }, () => 'failed')
      .finally(() => { lastReload = Date.now(); pending = null })
    return pending
  }

  let host = ''
  let origin = ''

  const reply = (req, res, status, type, body, extra = {}) => {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body)
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Content-Length': data.length, ...extra })
    res.end(req.method === 'HEAD' ? undefined : data)
  }
  const fail = (req, res, status, why) => reply(req, res, status, 'application/json; charset=utf-8', JSON.stringify({ error: why }), status === 405 ? { Allow: 'GET, HEAD' } : {})
  const json = (req, res, value) => reply(req, res, 200, 'application/json; charset=utf-8', JSON.stringify(value))

  const authorised = (req) => {
    const given = req.headers[TOKEN_HEADER]
    return typeof given === 'string' && timingSafeEqual(digest(given), tokenDigest)
  }

  const DATA = {
    '/api/project': () => snapshot.project,
    '/api/mat': () => snapshot.mat,
    '/api/check': () => snapshot.check,
    '/api/environment': () => snapshot.environment,
  }

  const server = createServer({ maxHeaderSize: 8192 }, async (req, res) => {
    req.resume()
    try {
      if (req.headers.host !== host) return fail(req, res, 403, 'wrong host')
      if (req.headers.origin !== undefined && req.headers.origin !== origin) return fail(req, res, 403, 'wrong origin')
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(req, res, 405, 'GET and HEAD only')
      if (typeof req.url !== 'string' || !req.url.startsWith('/')) return fail(req, res, 400, 'bad request')
      if (req.url.length > MAX_URL_LENGTH) return fail(req, res, 414, 'address too long')
      const path = req.url.split(/[?#]/, 1)[0]
      const site = req.headers['sec-fetch-site']
      const dest = req.headers['sec-fetch-dest']
      if (dest === 'iframe' || dest === 'frame' || dest === 'embed' || dest === 'object') return fail(req, res, 403, 'not for embedding')
      const isPage = path === '/'
      if (site !== undefined && site !== 'same-origin' && !(isPage && site === 'none')) return fail(req, res, 403, 'cross-site request')

      const shot = SHOT_ID.exec(path)
      const isData = Object.hasOwn(DATA, path) || path === '/api/reload' || shot !== null
      if (!isData) {
        const file = statics.get(path)
        if (!file) return fail(req, res, 404, 'not found')
        if (isPage) watch.fetched(req)
        else if (path.startsWith('/assets/lang/')) watch.asked()
        return reply(req, res, 200, file.type, file.body)
      }
      if (!authorised(req)) return fail(req, res, 401, 'a valid token is needed')
      if (path === '/api/reload') {
        const status = req.method === 'GET' ? await reload() : 'kept'
        return json(req, res, { status, at: snapshot.at })
      }
      if (shot) {
        const png = snapshot.shots.get(shot[1])
        if (!png) return fail(req, res, 404, 'no such screenshot')
        return reply(req, res, 200, 'image/png', png)
      }
      return json(req, res, DATA[path]())
    } catch {
      if (!res.headersSent) fail(req, res, 500, 'internal error')
      else res.destroy()
    }
  })
  server.requestTimeout = 10000
  server.headersTimeout = 5000
  server.maxRequestsPerSocket = 200

  await new Promise((ok, bad) => {
    server.once('error', bad)
    server.listen({ host: '127.0.0.1', port: 0 }, ok)
  })
  const { address, port } = server.address()
  host = `127.0.0.1:${port}`
  origin = `http://${host}`

  return {
    address,
    port,
    origin,
    token,
    url: `${origin}/#t=${token}`,
    reload,
    page: watch,
    close: () => new Promise((ok) => { server.close(() => ok()); server.closeAllConnections() }),
  }
}
