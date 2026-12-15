// Reads a performance report a compatible app wrote on a phone while a game played, and says what
// in it needs work. Read-only and offline, like the review report: one validated handle, a fixed
// shape, and only numbers and short, pattern-checked labels from the file reach the result.
import { realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { checkerInfo } from './check.js'
import { readConfinedFile } from './confine.js'
import { findingLines, machineResult, makeFinding, StudioError } from './findings.js'
import { parseStrictJson, StrictJsonError } from './json-strict.js'
import { GAME_ID } from './spec.js'

export const PERF_FORMAT = 'motionpad-perf-report'
export const PERF_VERSION = 1
export const MAX_PERF_BYTES = 2 * 1024 * 1024
export const MAX_FRAME_SAMPLES = 7200
export const MAX_MEMORY_SAMPLES = 5000
const MAX_DEPTH = 5

/** What the findings are judged against; the output carries them so a reader knows the bar. */
export const PERF_BUDGET = Object.freeze({
  fps: 55,
  // Half of a frame at 60 frames a second for the game's own script and Wasm; the browser needs the rest to draw.
  scriptMs: 8,
  longFramesPerMinute: 1,
  memoryRiseMb: 8,
  memoryRiseShare: 0.03,
  memoryMinSpanS: 120,
})

export const MEMORY_KINDS = Object.freeze(['androidAppPss', 'iosAppFootprint', 'jsHeap'])
const MEMORY_NAMES = Object.freeze({ androidAppPss: 'app memory (Android PSS)', iosAppFootprint: 'app memory (iOS footprint)', jsHeap: 'JS heap' })
const PLATFORMS = ['android', 'ios']
const LABEL = /^[A-Za-z0-9 ._,()/+-]{1,64}$/
const VERSION = /^\d+(\.\d+){0,3}(-[0-9A-Za-z.-]{1,32})?$/
const ORIGIN = /^[a-z2-7]{26}$/
const CREATED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/

const TOP_KEYS = ['format', 'version', 'created', 'app', 'device', 'game', 'measured', 'summary', 'frames', 'memory']
const FRAME_KEYS = ['t', 'ms', 'n', 'l33', 'l50', 'worst', 'cbn', 'cbs', 'cbmax']
const MEMORY_KEYS = ['t', 'kind', 'mb']
const MEASURED_KEYS = ['frames', 'scriptTime', 'jsHeap', 'appMemory', 'webProcessMemory']

const invalid = (why) => new StudioError(`the performance report does not follow the report format (${why})`, 'E_PERF_REPORT_INVALID')
const fileProblem = () => new StudioError('the performance report is not a regular file of at most 2 MiB inside the project folder', 'E_PERF_REPORT_FILE')

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const ignoredIn = (object, known) => Object.keys(object).filter(k => !known.includes(k)).length

function num(v, min, max, what) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw invalid(`${what} must be a number from ${min} to ${max}`)
  return v
}

function int(v, min, max, what) {
  if (!Number.isSafeInteger(v) || v < min || v > max) throw invalid(`${what} must be a whole number from ${min} to ${max}`)
  return v
}

function pattern(v, regex, what) {
  if (typeof v !== 'string' || v.length > 64 || !regex.test(v)) throw invalid(`${what} has the wrong form`)
  return v
}

function bool(v, what) {
  if (typeof v !== 'boolean') throw invalid(`${what} must be true or false`)
  return v
}

/** The report's fields, checked and copied out; the rest of the file is dropped. */
export function parsePerfReport(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_PERF_BYTES) throw invalid(`not at most ${MAX_PERF_BYTES} bytes`)
  try {
    return parseChecked(bytes)
  } catch (error) {
    if (error instanceof StudioError) throw error
    throw invalid('the file could not be read as a report')
  }
}

