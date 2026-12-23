// `mpstudio upgrade <dir>`: brings the kit files of a project up to this Studio's kit, and the
// "tags" in game.json from tag list version 2 to this Studio's version. The plan is read-only; only
// `apply` writes, and it never writes a file the author changed.
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join, resolve, sep } from 'node:path'
import { KITS, kitFiles, kitHash, kitRecord, renderKitFile } from './create.js'
import { readConfinedFile } from './confine.js'
import { StudioError } from './findings.js'
import { initProject, rulesState, stripBlock } from './init.js'
import { PROJECT_FILE, VERSION, readProjectConfig } from './package.js'
import { updateProjectFile } from './export.js'
import { KIND_GROUP, MAX_TAGS, TAG_LIST_VERSION, groupName, migrateTags, retiredTag, shownTag } from './tags.js'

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
 * held     an update or a new file in a group of KIT_GROUPS with a conflict or a removed file, or one that needs a file that is not written (KIT_NEEDS): not written either
 * removed  the author deleted a kit file, or moved it (only the kit's path is looked at): not added back
 * dropped  the kit no longer has this file: it stays in the project
 */
export const UPGRADE_STATUSES = ['current', 'update', 'new', 'kept', 'conflict', 'held', 'removed', 'dropped']

/**
 * Kit files that work only together, by kit: a module with the tests and vectors that test it. The
 * kit's test next to the author's changed module stops the build or fails (the kit's menu_test.gd
 * does not parse beside an older menu.gd), so a group with a conflict is not written. A removed
 * file holds its group too: the author may have moved it (MatMenu is found by class_name wherever
 * menu.gd lies), and upgrade cannot see the copy to compare it. A file that only reads a module's
 * results and still reads an older module's (menu-ui.js draws the menu) is in no group: it is written
 * on its own. A kit with no tests (webgl-2d) is not listed. save_test.gd tests the record, not
 * save.gd, which only an autoload can run.
 */
export const KIT_GROUPS = Object.freeze({
  'webgl-3d': [['src/menu.js', 'test/menu.test.mjs'], ['src/rules.js', 'test/rules.test.mjs']],
  godot: [
    ['project/scripts/menu.gd', 'project/test/menu_test.gd', 'project/test/menu_vectors.json', 'project/test/glyph_vectors.json'],
    ['project/scripts/rules.gd', 'project/test/run.gd'],
    ['project/scripts/save_record.gd', 'project/test/save_test.gd'],
  ],
})

/**
 * Kit files that call what other kit files gained, by kit: { file: [the files it needs] }. The kit's
 * main.js beside the author's older menu module does not build, and board.gd builds and fails when the
 * game starts, so each is held while a file it needs is not written. Not the other way round, which is
 * why these are not groups: the older main.js or board.gd that nearly every author has made their own
 * runs with the kit's new module.
 */
export const KIT_NEEDS = Object.freeze({
  'webgl-2d': { 'src/main.js': ['src/menu.js'] },
  'webgl-3d': { 'src/main.js': ['src/menu.js'] },
  godot: { 'project/scripts/board.gd': ['project/scripts/menu.gd', 'project/scripts/motionpad.gd'] },
})

const BLOCKS = new Set(['conflict', 'removed'])
const OFFERED = new Set(['update', 'new'])

function holdFiles(kit, files) {
  const byPath = new Map(files.map(f => [f.path, f]))
  const hold = (held, blockers, note) => {
    for (const f of held) Object.assign(f, { status: 'held', heldBy: blockers.map(c => c.path), note })
    for (const c of blockers) c.holds = [...(c.holds ?? []), ...held.map(h => h.path)]
  }
  for (const group of KIT_GROUPS[kit] ?? []) {
    const members = group.map(path => byPath.get(path)).filter(Boolean)
    const blockers = members.filter(f => BLOCKS.has(f.status))
    const held = members.filter(f => OFFERED.has(f.status))
    if (!blockers.length || !held.length) continue
    const named = (status, one, more) => {
      const paths = blockers.filter(b => b.status === status).map(b => b.path)
      return paths.length ? `${paths.join(', ')}, ${paths.length > 1 ? more : one}` : null
    }
    hold(held, blockers, `goes with ${[named('conflict', 'a conflict', 'conflicts'), named('removed', 'removed', 'removed')].filter(Boolean).join(', and ')}: the kit's files of a group are written together or not at all`)
  }
  for (const [path, needs] of Object.entries(KIT_NEEDS[kit] ?? {})) {
    const f = byPath.get(path)
    if (!OFFERED.has(f?.status)) continue
    const missing = needs.map(p => byPath.get(p)).filter(n => n && (BLOCKS.has(n.status) || n.status === 'held'))
    if (!missing.length) continue
    const blockers = [...new Set(missing.flatMap(n => n.heldBy ?? [n.path]))].map(p => byPath.get(p))
    hold([f], blockers, `needs the kit's ${missing.map(n => n.path).join(' and ')}, which ${missing.length > 1 ? 'are' : 'is'} not written`)
  }
}

/**
 * What upgrade does with game.json's "tags": state `rewrite` when the list has a version 2 id (the
 * whole list is then put through migrateTags, the rule every implementation applies), `current`
 * otherwise, `unreadable` when it is not a list (check reports that). `noKind` is true when the
 * result has no Genre tag, which the author has to choose.
 */
export function tagPlan(tags) {
  if (tags !== undefined && !Array.isArray(tags)) return { state: 'unreadable' }
  const r = migrateTags(tags)
  return { state: r.codes.includes('RETIRED') ? 'rewrite' : 'current', ...r, noKind: r.codes.includes('NO_KIND') }
}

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
  const tags = tagPlan(config.tags)
  const record = readKitRecord(config)
  const kit = record?.kit ?? config.kit
  if (typeof kit !== 'string' || !KITS[kit]) {
    const shownKit = typeof kit === 'string' ? JSON.stringify(kit.slice(0, 40)) : kit === undefined || kit === null ? 'null' : `(${typeof kit})`
    const noKit = `${PROJECT_FILE} names no kit this Studio has (${shownKit})`
    // The tags need no kit; a project that is not from a kit still gets them rewritten.
    if (tags.state === 'rewrite') return { projectDir: root, kit: null, noKit, recorded: null, version: VERSION, files: [], counts: Object.fromEntries(UPGRADE_STATUSES.map(s => [s, 0])), tags }
    throw new StudioError(`${noKit}; upgrade compares a project with the kit it was made from`, 'E_ARGS', `Set "kit" in ${PROJECT_FILE} to one of ${Object.keys(KITS).join(', ')} if the project was made from it; otherwise there is nothing to upgrade.`)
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
  holdFiles(kit, files)
  const counts = Object.fromEntries(UPGRADE_STATUSES.map(s => [s, files.filter(f => f.status === s).length]))
  return {
    projectDir: root,
    kit,
    recorded: record?.version ?? null,
    version: VERSION,
    files: files.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0)),
    counts,
    rules: rulesState(root),
    tags,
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
 * record entry (or none), so it stays the author's on the next upgrade; a file held with it keeps
 * its own, so the next upgrade offers it again. "tags" is rewritten in the
 * same write when it has a version 2 id, from game.json as it is at that moment; a project with no
 * kit gets only that. Returns the plan with `written`, `tags` as written (`written: true`) and
 * `rules` as it is afterwards (with `refreshed` when init wrote).
 */
export async function applyUpgrade(projectDir) {
  const plan = await upgradePlan(projectDir)
  let tags = plan.tags
  const withTags = (raw) => {
    tags = tagPlan(raw.tags)
    if (tags.state !== 'rewrite') return raw
    tags = { ...tags, written: true }
    return { ...raw, tags: tags.tags }
  }
  if (plan.kit === null) {
    await updateProjectFile(plan.projectDir, (raw) => {
      const next = withTags(raw)
      return next === raw ? null : next
    })
    return { ...plan, written: [], tags }
  }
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
  await updateProjectFile(plan.projectDir, (raw) => ({ ...withTags(raw), studio: kitRecord(plan.kit, files) }))
  let refreshed = false
  try {
    const init = await initProject({ dir: plan.projectDir })
    refreshed = init.files.some(f => f.action !== 'unchanged' && f.action !== 'skip')
  } catch { /* rulesState below says why */ }
  return { ...plan, written, tags, rules: { ...rulesState(plan.projectDir), refreshed } }
}

/**
 * The tag lines of a plan or its result. With `agent` an id in neither list is counted, not shown:
 * it is the project's own text.
 */
export function tagPlanLines(t, { applied = false, agent = false } = {}) {
  if (!t || t.state === 'unreadable') return t ? ['tags     "tags" in game.json is not a list: not rewritten (mpstudio check says what to fix)'] : []
  const lines = []
  if (t.state === 'rewrite') {
    const replaced = t.replaced.map(id => `${id} -> ${retiredTag(id).to.join(' + ')}`)
    lines.push(`tags     tag list version 2 ids ${applied ? 'replaced' : 'to replace'} by the version ${TAG_LIST_VERSION} table: ${[...replaced, ...t.noSuccessor.map(id => `${id} (no successor: dropped)`)].join('; ')}`)
    if (t.unknown.length) lines.push(`tags     dropped, in neither list: ${agent ? `${t.unknown.length} id(s)` : t.unknown.map(shownTag).join(', ')}`)
    if (t.dropped.length) lines.push(`tags     dropped, over the limit of ${MAX_TAGS} or of their group: ${t.dropped.join(', ')}`)
    if (t.codes.includes('DUPLICATE')) lines.push('tags     repeated ids: kept once')
    lines.push(`tags     ${applied ? (t.written ? 'written to' : 'not written to') : 'will be in'} ${PROJECT_FILE}: ${t.tags.length ? t.tags.join(', ') : 'no tags'}`)
  }
  if (t.noKind) lines.push(`tags     no tag from "${groupName(KIND_GROUP)}" (${KIND_GROUP})${t.state === 'rewrite' ? ' after the rewrite' : ''}: choose the one or two that say what kind of game it is (mpstudio tags --group ${KIND_GROUP}) and add them to "tags" in ${PROJECT_FILE}; check and export refuse a game without one`)
  return lines
}

/**
 * How to take a held group, under the first file that holds it. Merged by hand, a conflict stays one
 * and holds the group on every upgrade; the author's old file copied back after --apply sits beside
 * the kit's new tests, which in the Godot kit stops the build. So the files that hold the group are
 * the kit's when --apply runs, and the author's changes are made again on them. Studio keeps only
 * a fingerprint of the kit file the author's came from, so the full diff is against the kit's new one.
 */
function takeGroupLines(result, f) {
  if (!f.holds) return []
  // Two files can hold one together (board.gd needs two), so the steps are for all that hang together.
  const fileOf = (path) => result.files.find(x => x.path === path)
  const all = { blockers: new Set([f.path]), holds: new Set() }
  for (const path of all.blockers) {
    for (const h of fileOf(path).holds) {
      all.holds.add(h)
      for (const b of fileOf(h).heldBy) all.blockers.add(b)
    }
  }
  const inOrder = (paths) => result.files.map(x => x.path).filter(p => paths.has(p))
  const blockers = inOrder(all.blockers)
  const holds = inOrder(all.holds)
  if (blockers[0] !== f.path) return []
  const plural = (list, one, more) => (list.length > 1 ? more : one)
  const statusOf = (path) => fileOf(path).status
  const changed = blockers.filter(p => statusOf(p) === 'conflict')
  const moved = blockers.filter(p => statusOf(p) === 'removed')
  const them = plural(holds, 'it', 'them')
  const files = plural(blockers, 'file', 'files')
  return [
    `the kit's ${holds.join(', ')} ${plural(holds, 'is', 'are')} held with ${blockers.join(', ')}: the kit's files of a group, a module with the tests that test it and the file that calls it, are taken together or not at all. To take ${them}:`,
    `1. ${[changed.length && `copy your ${changed.join(', ')} to a folder outside the project`, moved.length && `if you moved ${moved.join(', ')}, move yours to a folder outside the project`].filter(Boolean).join('; ')}`,
    `2. ${[changed.length && `replace ${changed.join(', ')} with the kit's`, moved.length && `put the kit's ${moved.join(', ')} back at ${plural(moved, 'that path', 'those paths')}`].filter(Boolean).join(', and ')} (a new project has ${plural(blockers, 'it', 'them')}: mpstudio create <another folder> --kit ${result.kit})`,
    `3. run mpstudio upgrade --apply again: it writes ${them}`,
    `4. make your changes again in the kit's new ${files}${moved.length ? `, and move ${moved.join(', ')} again if you had moved ${plural(moved, 'it', 'them')}, or delete ${plural(moved, 'it', 'them')} again if you had deleted ${plural(moved, 'it', 'them')}` : ''}. Do not copy your old ${files} back: the rest of the group is written for the kit's new ${plural(blockers, 'one', 'ones')}`,
    `   with a copy from step 1, git diff --no-index <your copy> ${blockers.length > 1 ? '<the kit\'s file>' : blockers[0]} lists every line that differs: yours (-), the kit's (+)`,
  ]
}

/** The plan or its result as lines for a terminal or an agent; for an `agent` the kit value and ids in neither list, project text, are left out. */
export function upgradeLines(result, { applied = false, agent = false } = {}) {
  const tagsTodo = result.tags?.state === 'rewrite'
  if (result.kit === null) {
    return [
      `kit: ${agent ? `${PROJECT_FILE} names no kit this Studio has` : result.noKit}; its files are not compared, only the tags`,
      ...tagPlanLines(result.tags, { applied, agent }),
      applied ? `applied: the tags in ${PROJECT_FILE} ${result.tags.written ? 'rewritten' : 'needed no rewrite'}; no kit files written` : 'plan: the tags to rewrite. Nothing was written; run again with --apply to write them',
    ]
  }
  const lines = [`kit ${result.kit}: project ${result.recorded ? `made or last upgraded with Studio ${result.recorded}` : 'has no kit record (made before Studio kept one)'}; this Studio is ${result.version}`]
  for (const f of result.files) {
    if (f.status === 'current') continue
    const what = {
      update: applied ? 'updated' : 'will be updated (you did not change it; the kit did)',
      new: applied ? 'added' : 'new in the kit: will be added',
      kept: 'yours (you changed it; the kit did not): nothing to do',
      conflict: f.holds ? 'CONFLICT: you changed it and the kit has a different one; not written, nor the kit\'s files that go with it' : 'CONFLICT: you changed it and the kit has a different one; not written. Merge the kit\'s change by hand if you want it',
      held: 'not written',
      removed: f.holds ? 'you removed or moved it (upgrade looks only where the kit has it); not added back, nor the kit\'s files that go with it' : 'you removed it; not added back',
      dropped: 'no longer in the kit; left in your project',
    }[f.status]
    lines.push(`${f.status.padEnd(8)} ${f.path}: ${what}${f.note ? ` (${f.note})` : ''}`)
    lines.push(...takeGroupLines(result, f).map(l => `         ${l}`))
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
  lines.push(...tagPlanLines(result.tags, { applied, agent }))
  const c = result.counts
  const todo = c.update + c.new
  const held = c.held ? `, ${c.held} held` : ''
  if (applied) lines.push(`applied: ${result.written.length} file(s) written, ${c.conflict} conflict(s) left as they are${held}; ${PROJECT_FILE} records Studio ${result.version}`)
  else if (todo === 0 && result.recorded === result.version && !rulesTodo && !tagsTodo) lines.push(c.conflict || c.held ? `nothing to write; ${c.conflict} conflict(s) stay yours${held}: ${c.held ? 'the lines above say how to take a held group' : 'merge the kit\'s change by hand if you want it'}` : 'up to date: nothing to do')
  else lines.push(`plan: ${c.update} to update, ${c.new} to add, ${c.conflict} conflict(s) never written${held}, ${c.current} current${rulesTodo && r.state !== 'broken' ? ', the rules block to refresh' : ''}${tagsTodo ? ', the tags to rewrite' : ''}. Nothing was written; run again with --apply to write the updates and record this version`)
  return lines.filter(l => l !== '')
}

const shownVersion = (v) => (/^[0-9A-Za-z.+-]{1,40}$/.test(v) ? v : '(unreadable)')

/** The tag part of a plan for --json and MCP; with `agent` an id in neither list is counted, not echoed. */
function tagSummary(t, agent) {
  if (t.state === 'unreadable') return { state: t.state }
  return {
    state: t.state,
    tags: t.tags,
    replaced: t.replaced.map(id => ({ id, to: [...retiredTag(id).to] })),
    noSuccessor: t.noSuccessor,
    ...(agent ? {} : { unknown: t.unknown.map(v => (typeof v === 'string' ? v.slice(0, 40) : `(${typeof v})`)) }),
    unknownCount: t.unknown.length,
    dropped: t.dropped,
    codes: t.codes,
    noKind: t.noKind,
    ...(t.written ? { written: true } : {}),
  }
}

/** The plan without the file bytes, for --json and MCP (`agent`: no `noKit`, and see tagSummary). */
export function upgradeSummary(result, { agent = false } = {}) {
  return {
    kit: result.kit,
    ...(result.kit === null && !agent ? { noKit: result.noKit } : {}),
    recorded: result.recorded,
    version: result.version,
    counts: result.counts,
    files: result.files.map(f => ({ path: f.path, status: f.status, ...(f.note ? { note: f.note } : {}), ...(f.heldBy ? { heldBy: f.heldBy } : {}), ...(f.holds ? { holds: f.holds } : {}), ...(f.diff ? { diff: f.diff } : {}) })),
    ...(result.rules ? { rules: { ...result.rules, ...(result.rules.version ? { version: shownVersion(result.rules.version) } : {}) } } : {}),
    ...(result.written ? { written: result.written } : {}),
    ...(result.tags ? { tags: tagSummary(result.tags, agent) } : {}),
  }
}
