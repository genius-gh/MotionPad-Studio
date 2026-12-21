// Tag list version 3: the pinned copy of vectors.json, every case in it, the findings check and export
// give, and what `mpstudio tags` prints.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { CODES } from '../src/core/findings.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'
import { KIND_GROUP, MAX_TAGS, TAG_GROUPS, TAG_LIST_VERSION, migrateTags, retiredTag, tagErrors, tagFindings, tagInfo, tagLines, tagReport } from '../src/core/tags.js'
import { run } from './helpers.mjs'

const HERE = new URL('../src/core/tags-v3/', import.meta.url)
const VECTORS_SHA256 = '19d53ab76c32514233e17a32d7e0a8e07d8d411468873af1d10e8499e060b55b'
const raw = readFileSync(new URL('vectors.json', HERE))
const vectors = JSON.parse(raw.toString('utf8'))
const codes = (tags) => tagFindings(tags).map(f => f.code)

test('vectors.json is the pinned copy: its sha256 is the one UPSTREAM.json records and this test names', () => {
  const upstream = JSON.parse(readFileSync(new URL('UPSTREAM.json', HERE), 'utf8'))
  assert.equal(createHash('sha256').update(raw).digest('hex'), VECTORS_SHA256)
  assert.deepEqual(upstream.files, [{ path: 'vectors.json', sha256: VECTORS_SHA256 }])
  assert.equal(upstream.listVersion, vectors.listVersion)
  assert.match(upstream.source.commit, /^[0-9a-f]{40}$/)
})

test('every case in vectors.json: the same tags, dropped, replaced, noSuccessor, unknown and codes', () => {
  assert.equal(vectors.cases.length, 169)
  for (const c of vectors.cases) {
    const got = migrateTags(c.input)
    for (const field of ['tags', 'dropped', 'replaced', 'noSuccessor', 'unknown', 'codes']) assert.deepEqual(got[field], c[field], `${c.name}: ${field}`)
  }
  assert.deepEqual(migrateTags(undefined), migrateTags([]), 'no "tags" field is the same as an empty list')
})

test('the list is version 3: six groups with their limits, 86 ids, the version 2 table', () => {
  assert.equal(TAG_LIST_VERSION, 3)
  assert.equal(MAX_TAGS, 8)
  assert.equal(KIND_GROUP, 'kind')
  assert.deepEqual(TAG_GROUPS.map(g => [g.id, g.min, g.max, g.tags.length]), [['kind', 1, 2, 27], ['mode', 0, 2, 7], ['move', 0, 2, 10], ['mechanic', 0, 3, 15], ['theme', 0, 2, 19], ['mood', 0, 2, 8]])
  assert.deepEqual(TAG_GROUPS.flatMap(g => g.tags.map(t => [t.id, g.id, t.name])), vectors.tags.map(t => [t.id, t.group, t.names.en]))
  assert.equal(tagInfo('freeform').group, 'kind')
  assert.equal(tagInfo('roam').group, 'move', 'a version 2 id that version 3 keeps is a version 3 id')
  assert.equal(retiredTag('roam'), null)
  assert.deepEqual(retiredTag('sandbox'), { to: ['survival', 'build'], priority: 3 })
  assert.deepEqual(retiredTag('stations').to, [])
  const retired = vectors.fromV2.filter(m => !tagInfo(m.id)).map(m => m.id)
  assert.deepEqual(retired, ['vehicle', 'complement', 'tethered', 'sandbox', 'stations', 'codrive', 'asymmetric', 'spatial', 'assembly', 'momentum'])
  for (const id of ['play', 'scene', 'genre', 'action']) assert.equal(TAG_GROUPS.some(g => g.id === id), false, `${id} is not a group`)
})