function parseChecked(bytes) {
  let doc
  try {
    doc = parseStrictJson(bytes, MAX_DEPTH)
  } catch (error) {
    // The parser's message can quote a key from the file, so none of it is passed on.
    if (error instanceof StrictJsonError) throw invalid('not strict UTF-8 JSON, or a duplicate key, or nested too deep')
    throw invalid('the file could not be parsed')
  }
  if (!isPlain(doc)) throw invalid('the top level must be an object')
  if (doc.format !== PERF_FORMAT || doc.version !== PERF_VERSION) throw new StudioError('unsupported performance report version', 'E_PERF_REPORT_UNSUPPORTED')
  for (const key of TOP_KEYS) if (doc[key] === undefined) throw invalid(`"${key}" is missing`)
  for (const key of ['app', 'device', 'game', 'measured', 'summary']) if (!isPlain(doc[key])) throw invalid(`${key} must be an object`)
  if (!Array.isArray(doc.frames) || !Array.isArray(doc.memory)) throw invalid('frames and memory must be lists')
  if (doc.frames.length > MAX_FRAME_SAMPLES) throw invalid(`more than ${MAX_FRAME_SAMPLES} frame samples`)
  if (doc.memory.length > MAX_MEMORY_SAMPLES) throw invalid(`more than ${MAX_MEMORY_SAMPLES} memory samples`)
  pattern(doc.created, CREATED, 'created')

  const device = {
    platform: PLATFORMS.includes(doc.device.platform) ? doc.device.platform : (() => { throw invalid('device.platform is not android or ios') })(),
    model: pattern(doc.device.model, LABEL, 'device.model'),
    os: pattern(doc.device.os, LABEL, 'device.os'),
  }
  const app = { version: pattern(doc.app.version, VERSION, 'app.version') }
  const game = { id: pattern(doc.game.id, GAME_ID, 'game.id'), version: pattern(doc.game.version, VERSION, 'game.version') }
  pattern(doc.game.origin, ORIGIN, 'game.origin')
  const m = doc.measured
  const measured = {
    frames: bool(m.frames, 'measured.frames'),
    scriptTime: bool(m.scriptTime, 'measured.scriptTime'),
    jsHeap: bool(m.jsHeap, 'measured.jsHeap'),
    appMemory: m.appMemory === null ? null : MEMORY_KINDS.slice(0, 2).includes(m.appMemory) ? m.appMemory : (() => { throw invalid('measured.appMemory is not a known kind') })(),
    webProcessMemory: bool(m.webProcessMemory, 'measured.webProcessMemory'),
  }

  let ignoredKeys = ignoredIn(doc, TOP_KEYS) + ignoredIn(m, MEASURED_KEYS)
  const frames = doc.frames.map((f, i) => {
    const at = `frames[${i}]`
    if (!isPlain(f)) throw invalid(`${at} must be an object`)
    ignoredKeys += ignoredIn(f, FRAME_KEYS)
    const n = int(f.n, 0, 100000, `${at}.n`)
    const l33 = int(f.l33, 0, n, `${at}.l33`)
    return {
      t: num(f.t, 0, 1e7, `${at}.t`),
      ms: num(f.ms, 100, 60000, `${at}.ms`),
      n,
      l33,
      l50: int(f.l50, 0, l33, `${at}.l50`),
      worst: num(f.worst, 0, 3.6e6, `${at}.worst`),
      cbn: int(f.cbn, 0, 100000, `${at}.cbn`),
      cbs: num(f.cbs, 0, 3.6e6, `${at}.cbs`),
      cbmax: num(f.cbmax, 0, 3.6e6, `${at}.cbmax`),
    }
  })
  const memory = doc.memory.map((p, i) => {
    const at = `memory[${i}]`
    if (!isPlain(p)) throw invalid(`${at} must be an object`)
    ignoredKeys += ignoredIn(p, MEMORY_KEYS)
    if (!MEMORY_KINDS.includes(p.kind)) throw invalid(`${at}.kind is not a known kind`)
    return { t: num(p.t, 0, 1e7, `${at}.t`), kind: p.kind, mb: num(p.mb, 0, 1e6, `${at}.mb`) }
  })
  return { device, app, game, measured, frames, memory, ignoredKeys }
}

