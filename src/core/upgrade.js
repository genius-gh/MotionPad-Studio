// `mpstudio upgrade <dir>`: brings the kit files of a project up to this Studio's kit. The plan is
// read-only; only `apply` writes, and it never writes a file the author changed.
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join, resolve, sep } from 'node:path'
import { KITS, kitFiles, kitHash, kitRecord, renderKitFile } from './create.js'
import { readConfinedFile } from './confine.js'
import { StudioError } from './findings.js'
import { initProject, rulesState, stripBlock } from './init.js'
import { PROJECT_FILE, VERSION, readProjectConfig } from './package.js'
import { updateProjectFile } from './export.js'

const MAX_FILE = 16 * 1024 * 1024
const DIFF_MAX_LINES = 3000
const DIFF_MAX_SHOWN = 120

/**
 * What each status means for the file, in the words the plan prints:
 * current  the project has the kit's file (or the author's copy of an unchanged kit file is untouched)
 * update   the author did not change it and the kit did: apply writes the new one
 * new      a kit file the project does not have: apply adds it
 * kept     the author changed it and the kit did not: nothing to do
 * conflict the author changed it (or nothing records the kit's version) and the kit's differs: never written; the diff shows the kit's
 * removed  the author deleted a kit file: not added back
 * dropped  the kit no longer has this file: it stays in the project
 */
export const UPGRADE_STATUSES = ['current', 'update', 'new', 'kept', 'conflict', 'removed', 'dropped']

const isRecordEntry = (e) => e && typeof e === 'object' && typeof e.kit === 'string' && typeof e.project === 'string'

/** The record game.json holds, or null when there is none (a project made before Studio kept one). */
export function readKitRecord(config) {
  const s = config.studio
  if (!s || typeof s !== 'object' || typeof s.version !== 'string' || typeof s.kit !== 'string' || !s.files || typeof s.files !== 'object') return null
  const files = {}
  for (const [path, entry] of Object.entries(s.files)) if (isRecordEntry(entry)) files[path] = { kit: entry.kit, project: entry.project }
  return { version: s.version, kit: s.kit, files }
}

async function projectFile(root, path) {
  const full = join(root, ...path.split('/'))
  try {
    await lstat(full)
  } catch {
    return { exists: false }
  }
  const bytes = await readConfinedFile(root, full, { maxBytes: MAX_FILE })
  return bytes === null ? { exists: true, unreadable: true } : { exists: true, bytes }
}

const looksBinary = (buf) => buf.subarray(0, 8000).includes(0)

/**
 * A line diff from the project's file to the kit's, with two lines of context, as lines that start
 * with "-", "+" or " " (and "@@" between hunks). Null when either side is binary or too long.
 */
export function lineDiff(fromBuf, toBuf) {
  if (looksBinary(fromBuf) || looksBinary(toBuf)) return null
  const a = fromBuf.toString('utf8').replaceAll('\r\n', '\n').split('\n')
  const b = toBuf.toString('utf8').replaceAll('\r\n', '\n').split('\n')
  if (a.length > DIFF_MAX_LINES || b.length > DIFF_MAX_LINES) return null
  const n = a.length
  const m = b.length
  const lcs = new Uint32Array((n + 1) * (m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * (m + 1) + j] = a[i] === b[j] ? lcs[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(lcs[(i + 1) * (m + 1) + j], lcs[i * (m + 1) + j + 1])
    }
  }
  const ops = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { ops.push([' ', a[i]]); i++; j++ }
    else if (j < m && (i === n || lcs[i * (m + 1) + j + 1] >= lcs[(i + 1) * (m + 1) + j])) { ops.push(['+', b[j]]); j++ }
    else { ops.push(['-', a[i]]); i++ }
  }
  const near = ops.map(() => false)
  ops.forEach(([op], k) => { if (op !== ' ') for (let d = -2; d <= 2; d++) if (ops[k + d]) near[k + d] = true })
  const lines = []
  let gap = false
  ops.forEach(([op, text], k) => {
    if (!near[k]) { gap = true; return }
    if (gap || lines.length === 0) lines.push(`@@ line ${ops.slice(0, k).filter(o => o[0] !== '+').length + 1}`)
    gap = false
    lines.push(`${op}${text}`)
  })
  return lines.length > DIFF_MAX_SHOWN ? [...lines.slice(0, DIFF_MAX_SHOWN), `... ${lines.length - DIFF_MAX_SHOWN} more line(s)`] : lines
}

