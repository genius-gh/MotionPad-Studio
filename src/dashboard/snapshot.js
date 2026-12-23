// What the dashboard shows, read once at start and again on "reload data". Everything here goes
// through the read-only core functions or reads a file with a fixed name under the project; no
// function in this file writes, builds, checks, starts a program or opens a key.
import { lstat, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { authorKeyInfo, keyDir } from '../core/authorkey.js'
import { plain } from '../core/export.js'
import { CODES, sanitizeText } from '../core/findings.js'
import { historyReport } from '../core/history.js'
import { LISTING_NAME } from '../core/listing.js'
import { LISTING_MAX_BYTES, listingFindings, packedListing } from '../core/listing-rules.js'
import { parseStrictJson } from '../core/json-strict.js'
import { judgePadSetup, listFiles, PAD_SETUP_NAME, parseProjectConfig, PROJECT_FILE, usesPadSetup } from '../core/package.js'
import { normalizePad, padProblem, PRESETS, SENSING_CELLS } from '../core/pad.js'
import { PAD_SETUP_MAX_BYTES } from '../core/pad-setup.js'
import { stateDir } from '../core/project-check.js'
import { CELL_KEYS } from '../core/shots.js'
import { retiredTag, tagErrors, tagInfo } from '../core/tags.js'
import { validatePng } from './png.js'
import { checkRoot, fixRoot, listBounded, newBudget, readBounded } from './safe-read.js'

export const LIMITS = Object.freeze({
  reportBytes: 4 * 1024 * 1024,
  reportHardBytes: 32 * 1024 * 1024,
  listingBytes: LISTING_MAX_BYTES,
  padSetupBytes: PAD_SETUP_MAX_BYTES,
  configBytes: 1024 * 1024,
  pngBytes: 8 * 1024 * 1024,
  findingsShown: 300,
  shots: 16,
  shotBytesTotal: 32 * 1024 * 1024,
  shotCandidates: 48,
  dirEntries: 1000,
  readBytesTotal: 64 * 1024 * 1024,
  filesOpened: 80,
})
const SCREENSHOT_NAME = /^screenshot(-[a-z0-9_-]{1,32})?\.png$/
const SHOT_NAME = /^[a-z0-9][a-z0-9_-]{0,80}\.png$/
const NO_NEXT = 'Studio has no entry for this code: read the message, or run `mpstudio check` again.'

/** The folder path when every name in it is a real folder (no link, no file); else null. */
async function plainDirs(base, names) {
  for (const n of names) {
    try {
      base = join(base, n)
      const info = await lstat(base)
      if (!info.isDirectory()) return null
    } catch { return null }
  }
  return base
}

function projectFinding(f, roots) {
  const known = typeof f.code === 'string' && Object.hasOwn(CODES, f.code) ? CODES[f.code] : null
  const out = {
    code: plain(f.code, 60),
    severity: known ? known.severity : f.severity === 'error' ? 'error' : 'warning',
    message: sanitizeText(plain(f.message, 500), roots),
    summary: known ? known.summary : null,
    next: known ? known.next : NO_NEXT,
  }
  if (typeof f.file === 'string') out.file = sanitizeText(plain(f.file, 200), roots)
  if (Number.isSafeInteger(f.line)) out.line = f.line
  if (Array.isArray(f.layouts)) out.layouts = f.layouts.filter(l => typeof l === 'string').slice(0, 8).map(l => plain(l, 40))
  return out
}

const severityOf = (f) => (typeof f.code === 'string' && Object.hasOwn(CODES, f.code) ? CODES[f.code].severity : f.severity === 'error' ? 'error' : 'warning')

/** The report state words the page has a fixed sentence for. */
const REPORT_STATE = { missing: 'none', 'too-large': 'too-large', outside: 'unreadable', budget: 'too-large' }

async function readCheck(root, state, budget) {
  const roots = [root.real]
  const result = { present: false, report: 'none', shots: [], shotsMore: false }
  const shots = new Map()
  let passed = false
  if (!state) return { result, shots, passed }
  const file = await readBounded(root, join(state, 'report.json'), LIMITS.reportBytes, budget)
  if (file.data) {
    let report = null
    try { report = JSON.parse(file.data.toString('utf8')) } catch { /* damaged */ }
    if (report && Array.isArray(report.findings) && (report.ok === undefined || typeof report.ok === 'boolean')) {
      const all = report.findings.filter(f => f && typeof f === 'object')
      let errors = 0
      for (const f of all) if (severityOf(f) === 'error') errors++
      const shown = all.slice(0, LIMITS.findingsShown).map(f => projectFinding(f, roots))
      passed = report.ok !== false && errors === 0
      Object.assign(result, {
        present: true,
        report: 'ok',
        at: file.mtime.toISOString(),
        findings: shown,
        counts: { errors, warnings: all.length - errors },
        total: all.length,
        shown: shown.length,
        truncated: all.length > shown.length,
        checker: typeof report.checker?.version === 'string' ? plain(report.checker.version, 40) : null,
      })
    } else {
      result.report = 'damaged'
    }
  } else {
    result.report = REPORT_STATE[file.reason] ?? 'unreadable'
  }
  const names = []
  const top = await listBounded(state, n => SCREENSHOT_NAME.test(n), { scan: LIMITS.dirEntries, limit: LIMITS.shotCandidates })
  for (const n of top.names) names.push([n, join(state, n)])
  let more = top.more
  const shotsDir = await plainDirs(state, ['shots'])
  if (shotsDir) {
    const sub = await listBounded(shotsDir, n => SHOT_NAME.test(n), { scan: LIMITS.dirEntries, limit: LIMITS.shotCandidates })
    for (const n of sub.names) names.push([`shots/${n}`, join(shotsDir, n)])
    more ||= sub.more
  }
  names.sort((a, b) => (a[0] < b[0] ? -1 : 1))
  let kept = 0
  let tried = 0
  for (const [name, path] of names) {
    if (shots.size >= LIMITS.shots || tried >= LIMITS.shotCandidates) { more = true; break }
    tried++
    const png = await readBounded(root, path, LIMITS.pngBytes, budget)
    if (png.reason === 'budget') { more = true; break }
    if (!png.data) continue
    const size = validatePng(png.data)
    if (!size) continue
    if (kept + png.data.length > LIMITS.shotBytesTotal) { more = true; continue }
    kept += png.data.length
    const id = `shot-${shots.size}`
    shots.set(id, png.data)
    result.shots.push({ id, label: name.replace(/\.png$/, ''), width: size.width, height: size.height })
  }
  result.shotsMore = more
  return { result, shots, passed }
}

const cellList = () => Array.from({ length: 9 }, (_, i) => ({ n: i + 1, key: CELL_KEYS[i].slice(3), sensing: SENSING_CELLS.includes(i + 1) }))

function matInfo(config, setup) {
  const problem = padProblem(config.pad)
  const pad = normalizePad(problem ? undefined : config.pad)
  return {
    cells: cellList(),
    declared: config.pad !== undefined && !problem,
    invalid: Boolean(problem),
    layouts: pad.layouts.map(l => ({
      id: plain(l.id, 40),
      custom: !Object.hasOwn(PRESETS, l.id),
      seats: l.groups.map((g, i) => ({ seat: i + 1, cells: Object.entries(g.cells).map(([name, cell]) => ({ name: plain(name, 20), cell })) })),
    })),
    players: pad.players,
    checkin: pad.checkin,
    setup,
  }
}

/** The file state words the page has a fixed sentence for. */
const SETUP_STATE = { missing: 'missing', 'too-large': 'too-large', budget: 'budget', 'not-regular': 'unreadable', outside: 'unreadable' }

/**
 * pad-setup.json as the page's set-up player plays it: null when game.json names none
 * ("padSetup"); else { state: 'ok', layouts: { <id>: { steps } } } once it passes the rules export
 * applies, or { state, reason? } with a word the page has a sentence for. The steps' texts are the
 * author's and go on the page as text.
 */
async function setupInfo(root, budget, config) {
  if (!usesPadSetup(config)) return null
  const file = await readBounded(root, join(root.real, PAD_SETUP_NAME), LIMITS.padSetupBytes, budget)
  if (!file.data) return { state: SETUP_STATE[file.reason] ?? 'unreadable' }
  if (padProblem(config.pad)) return { state: 'invalid' }
  const judged = judgePadSetup(file.data, config.pad?.layouts)
  if (!judged.ok) return { state: 'invalid', reason: sanitizeText(plain(judged.reason, 300), [root.real]) }
  const layouts = {}
  for (const [id, layout] of Object.entries(judged.setup.layouts)) layouts[id] = { steps: layout.steps }
  return { state: 'ok', layouts }
}

/** listing.json as counts and the tags of the languages that have a text; null when the project has none that can be read. */
async function listingInfo(root, budget, languages) {
  const file = await readBounded(root, join(root.real, LISTING_NAME), LIMITS.listingBytes, budget)
  if (!file.data) return null
  const findings = listingFindings(file.data, { languages, project: true })
  let tags = []
  try {
    const texts = parseStrictJson(packedListing(file.data), 8)?.texts
    if (texts !== null && typeof texts === 'object' && !Array.isArray(texts)) tags = Object.keys(texts).slice(0, 32).map(t => plain(t, 40))
  } catch { /* counted in the findings */ }
  return { languages: tags, errors: findings.filter(f => f.severity === 'error').length, warnings: findings.filter(f => f.severity === 'warning').length }
}

/** The ids of fixed sentences in the language file, chosen from the state; never text from the project. */
export function nextSteps(p) {
  const steps = []
  if (!p.built) steps.push({ id: 'build', who: 'agent' })
  if (!p.lastCheck) steps.push({ id: 'check', who: 'agent' })
  else if (p.lastCheck.errors > 0) steps.push({ id: 'fix', who: 'agent' })
  if (p.tagsNeedWork) steps.push({ id: 'tags', who: 'agent' })
  if (p.listing === null || p.listing.errors > 0) steps.push({ id: 'listing', who: 'agent' })
  steps.push({ id: 'preview', who: 'person', command: 'mpstudio preview .' })
  const ready = p.lastCheck && p.lastCheck.errors === 0
  if (ready && !p.key.present) steps.push({ id: 'keygen', who: 'agent', command: 'mpstudio keygen' })
  if (p.key.present && !p.key.backedUp) steps.push({ id: 'backup', who: 'person', command: 'mpstudio key export <file>' })
  if (ready && !p.lastExport) steps.push({ id: 'export', who: 'agent', command: 'mpstudio export .' })
  else if (ready && p.changedSinceExport === 'yes') steps.push({ id: p.versionBumped ? 'export-again' : 'bump', who: 'agent', ...(p.versionBumped ? { command: 'mpstudio export .' } : {}) })
  else if (ready && p.lastExport && p.changedSinceExport === 'no') steps.push({ id: 'done', who: 'none' })
  return steps
}

const KEY_DATE = /^\d{4}-\d{2}-\d{2}/

/** Fixed status fields only: the page writes the sentences, and no path or fingerprint is sent. */
function keyFields(info) {
  const at = typeof info.backup?.at === 'string' ? KEY_DATE.exec(info.backup.at)?.[0] ?? null : null
  return {
    present: info.present,
    readable: info.present ? info.readable : null,
    protected: info.protected,
    backedUp: Boolean(info.backup),
    backedUpAt: at,
    permissions: !info.present || !info.readable ? null : info.permissions === 'ok' ? 'ok' : info.permissions === 'too open' ? 'open' : 'unknown',
  }
}

/**
 * The snapshot: { project, mat, check, environment, at } for the views, and `shots`, the
 * validated bytes of each approved screenshot by its fixed id; they never leave the server by
 * any other route. `root` comes from fixRoot at start-up.
 */
export async function takeSnapshot({ projectDir, keyFolder, doctor, root: fixed, limits }) {
  const root = fixed ?? await fixRoot(projectDir)
  await checkRoot(root, projectDir)
  const dir = root.real
  const budget = newBudget({ bytes: limits?.readBytesTotal ?? LIMITS.readBytesTotal, files: limits?.filesOpened ?? LIMITS.filesOpened })
  const configFile = await readBounded(root, join(dir, PROJECT_FILE), LIMITS.configBytes, budget)
  if (!configFile.data) throw new Error(`${PROJECT_FILE} cannot be read (${configFile.reason})`)
  const config = await parseProjectConfig(configFile.data.toString('utf8'), dir)
  const history = await historyReport(config, { keyFolder, budget }).catch(() => null)
  const dist = await stat(config.distDir).then(s => s.isDirectory(), () => false)
  const distFiles = dist ? (await listFiles(config.distDir)).files : []
  let distBytes = 0
  for (const f of distFiles) distBytes += (await stat(join(config.distDir, f)).catch(() => ({ size: 0 }))).size
  const state = await plainDirs(dir, ['.mpstudio', 'check'])
  const { result: check, shots, passed } = await readCheck(root, state, budget)
  const info = await authorKeyInfo(keyDir(keyFolder))
  const tags = (Array.isArray(config.tags) ? config.tags.filter(t => typeof t === 'string').slice(0, 10) : []).map(id => ({ id: plain(id, 40), name: tagInfo(id)?.name ?? null, ...(retiredTag(id) ? { retired: true } : {}) }))
  const listing = await listingInfo(root, budget, config.languages)
  const setup = await setupInfo(root, budget, config)
  const key = keyFields(info)
  const lastExport = history?.exports.at(-1) ?? null
  const project = {
    title: plain(config.title, 200),
    id: plain(config.id, 40),
    version: plain(config.version, 64),
    kit: config.kit === undefined || config.kit === null ? null : plain(config.kit, 40),
    buildType: config.build === undefined ? null : (config.build.type ?? 'esbuild'),
    built: dist && distFiles.length > 0,
    files: distFiles.length,
    bytes: distBytes,
    tags,
    listing,
    lastCheck: check.present ? { ok: passed, errors: check.counts.errors, warnings: check.counts.warnings, at: check.at } : null,
    lastExport: lastExport ? { version: plain(lastExport.version, 64), date: plain(lastExport.date, 20) } : null,
    changedSinceExport: history?.changedSinceExport ?? 'unknown',
    versionBumped: history?.versionBumpedSinceExport ?? null,
    exports: (history?.exports ?? []).slice(-5).map(e => ({ version: plain(e.version, 64), date: plain(e.date, 20) })),
    key,
  }
  project.next = nextSteps({ ...project, tagsNeedWork: tagErrors(config.tags).length > 0 })
  const roots = [dir, resolve(keyDir(keyFolder)), homedir()]
  return {
    at: new Date().toISOString(),
    project,
    mat: matInfo(config, setup),
    check,
    environment: {
      ok: doctor.ok,
      items: doctor.items.map(i => ({ id: plain(i.id, 40), status: i.status, message: sanitizeText(i.message, roots) })),
      key,
    },
    shots,
  }
}
