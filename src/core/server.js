// Serves a game the way the hosts do (contract proposal, part D): same security headers on every response,
// the runtime injected as the first script of every HTML page's <head>, and /manifest.json.
// With `storage`, the page's MotionPad.storage is answered here: the runtime posts each request
// to SAVES_ROUTE (preview-saves.js keeps the data).
// A page address may carry ?layout=<id>&players=<n>, or &seats=<g,g,...> (the groups taken, in
// player order, wins over players): the runtime then starts in that mat layout. &language=<tag>
// is MotionPad.language from the start, as an app that names its display language gives it.
// &captain=<seat number> names a captain as a host does, and the number keys then change it
// (CAPTAIN_KEYS). &attract=1 is the game showing itself, as a web site shows it: with the fewest
// players it takes, unless the address says how many, and the page's own player stepping (attract.js).
// With `record`, a preview also has RECORD_ROUTE: Studio's page around the game, whose button keeps the
// last seconds of play as the game's preview video (src/web/record-page.js) and posts it to VIDEO_ROUTE.
// With `page` (a watchPage), the game's page is watched: whether a browser that fetched it went on
// to ask for the runtime, and whether the game called MotionPad.ready() (readyReport).
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join, resolve, sep } from 'node:path'
import { fixRoot, readConfinedFile } from './confine.js'
import { PAD_SETUP_NAME, readPadSetupSource, usesPadSetup } from './package.js'
import { bootConfig, normalizePad, padProblem } from './pad.js'
import { MAX_REQUEST_BYTES, SAVES_ROUTE } from './preview-saves.js'
import { LANGUAGE_TAG, MIME, PERMISSIONS_POLICY, SECURITY_HEADERS, extensionOf } from './spec.js'
import { VIDEO_RULES } from './video-mp4.js'

export const RUNTIME_ROUTE = '/__motionpad/runtime.js'
export const SENSOR_ROUTE = '/__motionpad/sensor'
// The proposal for the next runtime (contracts/README.md) until upstream has taken it in.
export const RUNTIME_FILE = new URL('../../contracts/motionpad-web/motionpad.js', import.meta.url)
export const ATTRACT_FILE = new URL('../../contracts/motionpad-web/motionpad-attract.js', import.meta.url)
// The preview's set-up page (src/web/), which plays pad-setup.json as a compatible app's lobby does.
export const SETUP_ROUTE = '/__motionpad/setup'
export const SETUP_DATA_ROUTE = '/__motionpad/setup.json'
const WEB_ROUTE = '/__motionpad/web/'
const WEB_DIR = new URL('../web/', import.meta.url)
const WEB_FILES = ['mat-shape.js', 'mat-tile.js', 'setup-frames.js', 'setup-player.js', 'setup-page.js', 'setup.css']
export const RECORD_ROUTE = '/__motionpad/record'
export const VIDEO_ROUTE = '/__motionpad/video'
const RECORD_FILES = ['record.css', 'record-page.js', 'record-ring.js', 'record-words.js', 'record-worker.js', 'setup-frames.js']
// The page makes the video with the same encoder as `mpstudio video`, and finds these three beside its own files.
const RECORD_CORE = ['video-encode.js', 'video-mp4.js', 'video-tap.js']
// Studio's own page, not the game's: it holds the game in a frame and asks for the picture of this tab.
const RECORD_HEADERS = Object.freeze({
  ...SECURITY_HEADERS,
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src 'self'; media-src blob:; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': PERMISSIONS_POLICY.replace('display-capture=()', 'display-capture=(self)'),
})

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
const CAPTAIN_PARAM = /^[0-8]$/

// Follows the runtime when the page address names a captain: 1 to 8 name the player on that seat, 0
// names nobody, at once, as a host's own panel does. The runtime reads none of these keys.
const CAPTAIN_KEYS = Buffer.from(`
window.addEventListener('keydown', function (e) {
  var digit = /^Digit([0-8])$/.exec(e.code)
  if (!digit || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
  var on = window.MotionPad.players.filter(function (p) { return p.group === digit[1] - 1 })[0]
  if (on || digit[1] === '0') window.__mpDeliver(JSON.stringify({ t: 'captain', player: on ? on.player : null }))
})
`, 'utf8')