/**
 * Compares the project with this Studio's kit. Read-only. Returns
 * { projectDir, kit, recorded: version|null, version, files: [{ path, status, diff?, note? }], counts }.
 */
export async function upgradePlan(projectDir) {
  const config = await readProjectConfig(projectDir)
  const root = await realpath(resolve(projectDir))
  const record = readKitRecord(config)
  const kit = record?.kit ?? config.kit
  if (typeof kit !== 'string' || !KITS[kit]) {
    throw new StudioError(`${PROJECT_FILE} names no kit this Studio has (${JSON.stringify(kit ?? null)}); upgrade compares a project with the kit it was made from`, 'E_ARGS', `Set "kit" in ${PROJECT_FILE} to one of ${Object.keys(KITS).join(', ')} if the project was made from it; otherwise there is nothing to upgrade.`)
  }
  const names = { id: config.id, title: config.title }
  const files = []
  const inKit = new Set()
  for (const f of await kitFiles(kit)) {
    inKit.add(f.path)
    const next = renderKitFile(f.name, f.source, names)
    const kitNow = kitHash(f.name, f.source)
    const nextHash = kitHash(f.name, next)
    const rec = record?.files[f.path]
    const have = await projectFile(root, f.path)
    const entry = { path: f.path, name: f.name, next, kitNow, nextHash, rec }
    if (!have.exists) entry.status = rec ? 'removed' : 'new'
    else if (have.unreadable) Object.assign(entry, { status: 'conflict', note: 'not a regular file inside the project (a link?); not read and not touched' })
    else {
      const haveHash = kitHash(f.name, have.bytes)
      entry.haveHash = haveHash
      if (haveHash === nextHash) entry.status = 'current'
      else if (!rec) entry.status = 'conflict'
      else {
        const authorChanged = haveHash !== rec.project
        const kitChanged = kitNow !== rec.kit
        entry.status = !authorChanged ? (kitChanged ? 'update' : 'current') : kitChanged ? 'conflict' : 'kept'
      }
      if (entry.status === 'conflict') {
        const diff = lineDiff(f.name === 'AGENTS.md' ? Buffer.from(stripBlock(have.bytes.toString('utf8'))) : have.bytes, next)
        if (diff) entry.diff = diff
        else entry.note = 'binary or long file: no diff shown'
        if (!rec) entry.note = [entry.note, 'no record of the kit version it came from, so it counts as yours'].filter(Boolean).join('; ')
      }
    }
    files.push(entry)
  }
  for (const path of Object.keys(record?.files ?? {})) if (!inKit.has(path)) files.push({ path, status: 'dropped', rec: record.files[path] })
  const counts = Object.fromEntries(UPGRADE_STATUSES.map(s => [s, files.filter(f => f.status === s).length]))
  return {
    projectDir: root,
    kit,
    recorded: record?.version ?? null,
    version: VERSION,
    files: files.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0)),
    counts,
    rules: rulesState(root),
  }
}

async function writeInside(root, path, data) {
  const full = join(root, ...path.split('/'))
  await mkdir(dirname(full), { recursive: true })
  const parent = await realpath(dirname(full))
  if (parent !== root && !parent.startsWith(root + sep)) throw new Error(`${path}: its folder resolves outside the project (a link?); not written`)
  const target = join(parent, full.split(sep).pop())
  // A new file renamed into place: a link at the target is replaced, never written through.
  const tmp = `${target}.${randomBytes(4).toString('hex')}.tmp`
  const out = await open(tmp, 'wx', 0o644)
  try {
    try { await out.writeFile(data) } finally { await out.close() }
    await rename(tmp, target)
  } finally {
    await rm(tmp, { force: true })
  }
}

/**
 * Runs the plan and writes what it allows: `update` and `new` files. Then records this version, the
 * kit and the fingerprints in game.json, and runs init (without MCP) so the rules block is this
 * version's: an updated AGENTS.md is written as the kit's, without it. A conflict keeps its old
 * record entry (or none), so it stays the author's on the next upgrade. Returns the plan with
 * `written` and `rules` as it is afterwards (with `refreshed` when init wrote).
 */
