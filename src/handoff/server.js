// The handoff page: a small local web page Studio opens when a step needs a person (scan a code,
// type a passphrase, read what to do next). The person acts in the browser; the waiting Studio
// process gets the answer. Same hardening as the dashboard (loopback only, per-start token in the
// address fragment and in a header, Host, Origin and Fetch Metadata checks, strict CSP, fixed
// static files), plus one POST route.
//
// startHandoff(options) -> Promise<{ url, origin, token, port, update, done, close }>
//   options.model       the page model (below); required
//   options.verify      passphrase kind only: async (passphrase) => boolean. It receives the
//                       passphrase directly; the passphrase is in no response, no log and no
//                       resolved value, and is not kept after verify settles
//   options.onChoice    scan kind only: ({ index, address }) => void|Promise. Without it a choice
//                       resolves `done` with { outcome: 'answered', choice, address }
//   options.timeoutMs   idle limit (default 10 minutes); reset by update(), by every answer and each time a browser
//                       opens the page: the person may be trying another browser
//   options.maxAttempts passphrase tries (default 3)
//   options.continues   passphrase and confirm kinds: an accepted answer does not end the page. `done` resolves
//                       with { outcome: 'answered' } and the page shows { kind: 'working' } until the caller
//                       moves it on with next(model, { verify? }), settle(model) or close()
//   options.submit      key kind only: async (fields) => reply, below. It receives what the person typed
//                       (passphrases, a chosen backup file's text); none of it is kept by the server, put in
//                       a response or in a resolved value
//   options.openBrowser false to not open a browser; also not opened when MPSTUDIO_NO_OPEN is set
//   options.env         environment for that check (default process.env)
//   options.opener      replaces openInBrowser (tests)
//   options.pageGraceMs how long a fetched page may ask for nothing before it counts as not started (tests)
//
// Models (everything the caller passes is shown as text, strings are cut to 1000 characters):
//   { kind: 'scan', url, code?, addresses?: string[], status: 'waiting'|'connected'|'downloaded'|'expired' }
//       url is the text encoded in the QR code, the same one the terminal QR carries. The QR code
//       reaches the page as a path in /api/state (`qr: { size, d }`), drawn by the page as an SVG.
//       addresses (several LAN addresses) become buttons; the server keeps the list and the page
//       only sends an index. A scan page is not one-shot: close() it or let it time out.
//   { kind: 'passphrase', summary: { title, id, version, files, sizeBytes, output, keyFingerprint, cover, tags[], notes[] }, items? }
//       every field is optional; the page names them in its own language and shows only those given.
//       items (several games signed with one passphrase): one summary per game, listed in place of summary
//   { kind: 'confirm', summary }                    the export summary with a button that replaces the existing file;
//       answered by { replace: true }
//   { kind: 'key', task, step, fingerprint?, incoming?, protected?, plaintext?, confirmWith?, backupAt?, fileName?, recordFailed?, same? }
//       a key page: task is protect | unprotect | backup | restore | replace, step is form | confirm | done | blocked.
//       The person's fields (FIELDS below) go to options.submit, which replies
//         { ok: false, error, attempt? }       error is a word the page explains; attempt counts a wrong passphrase
//         { ok: true, model }                  the page moves on to that key model (kind may be left out)
//         { ok: true, final: { model, result } }  the page ends showing that model; done resolves { outcome: 'answered', final: true, result }
//         { ok: true, download: { name, bytes, served } }  the bytes are offered once at /download/<one-time id>,
//                                              as an attachment called name; after the response was sent in full,
//                                              served() -> { model } moves the page on to that key model. A sent
//                                              response is not a saved file: the browser may still drop it
//   { kind: 'working' }                             only after an accepted answer when options.continues is set
//   { kind: 'done', file, sizeBytes?, canPair?: boolean, files?: [{ file, sizeBytes }], keyActions?: ('protect'|'backup')[], pairCommand?, backupCommand? }
//       the page writes the next steps in its own language, with the commands given; backupCommand is given while
//       no backup of the key is recorded; the state adds SERVICE as service; canPair adds the button that answers 'pair';
//       video says what became of the preview video beside the package ({ state, file?, bytes?, codes? }, src/core/export.js);
//       files lists several written games, each with its own video; keyActions adds a button per key page the person may go on to
//       (and a close button). A key action continues the page as options.continues does: done resolves
//       { outcome: 'answered', action } and the caller moves on with next(); close ends the page showing
//       the done model without its buttons
//
// done resolves once with { outcome, ... }:
//   'answered'   passphrase accepted ({}) | done page: { action: 'pair' | 'protect' | 'backup' | 'close' } | scan without onChoice: { choice, address }
//   'cancelled'  { reason: 'cancelled-by-person' | 'too-many-attempts' }
//   'timeout'    idle limit reached; the listener is closed at once
//   'closed'     close() was called
// next(model, { verify?, submit? }) is for a continued page: it shows the model (any kind) and gives `done` a new promise.
// settle(model) shows the model as the last thing the page says (done resolves { outcome: 'answered', final: true });
// the listener closes as soon as the page has fetched that state, or after a few seconds. `closed` resolves
// when the listener is gone. `opened` says whether a browser was started for the page; `page` is its
// watchPage (src/core/server.js): whether a browser fetched it and its script went on to ask for anything.
// `lastPoll` is when the page last asked for its state (an open tab asks about once a second), null when it never did.
// update(model) replaces the model of the same kind (e.g. scan status waiting -> connected ->
// downloaded -> expired) and returns false once the page has finished.
//
// Routes: GET / and the static files (no token); GET /api/state and POST /api/answer need the
// token header; GET /download/<id> carries its own one-time id instead (a download is a navigation,
// which cannot send a header). The page polls /api/state about once a second.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { MAX_URL_LENGTH, SECURITY_HEADERS } from '../dashboard/server.js'
import { StudioError } from '../core/findings.js'
import { watchPage } from '../core/server.js'
import { MAX_BATCH_GAMES } from '../core/export.js'
import { openInBrowser } from './open.js'

