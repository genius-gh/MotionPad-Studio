// `mpstudio check`: static checks, then a headless playtest under the host's headers, then the sound
// rule on every audio file.
import { startBlockedNote } from './hint.js'
import { mkdir, readdir, readlink, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { dirname, join, win32 } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { transform } from 'esbuild-wasm'
import { createFollower, NO_NEXT_MS, readAttract, STILL_MS } from './attract.js'
import { AUDIO_PARAMS, measureAudio } from './audio-measure.js'
import { createHash } from 'node:crypto'
import { AUDIO_EXTENSIONS, DEFLATE_EXTENSIONS, LIMITS, MIME, extensionOf, limitsLine, pathAdvice, pathProblem, resolveLimits } from './spec.js'
import { startGameServer } from './server.js'
import { pathFinding } from './package.js'
import { normalizePad, padProblem } from './pad.js'
import { progressOf } from './progress.js'
import { soundScript } from './session-recorder.js'
import { followShots } from './shots-run.js'
import { CELL_KEYS, seatShots, shotsView } from './shots.js'
import { createTrail, noTrail } from './trail.js'
import { hintFindings } from './hint-scan.js'
import { CODES, CATEGORY_TITLES, SOUND_SHOTS_EXAMPLE, categoryCounts, consolidate, cspCode, cspFromConsole, errorMessages, findingLines, foldEchoes, isFetchFailure, lacksTouch, makeFinding, tagLayout, warningMessages } from './findings.js'
import { COVER_EXTENSIONS, VERSION, VERSION_PATTERN } from './package.js'
import { CSP, PERMISSIONS_POLICY } from './spec.js'
import { writeWhole } from './whole-file.js'

const TEXT_SCAN = new Set(['.html', '.js', '.css'])
const MAX_WARNINGS = 30
// The hint scan caps itself per file; its warnings do not use up the URL list.
const HINT_CODES = new Set(['W_TEXT_CELL_NUMBER', 'W_TEXT_KEYBOARD_ONLY', 'W_APP_UNSUPPORTED_API'])

// A URL that only sits in a comment (bundled libraries carry licence and documentation links)
// is not something the game can reach. esbuild's parser, not a regex, decides what is a comment,
// so a "//" inside a string or a regex stays code. A file it cannot parse is scanned raw.
async function withoutComments(path, text, add) {
  const loader = { '.js': 'js', '.css': 'css' }[extensionOf(path)]
  if (!loader) return text
  try {
    return (await transform(text, { loader, legalComments: 'none', logLevel: 'silent' })).code
  } catch {
    add('W_UNPARSEABLE_SOURCE', `${path}: could not be parsed as ${loader}; every URL in it, comments included, is listed`, { file: path })
    return text
  }
}

/** files: Map<path, Buffer>. Returns { errors: [], warnings: [] }. */
// A sound this long is music, and music is a fraction of the size as .m4a; short effects stay
// .wav so an author needs no encoder for them.
const WAV_WARN_BYTES = 300 * 1024

/**
 * What the files weigh, by extension, as they are and as `export` will store them. Returns
 * { rows: [{ ext, files, bytes, packed }] largest packed first, bytes, packed }.
 */
/** XML namespace names: identifiers that DOM calls compare, never addresses a page fetches. */
const XML_NAMESPACE = /^https?:\/\/www\.w3\.org\/(?:1999\/xhtml|2000\/svg|1998\/Math\/MathML|1999\/xlink|XML\/1998\/namespace|2000\/xmlns\/?)$/

export function sizeReport(files) {
  const byExt = new Map()
  for (const [path, data] of files) {
    const ext = extensionOf(path) || '(none)'
    const row = byExt.get(ext) ?? { ext, files: 0, bytes: 0, packed: 0 }
    row.files++
    row.bytes += data.length
    row.packed += DEFLATE_EXTENSIONS.has(ext) ? deflateRawSync(data, { level: 9 }).length : data.length
    byExt.set(ext, row)
  }
  const rows = [...byExt.values()].sort((a, b) => b.packed - a.packed)
  return { rows, bytes: rows.reduce((s, r) => s + r.bytes, 0), packed: rows.reduce((s, r) => s + r.packed, 0) }
}

// A package that ships a service worker is broken in a host that refuses them, and one that hides
// a registration is suspect. This scan is an early warning over the text files only: a
// registration that is built from strings, minified through an alias, or sits in a .pck or .wasm
// is not seen, and the host's own block on service workers stays the real control.
const SW_SCAN_MAX_BYTES = 8 * 1024 * 1024
const SW_CALL = /\bserviceWorker\s*(?:\?\.|\.)\s*register\s*\(|\bserviceWorker\s*\]\s*(?:\?\.|\.)\s*register\s*\(|\[\s*['"`]serviceWorker['"`]\s*\]\s*(?:\?\.|\.)\s*register\s*\(/
// `const w = navigator.serviceWorker; w.register(` or `const { serviceWorker: w } = navigator`: the
// property is taken into a variable and the file calls `.register(` on something.
const SW_ALIAS = /(?:[=(,]\s*navigator\s*\.\s*serviceWorker\s*[;,)])|(?:\{[^{}]*\bserviceWorker\b[^{}]*\}\s*=)/
const ANY_REGISTER = /\.register\s*\(/
const SW_FILE = /(?:^|\/)(?:sw|service-?worker)(?:[-_.][^/]*)?\.js$|\.service\.worker\.js$/i
// Godot's engine runtime (index.js) ships `Engine.installServiceWorker`, which registers
// this.config.serviceWorker; the default of that setting is '' and the kits leave it so. That call is
// the engine's own and is not reported, but the engine would use a non-empty setting, so that is.
const ENGINE_CALL = /\bserviceWorker\s*\.\s*register\s*\(\s*this\s*\.\s*config\s*\.\s*serviceWorker\s*\)/g
const WORKER_SETTING = /["']?\bserviceWorker["']?\s*:\s*["'`]([^"'`\s]+)["'`]/

const REMOVE = 'remove the registration, or turn off the PWA / service worker option in the export preset, and rebuild'

/** The service-worker findings for one text file: { errors, warnings }. */
export function serviceWorkerFindings(path, text) {
  const errors = []
  const warnings = []
  const own = text.replace(ENGINE_CALL, '')
  const setting = WORKER_SETTING.exec(text)
  if (SW_CALL.test(own)) {
    errors.push(`service worker registration in ${path}: hosts do not allow service workers, so the game must not depend on one; ${REMOVE}`)
  }
  if (setting) errors.push(`service worker configured in ${path} ("serviceWorker": "${setting[1].slice(0, 60)}"): the engine would register it, and hosts do not allow service workers; ${REMOVE}`)
  if (errors.length === 0 && SW_ALIAS.test(own) && ANY_REGISTER.test(own)) {
    warnings.push(`possible service worker registration in ${path} (serviceWorker is kept in a variable and a .register( call is made): check it; ${REMOVE}`)
  }
  return { errors, warnings }
}

export async function staticChecks(files, { limits } = {}) {
  const findings = []
  const add = (code, message, extra) => findings.push(makeFinding(code, message, extra))
  const { limits: applied, tightened } = resolveLimits(limits)
  const tight = (key) => tightened.some(t => t.key === key)
  const named = (key) => `${key}${tight(key) ? `, built-in ${LIMITS[key]}` : ''}`
  let total = 0
  for (const [path, data] of files) {
    total += data.length
    const problem = pathProblem(path, applied)
    if (problem) add(...pathFinding(path, problem))
    if (!Object.hasOwn(MIME, extensionOf(path))) add('E_EXTENSION', `${path}: extension not on the whitelist`, { file: path, key: path })
    if (data.length > applied.fileBytes) add('E_FILE_TOO_BIG', `${path}: ${data.length} bytes, over the ${applied.fileBytes} per-file limit (${named('fileBytes')})`, { file: path })
    if (tight('compressionRatio') && data.length > applied.ratioMinBytes) {
      const packed = deflateRawSync(data, { level: 9 }).length
      if (data.length > packed * applied.compressionRatio) add('E_COMPRESSION_RATIO', `${path}: compression ratio ${Math.ceil(data.length / Math.max(1, packed))}, over the ${applied.compressionRatio} limit (${named('compressionRatio')})`, { file: path })
    }
    if (extensionOf(path) === '.wav' && data.length > WAV_WARN_BYTES) add('W_WAV_LARGE', `${path}: ${Math.round(data.length / 1024)} KB of .wav; as .m4a it would be a fraction of that`, { file: path })
    if (!TEXT_SCAN.has(extensionOf(path))) continue
    const text = await withoutComments(path, data.toString('utf8'), add)
    if (extensionOf(path) !== '.css') {
      if (data.length > SW_SCAN_MAX_BYTES) add('W_SERVICE_WORKER_NOT_SCANNED', `${path}: over ${SW_SCAN_MAX_BYTES} bytes, not scanned for service worker registration`, { file: path })
      else {
        const sw = serviceWorkerFindings(path, text)
        for (const m of sw.errors) add('E_SERVICE_WORKER', m, { file: path, key: path })
        for (const m of sw.warnings) add('W_SERVICE_WORKER_POSSIBLE', m, { file: path, key: path })
      }
    }
    if (extensionOf(path) !== '.css') for (const f of hintFindings(path, data.toString('utf8'), text)) add(f.code, f.message, { file: f.file, line: f.line, key: f.key })
    const found = new Set()
    let reported = 0
    for (const m of text.matchAll(/(?:\b(?:https?|wss?|ftp):)?\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?[^\s"'`<>)\\]*/gi)) found.add(m[0].slice(0, 120))
    if (extensionOf(path) !== '.js') {
      for (const m of text.matchAll(/\b(?:src|href|action)\s*=\s*["']\/(?!\/)[^"']*/gi)) found.add(`${m[0].slice(0, 120)} (root-absolute)`)
      for (const m of text.matchAll(/url\(\s*["']?\/(?!\/)[^)"']*/gi)) found.add(`${m[0].slice(0, 120)} (root-absolute)`)
    }
    for (const url of found) {
      if (XML_NAMESPACE.test(url)) continue
      if (findings.filter(f => f.severity === 'warning' && !HINT_CODES.has(f.code)).length >= MAX_WARNINGS) break
      const rootAbsolute = url.endsWith('(root-absolute)')
      add(rootAbsolute ? 'W_ROOT_ABSOLUTE_URL' : 'W_EXTERNAL_URL', `${path}: ${url}`, { file: path, key: `${path}: ${url}` })
    }
  }
  for (const path of files.keys()) {
    if (SW_FILE.test(path) && !findings.some(f => f.code === 'E_SERVICE_WORKER' && f.message.startsWith('service worker registration'))) {
      add('W_SERVICE_WORKER_FILE', `${path}: looks like a service worker script; hosts do not allow service workers, so nothing in the game may depend on it`, { file: path })
    }
  }
  if (total > applied.unpackedBytes) add('E_TOTAL_TOO_BIG', `total ${total} bytes, over the ${applied.unpackedBytes} limit (${named('unpackedBytes')})`)
  // manifest.json and manifest.sig are the two entries `export` adds.
  if (tight('entries') && files.size + 2 > applied.entries) add('E_TOO_MANY_ENTRIES', `${files.size + 2} entries (${files.size} files plus manifest.json and manifest.sig), over the ${applied.entries} limit (${named('entries')})`)
  return { errors: errorMessages(findings), warnings: warningMessages(findings), findings }
}

// Installed before any page script. Wraps the APIs that ask the user for a permission or open
// something outside the game, and reports every CSP violation.
const WATCH_SCRIPT = `(() => {
  const report = (kind, detail) => { try { window.__mpsgCheck(kind, String(detail)) } catch {} }
  if (window.navigation && navigation.addEventListener) {
    navigation.addEventListener('navigate', (e) => {
      if (e.downloadRequest !== null && e.downloadRequest !== undefined) report('download', e.destination.url)
      let away = true
      try { away = new URL(e.destination.url).origin !== location.origin } catch {}
      if (away) report('navigation', e.destination.url)
    })
  }
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a') : null
    if (!a) return
    if (a.hasAttribute('download')) report('download', a.getAttribute('href'))
    if (/^_?(blank|new)/i.test(a.getAttribute('target') || '')) report('popup', a.getAttribute('href'))
  }, true)
  try {
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) report('download', this.getAttribute('href'))
      if (/^_?(blank|new)/i.test(this.getAttribute('target') || '')) report('popup', this.getAttribute('href'))
      return click.apply(this, arguments)
    }
  } catch {}
  document.addEventListener('securitypolicyviolation', (e) => report('csp', e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '') + ':' + e.lineNumber), true)
  const wrap = (owner, name, label, kind = 'permission') => {
    if (!owner || typeof owner[name] !== 'function') return
    const original = owner[name]
    try { owner[name] = function (...args) { report(kind, label); return original.apply(this, args) } } catch {}
  }
  const n = navigator
  wrap(n.mediaDevices, 'getUserMedia', 'mediaDevices.getUserMedia')
  wrap(n.mediaDevices, 'getDisplayMedia', 'mediaDevices.getDisplayMedia')
  wrap(n.geolocation, 'getCurrentPosition', 'geolocation.getCurrentPosition')
  wrap(n.geolocation, 'watchPosition', 'geolocation.watchPosition')
  wrap(window.Notification, 'requestPermission', 'Notification.requestPermission')
  wrap(n, 'requestMIDIAccess', 'requestMIDIAccess')
  wrap(n.bluetooth, 'requestDevice', 'bluetooth.requestDevice')
  wrap(n.usb, 'requestDevice', 'usb.requestDevice')
  wrap(n.serial, 'requestPort', 'serial.requestPort')
  wrap(n.hid, 'requestDevice', 'hid.requestDevice')
  wrap(n.clipboard, 'read', 'clipboard.read')
  wrap(n.clipboard, 'readText', 'clipboard.readText')
  wrap(n.xr, 'requestSession', 'xr.requestSession')
  wrap(window, 'showOpenFilePicker', 'showOpenFilePicker')
  wrap(window, 'showSaveFilePicker', 'showSaveFilePicker')
  wrap(window, 'showDirectoryPicker', 'showDirectoryPicker')
  wrap(window, 'open', 'window.open')
  wrap(n.serviceWorker, 'register', 'serviceWorker.register', 'serviceworker')
})()`

/** How much of each audio context's sound the whole-session run keeps; more is not measured. */
export const SESSION_MAX_SECONDS = 90

/**
 * What the whole-session run could not measure. tell(what, ready): what soundScript reports
 * ('page' for a new document in the window, 'sound', 'frame', 'cut') and whether the game had said
 * ready by then; findings(): one E_SESSION_AUDIO_MEASURE per cause.
 */
function soundGaps(maxSeconds) {
  let pages = 0
  let heardOnPage = false
  let heard = false
  const gaps = { left: false, frame: false, cut: false }
  return {
    tell(what, ready) {
      if (what === 'page') {
        // An entry page that only forwards to the game, before ready and without a sound, loses nothing.
        if (pages++ > 0 && (ready || heardOnPage)) gaps.left = true
        heardOnPage = false
        return
      }
      heard = true
      if (what === 'sound') heardOnPage = true
      else gaps[what] = true
    },
    findings() {
      const gap = (key, message, next) => makeFinding('E_SESSION_AUDIO_MEASURE', `whole-session sound: ${message}`, { key, next })
      return [
        gaps.frame && gap('frame', 'the game played sound from an iframe, which is not measured', 'Play every sound from the game\'s own page, with its own AudioContext and nodes, and take the iframe out; then check again.'),
        gaps.left && heard && gap('left', 'the game loaded its page again or went to another page during the session, and what a page played is lost with it', 'Keep the game on one page: change screens in the game\'s own code, not with location, a link or a reload (location.hash and history.pushState are fine); then check again.'),
        gaps.cut && gap('cut', `the game's sound was longer than the ${maxSeconds} s that are measured, and the rest was not judged`, `Listen to less at a time: give a --shots file whose steps end within ${maxSeconds} s, and check other parts of the game with a file of their own.`),
      ].filter(Boolean)
    },
  }
}

// What the page-side watcher reports, as findings. The served origin is cut from addresses so a
// report does not change with the port of the run.
function detected(kind, detail, origin) {
  const bare = (text) => text.split(`${origin}/`).join('')
  if (kind === 'csp') {
    const m = /^(\S+) (\S*) (\S*?):(\d*)$/.exec(detail)
    if (!m) return makeFinding('E_CSP_OTHER', `CSP violation: ${bare(detail)}`)
    const [, directive, blocked, source, line] = m
    const code = cspCode(directive, blocked)
    const file = source.startsWith(`${origin}/`) ? bare(source) : undefined
    const what = `${directive}${blocked ? ` ${blocked}` : ''}`
    return makeFinding(code, `CSP violation: ${what}${file ? ` (${file}${line ? `:${line}` : ''})` : ''}`, { file, line: line ? Number(line) : undefined, key: code === 'E_CSP_EVAL' || code === 'E_CSP_INLINE' ? `${code}:${file ?? ''}` : what })
  }
  const text = bare(detail).slice(0, 160)
  if (kind === 'navigation') return makeFinding('E_NAVIGATION', `navigation away from the game: ${text}`)
  if (kind === 'download') return makeFinding('E_DOWNLOAD', `download attempt: ${text}`)
  if (kind === 'popup') return makeFinding('E_POPUP', `popup: ${text}`)
  if (kind === 'serviceworker') return makeFinding('E_SERVICE_WORKER', `service worker registration: ${detail}`, { key: 'runtime' })
  return makeFinding('E_PERMISSION', `permission or popup request: ${detail}`)
}

/**
 * A new page in `context` with every watcher a session needs: requests outside the game, the
 * page-side watch script, console errors, exceptions, dialogs, popups, downloads and file choosers,
 * each reported through add(code, message, extra) or addEcho(code, message, echo, extra).
 * onHostLine gets what the runtime logs for the host in keyboard mode; `before(context)` runs after
 * the watch script is installed and before the page opens. onRefused, for a session in which nobody
 * touches the page, gets what the browser refused for that reason, which is then no finding.
 */
export async function watchPage(context, served, { add, addEcho, onHostLine = () => {}, onRefused, before }) {
  await context.route('**/*', (route) => {
    const request = route.request()
    const url = request.url()
    if (url.startsWith(`${served.origin}/`) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    add('E_EXTERNAL_REQUEST', `request outside the game's origin: ${url.slice(0, 160)}`, { key: url })
    // A top-level navigation gets an empty answer so the page stays and the session goes on.
    // A popup's first request has no frame yet; that one is aborted.
    let topLevel = false
    try { topLevel = request.isNavigationRequest() && request.frame().parentFrame() === null } catch {}
    if (topLevel) return route.fulfill({ status: 204 })
    return route.abort('blockedbyclient')
  })
  await context.exposeBinding('__mpsgCheck', (_source, kind, detail) => {
    const f = detected(kind, detail, served.origin)
    add(f.code, f.message, { file: f.file, line: f.line, key: f.key })
  })
  await context.addInitScript(WATCH_SCRIPT)
  if (before) await before(context)
  const page = await context.newPage()
  page.on('console', (m) => {
    const text = m.text()
    if (m.type() === 'error' && onRefused && lacksTouch(text)) onRefused(text)
    else if (m.type() === 'error') {
      const csp = cspFromConsole(text)
      const message = `console.error: ${text.split(`${served.origin}/`).join('').slice(0, 300)}`
      const missing = missingFile(text, m.location().url, served.origin)
      if (csp) addEcho('E_CONSOLE_ERROR', message, { code: csp.code })
      else if (missing) add('E_CONSOLE_ERROR', `${message}: ${missing}`, { file: missing, next: `The game asked for ${missing}, and the output folder has no such file: add it (for a build, to the static folder) or correct the path where the game uses it; upper and lower case count.` })
      else add('E_CONSOLE_ERROR', message)
    }
    else if (text.startsWith(HOST_LINE)) onHostLine(text.slice(HOST_LINE.length))
  })
  page.on('pageerror', (e) => {
    const text = String(e.message ?? e)
    if (onRefused && lacksTouch(text, e.name)) return onRefused(text)
    const message = `uncaught: ${text.split(`${served.origin}/`).join('').slice(0, 300)}`
    const csp = cspFromConsole(text)
    if (csp) addEcho('E_UNCAUGHT', message, { code: csp.code })
    else if (isFetchFailure(text)) addEcho('E_UNCAUGHT', message, { fetch: true })
    else add('E_UNCAUGHT', message)
  })
  page.on('websocket', (ws) => add('E_WEBSOCKET', `WebSocket: ${ws.url().split(`${served.origin}/`).join('')}`))
  page.on('dialog', (d) => { add('E_DIALOG', `dialog: ${d.type()}`, { key: d.type() }); d.dismiss().catch(() => {}) })
  page.on('popup', (p) => { add('E_POPUP', `popup: ${p.url()}`); p.close().catch(() => {}) })
  page.on('download', (d) => { add('E_DOWNLOAD', `download attempt: ${d.suggestedFilename()}`); d.cancel().catch(() => {}) })
  page.on('filechooser', () => add('E_FILE_CHOOSER', 'file chooser opened', { key: 'chooser' }))
  return page
}

const HOST_LINE = '[MotionPad → host] '

/** The package path the browser's "Failed to load resource" line is about: it stands in the line's location, never in its text. */
function missingFile(text, url, origin) {
  if (!/^Failed to load resource\b.*\b404\b/.test(text) || !url?.startsWith(`${origin}/`)) return null
  const path = url.slice(origin.length + 1).replace(/[?#].*$/s, '')
  try { return decodeURIComponent(path).slice(0, 160) } catch { return path.slice(0, 160) }
}

// The scripted session: cell 5 to start, then a pass over every cell, a pause and resume, and
// a 2.5 s hold of cell 1 (the exit gesture on the end screen). The first moments are nobody's: what
// changes then changes on its own.
const SESSION = [
  ['idle'], ['idle'], ['idle'],
  ['tap', 'KeyS'], ['wait', 1500],
  ...['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyD', 'KeyZ', 'KeyX', 'KeyC', 'KeyS', 'KeyE', 'KeyA', 'KeyC'].flatMap(k => [['tap', k], ['wait', 250]]),
  ['probe'],
  ['deliver', '{"t":"pause"}'], ['wait', 500], ['probe', { paused: true }], ['deliver', '{"t":"resume"}'], ['wait', 500],
  ['hold', 'KeyQ', 2500],
  ['probe'],
]

// The steps of SESSION whose wait also gives a picture, when evidence is asked for: the first, the last and two between.
const PICTURED = [1, 5, 9, 13]
const PICTURE_MS = 250

/** How a browser shows the game: { language, screen, players } of an `open` step, or the usual window. */
export const contextOptions = ({ language, screen } = {}) => ({ viewport: screen ?? { width: 1280, height: 720 }, ...(language ? { locale: language } : {}), serviceWorkers: 'block', permissions: [] })

/** The address a session opens: the layout, the seats or the number of players, the language asked for, and whether the game shows itself. */
export function gameAddress(served, { layoutId, seats, players, language, attract }) {
  const query = [layoutId && `layout=${layoutId}`, layoutId && Array.isArray(seats) && `seats=${seats.join(',')}`, players && `players=${players}`, language && `language=${language}`, attract && 'attract=1'].filter(Boolean)
  return query.length ? `${served.url}?${query.join('&')}` : served.url
}

/**
 * Runs the game in headless Chrome. Returns { errors, notes, probes, screenshot }.
 * served: from startGameServer. seats (with layoutId): the layout groups taken, in player order.
 * shots: steps from seatShots. evidence: also return `evidence` (evidenceOf, what each step did) and
 * `pictures` ([{ label, data | file }], the ones taken on the way, in order).
 */
export async function playtest(served, { outDir, audioPaths = [], timeoutMs = 60000, layoutId, seats, sessionAudio = false, sessionMaxSeconds = SESSION_MAX_SECONDS, shots, evidence = false }) {
  const { chromium } = await import('playwright-core')
  const findings = []
  const echoes = new Map()
  const add = (code, message, extra) => { const f = makeFinding(code, message, extra); findings.push(f); return f }
  const addEcho = (code, message, echo, extra) => echoes.set(add(code, message, extra), echo)
  const gaps = sessionAudio ? soundGaps(sessionMaxSeconds) : null
  const finish = () => [...foldEchoes(findings, echoes), ...(gaps?.findings() ?? [])]
  const result = (rest) => { const kept = finish(); return { findings: kept, errors: kept.map(f => f.message), ...rest } }
  const notes = []
  const probes = []
  const shotFiles = []
  const pictures = []
  const hostMessages = []
  const saidReady = () => hostMessages.includes('{"t":"ready"}')
  const stage = { page: null }
  const trail = evidence ? createTrail(stage) : noTrail(stage)
  let browser
  try {
    browser = await launchBrowser(chromium)
  } catch (error) {
    findings.push(launchFinding(error))
    return result({ notes, probes, screenshot: null, audio: [], session: [] })
  }
  const held = await holdings(browser)
  const timer = setTimeout(() => { add('E_PLAYTEST_TIMEOUT', `playtest took longer than ${timeoutMs} ms`, { key: 'timeout' }); closeBrowser(browser, held) }, timeoutMs)
  try {
    const view = shotsView(shots)
    const context = await browser.newContext(contextOptions(view))
    if (sessionAudio) {
      // A window the game opens loads its own document: only the first page that reports is the game's.
      let game
      await context.exposeBinding('__mpsgSound', (source, what) => { game ??= source.page; if (source.page === game) gaps.tell(what, saidReady()) })
      await context.addInitScript(soundScript(sessionMaxSeconds))
    }
    const watchers = { add, addEcho, onHostLine: (text) => hostMessages.push(text) }
    stage.page = await watchPage(context, served, watchers)

    const startedAt = Date.now()
    await stage.page.goto(gameAddress(served, { layoutId, seats, ...view }), { waitUntil: 'load', timeout: 30000 })
    const ready = await waitFor(saidReady, 10000)
    if (!ready) add('E_READY_TIMEOUT', 'MotionPad.ready() was not called within 10 s of load', { key: 'ready' })
    const probe = async (label, { record = true, paused } = {}) => {
      const r = await stage.page.evaluate(() => {
        if (typeof window.__probe !== 'function') return { absent: true }
        try { return { value: JSON.parse(JSON.stringify(window.__probe())) } } catch (e) { return { threw: String(e && e.message || e) } }
      })
      if (r.threw) add('E_PROBE_THREW', `window.__probe() threw: ${r.threw}`, { key: 'probe' })
      if (!r.absent && record) probes.push({ at: label, ...r, ...(paused ? { paused } : {}) })
      return r
    }
    const first = await probe('ready')
    if (first.absent) notes.push('no window.__probe(); state was not sampled')
    const idle = [first.value]
    // Chrome cannot always capture a page; a picture that is only for the overview must not stop the session.
    const glance = (label) => stage.page.screenshot().then((data) => { pictures.push({ label, data }) }, () => {})
    if (shots) {
      const readies = () => hostMessages.filter(m => m === '{"t":"ready"}').length
      const loaded = async (n, load) => {
        const before = readies()
        await load()
        if (!(await waitFor(() => readies() > before, 10000))) add('E_READY_TIMEOUT', `MotionPad.ready() was not called within 10 s of the load in shots step ${n}`, { key: 'ready' })
      }
      await trail.begin()
      await followShots(shots, {
        stage,
        trail,
        reload: (n) => loaded(n, () => stage.page.reload({ waitUntil: 'load', timeout: 30000 })),
        // A context of its own has nothing saved in it. No sound session comes here: its recording would stay with the page before.
        open: (n, settings) => loaded(n, async () => {
          await stage.page.context().close()
          stage.page = await watchPage(await browser.newContext(contextOptions(settings)), served, watchers)
          await stage.page.goto(gameAddress(served, { layoutId, seats, ...settings }), { waitUntil: 'load', timeout: 30000 })
        }),
        read: (label) => probe(label, { record: false }),
        reached: (at, sample) => probes.push({ at, ...sample }),
        missed: (n, want, last) => add('E_SHOTS_STEP', `shots step ${n}: window.__probe() never held ${JSON.stringify(want)} (last: ${JSON.stringify(last)})`),
        shot: async (name) => {
          await mkdir(join(outDir, 'shots'), { recursive: true })
          const file = join(outDir, 'shots', `${layoutId ? `${layoutId}-` : ''}${name}.png`)
          await writeWhole(file, await stage.page.screenshot())
          shotFiles.push(file)
          pictures.push({ label: name, file })
        },
      })
    } else {
      let step = 0
      let n = 0
      for (const action of SESSION) {
        step++
        const next = SESSION[step]?.[0]
        if (action[0] === 'tap' || action[0] === 'hold') {
          if (evidence && n === 0) { await glance('start'); await trail.begin(idle) }
          await trail.foot()
          await stage.page.keyboard.down(action[1])
          await stage.page.waitForTimeout(action[0] === 'hold' ? action[2] : 80)
          await stage.page.keyboard.up(action[1])
          trail.did(++n, `cell ${CELL_KEYS.indexOf(action[1]) + 1}${action[0] === 'hold' ? ` for ${action[2]} ms` : ''}`, { next })
          // The sample that follows is judged: a game that reports the tiles stood on sees them free only in a later frame.
          if (action[0] === 'hold') await stage.page.waitForTimeout(300)
        }
        if (action[0] === 'wait') {
          const look = evidence && PICTURED.includes(n) ? stage.page.waitForTimeout(action[1] - PICTURE_MS).then(() => glance(`step ${n}`)) : null
          await Promise.all([trail.wait(n, action[1]), look])
        }
        if (action[0] === 'deliver') {
          await stage.page.evaluate((json) => window.__mpDeliver(json), action[1])
          trail.did(++n, `the app ${JSON.parse(action[1]).t}s the game`, { next, judged: false })
        }
        if (action[0] === 'idle' && !sessionAudio) { await stage.page.waitForTimeout(125); idle.push((await probe('idle', { record: false })).value) }
        if (action[0] === 'probe') await probe(`step ${step}`, action[1])
      }
    }
    // The fixed script's silence is judged with the host-mode session, as a warning.
    if (shots && progressOf(probes).moved === false) notes.push(`__probe() never changed during the session: ${JSON.stringify(first.value)}`)
    await mkdir(outDir, { recursive: true })
    const screenshot = join(outDir, layoutId ? `screenshot-${layoutId}.png` : 'screenshot.png')
    const last = await stage.page.screenshot()
    await writeWhole(screenshot, last)
    const picture = last.toString('base64')
    if (!shots || !('shot' in shots.at(-1))) pictures.push({ label: 'end', data: last })
    if (hostMessages.includes('{"t":"exit"}')) notes.push('the game called MotionPad.exit() during the session')

    const audio = []
    if (audioPaths.length) {
      const audioPage = await context.newPage()
      audioPage.on('console', (m) => { if (m.type() === 'error') add('E_CONSOLE_ERROR', `console.error (audio page): ${m.text().slice(0, 300)}`) })
      await audioPage.goto(`${served.origin}/manifest.json`, { waitUntil: 'load' })
      for (const path of audioPaths) audio.push({ path, ...(await measureInPage(audioPage, `${served.origin}/${path}`)) })
    }
    const sessionMs = Date.now() - startedAt
    const session = sessionAudio ? await measureSession(stage.page) : []
    return result({ notes, probes, idle, picture, screenshot, shots: shotFiles, audio, session, sessionMs, hostMessages, evidence: await trail.end(), pictures })
  } catch (error) {
    findings.push(stoppedFinding(browser, 'playtest stopped', { error, key: 'stopped' }))
    return result({ notes, probes, screenshot: null, shots: shotFiles, audio: [], session: [], hostMessages, evidence: await trail.end(), pictures })
  } finally {
    clearTimeout(timer)
    await closeBrowser(browser, held)
  }
}

// The longest way to the play, from the load event on.
const TO_PLAY_MS = 60000
// How long a demonstration is watched for a round to begin again. A check that waits longer is too slow to be run often.
const WATCHED_MS = 120000
// A web site starts no sound before somebody touches the page. The browser takes the last of two such arguments.
const NO_SOUND_YET = ['--autoplay-policy=document-user-activation-required']

// Runs in the page once it was watched: where the game kept something that the runtime does not keep
// apart. The page's context was new, so whatever is there was written by the demonstration.
const KEPT = async () => {
  const kept = []
  const stores = async ({ name }) => {
    const db = await new Promise((ok, no) => { const asked = indexedDB.open(name); asked.onsuccess = () => ok(asked.result); asked.onerror = asked.onblocked = no })
    const all = [...db.objectStoreNames]
    if (!all.length) return 0
    const read = db.transaction(all)
    const counts = await Promise.all(all.map(store => new Promise((ok, no) => { const asked = read.objectStore(store).count(); asked.onsuccess = () => ok(asked.result); asked.onerror = no })))
    db.close()
    return counts.reduce((a, b) => a + b, 0)
  }
  try { for (const each of await indexedDB.databases()) if (await stores(each)) { kept.push('IndexedDB'); break } } catch {}
  if (document.cookie) kept.push('a cookie')
  try { if ((await caches.keys()).length) kept.push('the Cache API') } catch {}
  return kept
}

// How often a demonstration is looked at.
const LOOK_MS = 100

/** Reads the page without touching it: Playwright's own evaluate counts as a person's touch, which allows the sound. */
async function untouched(page) {
  const session = await page.context().newCDPSession(page)
  return {
    async evaluate(what) {
      const { result, exceptionDetails } = await session.send('Runtime.evaluate', { expression: `(${what})()`, returnByValue: true, awaitPromise: true, userGesture: false })
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
      return result.value
    },
  }
}

const inSeconds = (ms) => `${(ms / 1000).toFixed(1)} s`

/**
 * The finding for a demonstration that stopped or never got to its play, or null. facts: a follower's
 * (attract.js); at: the moment of the last look; game: window.__mpAttractGame, where it could be read.
 */
export function attractFinding(facts, { at, game } = {}) {
  if (facts.why === 'no-next') return makeFinding('E_ATTRACT_NO_NEXT', `the game does not show itself (no-next): window.__probe() reported no \`next\` list within ${NO_NEXT_MS / 1000} s after the page had loaded, so there was no tile to step on`)
  if (facts.stuck !== null) {
    const when = facts.playing === null ? 'before it had got anywhere' : facts.again !== null ? 'after a round had begun again' : `${inSeconds(facts.stuck - facts.playing)} after its play had begun`
    return makeFinding('E_ATTRACT_STUCK', `the game stopped while it showed itself (no-change), ${when}: neither \`score\` nor \`state\` of window.__probe() changed for ${STILL_MS / 1000} s`)
  }
  if (facts.playing !== null) return null
  const why = game?.ready === false ? 'it has not called MotionPad.ready()' : game?.route === 'menu' ? 'its route is still "menu" (MotionPad.setRoute)' : 'no step changed `score` or `state` of window.__probe()'
  return makeFinding('E_ATTRACT_NOT_PLAYING', `the game never got to its play while it showed itself${at === undefined ? '' : `, in ${Math.round(at / 1000)} s`}: ${why}`)
}

/**
 * The game shows itself as a web site has it do it: `attract=1`, the page's own player, no sound allowed
 * yet. It is watched until a round has begun again (createFollower) and went on, or for WATCHED_MS of play.
 * Returns { findings, notes, facts: { playing, again, stuck (ms since the load), why, steps, watchedMs, picture } }.
 */
export async function demonstrate(served, { outDir, watchedMs = WATCHED_MS, toPlayMs = TO_PLAY_MS }) {
  const { chromium } = await import('playwright-core')
  const findings = []
  const notes = []
  const echoes = new Map()
  const add = (code, message, extra) => { const f = makeFinding(code, message, extra); findings.push(f); return f }
  const none = { playing: null, again: null, stuck: null, why: null, steps: 0, watchedMs: 0, picture: null }
  let browser
  try {
    browser = await launchBrowser(chromium, { args: NO_SOUND_YET })
  } catch (error) {
    return { findings: [launchFinding(error)], notes, facts: none }
  }
  const held = await holdings(browser)
  const timer = setTimeout(() => { add('E_PLAYTEST_TIMEOUT', 'the game showing itself took far longer than it is watched', { key: 'timeout' }); closeBrowser(browser, held) }, toPlayMs + watchedMs + 60000)
  const follower = createFollower()
  const { facts } = follower
  const told = { ...none }
  const refused = new Set()
  try {
    const page = await watchPage(await browser.newContext(contextOptions()), served, { add, onRefused: (text) => refused.add(text.split('\n')[0].split(`${served.origin}/`).join('').slice(0, 200)), addEcho: (code, message, echo, extra) => echoes.set(add(code, message, extra), echo) })
    const quiet = await untouched(page)
    await page.goto(gameAddress(served, { attract: true }), { waitUntil: 'load', timeout: 30000 })
    const loaded = performance.now()
    let at = 0
    let seen = null
    const over = () => facts.stuck !== null || facts.goesOn !== null || at >= (facts.playing === null ? toPlayMs : facts.playing + watchedMs)
    while (!over()) {
      await new Promise(done => setTimeout(done, LOOK_MS))
      if (page.isClosed()) throw new Error('its page closed')
      const [now, value] = await Promise.all([
        readAttract(quiet),
        quiet.evaluate(() => { const { state, score } = window.__probe(); return JSON.parse(JSON.stringify({ state, score })) }).catch(() => null),
      ]).catch(() => [null, null]) // the page loads again
      at = Math.round(performance.now() - loaded)
      seen = now ?? seen
      follower.look(at, { seen: now, value })
    }
    Object.assign(told, { playing: facts.playing, again: facts.again, stuck: facts.stuck, why: facts.why, steps: seen?.steps ?? 0, watchedMs: at })
    const wrong = attractFinding(facts, { at, game: await quiet.evaluate(() => { const { ready, route } = window.__mpAttractGame; return { ready, route } }).catch(() => null) })
    if (wrong) {
      findings.push(wrong)
      const picture = join(outDir, 'attract.png')
      await mkdir(outDir, { recursive: true })
      if (await page.screenshot().then(data => writeWhole(picture, data)).then(() => true, () => false)) { told.picture = picture; notes.push(`where the game stopped while it showed itself: ${picture}`) }
    } else {
      notes.push(`the game showed itself: its play began after ${inSeconds(facts.playing)}, and ${facts.again === null
        ? `in the ${Math.round((at - facts.playing) / 1000)} s that it was watched nobody saw a round begin again, so whether it goes on by itself after one is not known. If its rounds end, watch it over the end of one yourself: a round is seen when the score, after at least 5 s, falls back all at once to where the play began, or without a score when the first state comes back`
        : `a round began again by itself after ${inSeconds(facts.again)}`}`)
    }
    if (refused.size) notes.push(`nobody touches the page while the game shows itself, so the browser refused what it allows only after a touch. A web site refuses it too, and the game has to go on without it. The browser said: ${[...refused].slice(0, 8).join(' | ')}`)
    const kept = await Promise.race([quiet.evaluate(KEPT), new Promise(done => setTimeout(done, 5000, []))]).catch(() => [])
    if (kept.length) add('W_ATTRACT_SAVES', `the game wrote to ${kept.join(' and ')} while it showed itself, which a host does not keep apart from what a player saved`)
  } catch (error) {
    findings.push(stoppedFinding(browser, 'the game showing itself was cut short', { error, key: 'stopped' }))
  } finally {
    clearTimeout(timer)
    await closeBrowser(browser, held)
  }
  return { findings: foldEchoes(findings, echoes), notes, facts: told }
}

const BROWSER_ARGS = ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']

// MPSTUDIO_BROWSER names a Chrome or Chromium executable; without it the system's Chrome is used.
export function browserLabel() {
  return process.env.MPSTUDIO_BROWSER ? `executable ${process.env.MPSTUDIO_BROWSER}` : 'channel "chrome"'
}

/** args: what this launch needs beside the usual ones. */
export async function launchBrowser(chromium, { args = [] } = {}) {
  holdPipes(chromium)
  const base = { headless: true, timeout: 30000, args: [...BROWSER_ARGS, ...args] }
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { ...base, executablePath: process.env.MPSTUDIO_BROWSER } : { ...base, channel: 'chrome' })
  processes.set(browser, serverOf(browser)?.options?.browserProcess?.process)
  return browser
}

const serverOf = (object) => object._connection?.toImpl?.(object)
// The process behind each browser, and of those that were ended for a broken message how long that one was: none at all, or cut.
const processes = new WeakMap()
const broken = new WeakMap()
const LOST = 'a message from the browser arrived incomplete'
const lostText = (child) => `${LOST} (${broken.get(child)} bytes), so its session was ended`
const AGAIN = 'Run the same command again, alone. This happened between the browser and Studio; nothing points at the game.'

/** The finding for a browser that launchBrowser could not start. */
export const launchFinding = (error) => (error.message.includes(LOST)
  ? makeFinding('E_PLAYTEST_STOPPED', `the browser stopped at its start: ${error.message.slice(error.message.indexOf(LOST)).split('\n')[0]}`, { key: 'stopped', next: AGAIN })
  : makeFinding('E_BROWSER_MISSING', `cannot start Chrome (${browserLabel()}): ${error.message.split('\n')[0]}${startBlockedNote(error)}`, { key: 'browser' }))

/** The finding for a session of `browser` that ended early. what: what stopped; error: what its caller caught, if anything. */
export function stoppedFinding(browser, what, { error, key }) {
  const child = processes.get(browser)
  const lost = broken.has(child)
  const why = lost ? lostText(child) : error?.message.split('\n')[0]
  return makeFinding('E_PLAYTEST_STOPPED', `${what}${why ? `: ${why}` : ''}`, { key, ...(lost ? { next: AGAIN } : {}) })
}

/**
 * Chrome ends every message with a zero byte, also one that it could not write or make
 * (Chromium's devtools_pipe_handler.cc and devtools_session.cc). Playwright parses what arrived where
 * nobody can catch the error, and the whole process ends: the command with all it had, or the MCP
 * server with everybody's calls. So the messages of each browser are taken apart here, and one that
 * is no JSON ends that browser: an answer may be lost with it, and whoever waits hears that the
 * browser is gone. This reaches into playwright-core, whose version is pinned;
 * test/broken-message.test.mjs fails when an update moves what is used here.
 */
function holdPipes(chromium) {
  const server = serverOf(chromium)
  if (!server?.connectToTransport || Object.hasOwn(server, 'connectToTransport')) return
  const connect = server.connectToTransport
  server.connectToTransport = async function (transport, options, ...rest) {
    const { process: child } = options.browserProcess
    let parts = []
    transport._dispatch = (chunk) => {
      let start = 0
      for (let end = chunk.indexOf(0); end !== -1; end = chunk.indexOf(0, start)) {
        const text = Buffer.concat([...parts, chunk.subarray(start, end)]).toString()
        parts = []
        start = end + 1
        setImmediate(() => {
          if (!transport.onmessage) return
          let message
          try {
            message = JSON.parse(text)
          } catch {
            if (!broken.has(child)) broken.set(child, Buffer.byteLength(text))
            killBrowser(child.pid)
            transport._pipeRead.destroy()
            return
          }
          transport.onmessage(message)
        })
      }
      parts.push(chunk.subarray(start))
    }
    try {
      return await connect.call(this, transport, options, ...rest)
    } catch (error) {
      throw broken.has(child) ? new Error(lostText(child)) : error
    }
  }
}

// Closing by kill follows dsh-game-studios src/core/playtest.ts (MIT, see THIRD_PARTY.md): Chrome's
// own shutdown took about 12 s per run here, and its throwaway profile has nothing to save.
export async function holdings(browser) {
  try {
    const cdp = await browser.newBrowserCDPSession()
    const info = await cdp.send('SystemInfo.getProcessInfo').catch(() => ({}))
    const pid = info.processInfo?.find(p => p.type === 'browser')?.id
    const line = await cdp.send('Browser.getBrowserCommandLine').catch(() => ({}))
    const profile = line.arguments?.find(a => a.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length)
    const socket = profile ? await readlink(join(profile, 'SingletonSocket')).catch(() => undefined) : undefined
    return { pid, lockFolder: socket ? dirname(socket) : undefined }
  } catch {
    return {}
  }
}

/**
 * Ends the browser process and every process it started. Windows has no process groups (a negative
 * pid only fails there), so taskkill ends the tree; without it each close waits for Chrome's own
 * shutdown.
 */
export function killBrowser(pid, { platform = process.platform, env = process.env, spawnFn = spawn } = {}) {
  if (platform === 'win32') {
    try {
      spawnFn(win32.join(env.SystemRoot ?? env.windir ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => {})
    } catch { /* the browser's own close still runs */ }
    return
  }
  try { process.kill(-pid, 'SIGKILL') } catch { /* already gone */ }
}

export async function closeBrowser(browser, held) {
  const closing = browser.close().catch(() => {})
  if (held.pid !== undefined) killBrowser(held.pid)
  await Promise.race([closing, new Promise(r => setTimeout(r, 15000).unref())])
  if (held.lockFolder) {
    const left = await readdir(held.lockFolder).catch(() => [])
    if (left.length > 0 && left.every(e => e.startsWith('Singleton'))) await rm(held.lockFolder, { recursive: true, force: true })
  }
}

export async function waitFor(predicate, ms) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    if (predicate()) return true
    await new Promise(r => setTimeout(r, 50))
  }
  return predicate()
}

const measureSession = (page) => page.evaluate(`window.__mpSession ? window.__mpSession.measure() : [{ ok: false, error: 'the sound check did not start in this browser' }]`)

// Runs as a CDP expression, which the page's CSP does not govern; the measure function goes in
// as source text because the page may not evaluate strings itself.
async function measureInPage(page, url) {
  const expression = `(async () => {
    const measureAudio = ${measureAudio.toString()};
    const params = ${JSON.stringify(AUDIO_PARAMS)};
    try {
      const bytes = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
      const ctx = new OfflineAudioContext(1, 1, params.sampleRate);
      const buffer = await ctx.decodeAudioData(bytes);
      const channels = [];
      for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
      const r = measureAudio(channels, params);
      return { ok: r.ok, ratioDb: r.ratioDb, worstHz: r.worstHz, seconds: buffer.duration, channels: buffer.numberOfChannels };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  })()`
  return page.evaluate(expression)
}

// Any name or tag a page needs to make a sound. An engine's runtime carries them whether or not the
// game has sound, and what a .pck holds is not seen: only a package with no trace of any is called silent.
const SOUND_CODE = /Audio|speechSynthesis|<(?:audio|video)\b|["'`](?:audio|video)["'`]/
const NO_SOUND = 'no sound: nothing in the game\'s files can play one. A sound on each step tells a player the mat felt it without looking down (`mpstudio skill game-audio`); if silence is the design, ignore this'

export const canPlaySound = (files) => [...files].some(([path, data]) => {
  const ext = extensionOf(path)
  return AUDIO_EXTENSIONS.has(ext) || ext === '.wasm' || ((ext === '.js' || ext === '.html') && SOUND_CODE.test(data.toString('utf8')))
})

/** Who judged a package: the checker's name and version, and a hash of every rule and limit it applied. */
export function checkerInfo(limits) {
  const { limits: applied } = resolveLimits(limits)
  const rules = { limits: applied, csp: CSP, permissionsPolicy: PERMISSIONS_POLICY, mime: Object.keys(MIME).sort(), audioExtensions: [...AUDIO_EXTENSIONS].sort(), audio: AUDIO_PARAMS, versionPattern: VERSION_PATTERN.source, coverExtensions: COVER_EXTENSIONS, codes: Object.keys(CODES).sort(), warnLimit: MAX_WARNINGS, wavWarnBytes: WAV_WARN_BYTES }
  const canonical = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : Array.isArray(v) ? v.map(canonical) : v)
  return { name: 'mpstudio', version: VERSION, rules: createHash('sha256').update(JSON.stringify(canonical(rules))).digest('hex').slice(0, 16) }
}

// The next step when a context of the game runs at another rate, where the tap measures (session-recorder.js).
const ASK_48000 = `Give every audio context of the game sampleRate 48000, an OfflineAudioContext too (new AudioContext({ sampleRate: 48000 })), and check again: at another rate the sound is measured in a way that loses parts of it on a busy computer, changes the rate itself and cuts what is rendered offline, and each of these can make clean sound look like high-frequency sound. If it fails at 48000 too, ${CODES.E_SESSION_AUDIO.next[0].toLowerCase()}${CODES.E_SESSION_AUDIO.next.slice(1)}`

const hz = (s) => `high-frequency content ${s.ratioDb === null ? 'over the absolute threshold' : `${s.ratioDb.toFixed(1)} dB vs baseline`} near ${Math.round(s.worstHz)} Hz (limit ${AUDIO_PARAMS.limitDb} dB above ${AUDIO_PARAMS.ceilingHz} Hz)`

/**
 * The whole check. files: Map<path, Buffer> for the static part; serve: { source, manifest,
 * entry }. attract: the game says that it can show itself, and is watched doing it. extraFindings:
 * findings the caller already has (project-level ones). Returns { ok,
 * findings, errors, warnings, notes, probes, screenshot, audio, outDir, checker }; errors and
 * warnings are the messages of the findings.
 */
export async function runCheck({ files, serve, outDir, sessionAudio = false, sessionShots, limits, attract = false, extraFindings = [] }) {
  const { tightened } = resolveLimits(limits)
  const found = [...extraFindings]
  const stat = await staticChecks(files, { limits })
  found.push(...stat.findings)
  const audioPaths = [...files.keys()].filter(p => AUDIO_EXTENSIONS.has(extensionOf(p)))
  // One session per declared mat layout, so a game that says it plays four ways is run four ways.
  let pad
  try { pad = JSON.parse((await serve.manifest()).toString('utf8')).pad } catch { pad = undefined }
  const problem = padProblem(pad)
  if (problem) found.push(makeFinding('E_PAD', `pad: ${problem}`, { file: 'game.json' }))
  const layoutIds = problem ? [] : normalizePad(pad).layouts.map(l => l.id)
  const seatedShots = sessionShots && seatShots(sessionShots, problem ? undefined : pad)
  const served = await startGameServer(serve)
  let result
  try {
    const { devicePasses, keyboardSummary } = await import('./host-session.js')
    result = await playtest(served, { outDir, audioPaths })
    // How long the keyboard session took is not how long anything listened.
    result.sessionMs = null
    found.push(...tagLayout(result.findings, layoutIds[0]))
    const notes = result.notes
    const probes = result.probes
    const mute = !canPlaySound(files)
    if (mute) notes.push(NO_SOUND)
    const keyboard = new Map([[layoutIds[0], keyboardSummary(result)]])
    for (const layoutId of layoutIds.slice(1)) {
      const more = await playtest(served, { outDir, layoutId })
      found.push(...tagLayout(more.findings, layoutId))
      notes.push(...more.notes.map(n => `[${layoutId}] ${n}`))
      probes.push(...more.probes.map(p => ({ ...p, layout: layoutId })))
      keyboard.set(layoutId, keyboardSummary(more))
    }
    if (layoutIds.length) {
      const device = await devicePasses(served, { pad, layoutIds, outDir, keyboard })
      found.push(...device.findings)
      notes.push(...device.notes)
      result.host = device.host
      result.screens = device.screens
    }
    // A second, separate run so the first one's timing is not disturbed by the tap; it measures
    // everything the game played, which includes sound made in code.
    if (sessionAudio) {
      const second = await playtest(served, { outDir: join(outDir, 'session'), sessionAudio: true, shots: seatedShots, ...(sessionShots ? { timeoutMs: 180000 } : {}) })
      result.session = second.session
      result.sessionMs = second.sessionMs ?? null
      result.sessionScripted = sessionShots !== undefined
      const unmeasured = second.findings.filter(f => f.code === 'E_SESSION_AUDIO_MEASURE')
      const failed = second.findings.filter(f => ['E_BROWSER_MISSING', 'E_PLAYTEST_STOPPED', 'E_PLAYTEST_TIMEOUT'].includes(f.code))
      found.push(...unmeasured, ...failed.map(f => makeFinding(f.code, `[session] ${f.message}`, { key: `session:${f.code}`, next: f.next })))
      // Silence is only what a whole session was listened to for, and a game that has no sound has its own note.
      const heard = second.session.some(s => !s.error && !(s.ok && s.silent))
      const unsure = mute || unmeasured.length || failed.length || second.session.some(s => s.error)
      result.sessionHeard = heard || (unsure ? null : false)
    }
    if (attract) {
      const shown = await demonstrate(served, { outDir })
      // What went wrong in the other sessions too is told there, without this mark.
      const same = (f) => `${f.code}|${f.key ?? f.message}`
      const known = new Set(found.map(same))
      found.push(...shown.findings.filter(f => !known.has(same(f))).map(f => (/_ATTRACT_/.test(f.code) ? f : makeFinding(f.code, `[attract] ${f.message}`, { file: f.file, line: f.line, next: f.next, key: `attract:${same(f)}` }))))
      notes.push(...shown.notes)
      result.attract = shown.facts
    }
  } finally {
    await served.close()
  }
  for (const a of result.audio) {
    if (a.error) found.push(makeFinding('E_AUDIO_DECODE', `${a.path}: cannot decode: ${a.error}`, { file: a.path }))
    else if (!a.ok) found.push(makeFinding('E_AUDIO_RULE', `${a.path}: ${hz(a)}`, { file: a.path }))
  }
  const session = result.session ?? []
  const otherRate = (s) => s.rate !== undefined && s.rate !== AUDIO_PARAMS.sampleRate
  session.forEach((s, i) => {
    const key = `s${i}`
    const sound = `session sound ${i + 1}${otherRate(s) ? ` (sampleRate ${s.rate})` : ''}`
    if (s.error) found.push(makeFinding('E_SESSION_AUDIO_MEASURE', `${sound}: cannot measure: ${s.error}`, { key, next: otherRate(s) ? ASK_48000 : undefined }))
    // A sound at 48000 may be one that was rendered at the other rate.
    else if (!s.ok) found.push(makeFinding('E_SESSION_AUDIO', `${sound}: ${hz(s)}`, { key, next: session.some(otherRate) ? ASK_48000 : undefined }))
  })
  const findings = consolidate(found, { layoutCount: layoutIds.length })
  const report = { ok: !findings.some(f => f.severity === 'error'), checker: checkerInfo(limits), findings, errors: errorMessages(findings), warnings: warningMessages(findings), notes: result.notes, probes: result.probes, audio: result.audio, session, sessionMs: result.sessionMs ?? null, sessionScripted: result.sessionScripted ?? false, sessionHeard: result.sessionHeard ?? null, screenshot: result.screenshot, host: result.host ?? [], screens: result.screens ?? [], ...(result.attract ? { attract: result.attract } : {}), sizes: sizeReport(files), limits: limitsLine(tightened) }
  await mkdir(outDir, { recursive: true })
  await writeWhole(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  return { ...report, outDir }
}

/**
 * What the whole-session sound run is told as, in the closing screen, in a machine result and by export;
 * null when there was none. heard: whether the game played a sound; null when nobody can say, since the
 * game has no sound, or not all of it was measured. example: a file of steps, when nothing was heard.
 */
export function sessionSound({ sessionMs = null, sessionScripted = false, sessionHeard = null }) {
  if (sessionMs === null) return null
  const seconds = Number((sessionMs / 1000).toFixed(1))
  const session = `${seconds.toFixed(1)} s of ${sessionScripted ? 'a scripted' : 'the fixed'} session`
  const known = { heard: sessionHeard, seconds, scripted: sessionScripted }
  if (sessionHeard === false) return { ...known, say: `whole-session sound: NOTHING WAS HEARD in ${session}, so nothing of the sound this game plays was measured. To measure it, run check with --session-audio --shots <file.json> (MCP: sessionAudio and shots) and steps that play to a moment with sound. A sound file that an <audio> element plays is not heard here; it is measured as a file.`, example: SOUND_SHOTS_EXAMPLE }
  return { ...known, say: `whole-session sound: listened for ${session}; sound that starts later, or in a state the session does not reach, is not measured${sessionScripted ? '' : ' (pass a --shots script to cover more of the game)'}` }
}

/** The closing screen of `check`: result, counts by category, where the files are. */
export function summaryLines({ findings, screenshot, reportPath, sizes, ...session }) {
  const errors = findings.filter(f => f.severity === 'error')
  const warnings = findings.filter(f => f.severity === 'warning')
  const lines = [`==== check: ${errors.length ? 'FAIL' : 'PASS'} ====`, `${errors.length} error(s), ${warnings.length} warning(s)`]
  for (const [category, n] of categoryCounts(findings)) lines.push(`  ${CATEGORY_TITLES[category] ?? category}: ${n}`)
  if (sizes) {
    const kb = n => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
    lines.push(`size: about ${kb(sizes.packed)} packed (${kb(sizes.bytes)} as files)`)
    for (const r of sizes.rows.slice(0, 5)) lines.push(`  ${r.ext}: ${kb(r.packed)} (${r.files} file(s), ${kb(r.bytes)} as files)`)
  }
  const sound = sessionSound(session)
  if (sound) lines.push(sound.say, ...(sound.example ? [`  for example ${sound.example}`] : []))
  lines.push(`screenshot: ${screenshot ?? '(none)'}`, `report: ${reportPath}`)
  return lines
}

export { findingLines }
