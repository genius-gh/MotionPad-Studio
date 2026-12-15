// The classification tags a game may carry in game.json and in the package manifest. The list is
// fixed and versioned: a game picks up to six ids within each group's limit, it cannot invent one. `tags` is a proposed
// manifest field (docs/tags-and-listing.md); a package without it is still valid.
import { makeFinding } from './findings.js'

export const TAG_LIST_VERSION = 2
export const MAX_TAGS = 6

export const TAG_GROUPS = Object.freeze([
  { id: 'play', name: 'Play style', max: 2, tags: Object.freeze([
    { id: 'coop', name: 'Co-op' },
    { id: 'versus', name: 'Versus' },
    { id: 'turns', name: 'Take turns' },
    { id: 'race', name: 'Race' },
    { id: 'rhythm', name: 'Rhythm' },
    { id: 'puzzle', name: 'Puzzle' },
    { id: 'reflex', name: 'Quick reaction' },
    { id: 'quest', name: 'Quest' },
  ]) },
  { id: 'action', name: 'Movement', max: 2, tags: Object.freeze([
    { id: 'step', name: 'Stepping' },
    { id: 'jump', name: 'Jumping' },
    { id: 'alternate', name: 'Alternating feet' },
    { id: 'dodge', name: 'Dodging' },
    { id: 'balance', name: 'Balance' },
    { id: 'sync', name: 'In sync' },
  ]) },
  { id: 'scene', name: 'Occasion', max: 2, tags: Object.freeze([
    { id: 'family', name: 'Family' },
    { id: 'party', name: 'Party' },
    { id: 'learn', name: 'Learning' },
    { id: 'festive', name: 'Seasonal' },
  ]) },
  { id: 'genre', name: 'Genre', max: 1, tags: Object.freeze([
    { id: 'vehicle', name: 'Vehicle adventure' },
    { id: 'complement', name: 'Co-op puzzle' },
    { id: 'rush', name: 'Time management' },
    { id: 'tethered', name: 'Tied together' },
    { id: 'sandbox', name: 'Survival crafting' },
  ]) },
  { id: 'mechanic', name: 'Mechanic', max: 3, tags: Object.freeze([
    { id: 'roam', name: 'Free movement' },
    { id: 'stations', name: 'Operate stations' },
    { id: 'codrive', name: 'Co-driving' },
    { id: 'asymmetric', name: 'Unique abilities' },
    { id: 'contraption', name: 'Contraptions' },
    { id: 'spatial', name: 'Spatial puzzle' },
    { id: 'roles', name: 'Division of roles' },
    { id: 'carry', name: 'Carrying' },
    { id: 'assembly', name: 'Production line' },
    { id: 'momentum', name: 'Physics' },
    { id: 'gather', name: 'Gathering' },
    { id: 'build', name: 'Building' },
    { id: 'manage', name: 'Management' },
    { id: 'nurture', name: 'Raising' },
  ]) },
])

export const PLAY_GROUP = 'play'
const BY_ID = new Map(TAG_GROUPS.flatMap(g => g.tags.map(t => [t.id, { ...t, group: g.id }])))

export const tagInfo = (id) => (typeof id === 'string' ? BY_ID.get(id) ?? null : null)

const shown = (value) => JSON.stringify(typeof value === 'string' ? value.slice(0, 40) : String(typeof value))

/** The findings for a game.json "tags" value (undefined for a game that has none). */
export function tagFindings(tags) {
  const file = 'game.json'
  if (tags === undefined) return [makeFinding('W_TAGS_MISSING', 'game.json has no "tags"', { file })]
  if (!Array.isArray(tags)) return [makeFinding('E_TAGS_FORMAT', '"tags" in game.json must be a list of tag ids', { file })]
  const found = []
  if (tags.length > MAX_TAGS) found.push(makeFinding('E_TAG_COUNT', `${tags.length} tags; a game may have at most ${MAX_TAGS}`, { file }))
  const seen = new Set()
  for (const t of tags) {
    if (!tagInfo(t)) found.push(makeFinding('E_TAG_UNKNOWN', `tag ${shown(t)} is not in the tag list (version ${TAG_LIST_VERSION})`, { file, key: `tag:${shown(t)}` }))
    else if (seen.has(t)) found.push(makeFinding('E_TAG_DUPLICATE', `tag ${shown(t)} is listed twice`, { file, key: `tag:${t}` }))
    seen.add(t)
  }
  for (const g of TAG_GROUPS) {
    const n = [...seen].filter(t => tagInfo(t)?.group === g.id).length
    if (n > g.max) found.push(makeFinding('E_TAG_GROUP_COUNT', `${n} tags from "${g.name}"; a game may have at most ${g.max} from it`, { file, key: `group:${g.id}` }))
  }
  if (!found.some(f => f.severity === 'error') && !tags.some(t => tagInfo(t)?.group === PLAY_GROUP)) {
    found.push(makeFinding('W_TAG_NO_PLAY', 'no tag from the "Play style" group', { file }))
  }
  return found
}

/** The error messages of tagFindings, or an empty list; for code that must refuse, not report. */
export const tagErrors = (tags) => tagFindings(tags).filter(f => f.severity === 'error').map(f => f.message)

/** What `mpstudio tags` reports: the whole list and the tags a project has. */
export function tagReport(tags) {
  const have = Array.isArray(tags) ? tags.filter(t => typeof t === 'string') : []
  return {
    listVersion: TAG_LIST_VERSION,
    max: MAX_TAGS,
    groups: TAG_GROUPS.map(g => ({ id: g.id, name: g.name, max: g.max, tags: g.tags.map(t => ({ id: t.id, name: t.name, selected: have.includes(t.id) })) })),
    project: { tags: have, unknown: have.filter(t => !tagInfo(t)) },
  }
}

/** The plain-text lines of tagReport. */
export function tagLines(report) {
  const lines = [`tag list version ${report.listVersion}; a game picks up to ${report.max}, at most the number shown for each group, at least one from "Play style" (edit "tags" in game.json)`]
  for (const g of report.groups) {
    lines.push(`${g.name} (${g.id}, at most ${g.max}):`)
    for (const t of g.tags) lines.push(`  ${t.selected ? '[x]' : '[ ]'} ${t.id.padEnd(12)} ${t.name}`)
  }
  lines.push(`this project: ${report.project.tags.length ? report.project.tags.join(', ') : 'no tags'}${report.project.unknown.length ? ` (not in the list: ${report.project.unknown.join(', ')})` : ''}`)
  return lines
}