export const TOKEN_HEADER = 'x-handoff-token'
export const MAX_BODY = 4096
export const MAX_PASSPHRASE_BYTES = 1024
// A backup file is at most 8192 bytes (the key reader's cap); the body also carries it JSON-escaped and two passphrases.
export const MAX_BACKUP_BYTES = 8192
export const MAX_KEY_BODY = 6 * MAX_BACKUP_BYTES
export const IDLE_MS = 10 * 60 * 1000
const GRACE_MS = 2000
const WEB = fileURLToPath(new URL('./web/', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' }
const STATUSES = ['waiting', 'connected', 'downloaded', 'expired']
const KINDS = ['scan', 'passphrase', 'done', 'working', 'confirm', 'key']
const TASKS = ['protect', 'unprotect', 'backup', 'restore', 'replace']
const STEPS = ['form', 'confirm', 'done', 'blocked']
/** The publishing service the next steps name as one a game can go to. Nothing here contacts it: the page only links it. */
export const SERVICE = Object.freeze({ name: 'MotionPad Plaza', url: 'https://motionpad-plaza.genius-gh.com/' })
const DONE_KEY_ACTIONS = ['protect', 'backup']
const VIDEO_STATES = ['none', 'copied', 'refused', 'failed']
// What a key page may send, by task and step: p = a passphrase, f = a backup file's text, c = a typed confirmation, b = a tick.
const FIELDS = {
  'protect/form': { current: 'p', next: 'p', again: 'p' },
  'unprotect/form': { current: 'p', acknowledge: 'b' },
  'backup/form': { current: 'p', backup: 'p', again: 'p' },
  'backup/confirm': { saved: 'b' },
  'restore/form': { file: 'f', backup: 'p' },
  'restore/confirm': { confirm: 'c', next: 'p', again: 'p' },
  'replace/form': { confirm: 'c', next: 'p', again: 'p' },
}
const FINGERPRINT_TEXT = /^[0-9a-f ]{4,48}$/
const GRACE_FINAL_MS = 6000

const CI_NEXT = 'Run the step where a person can open the page (CI not set). In CI, export works only with an author key that has no passphrase and without replacing a file; key pages, pairing and the phone sensor are not available there.'

/** True when the environment says it is CI: then no page that waits for a person is opened. */
export const inCI = (env = process.env) => typeof env.CI === 'string' && env.CI !== ''

/** Throws at once in CI instead of opening a page nobody can answer. `what` names the step. */
export function refuseInCI(env = process.env, what = 'this step') {
  if (inCI(env)) throw new StudioError(`${what} needs a person on a local page, and CI is set, so nothing is opened and nothing waits`, 'E_NEEDS_TERMINAL', CI_NEXT)
}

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
  return files
}

const text = (value, max = 1000) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max)
const lines = (value, count = 40) => (Array.isArray(value) ? value : []).slice(0, count).map((v) => text(v))
const whole = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : null)
const optional = (value, max = 1000) => (typeof value === 'string' && value !== '' ? text(value, max) : null)

