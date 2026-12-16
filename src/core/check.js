// `mpstudio check`: static checks, then a headless playtest under the host's headers, then the sound
// rule on every audio file.
import { startBlockedNote } from './hint.js'
import { mkdir, readdir, readlink, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { dirname, join, win32 } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { transform } from 'esbuild-wasm'
import { AUDIO_PARAMS, measureAudio } from './audio-measure.js'
import { createHash } from 'node:crypto'
import { AUDIO_EXTENSIONS, DEFLATE_EXTENSIONS, LIMITS, MIME, extensionOf, limitsLine, pathAdvice, pathProblem, resolveLimits } from './spec.js'
import { startGameServer } from './server.js'
import { pathFinding } from './package.js'
import { normalizePad, padProblem } from './pad.js'
import { CELL_KEYS, probeMatches } from './shots.js'
import { hintFindings } from './hint-scan.js'
import { CODES, CATEGORY_TITLES, categoryCounts, consolidate, cspCode, cspFromConsole, errorMessages, findingLines, foldEchoes, isFetchFailure, makeFinding, tagLayout, warningMessages } from './findings.js'
import { COVER_EXTENSIONS, VERSION, VERSION_PATTERN } from './package.js'
import { CSP, PERMISSIONS_POLICY } from './spec.js'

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

// Installed only for the whole-session sound measurement. Everything a page sends to its context's
// destination goes through one pass-through script node that keeps a copy, so the measure sees
// what a speaker would play, whatever way the sound was made.
const AUDIO_TAP_SCRIPT = `(() => {
  if (typeof AudioNode === 'undefined' || typeof AudioDestinationNode === 'undefined') return
  const MAX_FRAMES = 48000 * 90
  const taps = []
  window.__mpTaps = taps
  const connect = AudioNode.prototype.connect
  const disconnect = AudioNode.prototype.disconnect
  const tapFor = (ctx) => {
    let tap = taps.find(t => t.ctx === ctx)
    if (tap) return tap
    const node = ctx.createScriptProcessor(4096, 2, 2)
    tap = { ctx, node, left: [], right: [], frames: 0 }
    node.onaudioprocess = (e) => {
      const l = e.inputBuffer.getChannelData(0)
      const r = e.inputBuffer.getChannelData(1)
      if (tap.frames < MAX_FRAMES) { tap.left.push(l.slice()); tap.right.push(r.slice()); tap.frames += l.length }
      e.outputBuffer.getChannelData(0).set(l)
      e.outputBuffer.getChannelData(1).set(r)
    }
    connect.call(node, ctx.destination)
    taps.push(tap)
    return tap
  }
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (destination instanceof AudioDestinationNode && !taps.some(t => t.node === this)) {
      connect.call(this, tapFor(destination.context).node, ...rest)
      return destination
    }
    return connect.call(this, destination, ...rest)
  }
  AudioNode.prototype.disconnect = function (destination, ...rest) {
    if (destination instanceof AudioDestinationNode) return disconnect.call(this, tapFor(destination.context).node, ...rest)
    return disconnect.call(this, destination, ...rest)
  }
})()`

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
 * the watch script is installed and before the page opens.
 */
export async function watchPage(context, served, { add, addEcho, onHostLine = () => {}, before }) {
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
    if (m.type() === 'error') {
      const csp = cspFromConsole(text)
      const message = `console.error: ${text.split(`${served.origin}/`).join('').slice(0, 300)}`
      if (csp) addEcho('E_CONSOLE_ERROR', message, { code: csp.code })
      else add('E_CONSOLE_ERROR', message)
    }
    else if (text.startsWith(HOST_LINE)) onHostLine(text.slice(HOST_LINE.length))
  })
  page.on('pageerror', (e) => {
    const text = String(e.message ?? e)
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

// The scripted session: cell 5 to start, then a pass over every cell, a pause and resume, and
// a 2.5 s hold of cell 1 (the exit gesture on the end screen).
const SESSION = [
  ['tap', 'KeyS'], ['wait', 1500],
  ...['KeyQ', 'KeyW', 'KeyE', 'KeyA', 'KeyD', 'KeyZ', 'KeyX', 'KeyC', 'KeyS', 'KeyE', 'KeyA', 'KeyC'].flatMap(k => [['tap', k], ['wait', 250]]),
  ['probe'],
  ['deliver', '{"t":"pause"}'], ['wait', 500], ['probe'], ['deliver', '{"t":"resume"}'], ['wait', 500],
  ['hold', 'KeyQ', 2500],
  ['probe'],
]

/**
 * Runs the game in headless Chrome. Returns { errors, notes, probes, screenshot }.
 * served: from startGameServer. seats (with layoutId): the layout groups taken, in player order.
 */
export async function playtest(served, { outDir, audioPaths = [], timeoutMs = 60000, layoutId, seats, sessionAudio = false, shots }) {
  const { chromium } = await import('playwright-core')
  const findings = []
  const echoes = new Map()
  const add = (code, message, extra) => { const f = makeFinding(code, message, extra); findings.push(f); return f }
  const addEcho = (code, message, echo, extra) => echoes.set(add(code, message, extra), echo)
  const finish = () => foldEchoes(findings, echoes)
  const result = (rest) => { const kept = finish(); return { findings: kept, errors: kept.map(f => f.message), ...rest } }
  const notes = []
  const probes = []
  const shotFiles = []
  const hostMessages = []
  let browser
  try {
    browser = await launchBrowser(chromium)
  } catch (error) {
    add('E_BROWSER_MISSING', `cannot start Chrome (${browserLabel()}): ${error.message.split('\n')[0]}${startBlockedNote(error)}`, { key: 'browser' })
    return result({ notes, probes, screenshot: null, audio: [], session: [] })
  }
  const held = await holdings(browser)
  const timer = setTimeout(() => { add('E_PLAYTEST_TIMEOUT', `playtest took longer than ${timeoutMs} ms`, { key: 'timeout' }); closeBrowser(browser, held) }, timeoutMs)
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', permissions: [] })
    if (sessionAudio) await context.addInitScript(AUDIO_TAP_SCRIPT)
    const page = await watchPage(context, served, { add, addEcho, onHostLine: (text) => hostMessages.push(text) })

    const startedAt = Date.now()
    await page.goto(layoutId ? `${served.url}?layout=${layoutId}${Array.isArray(seats) ? `&seats=${seats.join(',')}` : ''}` : served.url, { waitUntil: 'load', timeout: 30000 })
    const ready = await waitFor(() => hostMessages.includes('{"t":"ready"}'), 10000)
    if (!ready) add('E_READY_TIMEOUT', 'MotionPad.ready() was not called within 10 s of load', { key: 'ready' })
    const probe = async (label, { record = true } = {}) => {
      const r = await page.evaluate(() => {
        if (typeof window.__probe !== 'function') return { absent: true }
        try { return { value: JSON.parse(JSON.stringify(window.__probe())) } } catch (e) { return { threw: String(e && e.message || e) } }
      })
      if (r.threw) add('E_PROBE_THREW', `window.__probe() threw: ${r.threw}`, { key: 'probe' })
      if (!r.absent && record) probes.push({ at: label, ...r })
      return r
    }
    if ((await probe('ready')).absent) notes.push('no window.__probe(); state was not sampled')
    if (shots) {
      let n = 0
      for (const step of shots) {
        n++
        if ('cell' in step) { const key = CELL_KEYS[step.cell - 1]; await page.keyboard.down(key); await page.waitForTimeout(step.holdMs ?? 80); await page.keyboard.up(key) }
        else if ('wait' in step) await page.waitForTimeout(step.wait)
        else if ('waitFor' in step) {
          const limit = Date.now() + (step.timeoutMs ?? 10000)
          for (;;) {
            // Polling is not recorded sample by sample: only the last probe of the wait is kept.
            const polled = await probe(`step ${n}`, { record: false })
            const last = polled.value ?? null
            const held = probeMatches(last, step.waitFor)
            if (held || Date.now() > limit) {
              if (polled.value) probes.push({ at: `step ${n}`, ...polled })
              if (!held) add('E_SHOTS_STEP', `shots step ${n}: window.__probe() never held ${JSON.stringify(step.waitFor)} (last: ${JSON.stringify(last)})`)
              break
            }
            await page.waitForTimeout(100)
          }
        } else if ('shot' in step) {
          await mkdir(join(outDir, 'shots'), { recursive: true })
          const file = join(outDir, 'shots', `${layoutId ? `${layoutId}-` : ''}${step.shot}.png`)
          await page.screenshot({ path: file })
          shotFiles.push(file)
        }
      }
    } else {
      let step = 0
      for (const action of SESSION) {
        step++
        if (action[0] === 'tap') { await page.keyboard.down(action[1]); await page.waitForTimeout(80); await page.keyboard.up(action[1]) }
        if (action[0] === 'hold') { await page.keyboard.down(action[1]); await page.waitForTimeout(action[2]); await page.keyboard.up(action[1]) }
        if (action[0] === 'wait') await page.waitForTimeout(action[1])
        if (action[0] === 'deliver') await page.evaluate((json) => window.__mpDeliver(json), action[1])
        if (action[0] === 'probe') await probe(`step ${step}`)
      }
    }
    const probed = probes.filter(p => p.value)
    if (probed.length > 1 && probed.every(p => JSON.stringify(p.value) === JSON.stringify(probed[0].value))) {
      notes.push(`__probe() never changed during the session: ${JSON.stringify(probed[0].value)}`)
    }
    await mkdir(outDir, { recursive: true })
    const screenshot = join(outDir, layoutId ? `screenshot-${layoutId}.png` : 'screenshot.png')
    await page.screenshot({ path: screenshot })
    if (hostMessages.includes('{"t":"exit"}')) notes.push('the game called MotionPad.exit() during the session')

    const audio = []
    if (audioPaths.length) {
      const audioPage = await context.newPage()
      audioPage.on('console', (m) => { if (m.type() === 'error') add('E_CONSOLE_ERROR', `console.error (audio page): ${m.text().slice(0, 300)}`) })
      await audioPage.goto(`${served.origin}/manifest.json`, { waitUntil: 'load' })
      for (const path of audioPaths) audio.push({ path, ...(await measureInPage(audioPage, `${served.origin}/${path}`)) })
    }
    const sessionMs = Date.now() - startedAt
    const session = sessionAudio ? await measureSession(page) : []
    return result({ notes, probes, screenshot, shots: shotFiles, audio, session, sessionMs, hostMessages })
  } catch (error) {
    add('E_PLAYTEST_STOPPED', `playtest stopped: ${error.message.split('\n')[0]}`, { key: 'stopped' })
    return result({ notes, probes, screenshot: null, shots: shotFiles, audio: [], session: [], hostMessages })
  } finally {
    clearTimeout(timer)
    await closeBrowser(browser, held)
  }
}

const BROWSER_ARGS = ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']

// MPSTUDIO_BROWSER names a Chrome or Chromium executable; without it the system's Chrome is used.
export function browserLabel() {
  return process.env.MPSTUDIO_BROWSER ? `executable ${process.env.MPSTUDIO_BROWSER}` : 'channel "chrome"'
}

export function launchBrowser(chromium) {
  const base = { headless: true, timeout: 30000, args: BROWSER_ARGS }
  return chromium.launch(process.env.MPSTUDIO_BROWSER ? { ...base, executablePath: process.env.MPSTUDIO_BROWSER } : { ...base, channel: 'chrome' })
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

// Measures what the tap collected, per context, at the measure's own sample rate.
async function measureSession(page) {
  const expression = `(async () => {
    const measureAudio = ${measureAudio.toString()};
    const params = ${JSON.stringify(AUDIO_PARAMS)};
    const out = [];
    for (const tap of window.__mpTaps || []) {
      const n = tap.frames;
      if (!n) continue;
      const flat = (chunks) => { const a = new Float32Array(n); let at = 0; for (const c of chunks) { a.set(c, at); at += c.length } return a };
      let channels = [flat(tap.left), flat(tap.right)];
      const rate = tap.ctx.sampleRate;
      try {
        if (rate !== params.sampleRate) {
          const off = new OfflineAudioContext(2, Math.ceil(n * params.sampleRate / rate), params.sampleRate);
          const buffer = off.createBuffer(2, n, rate);
          buffer.copyToChannel(channels[0], 0);
          buffer.copyToChannel(channels[1], 1);
          const source = off.createBufferSource();
          source.buffer = buffer;
          source.connect(off.destination);
          source.start();
          const done = await off.startRendering();
          channels = [done.getChannelData(0), done.getChannelData(1)];
        }
        const r = measureAudio(channels, params);
        out.push({ ok: r.ok, ratioDb: r.ratioDb, worstHz: r.worstHz, seconds: n / rate });
      } catch (e) {
        out.push({ ok: false, error: String(e && e.message || e) });
      }
    }
    return out;
  })()`
  return page.evaluate(expression)
}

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

/** Who judged a package: the checker's name and version, and a hash of every rule and limit it applied. */
export function checkerInfo(limits) {
  const { limits: applied } = resolveLimits(limits)
  const rules = { limits: applied, csp: CSP, permissionsPolicy: PERMISSIONS_POLICY, mime: Object.keys(MIME).sort(), audioExtensions: [...AUDIO_EXTENSIONS].sort(), audio: AUDIO_PARAMS, versionPattern: VERSION_PATTERN.source, coverExtensions: COVER_EXTENSIONS, codes: Object.keys(CODES).sort(), warnLimit: MAX_WARNINGS, wavWarnBytes: WAV_WARN_BYTES }
  const canonical = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : Array.isArray(v) ? v.map(canonical) : v)
  return { name: 'mpstudio', version: VERSION, rules: createHash('sha256').update(JSON.stringify(canonical(rules))).digest('hex').slice(0, 16) }
}

const hz = (s) => `high-frequency content ${s.ratioDb === null ? 'over the absolute threshold' : `${s.ratioDb.toFixed(1)} dB vs baseline`} near ${Math.round(s.worstHz)} Hz (limit ${AUDIO_PARAMS.limitDb} dB above ${AUDIO_PARAMS.ceilingHz} Hz)`

/**
 * The whole check. files: Map<path, Buffer> for the static part; serve: { source, manifest,
 * entry }. extraFindings: findings the caller already has (project-level ones). Returns { ok,
 * findings, errors, warnings, notes, probes, screenshot, audio, outDir, checker }; errors and
 * warnings are the messages of the findings.
 */
export async function runCheck({ files, serve, outDir, sessionAudio = false, sessionShots, limits, extraFindings = [] }) {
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
  const served = await startGameServer(serve)
  let result
  try {
    const { devicePasses, keyboardSummary } = await import('./host-session.js')
    result = await playtest(served, { outDir, audioPaths })
    found.push(...tagLayout(result.findings, layoutIds[0]))
    const notes = result.notes
    const probes = result.probes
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
      const second = await playtest(served, { outDir: join(outDir, 'session'), sessionAudio: true, shots: sessionShots, ...(sessionShots ? { timeoutMs: 180000 } : {}) })
      result.session = second.session
      result.sessionMs = second.sessionMs ?? null
      result.sessionScripted = sessionShots !== undefined
      if (!second.session.length) notes.push('whole-session sound: the game played nothing through Web Audio during the session')
      for (const f of second.findings) if (['E_BROWSER_MISSING', 'E_PLAYTEST_STOPPED', 'E_PLAYTEST_TIMEOUT'].includes(f.code)) found.push(makeFinding(f.code, `[session] ${f.message}`, { key: `session:${f.code}` }))
    }
  } finally {
    await served.close()
  }
  for (const a of result.audio) {
    if (a.error) found.push(makeFinding('E_AUDIO_DECODE', `${a.path}: cannot decode: ${a.error}`, { file: a.path }))
    else if (!a.ok) found.push(makeFinding('E_AUDIO_RULE', `${a.path}: ${hz(a)}`, { file: a.path }))
  }
  ;(result.session ?? []).forEach((s, i) => {
    if (s.error) found.push(makeFinding('E_SESSION_AUDIO_MEASURE', `session sound ${i + 1}: cannot measure: ${s.error}`, { key: `s${i}` }))
    else if (!s.ok) found.push(makeFinding('E_SESSION_AUDIO', `session sound ${i + 1}: ${hz(s)}`, { key: `s${i}` }))
  })
  const findings = consolidate(found, { layoutCount: layoutIds.length })
  const report = { ok: !findings.some(f => f.severity === 'error'), checker: checkerInfo(limits), findings, errors: errorMessages(findings), warnings: warningMessages(findings), notes: result.notes, probes: result.probes, audio: result.audio, session: result.session ?? [], sessionMs: result.sessionMs ?? null, sessionScripted: result.sessionScripted ?? false, screenshot: result.screenshot, host: result.host ?? [], screens: result.screens ?? [], sizes: sizeReport(files), limits: limitsLine(tightened) }
  await mkdir(outDir, { recursive: true })
  await writeFile(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  return { ...report, outDir }
}

/** The closing screen of `check`: result, counts by category, where the files are. */
export function summaryLines({ findings, screenshot, reportPath, sizes, sessionMs = null, sessionScripted = false }) {
  const errors = findings.filter(f => f.severity === 'error')
  const warnings = findings.filter(f => f.severity === 'warning')
  const lines = [`==== check: ${errors.length ? 'FAIL' : 'PASS'} ====`, `${errors.length} error(s), ${warnings.length} warning(s)`]
  for (const [category, n] of categoryCounts(findings)) lines.push(`  ${CATEGORY_TITLES[category] ?? category}: ${n}`)
  if (sizes) {
    const kb = n => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
    lines.push(`size: about ${kb(sizes.packed)} packed (${kb(sizes.bytes)} as files)`)
    for (const r of sizes.rows.slice(0, 5)) lines.push(`  ${r.ext}: ${kb(r.packed)} (${r.files} file(s), ${kb(r.bytes)} as files)`)
  }
  if (sessionMs !== null) lines.push(`whole-session sound: listened for ${(sessionMs / 1000).toFixed(1)} s of ${sessionScripted ? 'a scripted' : 'the fixed'} session; sound that starts later, or in a state the session does not reach, is not measured${sessionScripted ? '' : ' (pass a --shots script to cover more of the game)'}`)
  lines.push(`screenshot: ${screenshot ?? '(none)'}`, `report: ${reportPath}`)
  return lines
}

export { findingLines }
