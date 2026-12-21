// Serves a game the way the hosts do (contract proposal, part D): same security headers on every response,
// the runtime injected as the first script of every HTML page's <head>, and /manifest.json.
// With `storage`, the page's MotionPad.storage is answered here: the runtime posts each request
// to SAVES_ROUTE (preview-saves.js keeps the data).
// A page address may carry ?layout=<id>&players=<n>, or &seats=<g,g,...> (the groups taken, in
// player order, wins over players): the runtime then starts in that mat layout.
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve, sep } from 'node:path'
import { fixRoot, readConfinedFile } from './confine.js'
import { PAD_SETUP_NAME, readPadSetupSource, usesPadSetup } from './package.js'
import { bootConfig, padProblem } from './pad.js'
import { MAX_REQUEST_BYTES, SAVES_ROUTE } from './preview-saves.js'
import { MIME, SECURITY_HEADERS, extensionOf } from './spec.js'

export const RUNTIME_ROUTE = '/__motionpad/runtime.js'
export const SENSOR_ROUTE = '/__motionpad/sensor'
export const RUNTIME_FILE = new URL('../../contracts/motionpad-web/motionpad.js', import.meta.url)
// The preview's set-up page (src/web/), which plays pad-setup.json as a compatible app's lobby does.
export const SETUP_ROUTE = '/__motionpad/setup'
export const SETUP_DATA_ROUTE = '/__motionpad/setup.json'
const WEB_ROUTE = '/__motionpad/web/'
const WEB_DIR = new URL('../web/', import.meta.url)
const WEB_FILES = ['mat-shape.js', 'mat-tile.js', 'setup-frames.js', 'setup-player.js', 'setup-page.js', 'setup.css']

/**
 * Puts the runtime tag right after <head>, or after <html>, or at the very start. query: what
 * the runtime's own address carries on, so the script the page gets starts in that layout.
 */
export function injectRuntime(html, query = '') {
  const INJECT = `<script src="${RUNTIME_ROUTE}${query}"></script>`
  for (const re of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i]) {
    const m = re.exec(html)
    if (m) return html.slice(0, m.index + m[0].length) + INJECT + html.slice(m.index + m[0].length)
  }
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  return doctype ? doctype[0] + INJECT + html.slice(doctype[0].length) : INJECT + html
}

const SAFE_PARAM = /^[a-z0-9_-]{1,32}$/
const SEATS_PARAM = /^[0-7](,[0-7]){0,7}$/

/** The layout and player count of a page address, as the query for the runtime's address. */
function layoutQuery(params) {
  const out = new URLSearchParams()
  for (const name of ['layout', 'players']) {
    const value = params.get(name)
    if (value !== null && SAFE_PARAM.test(value)) out.set(name, value)
  }
  const seats = params.get('seats')
  if (seats !== null && SEATS_PARAM.test(seats)) out.set('seats', seats)
  const text = out.toString()
  return text ? `?${text}` : ''
}

/** A file source over a folder; never leaves it. beforeOpen is for tests (see readConfinedFile). */
export function folderSource(dir, { beforeOpen } = {}) {
  const root = resolve(dir)
  const fixed = fixRoot(root)
  return async (path) => {
    const full = resolve(join(root, path))
    if (full !== root && !full.startsWith(root + sep)) return null
    return readConfinedFile(await fixed, full, { beforeOpen })
  }
}

/**
 * A file source over a project: its output folder, and pad-setup.json at the top taken from the
 * project folder when game.json names one ("padSetup"), which is where the exported package has
 * it. Without "padSetup" a file of that name in the output folder is the game's own, as in 0.1.2.
 */
export function projectSource(config) {
  const output = folderSource(config.distDir)
  if (!usesPadSetup(config)) return output
  return async (path) => (path === PAD_SETUP_NAME ? (await readPadSetupSource(config.projectDir).catch(() => ({}))).bytes ?? null : output(path))
}

/** A file source over the files of a package read by zip-read.js. */
export function mapSource(files) {
  return async (path) => files.get(path) ?? null
}

/**
 * Starts the server. source(path) -> Buffer | null; manifest() -> Buffer for /manifest.json.
 * sensor: what startSensor() returned; its messages then reach the page as server-sent events on
 * SENSOR_ROUTE, and the runtime is told to listen there.
 * storage: async (request) -> storageResult | null (null: not a storage request), e.g. answerStorage
 * bound to a game id; the runtime is then told to post its storage requests to SAVES_ROUTE.
 * setup: async () -> what the set-up page plays (previewSetup in workflow.js); the page is served
 * at SETUP_ROUTE only with it, so a check or a playtest serves the game alone.
 * Returns { url, origin, server, close() }.
 */
