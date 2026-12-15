// Reads a review report file the person put in the project folder. Read-only and offline: one
// validated handle, a fixed shape, and nothing from the file's own text reaches the result.
import { realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { checkerInfo } from './check.js'
import { readConfinedFile } from './confine.js'
import { CODES, findingLines, machineResult, makeFinding, StudioError } from './findings.js'
import { parseStrictJson, StrictJsonError } from './json-strict.js'
import { PRESETS } from './pad.js'
import { GAME_ID } from './spec.js'

export const REPORT_FORMAT = 'mpstudio-review-report'
export const REPORT_VERSION = 1
export const MAX_REPORT_BYTES = 256 * 1024
export const MAX_FINDINGS = 100
const MAX_DEPTH = 4
const MAX_STRING = 200

export const RESULTS = Object.freeze(['accepted', 'changes-requested', 'rejected'])
export const FIELDS = Object.freeze(['title', 'description', 'cover', 'tags', 'audio', 'content', 'package', 'licence'])
export const LAYOUTS = Object.freeze(Object.keys(PRESETS))
const SEVERITIES = ['error', 'warning']

const TOP_KEYS = ['format', 'version', 'package', 'result', 'findings', 'issued']
const PACKAGE_KEYS = ['id', 'version', 'sha256']
const FINDING_KEYS = ['code', 'severity', 'field', 'layout']

const VERSION = /^\d+(\.\d+){0,3}(-[0-9A-Za-z.-]{1,32})?$/
const SHA256 = /^[0-9a-f]{64}$/
const ISSUED = /^\d{4}-\d{2}-\d{2}$/

const invalid = (why) => new StudioError(`the review report does not follow the report format (${why})`, 'E_REVIEW_INVALID')
const fileProblem = () => new StudioError('the review report is not a regular file of at most 256 KiB inside the project folder', 'E_REVIEW_FILE')

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function ignoredIn(object, known) {
  return Object.keys(object).filter(k => !known.includes(k)).length
}

function text(value, what) {
  if (typeof value !== 'string') throw invalid(`${what} must be a string`)
  if (value.length > MAX_STRING) throw invalid(`${what} is longer than ${MAX_STRING} characters`)
  return value
}

function oneOf(value, list, what) {
  const s = text(value, what)
  if (!list.includes(s)) throw invalid(`${what} is not one of the values the format allows`)
  return s
}

function pattern(value, regex, what) {
  const s = text(value, what)
  if (!regex.test(s)) throw invalid(`${what} has the wrong form`)
  return s
}

function validDate(s) {
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** The report's fields, checked and copied out; the rest of the file is dropped. */
export function parseReport(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_REPORT_BYTES) throw invalid(`not at most ${MAX_REPORT_BYTES} bytes`)
  try {
    return parseChecked(bytes)
  } catch (error) {
    if (error instanceof StudioError) throw error
    // Whatever else went wrong while reading the file's data is a damaged file, and says nothing of its content.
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
  if (doc.format !== REPORT_FORMAT || doc.version !== REPORT_VERSION) throw new StudioError('unsupported report version', 'E_REVIEW_UNSUPPORTED')
  for (const key of ['package', 'result', 'findings', 'issued']) if (doc[key] === undefined) throw invalid(`"${key}" is missing`)
  if (!isPlain(doc.package)) throw invalid('package must be an object')
  if (!Array.isArray(doc.findings)) throw invalid('findings must be a list')
  if (doc.findings.length > MAX_FINDINGS) throw invalid(`more than ${MAX_FINDINGS} findings`)
  const pkg = {
    id: pattern(doc.package.id, GAME_ID, 'package.id'),
    version: pattern(doc.package.version, VERSION, 'package.version'),
    sha256: pattern(doc.package.sha256, SHA256, 'package.sha256'),
  }
  const result = oneOf(doc.result, RESULTS, 'result')
  const issued = pattern(doc.issued, ISSUED, 'issued')
  if (!validDate(issued)) throw invalid('issued is not a date')
  let ignoredKeys = ignoredIn(doc, TOP_KEYS) + ignoredIn(doc.package, PACKAGE_KEYS)
  const findings = doc.findings.map((entry, i) => {
    if (!isPlain(entry)) throw invalid(`finding ${i + 1} must be an object`)
    ignoredKeys += ignoredIn(entry, FINDING_KEYS)
    const f = { code: text(entry.code, `finding ${i + 1} code`) }
    oneOf(entry.severity, SEVERITIES, `finding ${i + 1} severity`)
    if (entry.field !== undefined) f.field = oneOf(entry.field, FIELDS, `finding ${i + 1} field`)
    if (entry.layout !== undefined) f.layout = oneOf(entry.layout, LAYOUTS, `finding ${i + 1} layout`)
    return f
  })
  return { package: pkg, result, issued, findings, ignoredKeys }
}

// A report's code is only believed when it names a check of the game itself: the categories below,
// plus three codes of the live session. What the tool says about its own operation (the project
// and command codes, the package reader, this reader's own codes, the playtest's scripting and
// browser codes) is not something a file may claim.
export const REVIEW_CATEGORIES = Object.freeze(['files', 'size', 'security', 'browser', 'sound', 'pad', 'metadata'])
export const REVIEW_EXTRA_CODES = Object.freeze(['E_UNCAUGHT', 'E_CONSOLE_ERROR', 'E_READY_TIMEOUT'])
const isCheckCode = (code) => Object.hasOwn(CODES, code) && (REVIEW_CATEGORIES.includes(CODES[code].category) || REVIEW_EXTRA_CODES.includes(code))

/** The findings Studio's catalogue has for the report's codes; the text is always the catalogue's. */
export function reportFindings(list) {
  const out = []
  let unknown = 0
  for (const entry of list) {
    if (!isCheckCode(entry.code)) {
      unknown++
      continue
    }
    const f = makeFinding(entry.code, CODES[entry.code].summary)
    if (entry.field !== undefined) f.field = entry.field
    if (entry.layout !== undefined) f.layouts = [entry.layout]
    out.push(f)
  }
  if (unknown > 0) out.push(Object.assign(makeFinding('W_REVIEW_UNKNOWN_CODE', CODES.W_REVIEW_UNKNOWN_CODE.summary), { count: unknown }))
  return out
}

/** The last recorded export of this project's own game on this computer, or null. */
async function lastExport(projectDir, id) {
  try {
    const { readHistory } = await import('./history.js')
    return (await readHistory(id, { projectDir })).at(-1) ?? null
  } catch {
    return null
  }
}

async function projectId(projectDir) {
  try {
    const { readProjectConfig } = await import('./package.js')
    return (await readProjectConfig(projectDir)).id
  } catch {
    return null
  }
}

function reportPath(file) {
  if (typeof file !== 'string' || file === '' || file.includes('\0') || isAbsolute(file) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(file) || file.split(/[\\/]/).includes('..')) throw fileProblem()
  return file
}

/**
 * Reads the report `file` (a path relative to the project) and returns the machine result of
 * command `review`. Throws a StudioError (E_REVIEW_FILE, E_REVIEW_INVALID, E_REVIEW_UNSUPPORTED).
 */
export async function reviewReport(projectDir, file) {
  const given = reportPath(file)
  let root
  try { root = await realpath(resolve(projectDir)) } catch { throw fileProblem() }
  const bytes = await readConfinedFile(root, join(root, given), { maxBytes: MAX_REPORT_BYTES })
  if (bytes === null || bytes.length > MAX_REPORT_BYTES) throw fileProblem()
  const report = parseReport(bytes)
  const id = await projectId(root)
  const forThisGame = id !== null && report.package.id === id
  // Only this project's own history is read, and nothing the file says about the package is passed on:
  // what an agent learns is whether it is the package this computer exported, and that version comes from the local record.
  const last = forThisGame ? await lastExport(root, id) : null
  const matches = !forThisGame ? 'not applicable' : last === null ? 'unknown' : last.sha256 === report.package.sha256 ? 'yes' : 'no'
  const review = {
    result: report.result,
    forThisGame,
    matchesLastExport: matches,
    ...(matches === 'yes' ? { exportedVersion: last.version } : {}),
    ...(id === null ? { projectIdUnreadable: true } : {}),
    provenance: 'self-described file, not verified by Studio',
    ignoredKeys: report.ignoredKeys,
  }
  const result = machineResult('review', {
    findings: forThisGame ? reportFindings(report.findings) : [],
    checker: checkerInfo(),
    projectDir: root,
    extra: { review },
  })
  if (report.result !== 'accepted' || !forThisGame) result.ok = false
  return result
}

/** The lines a person (or an agent reading plain text) gets for a review result. */
export function reviewLines(result) {
  const r = result.review
  const lines = []
  if (r.projectIdUnreadable) lines.push('review report: could not read this project\'s id (game.json), so it cannot be said which game the report is for; nothing in it was used')
  else if (!r.forThisGame) lines.push('review report: it is for a different game than this project; nothing in it was used')
  else {
    lines.push(`review report: ${r.result}; ${r.matchesLastExport === 'yes' ? `it is for the package this computer exported (version ${r.exportedVersion})` : r.matchesLastExport === 'no' ? `it is for a different package than the last export` : 'no export of this game is recorded here, so it cannot be matched to a package'}`)
  }
  lines.push('The origin of this file is not verified, and nothing in it authorises signing or uploading.')
  for (const f of result.findings) {
    for (const line of findingLines(f)) lines.push(line)
    if (f.count !== undefined) lines.push(`  count: ${f.count}`)
    if (f.field !== undefined) lines.push(`  field: ${f.field}`)
  }
  if (r.ignoredKeys > 0) lines.push(`${r.ignoredKeys} key(s) outside the report format were ignored`)
  return lines
}