function normaliseSummary(summary) {
  const s = summary !== null && typeof summary === 'object' && !Array.isArray(summary) ? summary : {}
  return {
    title: optional(s.title, 200),
    id: optional(s.id, 64),
    version: optional(s.version, 64),
    files: whole(s.files),
    sizeBytes: whole(s.sizeBytes),
    output: optional(s.output),
    keyFingerprint: optional(s.keyFingerprint, 200),
    cover: optional(s.cover, 200),
    tags: lines(s.tags, 20),
    notes: lines(s.notes, 20),
  }
}
const same = (given, expected) => {
  const a = Buffer.from(String(given))
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

function qrPath(content) {
  const { size, data } = QRCode.create(content, { errorCorrectionLevel: 'M' }).modules
  let d = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue
      let run = 1
      while (x + run < size && data[y * size + x + run]) run++
      d += `M${x} ${y}h${run}v1h-${run}z`
      x += run
    }
  }
  return { size, d }
}

const print = (value) => (typeof value === 'string' && FINGERPRINT_TEXT.test(value) ? value : null)

function normaliseKey(model) {
  if (!TASKS.includes(model.task)) throw new Error(`key page task must be one of ${TASKS.join(', ')}`)
  if (!STEPS.includes(model.step)) throw new Error(`key page step must be one of ${STEPS.join(', ')}`)
  return {
    kind: 'key',
    task: model.task,
    step: model.step,
    fingerprint: print(model.fingerprint),
    incoming: print(model.incoming),
    protected: model.protected === true,
    plaintext: model.plaintext === true,
    confirmWith: model.confirmWith === 'current' || model.confirmWith === 'incoming' ? model.confirmWith : null,
    backupAt: optional(model.backupAt, 40),
    fileName: optional(model.fileName, 80),
    recordFailed: model.recordFailed === true,
    same: model.same === true,
  }
}

/** { video } of a done model, or nothing when it has none. */
function videoOf(model) {
  const v = model?.video
  if (!VIDEO_STATES.includes(v?.state)) return {}
  return { video: { state: v.state, ...(v.state === 'copied' ? { file: text(v.file), sizeBytes: whole(v.bytes) } : {}), ...(v.state === 'refused' ? { codes: lines(v.codes, 16) } : {}) } }
}

/** The caller's model, reduced to the fields the page may see; throws on a model that is not one of the kinds. */
function normalise(model) {
  if (!model || !KINDS.includes(model.kind)) throw new Error(`handoff model kind must be one of ${KINDS.join(', ')}`)
  if (model.kind === 'working') return { kind: 'working' }
  if (model.kind === 'passphrase') {
    // A game the page does not list would be signed without being shown: a longer list is refused, not cut.
    if (Array.isArray(model.items) && model.items.length > MAX_BATCH_GAMES) throw new Error(`a passphrase page lists at most ${MAX_BATCH_GAMES} games`)
    return { kind: 'passphrase', summary: normaliseSummary(model.summary), ...(Array.isArray(model.items) ? { items: model.items.map(normaliseSummary) } : {}) }
  }
  if (model.kind === 'confirm') return { kind: 'confirm', summary: { ...normaliseSummary(model.summary), replacing: model.summary?.replacing === true } }
  if (model.kind === 'key') return normaliseKey(model)
  if (model.kind === 'done') {
    const keyActions = DONE_KEY_ACTIONS.filter((a) => Array.isArray(model.keyActions) && model.keyActions.includes(a))
    const files = Array.isArray(model.files) ? model.files.slice(0, MAX_BATCH_GAMES).map((f) => ({ file: text(f?.file), sizeBytes: whole(f?.sizeBytes), ...videoOf(f) })) : null
    return { kind: 'done', file: text(model.file), sizeBytes: whole(model.sizeBytes), ...videoOf(model), canPair: model.canPair === true, pairCommand: optional(model.pairCommand, 300), backupCommand: optional(model.backupCommand, 300), service: SERVICE, ...(files ? { files } : {}), ...(keyActions.length ? { keyActions } : {}) }
  }
  if (!STATUSES.includes(model.status)) throw new Error(`scan status must be one of ${STATUSES.join(', ')}`)
  const url = text(model.url, 2000)
  return {
    kind: 'scan',
    status: model.status,
    url,
    code: text(model.code, 200),
    addresses: lines(model.addresses, 16),
    qr: url && model.status !== 'expired' ? qrPath(url) : null,
  }
}