export const PAGE_ROUTE = '/__motionpad/page'
const PAGE_SAYS = ['ready', 'not-ready']
export const READY_WAIT_MS = 10000

// Follows the runtime in a watched page and tells the preview how far the game came. In keyboard mode
// ready() has no host to tell; all it does is write this one line to the console, so the line is
// watched for. A console.debug the game has replaced hides it: then nothing is claimed.
const readyReport = (waitMs) => Buffer.from(`
;(function () {
  var debug = console.debug
  var post = window.fetch
  function tell(state) { post('${PAGE_ROUTE}', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: state }) }).catch(function () {}) }
  function watched(text) {
    if (text === '[MotionPad \u2192 host] {"t":"ready"}') { clearTimeout(late); if (console.debug === watched) console.debug = debug; tell('ready') }
    return debug.apply(console, arguments)
  }
  console.debug = watched
  var late = setTimeout(function () { if (console.debug === watched) tell('not-ready') }, ${waitMs})
})()
`, 'utf8')

/** Whether a request is a browser opening a page: not a program's look at the address, nor a browser's own look ahead. */
function opensPage(req) {
  if (req.method !== 'GET' || req.headers['sec-purpose'] !== undefined) return false
  const dest = req.headers['sec-fetch-dest']
  return dest === 'document' || (dest === undefined && /^Mozilla\//.test(req.headers['user-agent'] ?? ''))
}

// From loopback a page's script follows the page in a fraction of a second.
export const PAGE_GRACE_MS = 5000
const CONCLUSIVE = ['no-script', 'running', 'ready', 'not-ready']

/**
 * What a local page's own requests tell about it. state is
 *   'not-opened'  no browser has fetched the page
 *   'opened'      a browser fetched it a moment ago
 *   'no-script'   a browser fetched it and in graceMs nothing on it asked for anything
 *   'running'     its script asked for something (of a game's page: the browser asked for the runtime)
 *   'ready', 'not-ready'  a game's page only, said by the page itself: ready() was called, or not in READY_WAIT_MS
 * Why a script did not start cannot be known from here, so no text may name a cause. With eachLoad every
 * load starts over (a game is reloaded all day); without it a page that ran once stays 'running'.
 * onChange(state) hears every change; settled(ms) resolves with the state once it says something, or after ms.
 */
export function watchPage({ graceMs = PAGE_GRACE_MS, eachLoad = false, onChange = () => {} } = {}) {
  let state = 'not-opened'
  let openedAt = null
  let timer = null
  const waiting = new Set()
  const listeners = [onChange]
  const enough = () => CONCLUSIVE.includes(state) && !(eachLoad && state === 'running')
  const set = (next) => {
    if (state === next) return
    state = next
    if (enough()) for (const fn of [...waiting]) fn()
    for (const fn of listeners) fn(state)
  }
  return {
    get state() { return state },
    /** When a browser last fetched the page, or null. */
    get openedAt() { return openedAt },
    onChange: (fn) => { listeners.push(fn) },
    /** A request for the page; returns whether it was a browser opening it. */
    fetched(req) {
      if (!opensPage(req)) return false
      openedAt = Date.now()
      if (!eachLoad && state === 'running') return true
      clearTimeout(timer)
      set('opened')
      timer = setTimeout(() => set('no-script'), graceMs)
      timer.unref?.()
      return true
    },
    asked() {
      clearTimeout(timer)
      set('running')
    },
    /** The address is about to be opened once more: what is known is about the load before. */
    again() {
      clearTimeout(timer)
      set('not-opened')
    },
    said(next) {
      if (PAGE_SAYS.includes(next)) set(next)
    },
    settled: (ms) => new Promise((ok) => {
      if (enough()) return ok(state)
      const end = () => { clearTimeout(cap); waiting.delete(end); ok(state) }
      const cap = setTimeout(end, ms)
      cap.unref?.()
      waiting.add(end)
    }),
  }
}

/** The one line that tells an agent or a terminal that a game's page did not start, or null. */
export function gamePageNote(state) {
  if (state === 'no-script') return `page: a browser fetched the game's page, but in ${PAGE_GRACE_MS / 1000} s it did not ask for the MotionPad runtime, the page's first script, so the game cannot start there. Open the same address in a private window or in another browser.`
  if (state === 'not-ready') return `page: the game's page ran for ${READY_WAIT_MS / 1000} s and did not call MotionPad.ready(). If it shows nothing, the first error in the browser's console says more; \`mpstudio playtest <dir>\` runs the game without that browser.`
  return null
}

/** The layout, player count, captain, language and attract mode of a page address, as the query for the runtime's address. */
function layoutQuery(params) {
  const out = new URLSearchParams()
  for (const name of ['layout', 'players']) {
    const value = params.get(name)
    if (value !== null && SAFE_PARAM.test(value)) out.set(name, value)
  }
  const seats = params.get('seats')
  if (seats !== null && SEATS_PARAM.test(seats)) out.set('seats', seats)
  if (captainOf(params) !== undefined) out.set('captain', params.get('captain'))
  const language = params.get('language')
  if (language !== null && LANGUAGE_TAG.test(language)) out.set('language', language)
  if (attractOf(params)) out.set('attract', '1')
  const text = out.toString()
  return text ? `?${text}` : ''
}

/** The seat number an address names as the captain's, or undefined when it names none. */
function captainOf(params) {
  const value = params.get('captain')
  return value !== null && CAPTAIN_PARAM.test(value) ? Number(value) : undefined
}

const attractOf = (params) => params.get('attract') === '1'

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
 * record: async (mp4, { steps, changed }) -> what the page is told of the video it posted (videoFromPreview
 * in video-project.js); only with it are the page and its route there.
 * page: a watchPage({ eachLoad: true }) for the game's pages; readyWaitMs is for tests. Only a preview
 * has one: a check and a playtest judge the page with the runtime as it is.
 * Returns { url, origin, server, close() }.
 */
export async function startGameServer({ source, manifest, entry = 'index.html', host = '127.0.0.1', port = 0, sensor = null, storage = null, setup = null, record = null, page = null, readyWaitMs = READY_WAIT_MS, log = () => {} }) {
  const [runtime, attractPlayer] = await Promise.all([RUNTIME_FILE, ATTRACT_FILE].map(file => readFile(file)))
  const web = new Map()
  if (setup) {
    web.set(SETUP_ROUTE, { type: MIME['.html'], body: await readFile(new URL('setup.html', WEB_DIR)) })
    for (const name of WEB_FILES) web.set(`${WEB_ROUTE}${name}`, { type: MIME[extensionOf(name)], body: await readFile(new URL(name, WEB_DIR)) })
  }
  if (record) {
    const html = (await readFile(new URL('record.html', WEB_DIR), 'utf8')).replaceAll('%ENTRY%', encodeURI(entry).replaceAll('&', '&amp;'))
    web.set(RECORD_ROUTE, { type: MIME['.html'], body: Buffer.from(html, 'utf8'), headers: RECORD_HEADERS, opens: true })
    for (const [dir, names] of [[WEB_DIR, RECORD_FILES], [new URL('./', import.meta.url), RECORD_CORE]]) for (const name of names) web.set(`${WEB_ROUTE}${name}`, { type: MIME[extensionOf(name)], body: await readFile(new URL(name, dir)) })
  }
  // The layout the page asked for, as the line that sets it before the runtime's own code. A
  // manifest whose pad is wrong plays as one player on the whole mat; `check` reports the pad.
  const seatsOf = (text) => (text !== null && SEATS_PARAM.test(text) ? text.split(',').map(Number) : undefined)
  const bootLine = async (params) => {
    let pad
    try { pad = JSON.parse((await manifest()).toString('utf8')).pad } catch { pad = undefined }
    if (padProblem(pad)) pad = undefined
    const attract = attractOf(params)
    const n = attract && !params.has('players') ? normalizePad(pad).players.min : Number(params.get('players'))
    const boot = bootConfig(pad, { layoutId: params.get('layout') ?? undefined, players: Number.isSafeInteger(n) ? n : undefined, seats: seatsOf(params.get('seats')), captain: captainOf(params) })
    const language = params.get('language')
    const extra = { ...(language !== null && LANGUAGE_TAG.test(language) ? { language } : {}), ...(sensor ? { sensor: true } : {}), ...(storage ? { storage: { url: SAVES_ROUTE } } : {}), ...(attract ? { attract } : {}) }
    return Buffer.from(`window.__mpBoot=${JSON.stringify({ ...boot, ...extra })};\n`, 'utf8')
  }
  const server = createServer(async (req, res) => {
    const send = (status, type, body, headers = SECURITY_HEADERS) => {
      res.writeHead(status, { ...headers, ...(type ? { 'Content-Type': type } : {}), 'Content-Length': body.length })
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
      if (storage && `/${path}` === SAVES_ROUTE) return answerSave(req, send)
      if (page && `/${path}` === PAGE_ROUTE) return hearPage(req, send)
      if (record && `/${path}` === VIDEO_ROUTE) return takeVideo(req, send, params)
      return send(405, null, Buffer.alloc(0))
    }
    if (path === 'favicon.ico') return send(204, null, Buffer.alloc(0))
    if (path === '') path = entry
    if (`/${path}` === RUNTIME_ROUTE) {
      page?.asked()
      return send(200, MIME['.js'], Buffer.concat([await bootLine(params), runtime, ...(captainOf(params) === undefined ? [] : [CAPTAIN_KEYS]), ...(page ? [readyReport(readyWaitMs)] : []), ...(attractOf(params) ? [attractPlayer] : [])]))
    }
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
      if (file.opens) page?.fetched(req)
      return send(200, file.type, file.body, file.headers)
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
    if (ext === '.html') page?.fetched(req)
    if (ext === '.html') return send(200, type, Buffer.from(injectRuntime(body.toString('utf8'), layoutQuery(params)), 'utf8'))
    return send(200, type, body)
  })
  // Only the preview's own pages may post: their exact origin, a same-origin fetch, a body of `type`
  // with at most `most` bytes. A form on another port of this machine is same-site and a navigation,
  // so the GET rules let it through. Resolves to the body, or to undefined once the request was refused.
  async function posted(req, send, { type, most }) {
    if (req.headers.origin !== `http://${req.headers.host}`) return send(403, null, Buffer.alloc(0))
    if (req.headers['sec-fetch-site'] !== undefined && req.headers['sec-fetch-site'] !== 'same-origin') return send(403, null, Buffer.alloc(0))
    if (!type.test(req.headers['content-type'] ?? '')) return send(415, null, Buffer.alloc(0))
    const declared = Number(req.headers['content-length'])
    if (req.headers['content-length'] !== undefined && !(declared <= most)) return send(413, null, Buffer.alloc(0))
    const chunks = []
    let size = 0
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > most) return send(413, null, Buffer.alloc(0))
        chunks.push(chunk)
      }
    } catch {
      return
    }
    return Buffer.concat(chunks)
  }
  async function postedJson(req, send) {
    const body = await posted(req, send, { type: /^application\/json(\s*;\s*charset=utf-8)?$/i, most: MAX_REQUEST_BYTES })
    if (body === undefined) return
    try { return JSON.parse(body.toString('utf8')) } catch { return send(400, null, Buffer.alloc(0)) }
  }
  async function answerSave(req, send) {
    const request = await postedJson(req, send)
    if (request === undefined) return
    let result
    try { result = await storage(request) } catch { return send(500, null, Buffer.alloc(0)) }
    if (result === null) return send(400, null, Buffer.alloc(0))
    return send(200, MIME['.json'], Buffer.from(JSON.stringify(result), 'utf8'))
  }
  async function hearPage(req, send) {
    const said = await postedJson(req, send)
    if (said === undefined) return
    page.said(said?.state)
    return send(204, null, Buffer.alloc(0))
  }
  async function takeVideo(req, send, params) {
    const video = await posted(req, send, { type: /^video\/mp4$/i, most: VIDEO_RULES.bytes })
    if (video === undefined) return
    let answer
    try { answer = await record(video, { steps: Number(params.get('steps')) || 0, changed: params.get('changed') !== '0' }) } catch (e) {
      // The page has words of its own for why (record-words.js); the message is for the terminal.
      log(`500 video (${e.message})`)
      return send(500, MIME['.json'], Buffer.from(JSON.stringify({ why: e.why ?? 'other', code: e.studioCode, name: e.named }), 'utf8'))
    }
    return send(200, MIME['.json'], Buffer.from(JSON.stringify(answer), 'utf8'))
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