test('check: a version 2 id, no Genre tag and no "tags" are errors, and export refuses them', async () => {
  assert.deepEqual(codes(['arcade', 'coop', 'jump']), [])
  assert.deepEqual(codes(['vehicle', 'step']), ['E_TAG_RETIRED'], 'the missing Genre tag is left out while there is another error')
  assert.deepEqual(codes(['coop', 'jump']), ['E_TAG_NO_KIND'])
  assert.deepEqual(codes([]), ['E_TAG_NO_KIND'])
  assert.deepEqual(codes(undefined), ['E_TAG_NO_KIND'])
  assert.deepEqual(codes('arcade'), ['E_TAGS_FORMAT'])
  assert.deepEqual(codes(['arcade', 'nope']), ['E_TAG_UNKNOWN'])
  assert.deepEqual(codes(['arcade', 'arcade']), ['E_TAG_DUPLICATE'])
  assert.deepEqual(codes(['arcade', 'action', 'adventure']), ['E_TAG_GROUP_COUNT'])
  assert.deepEqual(codes(['arcade', 'reflex', 'timing', 'memory']), [])
  assert.deepEqual(codes(['arcade', 'reflex', 'timing', 'memory', 'quest']), ['E_TAG_GROUP_COUNT'])
  assert.deepEqual(codes(['arcade', 'action', 'coop', 'versus', 'step', 'jump', 'reflex', 'timing', 'memory']), ['E_TAG_COUNT'])
  const [retired] = tagFindings(['sandbox'])
  assert.match(retired.message, /"sandbox" is from tag list version 2.*"survival", "build".*mpstudio upgrade --apply/)
  assert.match(tagFindings(['stations'])[0].message, /no successor.*mpstudio upgrade --apply/)
  for (const code of ['E_TAG_RETIRED', 'E_TAG_NO_KIND']) assert.equal(CODES[code].severity, 'error')
  for (const code of ['W_TAG_NO_PLAY', 'W_TAGS_MISSING']) assert.equal(CODES[code], undefined)
  for (const tags of [undefined, [], ['vehicle', 'arcade'], ['coop']]) assert.ok(tagErrors(tags).length > 0, JSON.stringify(tags))
  const packaged = async (tags) => {
    const dir = mkdtempSync(join(tmpdir(), 'mpstudio-tags-v3-'))
    mkdirSync(join(dir, 'dist'))
    writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
    writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 't', title: 'T', version: '0.1.0', entry: 'index.html', dist: 'dist', tags }))
    return collectPackage(await readProjectConfig(dir))
  }
  assert.deepEqual((await packaged(['arcade', 'coop'])).manifest.tags, ['arcade', 'coop'])
  await assert.rejects(packaged(undefined), /cannot export: game\.json has no "tags"/)
  await assert.rejects(packaged(['coop']), /cannot export: no tag from "Genre"/)
  await assert.rejects(packaged(['tethered', 'arcade']), /cannot export: tag "tethered" is from tag list version 2/)
})

test('the report lists the groups in order, or one with --group; a version 2 id is named apart from an unknown one', () => {
  const r = tagReport(['vehicle', 'arcade', 'zzz'])
  assert.deepEqual(r.groups.map(g => g.id), ['kind', 'mode', 'move', 'mechanic', 'theme', 'mood'])
  assert.deepEqual([r.project.retired, r.project.unknown], [['vehicle'], ['zzz']])
  const lines = tagLines(r)
  assert.match(lines[0], /up to 8.*at least one from "Genre".*Pick "Genre" and "Play mode" first, then "Mechanics", "Theme & look" and "Occasion & mood"/)
  assert.ok(lines.includes('Genre (kind, at least 1, at most 2):') && lines.includes('Mechanics (mechanic, at most 3):'))
  assert.match(lines.at(-1), /from tag list version 2: vehicle .*mpstudio upgrade --apply.*not in the list: zzz/)
  const one = tagReport([], { group: 'mood' })
  assert.deepEqual([one.group, one.groups.map(g => g.id)], ['mood', ['mood']])
  assert.throws(() => tagReport([], { group: 'play' }), /no tag group "play"; the groups are kind, mode, move, mechanic, theme, mood/)

  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-tags-v3-'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 't', title: 'T', version: '0.1.0', entry: 'index.html', tags: ['arcade', 'coop'] }))
  const json = JSON.parse(run(['tags', dir, '--group', 'kind', '--json']).stdout)
  assert.deepEqual([json.listVersion, json.group, json.groups.length, json.groups[0].tags.find(t => t.id === 'arcade').selected], [3, 'kind', 1, true])
  const bad = run(['tags', dir, '--group', 'genre'])
  assert.equal(bad.status, 1)
  assert.match(bad.stderr + bad.stdout, /no tag group "genre"/)
})

test('check: each group takes up to its limit and refuses one more, and eight tags in all pass while nine do not', () => {
  const ids = (g, n) => TAG_GROUPS.find(x => x.id === g).tags.slice(0, n).map(t => t.id)
  for (const g of TAG_GROUPS) {
    const base = g.id === KIND_GROUP ? [] : ids(KIND_GROUP, 1)
    assert.deepEqual(codes([...base, ...ids(g.id, g.max)]), [], `${g.max} from ${g.id}`)
    assert.deepEqual(codes([...base, ...ids(g.id, g.max + 1)]), ['E_TAG_GROUP_COUNT'], `${g.max + 1} from ${g.id}`)
  }
  const eight = [...ids('kind', 2), ...ids('mode', 2), ...ids('move', 2), ...ids('mechanic', 2)]
  assert.equal(eight.length, MAX_TAGS)
  assert.deepEqual(codes(eight), [])
  assert.deepEqual(codes([...eight, ...ids('theme', 1)]), ['E_TAG_COUNT'])
})