const r1 = (v) => Math.round(v * 10) / 10

/** The frame numbers over the whole report. */
export function frameSummary(frames) {
  const n = frames.reduce((a, f) => a + f.n, 0)
  const ms = frames.reduce((a, f) => a + f.ms, 0)
  const cbn = frames.reduce((a, f) => a + f.cbn, 0)
  const cbs = frames.reduce((a, f) => a + f.cbs, 0)
  if (frames.length === 0 || ms === 0) return null
  return {
    samples: frames.length,
    seconds: Math.round(ms / 1000),
    fps: r1(n * 1000 / ms),
    fpsMin: r1(Math.min(...frames.map(f => f.n * 1000 / f.ms))),
    frameMs: n > 0 ? r1(ms / n) : null,
    scriptMs: cbn > 0 ? r1(cbs / cbn) : null,
    scriptMaxMs: cbn > 0 ? r1(Math.max(...frames.map(f => f.cbmax))) : null,
    long33: frames.reduce((a, f) => a + f.l33, 0),
    long50: frames.reduce((a, f) => a + f.l50, 0),
  }
}

/**
 * One memory series over the whole report. Rising: the series split in four by time, each
 * quarter's mean above the one before, and the last at least 8 MB and 3 % over the first, over at
 * least two minutes. A garbage-collection sawtooth that ends where it began is not rising.
 */
export function memorySummary(points, kind) {
  const s = points.filter(p => p.kind === kind).sort((a, b) => a.t - b.t)
  if (s.length === 0) return null
  const span = s.at(-1).t - s[0].t
  let rising = false
  let change = 0
  if (s.length >= 8 && span >= PERF_BUDGET.memoryMinSpanS) {
    const sums = [0, 0, 0, 0]
    const counts = [0, 0, 0, 0]
    for (const p of s) {
      const i = Math.min(3, Math.floor((p.t - s[0].t) * 4 / (span + 1e-9)))
      sums[i] += p.mb
      counts[i]++
    }
    if (!counts.includes(0)) {
      const q = sums.map((v, i) => v / counts[i])
      change = q[3] - q[0]
      rising = q[1] > q[0] && q[2] > q[1] && q[3] > q[2] && change >= PERF_BUDGET.memoryRiseMb && change >= q[0] * PERF_BUDGET.memoryRiseShare
    }
  }
  return {
    kind,
    firstMb: r1(s[0].mb),
    lastMb: r1(s.at(-1).mb),
    peakMb: r1(Math.max(...s.map(p => p.mb))),
    spanS: Math.round(span),
    // The first and last quarters' middles are three quarters of the span apart.
    mbPerMin: span > 0 ? r1(change / (span * 0.75 / 60)) : 0,
    rising,
  }
}

/** The findings for a parsed report, against PERF_BUDGET. */
export function perfFindings(frames, memory) {
  const out = []
  if (frames) {
    if (frames.fps < PERF_BUDGET.fps) out.push(makeFinding('W_PERF_FPS_LOW', `Average frame rate ${frames.fps} fps (lowest second ${frames.fpsMin}) is under ${PERF_BUDGET.fps}`))
    if (frames.scriptMs !== null && frames.scriptMs > PERF_BUDGET.scriptMs) out.push(makeFinding('W_PERF_SCRIPT_SLOW', `The game's own code takes ${frames.scriptMs} ms per frame on average (worst ${frames.scriptMaxMs} ms), over the ${PERF_BUDGET.scriptMs} ms budget`))
    const perMinute = frames.seconds > 0 ? frames.long50 / (frames.seconds / 60) : 0
    if (perMinute > PERF_BUDGET.longFramesPerMinute) out.push(makeFinding('W_PERF_LONG_FRAMES', `${frames.long50} frames over 50 ms in ${frames.seconds} s (${r1(perMinute)} a minute; ${frames.long33} over 33 ms)`))
  }
  for (const m of memory) {
    if (m.rising) out.push(makeFinding('W_PERF_MEMORY_RISING', `${MEMORY_NAMES[m.kind]} kept rising: ${m.firstMb} MB to ${m.lastMb} MB over ${m.spanS} s (${m.mbPerMin} MB a minute)`))
  }
  return out
}

