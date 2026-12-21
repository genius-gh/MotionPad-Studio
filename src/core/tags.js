// The classification tags a game may carry in game.json and in the package manifest. The list is
// fixed and versioned: a game picks up to eight ids within each group's limit, at least one from the
// Genre group, and cannot invent one. `tags` is a proposed manifest field (docs/tags-and-listing.md).
// tags-v3/vectors.json is a pinned copy (tags-v3/UPSTREAM.json) of the list, the mapping from
// version 2 and the cases every implementation of these rules runs; the player app reads the same file.
import { readFileSync } from 'node:fs'
import { StudioError, makeFinding } from './findings.js'

const LIST = JSON.parse(readFileSync(new URL('./tags-v3/vectors.json', import.meta.url), 'utf8'))

export const TAG_LIST_VERSION = LIST.listVersion
export const MAX_TAGS = LIST.maxTags
export const KIND_GROUP = 'kind'

export const TAG_GROUPS = Object.freeze(LIST.groups.map(g => Object.freeze({
  id: g.id,
  name: g.names.en,
  min: g.min,
  max: g.max,
  tags: Object.freeze(LIST.tags.filter(t => t.group === g.id).map(t => Object.freeze({ id: t.id, name: t.names.en }))),
})))

const GROUP = new Map(TAG_GROUPS.map(g => [g.id, g]))
const INDEX = new Map(LIST.tags.map((t, i) => [t.id, i]))
const BY_ID = new Map(TAG_GROUPS.flatMap(g => g.tags.map(t => [t.id, { ...t, group: g.id }])))
const FROM_V2_ALL = new Map(LIST.fromV2.map(m => [m.id, m]))
const FROM_V2 = new Map(LIST.fromV2.filter(m => !INDEX.has(m.id)).map(m => [m.id, Object.freeze({ to: Object.freeze([...m.to]), priority: m.priority })]))
const V2_ORDER = LIST.fromV2.map(m => m.id)
const CODE_ORDER = Object.keys(LIST.codes)

export const tagInfo = (id) => (typeof id === 'string' ? BY_ID.get(id) ?? null : null)

/** For an id only tag list version 2 has: { to, priority }, what version 3 puts in its place (`to` may be empty). Null otherwise. */
export const retiredTag = (id) => (typeof id === 'string' ? FROM_V2.get(id) ?? null : null)

export const groupName = (id) => GROUP.get(id)?.name ?? id

const listOrder = (a, b) => INDEX.get(a) - INDEX.get(b)

function byCodePoint(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return (typeof a === 'string' ? 0 : 1) - (typeof b === 'string' ? 0 : 1)
  const x = a[Symbol.iterator]()
  const y = b[Symbol.iterator]()
  for (;;) {
    const p = x.next()
    const q = y.next()
    if (p.done || q.done) return (p.done ? 0 : 1) - (q.done ? 0 : 1)
    const d = p.value.codePointAt(0) - q.value.codePointAt(0)
    if (d !== 0) return d
  }
}

/**
 * Any list of version 2 or 3 ids (undefined or null: no "tags" field, the same as []) to the version
 * 3 result, by the rule every implementation applies (vectors.json "rule" and "order"):
 * { tags, dropped, replaced, noSuccessor, unknown, codes }.
 */
export function migrateTags(ids) {
  if (ids !== undefined && ids !== null && !Array.isArray(ids)) throw new TypeError('tags must be a list')
  const input = ids ?? []
  const best = new Map()
  const replaced = new Set()
  const gone = new Set()
  const unknown = new Set()
  for (const x of input) {
    let pairs = []
    if (INDEX.has(x)) pairs = [[x, 1]]
    else if (FROM_V2_ALL.has(x)) {
      const m = FROM_V2_ALL.get(x)
      pairs = m.to.map(t => [t, m.priority])
      ;(m.to.length ? replaced : gone).add(x)
    } else unknown.add(x)
    for (const [t, p] of pairs) best.set(t, Math.min(best.get(t) ?? Infinity, p))
  }
  const kept = []
  const dropped = []
  const per = new Map()
  for (const t of [...best.keys()].sort((a, b) => best.get(a) - best.get(b) || listOrder(a, b))) {
    const g = BY_ID.get(t).group
    if (kept.length < MAX_TAGS && (per.get(g) ?? 0) < GROUP.get(g).max) {
      kept.push(t)
      per.set(g, (per.get(g) ?? 0) + 1)
    } else dropped.push(t)
  }
  const flags = {
    RETIRED: replaced.size > 0 || gone.size > 0,
    UNKNOWN: unknown.size > 0,
    DUPLICATE: new Set(input).size < input.length,
    OVER_CAP: dropped.length > 0,
    NO_KIND: TAG_GROUPS.some(g => g.min > 0 && (per.get(g.id) ?? 0) < g.min),
  }
  return {
    tags: kept.sort(listOrder),
    dropped: dropped.sort(listOrder),
    replaced: V2_ORDER.filter(v => replaced.has(v)),
    noSuccessor: V2_ORDER.filter(v => gone.has(v)),
    unknown: [...unknown].sort(byCodePoint),
    codes: CODE_ORDER.filter(c => flags[c]),
  }
}