export async function startHandoff({ model, verify, submit, onChoice, timeoutMs = IDLE_MS, maxAttempts = 3, openBrowser = true, continues = false, env = process.env, opener = openInBrowser, pageGraceMs } = {}) {
  refuseInCI(env)
  const watch = watchPage({ graceMs: pageGraceMs })
  let current = normalise(model)
  if (current.kind === 'passphrase' && typeof verify !== 'function') throw new Error('a passphrase page needs a verify function')
  if (current.kind === 'key' && typeof submit !== 'function') throw new Error('a key page needs a submit function')
  let download = null
  const statics = loadStatic()
  const token = randomBytes(32).toString('base64url')
  let host = ''
  let origin = ''
  let attempts = 0
  let error = null
  let busy = false
  // A key change being written cannot be called back: a cancel, the idle limit or close() that comes
  // meanwhile waits for it (keyWork), and the page then ends with what was written, if anything.
  let keyWork = null
  let stopAsked = null
  let outcome = null
  let idle = null
  let graceTimer = null
  let closing = null
  let continued = false
  let lastPoll = null
  let resolveDone
  let done
  const newDone = () => { done = new Promise((r) => { resolveDone = r }) }
  newDone()

  const publicState = () => ({
    ...current,
    ...(current.kind === 'passphrase' || current.kind === 'key' ? { attemptsLeft: maxAttempts - attempts, error } : {}),
    outcome: outcome?.outcome ?? null,
    reason: outcome?.reason ?? null,
    final: outcome?.final === true,
  })

  const reply = (req, res, status, type, body, extra = {}) => {
    const data = Buffer.isBuffer(body) ? body : Buffer.from(body)
    res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': type, 'Content-Length': data.length, ...extra })
    res.end(req.method === 'HEAD' ? undefined : data)
  }
  const json = (req, res, status, value, extra) => reply(req, res, status, 'application/json; charset=utf-8', JSON.stringify(value), extra)
  const fail = (req, res, status, why) => json(req, res, status, { error: why }, status === 405 ? { Allow: 'GET, HEAD, POST' } : {})

  const server = createServer({ maxHeaderSize: 8192 }, async (req, res) => {
    try {
      const refuse = (status, why) => { req.resume(); return fail(req, res, status, why) }
      if (req.headers.host !== host) return refuse(403, 'wrong host')
      if (req.headers.origin !== undefined && req.headers.origin !== origin) return refuse(403, 'wrong origin')
      const post = req.method === 'POST'
      if (!post && req.method !== 'GET' && req.method !== 'HEAD') return refuse(405, 'GET, HEAD and POST only')
      if (typeof req.url !== 'string' || !req.url.startsWith('/')) return refuse(400, 'bad request')
      if (req.url.length > MAX_URL_LENGTH) return refuse(414, 'address too long')
      const path = req.url.split(/[?#]/, 1)[0]
      const site = req.headers['sec-fetch-site']
      const dest = req.headers['sec-fetch-dest']
      if (dest === 'iframe' || dest === 'frame' || dest === 'embed' || dest === 'object') return refuse(403, 'not for embedding')
      if (site !== undefined && site !== 'same-origin' && !(path === '/' && !post && site === 'none')) return refuse(403, 'cross-site request')
      if (post && req.headers.origin !== origin && site !== 'same-origin') return refuse(403, 'wrong origin')
      if (post && path !== '/api/answer') return refuse(405, 'POST goes to /api/answer only')

      if (path.startsWith('/download/')) {
        req.resume()
        if (req.method !== 'GET') return fail(req, res, 405, 'GET only')
        return serveDownload(req, res, path.slice('/download/'.length))
      }
      if (path !== '/api/state' && path !== '/api/answer') {
        req.resume()
        const file = statics.get(path)
        if (!file) return fail(req, res, 404, 'not found')
        if (path === '/') { if (watch.fetched(req)) touch() }
        // The page's own first request is for its text; its script file is asked for by the browser.
        else if (path.startsWith('/assets/lang/')) watch.asked()
        return reply(req, res, 200, file.type, file.body)
      }
      const given = req.headers[TOKEN_HEADER]
      if (typeof given !== 'string' || !same(given, token)) return refuse(401, 'a valid token is needed')
      watch.asked()
      if (!post) {
        if (path !== '/api/state') return refuse(405, 'POST only')
        req.resume()
        lastPoll = Date.now()
        if (outcome?.final) { clearTimeout(graceTimer); graceTimer = setTimeout(shutdown, 500); graceTimer.unref() }
        return json(req, res, 200, publicState())
      }
      if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return refuse(415, 'application/json only')
      const cap = current.kind === 'key' ? MAX_KEY_BODY : MAX_BODY
      if (Number(req.headers['content-length'] ?? 0) > cap) return refuse(413, 'too large')
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > cap) return refuse(413, 'too large')
        chunks.push(chunk)
      }
      const raw = Buffer.concat(chunks)
      let body
      try { body = JSON.parse(raw.toString('utf8')) } catch { return fail(req, res, 400, 'bad request') } finally { raw.fill(0); for (const c of chunks) c.fill(0) }
      await answer(req, res, body)
    } catch {
      if (!res.headersSent) fail(req, res, 500, 'internal error')
      else res.destroy()
    }
  })
  server.requestTimeout = 10000
  server.headersTimeout = 5000
  server.maxRequestsPerSocket = 1000

  const touch = () => {
    clearTimeout(idle)
    if (outcome) return
    idle = setTimeout(() => { if (!stop({ outcome: 'timeout' })) shutdown() }, timeoutMs)
  }
  /** Ends the page with `result`, or, while a key change is being written, after it; returns that wait or null. */
  function stop(result) {
    if (!keyWork) { finish(result); return null }
    stopAsked ??= result
    return keyWork
  }
  function finish(result, graceMs = GRACE_MS) {
    if (outcome) return false
    outcome = result
    clearTimeout(idle)
    resolveDone(result)
    graceTimer = setTimeout(shutdown, graceMs)
    graceTimer.unref()
    return true
  }
  function shutdown() {
    clearTimeout(graceTimer)
    clearTimeout(idle)
    // The answer that ended the page may still be on its way out: stop listening now, cut what is left shortly after.
    closing ??= new Promise((ok) => {
      server.close(() => ok())
      server.closeIdleConnections()
      setTimeout(() => server.closeAllConnections(), 300).unref()
    })
    return closing
  }

  // A download that is waiting to be fetched, or being sent, holds the page; once it was sent the page
  // moves on to what served() says. A transfer cut short leaves the form to be sent again.
  async function serveDownload(req, res, id) {
    const offer = download
    if (!offer || offer.taken || !same(id, offer.id)) return fail(req, res, 404, 'not found')
    offer.taken = true
    touch()
    const name = offer.name.replace(/[^A-Za-z0-9._-]/g, '_')
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'application/octet-stream', 'Content-Length': offer.bytes.length, 'Content-Disposition': `attachment; filename="${name}"` })
    let sent = false
    res.once('finish', () => { sent = true })
    res.once('close', async () => {
      offer.bytes.fill(0)
      if (download === offer) download = null
      if (outcome) return
      if (!sent) {
        error = 'download-failed'
        return
      }
      let next
      try { next = normalise({ ...(await offer.served()).model, kind: 'key' }) } catch { next = null }
      if (outcome) return
      if (!next) {
        error = 'failed'
        return
      }
      current = next
      error = null
      attempts = 0
    })
    res.end(offer.bytes)
  }

  async function answerKey(req, res, body, keys) {
    const allowed = FIELDS[`${current.task}/${current.step}`]
    if (!allowed) return fail(req, res, 409, 'not now')
    if (download) return fail(req, res, 409, 'busy')
    const fields = {}
    for (const name of keys) {
      const type = allowed[name]
      const value = body[name]
      if (!type) return fail(req, res, 400, 'bad request')
      if (type === 'b') {
        if (typeof value !== 'boolean') return fail(req, res, 400, 'bad request')
      } else {
        if (typeof value !== 'string') return fail(req, res, 400, 'bad request')
        if (type === 'p' && Buffer.byteLength(value) > MAX_PASSPHRASE_BYTES) return json(req, res, 400, { ok: false, error: 'too-long' })
        if (type === 'f' && Buffer.byteLength(value) > MAX_BACKUP_BYTES) return json(req, res, 400, { ok: false, error: 'too-large' })
        if (type === 'c' && value.length > 64) return json(req, res, 400, { ok: false, error: 'confirm' })
      }
      fields[name] = value
    }
    if (busy) return fail(req, res, 409, 'busy')
    busy = true
    let settled
    keyWork = new Promise((ok) => { settled = ok })
    try {
      return await submitKey(req, res, body, keys, fields)
    } finally {
      keyWork = null
      settled()
    }
  }

  async function submitKey(req, res, body, keys, fields) {
    let r
    let threw = false
    try {
      r = await submit(fields)
    } catch {
      threw = true
    } finally {
      busy = false
      for (const name of Object.keys(fields)) delete fields[name]
      for (const name of keys) delete body[name]
    }
    if (stopAsked) {
      const asked = stopAsked
      stopAsked = null
      if (!threw && r?.ok === true && r.final) {
        current = normalise({ ...r.final.model, kind: 'key' })
        finish({ outcome: 'answered', final: true, result: r.final.result }, GRACE_FINAL_MS)
        return json(req, res, 200, { ok: true })
      }
      finish(asked)
      if (asked.outcome !== 'cancelled') shutdown()
      return fail(req, res, 409, 'already finished')
    }
    if (threw) {
      error = 'failed'
      return json(req, res, 500, { ok: false, error: 'failed' })
    }
    if (outcome) return fail(req, res, 409, 'already finished')
    touch()
    if (!r || r.ok !== true) {
      const why = typeof r?.error === 'string' ? r.error.slice(0, 40) : 'failed'
      error = why
      if (r?.attempt === true) {
        attempts++
        if (attempts >= maxAttempts) {
          finish({ outcome: 'cancelled', reason: 'too-many-attempts' })
          return json(req, res, 200, { ok: false, error: 'too-many-attempts' })
        }
        return json(req, res, 200, { ok: false, error: why, attemptsLeft: maxAttempts - attempts })
      }
      return json(req, res, 200, { ok: false, error: why })
    }
    error = null
    if (r.download) {
      const { name, bytes, served } = r.download
      download = { id: randomBytes(32).toString('base64url'), name: String(name), bytes: Buffer.from(bytes), served, taken: false }
      if (Buffer.isBuffer(bytes)) bytes.fill(0)
      return json(req, res, 200, { ok: true, download: `/download/${download.id}`, name: download.name })
    }
    if (r.final) {
      current = normalise({ ...r.final.model, kind: 'key' })
      finish({ outcome: 'answered', final: true, result: r.final.result }, GRACE_FINAL_MS)
      return json(req, res, 200, { ok: true })
    }
    if (r.model) {
      current = normalise({ ...r.model, kind: 'key' })
      attempts = 0
    }
    return json(req, res, 200, { ok: true })
  }

  async function answer(req, res, body) {
    if (outcome) return fail(req, res, 409, 'already finished')
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return fail(req, res, 400, 'bad request')
    if (current.kind === 'working') return fail(req, res, 409, 'not now')
    touch()
    const keys = Object.keys(body)
    if (body.cancel === true && keys.length === 1) {
      if (download?.taken) return fail(req, res, 409, 'busy')
      download = null
      stop({ outcome: 'cancelled', reason: 'cancelled-by-person' })
      return json(req, res, 200, { ok: true })
    }
    if (current.kind === 'key') return answerKey(req, res, body, keys)
    if (current.kind === 'confirm') {
      if (keys.length !== 1 || body.replace !== true) return fail(req, res, 400, 'bad request')
      if (continues) {
        continued = true
        current = { kind: 'working' }
        resolveDone({ outcome: 'answered' })
      } else finish({ outcome: 'answered' })
      return json(req, res, 200, { ok: true })
    }
    if (current.kind === 'passphrase') {
      if (keys.length !== 1 || typeof body.passphrase !== 'string') return fail(req, res, 400, 'bad request')
      if (Buffer.byteLength(body.passphrase) > MAX_PASSPHRASE_BYTES) return json(req, res, 400, { ok: false, error: 'too-long' })
      if (busy) return fail(req, res, 409, 'busy')
      busy = true
      let ok
      try {
        ok = await verify(body.passphrase)
      } catch {
        error = 'failed'
        return json(req, res, 500, { ok: false, error: 'failed' })
      } finally {
        busy = false
        delete body.passphrase
      }
      if (ok === true) {
        error = null
        if (continues) {
          continued = true
          current = { kind: 'working' }
          resolveDone({ outcome: 'answered' })
        } else finish({ outcome: 'answered' })
        return json(req, res, 200, { ok: true })
      }
      attempts++
      error = 'wrong'
      if (attempts >= maxAttempts) {
        finish({ outcome: 'cancelled', reason: 'too-many-attempts' })
        return json(req, res, 200, { ok: false, error: 'too-many-attempts' })
      }
      return json(req, res, 200, { ok: false, error: 'wrong', attemptsLeft: maxAttempts - attempts })
    }
    if (current.kind === 'done') {
      if (keys.length !== 1) return fail(req, res, 400, 'bad request')
      const action = body.action
      if (action === 'pair' && current.canPair) {
        finish({ outcome: 'answered', action: 'pair' })
        return json(req, res, 200, { ok: true })
      }
      if (current.keyActions?.includes(action)) {
        continued = true
        current = { kind: 'working' }
        resolveDone({ outcome: 'answered', action })
        return json(req, res, 200, { ok: true })
      }
      if (action === 'close' && current.keyActions) {
        const { keyActions, ...plainDone } = current
        current = plainDone
        finish({ outcome: 'answered', final: true, action: 'close' }, GRACE_FINAL_MS)
        return json(req, res, 200, { ok: true })
      }
      return fail(req, res, 400, 'bad request')
    }
    const index = body.choice
    if (keys.length !== 1 || !Number.isInteger(index) || index < 0 || index >= current.addresses.length) return fail(req, res, 400, 'bad request')
    const address = current.addresses[index]
    if (!onChoice) {
      finish({ outcome: 'answered', choice: index, address })
      return json(req, res, 200, { ok: true })
    }
    try { await onChoice({ index, address }) } catch { return fail(req, res, 500, 'internal error') }
    return json(req, res, 200, { ok: true })
  }

  await new Promise((ok, bad) => {
    server.once('error', bad)
    server.listen({ host: '127.0.0.1', port: 0 }, ok)
  })
  const closed = new Promise((ok) => server.once('close', ok))
  const { port } = server.address()
  host = `127.0.0.1:${port}`
  origin = `http://${host}`
  touch()
  const url = `${origin}/#t=${token}`
  const opening = await opener(url, { env, openBrowser })

  return {
    url,
    origin,
    token,
    port,
    get done() { return done },
    closed,
    opened: opening?.opened === true,
    page: watch,
    get lastPoll() { return lastPoll },
    next: (next, options = {}) => {
      if (outcome || !continued) return false
      const normal = normalise(next)
      if (typeof options.verify === 'function') verify = options.verify
      if (typeof options.submit === 'function') submit = options.submit
      if (normal.kind === 'passphrase' && typeof verify !== 'function') throw new Error('a passphrase page needs a verify function')
      if (normal.kind === 'key' && typeof submit !== 'function') throw new Error('a key page needs a submit function')
      current = normal
      attempts = 0
      error = null
      continued = false
      newDone()
      touch()
      return true
    },
    settle: (last) => {
      if (outcome) return false
      current = normalise(last)
      continued = false
      return finish({ outcome: 'answered', final: true }, GRACE_FINAL_MS)
    },
    update: (next) => {
      if (outcome) return false
      const normal = normalise(next)
      if (normal.kind !== current.kind) throw new Error('update cannot change the kind of the page')
      current = normal
      touch()
      return true
    },
    close: async () => {
      await stop({ outcome: 'closed' })
      return shutdown()
    },
  }
}