export async function startGameServer({ source, manifest, entry = 'index.html', host = '127.0.0.1', port = 0, sensor = null, storage = null, setup = null, log = () => {} }) {
  const runtime = await readFile(RUNTIME_FILE)
  const web = new Map()
  if (setup) {
    web.set(SETUP_ROUTE, { type: MIME['.html'], body: await readFile(new URL('setup.html', WEB_DIR)) })
    for (const name of WEB_FILES) web.set(`${WEB_ROUTE}${name}`, { type: MIME[extensionOf(name)], body: await readFile(new URL(name, WEB_DIR)) })
  }
  // The layout the page asked for, as the line that sets it before the runtime's own code. A
  // manifest whose pad is wrong plays as one player on the whole mat; `check` reports the pad.
  const seatsOf = (text) => (text !== null && SEATS_PARAM.test(text) ? text.split(',').map(Number) : undefined)
  const bootLine = async (params) => {
    let pad
    try { pad = JSON.parse((await manifest()).toString('utf8')).pad } catch { pad = undefined }
    if (padProblem(pad)) pad = undefined
    const n = Number(params.get('players'))
    const boot = bootConfig(pad, { layoutId: params.get('layout') ?? undefined, players: Number.isSafeInteger(n) ? n : undefined, seats: seatsOf(params.get('seats')) })
    const extra = { ...(sensor ? { sensor: true } : {}), ...(storage ? { storage: { url: SAVES_ROUTE } } : {}) }
    return Buffer.from(`window.__mpBoot=${JSON.stringify({ ...boot, ...extra })};\n`, 'utf8')
  }
  const server = createServer(async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { ...SECURITY_HEADERS, ...(type ? { 'Content-Type': type } : {}), 'Content-Length': body.length })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') return send(405, null, Buffer.alloc(0))
    // A page on another origin must not be able to load the game or read from it (DNS rebinding,
    // a link or an embed from elsewhere): only our own host name and our own origin, and nothing
    // another site asked the browser to fetch, whatever the kind of request.
    const port = server.address().port
    const allowedHosts = [`${host}:${port}`, `localhost:${port}`]
    if (!allowedHosts.includes(req.headers.host)) return send(403, null, Buffer.alloc(0))
    if (req.headers.origin !== undefined && !allowedHosts.some(h => req.headers.origin === `http://${h}`)) return send(403, null, Buffer.alloc(0))
    const site = req.headers['sec-fetch-site']
    // Another site never gets in. Another port on this machine (same-site) may only open the game as a page of its own.
    if (site === 'cross-site') return send(403, null, Buffer.alloc(0))
    if (site === 'same-site' && !(req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document')) return send(403, null, Buffer.alloc(0))
    let path
    let params
    try {
      const url = new URL(req.url, 'http://x')
      path = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      params = url.searchParams
    } catch {
      return send(400, null, Buffer.alloc(0))
    }
    if (req.method === 'POST') {
      if (!storage || `/${path}` !== SAVES_ROUTE) return send(405, null, Buffer.alloc(0))
      return answerSave(req, send)
    }
    if (path === 'favicon.ico') return send(204, null, Buffer.alloc(0))
    if (path === '') path = entry
    if (`/${path}` === RUNTIME_ROUTE) return send(200, MIME['.js'], Buffer.concat([await bootLine(params), runtime]))
    if (sensor && `/${path}` === SENSOR_ROUTE) {
      if (req.method !== 'GET') return send(405, null, Buffer.alloc(0))
      res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      res.write(':\n\n')
      // Nothing is queued for a page that is not open: an old step must not arrive late.
      const stop = sensor.subscribe((message) => res.write(`data: ${JSON.stringify(message)}\n\n`))
      res.on('close', stop)
      return
    }
    if (setup && `/${path}` === SETUP_DATA_ROUTE) {
      let body
      try { body = Buffer.from(JSON.stringify(await setup()), 'utf8') } catch (e) { log(`500 set-up (${e.code ?? e.message})`); return send(500, null, Buffer.alloc(0)) }
      return send(200, MIME['.json'], body)
    }
    if (web.has(`/${path}`)) {
      const file = web.get(`/${path}`)
      return send(200, file.type, file.body)
    }
    if (path === 'manifest.json') {
      let body
      try { body = await manifest() } catch (e) { log(`500 manifest.json (${e.code ?? e.message})`); return send(500, null, Buffer.alloc(0)) }
      return send(200, MIME['.json'], body)
    }
    if (path.split('/').some(s => s === '..' || s === '.')) return send(404, null, Buffer.alloc(0))
    const ext = extensionOf(path)
    const type = MIME[ext]
    const body = type ? await source(path) : null
    if (!body) {
      log(`404 ${path}${type ? '' : ' (extension not on the whitelist)'}`)
      return send(404, null, Buffer.alloc(0))
    }
    if (ext === '.html') return send(200, type, Buffer.from(injectRuntime(body.toString('utf8'), layoutQuery(params)), 'utf8'))
    return send(200, type, body)
  })
  // Only the game's own page may post: its exact origin, a same-origin fetch, a JSON body. A form
  // on another port of this machine is same-site and a navigation, so the GET rules let it through.
  async function answerSave(req, send) {
    if (req.headers.origin !== `http://${req.headers.host}`) return send(403, null, Buffer.alloc(0))
    if (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin') return send(403, null, Buffer.alloc(0))
    if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? '')) return send(415, null, Buffer.alloc(0))
    const declared = Number(req.headers['content-length'])
    if (req.headers['content-length'] !== undefined && !(declared <= MAX_REQUEST_BYTES)) return send(413, null, Buffer.alloc(0))
    const chunks = []
    let size = 0
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > MAX_REQUEST_BYTES) return send(413, null, Buffer.alloc(0))
        chunks.push(chunk)
      }
    } catch {
      return
    }
    let request
    try { request = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return send(400, null, Buffer.alloc(0)) }
    let result
    try { result = await storage(request) } catch { return send(500, null, Buffer.alloc(0)) }
    if (result === null) return send(400, null, Buffer.alloc(0))
    return send(200, MIME['.json'], Buffer.from(JSON.stringify(result), 'utf8'))
  }
  await new Promise((ok, fail) => { server.once('error', fail); server.listen(port, host, ok) })
  const origin = `http://${host}:${server.address().port}`
  return {
    origin,
    url: `${origin}/${entry}`,
    server,
    close: () => new Promise(ok => { server.closeAllConnections?.(); server.close(() => ok()) }),
  }
}