/** A tag from a project as one short quoted text: project text, never printed as it is. */
export const shownTag = (value) => JSON.stringify(typeof value === 'string' ? value.slice(0, 40) : String(typeof value))
const quoted = (ids) => ids.map(t => `"${t}"`).join(', ')
const UPGRADE_HINT = 'run "mpstudio upgrade --apply ." in the project folder to rewrite "tags"'

/** The findings for a game.json "tags" value (undefined for a game that has none). */
export function tagFindings(tags) {
  const file = 'game.json'
  const kind = groupName(KIND_GROUP)
  if (tags === undefined) return [makeFinding('E_TAG_NO_KIND', `game.json has no "tags"; a game needs at least one tag from "${kind}" (${KIND_GROUP})`, { file })]
  if (!Array.isArray(tags)) return [makeFinding('E_TAGS_FORMAT', '"tags" in game.json must be a list of tag ids', { file })]
  const found = []
  if (tags.length > MAX_TAGS) found.push(makeFinding('E_TAG_COUNT', `${tags.length} tags; a game may have at most ${MAX_TAGS}`, { file }))
  const seen = new Set()
  for (const t of tags) {
    const old = retiredTag(t)
    if (old) found.push(makeFinding('E_TAG_RETIRED', `tag ${shownTag(t)} is from tag list version 2 and is not in version ${TAG_LIST_VERSION} (${old.to.length ? `it becomes ${quoted(old.to)}` : 'it has no successor'}); ${UPGRADE_HINT}`, { file, key: `tag:${t}` }))
    else if (!tagInfo(t)) found.push(makeFinding('E_TAG_UNKNOWN', `tag ${shownTag(t)} is not in the tag list (version ${TAG_LIST_VERSION})`, { file, key: `tag:${shownTag(t)}` }))
    else if (seen.has(t)) found.push(makeFinding('E_TAG_DUPLICATE', `tag ${shownTag(t)} is listed twice`, { file, key: `tag:${t}` }))
    seen.add(t)
  }
  for (const g of TAG_GROUPS) {
    const n = [...seen].filter(t => tagInfo(t)?.group === g.id).length
    if (n > g.max) found.push(makeFinding('E_TAG_GROUP_COUNT', `${n} tags from "${g.name}"; a game may have at most ${g.max} from it`, { file, key: `group:${g.id}` }))
  }
  if (found.length === 0 && !tags.some(t => tagInfo(t)?.group === KIND_GROUP)) {
    found.push(makeFinding('E_TAG_NO_KIND', `no tag from "${kind}" (${KIND_GROUP}); a game needs at least one`, { file }))
  }
  return found
}

/** The error messages of tagFindings, or an empty list; for code that must refuse, not report. */
export const tagErrors = (tags) => tagFindings(tags).filter(f => f.severity === 'error').map(f => f.message)

/** What `mpstudio tags` reports: the list (or one group of it) and the tags a project has. */
export function tagReport(tags, { group } = {}) {
  if (group !== undefined && !GROUP.has(group)) {
    const ids = TAG_GROUPS.map(g => g.id).join(', ')
    throw new StudioError(`no tag group ${shownTag(group)}; the groups are ${ids}`, 'E_ARGS', `Pass --group with one of ${ids}, or leave it out for the whole list.`)
  }
  const have = Array.isArray(tags) ? tags.filter(t => typeof t === 'string') : []
  return {
    listVersion: TAG_LIST_VERSION,
    max: MAX_TAGS,
    ...(group !== undefined ? { group } : {}),
    groups: TAG_GROUPS.filter(g => group === undefined || g.id === group).map(g => ({ id: g.id, name: g.name, min: g.min, max: g.max, tags: g.tags.map(t => ({ id: t.id, name: t.name, selected: have.includes(t.id) })) })),
    project: { tags: have, retired: have.filter(t => retiredTag(t)), unknown: have.filter(t => !tagInfo(t) && !retiredTag(t)) },
  }
}

/** The plain-text lines of tagReport. */
export function tagLines(report) {
  const n = (id) => `"${groupName(id)}"`
  const lines = [`tag list version ${report.listVersion}; a game picks up to ${report.max}, at most the number shown for each group, at least one from ${n(KIND_GROUP)} (edit "tags" in game.json). Pick ${n(KIND_GROUP)} and ${n('mode')} first, then ${n('mechanic')}, ${n('theme')} and ${n('mood')}; ${n('move')} when what the feet do is part of the game's appeal`]
  for (const g of report.groups) {
    lines.push(`${g.name} (${g.id}, ${g.min ? `at least ${g.min}, ` : ''}at most ${g.max}):`)
    for (const t of g.tags) lines.push(`  ${t.selected ? '[x]' : '[ ]'} ${t.id.padEnd(12)} ${t.name}`)
  }
  const p = report.project
  const retired = p.retired?.length ? `; from tag list version 2: ${p.retired.join(', ')} (${UPGRADE_HINT})` : ''
  lines.push(`this project: ${p.tags.length ? p.tags.join(', ') : 'no tags'}${retired}${p.unknown.length ? ` (not in the list: ${p.unknown.join(', ')})` : ''}`)
  return lines
}