function reportPath(file) {
  if (typeof file !== 'string' || file === '' || file.includes('\0') || isAbsolute(file) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(file) || file.split(/[\\/]/).includes('..')) throw fileProblem()
  return file
}

/** The machine result of `perf-report` for parsed report data. */
export function perfResult(report, root) {
  const frames = frameSummary(report.frames)
  const memory = MEMORY_KINDS.map(k => memorySummary(report.memory, k)).filter(Boolean)
  const perf = {
    device: report.device,
    app: report.app,
    game: report.game,
    measured: report.measured,
    frames,
    memory,
    budget: PERF_BUDGET,
    provenance: 'self-described file from a phone, not verified by Studio',
    ignoredKeys: report.ignoredKeys,
  }
  return machineResult('perf-report', { findings: perfFindings(frames, memory), checker: checkerInfo(), projectDir: root, extra: { perf } })
}

/**
 * Reads the report `file` (a path relative to `dir`) and returns the machine result of command
 * `perf-report`. Throws a StudioError (E_PERF_REPORT_FILE, E_PERF_REPORT_INVALID, E_PERF_REPORT_UNSUPPORTED).
 */
export async function perfReport(dir, file) {
  const given = reportPath(file)
  let root
  try { root = await realpath(resolve(dir)) } catch { throw fileProblem() }
  const bytes = await readConfinedFile(root, join(root, given), { maxBytes: MAX_PERF_BYTES })
  if (bytes === null || bytes.length > MAX_PERF_BYTES) throw fileProblem()
  return perfResult(parsePerfReport(bytes), root)
}

/** The lines a person (or an agent reading plain text) gets for a perf-report result. */
export function perfLines(result) {
  const p = result.perf
  const lines = [`performance report: ${p.game.id} ${p.game.version} on ${p.device.platform} ${p.device.model} (${p.device.os}), app ${p.app.version}`]
  const f = p.frames
  if (f) {
    lines.push(`frames: ${f.fps} fps average, lowest second ${f.fpsMin} fps, over ${f.seconds} s`)
    if (f.scriptMs !== null) lines.push(`game code per frame: ${f.scriptMs} ms average, worst ${f.scriptMaxMs} ms, of a ${f.frameMs} ms frame`)
    lines.push(`slow frames: ${f.long33} over 33 ms, ${f.long50} over 50 ms`)
  } else {
    lines.push('frames: none recorded')
  }
  for (const m of p.memory) lines.push(`${MEMORY_NAMES[m.kind]}: ${m.firstMb} MB to ${m.lastMb} MB (peak ${m.peakMb} MB) over ${m.spanS} s${m.rising ? ', kept rising' : ''}`)
  const missing = [
    !p.measured.jsHeap ? 'JS heap' : null,
    !p.measured.appMemory ? 'app memory' : null,
    !p.measured.webProcessMemory ? 'the web content process' : null,
  ].filter(Boolean)
  if (missing.length) lines.push(`not measurable on this phone: ${missing.join(', ')}`)
  lines.push('The file comes from a phone and is not verified by Studio.')
  for (const finding of result.findings) for (const line of findingLines(finding)) lines.push(line)
  if (result.findings.length === 0) lines.push(`within budget (${PERF_BUDGET.fps} fps, ${PERF_BUDGET.scriptMs} ms of game code per frame, ${PERF_BUDGET.longFramesPerMinute} frame over 50 ms a minute, no steady memory rise)`)
  if (p.ignoredKeys > 0) lines.push(`${p.ignoredKeys} key(s) outside the report format were ignored`)
  return lines
}