export async function applyUpgrade(projectDir) {
  const plan = await upgradePlan(projectDir)
  const written = []
  for (const f of plan.files) {
    if (f.status !== 'update' && f.status !== 'new') continue
    await writeInside(plan.projectDir, f.path, f.next)
    written.push(f.path)
  }
  const files = {}
  for (const f of plan.files) {
    if (f.status === 'dropped') continue
    if (f.status === 'current' && f.haveHash === f.nextHash) files[f.path] = { kit: f.kitNow, project: f.nextHash }
    else if (f.status === 'update' || f.status === 'new') files[f.path] = { kit: f.kitNow, project: f.nextHash }
    else if (f.rec) files[f.path] = f.rec
  }
  await updateProjectFile(plan.projectDir, (raw) => ({ ...raw, studio: kitRecord(plan.kit, files) }))
  let refreshed = false
  try {
    const init = await initProject({ dir: plan.projectDir })
    refreshed = init.files.some(f => f.action !== 'unchanged' && f.action !== 'skip')
  } catch { /* rulesState below says why */ }
  return { ...plan, written, rules: { ...rulesState(plan.projectDir), refreshed } }
}

/** The plan or its result as lines for a terminal or an agent. */
export function upgradeLines(result, { applied = false } = {}) {
  const lines = [`kit ${result.kit}: project ${result.recorded ? `made or last upgraded with Studio ${result.recorded}` : 'has no kit record (made before Studio kept one)'}; this Studio is ${result.version}`]
  for (const f of result.files) {
    if (f.status === 'current') continue
    const what = {
      update: applied ? 'updated' : 'will be updated (you did not change it; the kit did)',
      new: applied ? 'added' : 'new in the kit: will be added',
      kept: 'yours (you changed it; the kit did not): nothing to do',
      conflict: 'CONFLICT: you changed it and the kit has a different one; not written. Merge the kit\'s change by hand if you want it',
      removed: 'you removed it; not added back',
      dropped: 'no longer in the kit; left in your project',
    }[f.status]
    lines.push(`${f.status.padEnd(8)} ${f.path}: ${what}${f.note ? ` (${f.note})` : ''}`)
    if (f.status === 'conflict' && f.diff) {
      lines.push('         diff from your file (-) to the kit\'s (+):')
      for (const d of f.diff) lines.push(`         ${d}`)
    }
  }
  const r = result.rules
  const rulesTodo = r && r.state !== 'current'
  if (r) {
    if (applied) lines.push(r.state === 'current' ? (r.refreshed ? `rules    AGENTS.md: the rules block is now Studio ${result.version}'s` : '') : `rules    AGENTS.md: the rules block could not be written (${r.message ?? r.state}); run mpstudio init . after fixing it`)
    else if (r.state === 'missing') lines.push('rules    AGENTS.md has no rules block: --apply adds it (and the CLAUDE.md import)')
    else if (r.state === 'outdated') lines.push(`rules    the rules block${r.version ? ` (from Studio ${shownVersion(r.version)})` : ''} differs from this Studio's: --apply refreshes it (${r.files.join(', ')})`)
    else if (r.state === 'broken') lines.push(`rules    ${r.message}`)
  }
  const c = result.counts
  const todo = c.update + c.new
  if (applied) lines.push(`applied: ${result.written.length} file(s) written, ${c.conflict} conflict(s) left as they are; ${PROJECT_FILE} records Studio ${result.version}`)
  else if (todo === 0 && result.recorded === result.version && !rulesTodo) lines.push(c.conflict ? `nothing to write; ${c.conflict} conflict(s) stay yours: merge the kit's change by hand if you want it` : 'up to date: nothing to do')
  else lines.push(`plan: ${c.update} to update, ${c.new} to add, ${c.conflict} conflict(s) never written, ${c.current} current${rulesTodo && r.state !== 'broken' ? ', the rules block to refresh' : ''}. Nothing was written; run again with --apply to write the updates and record this version`)
  return lines.filter(l => l !== '')
}

const shownVersion = (v) => (/^[0-9A-Za-z.+-]{1,40}$/.test(v) ? v : '(unreadable)')

/** The plan without the file bytes, for --json and MCP. */
export function upgradeSummary(result) {
  return {
    kit: result.kit,
    recorded: result.recorded,
    version: result.version,
    counts: result.counts,
    files: result.files.map(f => ({ path: f.path, status: f.status, ...(f.note ? { note: f.note } : {}), ...(f.diff ? { diff: f.diff } : {}) })),
    ...(result.rules ? { rules: { ...result.rules, ...(result.rules.version ? { version: shownVersion(result.rules.version) } : {}) } } : {}),
    ...(result.written ? { written: result.written } : {}),
  }
}
