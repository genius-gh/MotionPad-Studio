import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseStrictJson } from '../src/core/json-strict.js'
import {
  compareVersions, FOOT_PROBE, isPlayVersion, OVERLAP_EPSILON, PAD_SETUP_MAX_BYTES, PLAY_FEATURES, validatePadSetup,
} from '../src/core/pad-setup.js'

const VECTORS_URL = new URL('./fixtures/pad-setup/vectors.json', import.meta.url)
const FILE = JSON.parse(readFileSync(VECTORS_URL, 'utf8'))

// The vector's padSetup as the file's text: see "about" in vectors.json.
const text = (padSetup) => padSetup === null ? null : typeof padSetup === 'string' ? padSetup : JSON.stringify(padSetup)

test('every vector gets its expected result', () => {
  for (const v of FILE.vectors) {
    const r = validatePadSetup({ manifest: v.manifest, gameLayouts: v.gameLayouts ?? undefined, padSetup: text(v.padSetup) })
    if (v.expect === 'ok') {
      assert.equal(r.ok, true, `${v.name}: ${r.reason}`)
    } else {
      assert.equal(r.ok, false, `${v.name}: accepted`)
      assert.equal(r.code, v.expect.code, v.name)
      assert.ok(r.reason.includes(v.expect.reasonContains), `${v.name}: "${r.reason}" lacks "${v.expect.reasonContains}"`)
    }
  }
})

test('the vectors are plain JSON with the agreed shape', () => {
  // The strict reader refuses duplicate keys, which JSON.parse and Dart's jsonDecode would each resolve their own way.
  const parsed = parseStrictJson(readFileSync(VECTORS_URL), 64)
  assert.deepEqual(Object.keys(parsed).sort(), ['about', 'playFeatures', 'tolerances', 'vectors'])
  const names = new Set()
  for (const v of parsed.vectors) {
    for (const key of Object.keys(v)) assert.ok(['name', 'manifest', 'gameLayouts', 'padSetup', 'expect', 'note'].includes(key), `${v.name}: key ${key}`)
    for (const key of ['name', 'manifest', 'gameLayouts', 'padSetup', 'expect']) assert.ok(Object.hasOwn(v, key), `${v.name}: no ${key}`)
    assert.ok(!names.has(v.name), `${v.name} twice`)
    names.add(v.name)
    assert.ok(v.expect === 'ok' || (Object.keys(v.expect).sort().join() === 'code,reasonContains' && typeof v.expect.reasonContains === 'string' && v.expect.reasonContains.length > 0), `${v.name}: expect`)
  }
  assert.deepEqual(parsed.playFeatures, PLAY_FEATURES)
  assert.deepEqual(Object.keys(parsed.tolerances).sort(), ['footProbe', 'measures', 'overlap'])
  assert.equal(parsed.tolerances.overlap, OVERLAP_EPSILON)
  assert.equal(parsed.tolerances.footProbe, FOOT_PROBE)
  assert.deepEqual(Object.keys(parsed.tolerances.measures).sort(), ['footProbe', 'overlap'])
})

test('the feature table is the first version of the contract\'s play-features.json', () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('../src/core/play-features.json', import.meta.url), 'utf8')), { padSetup: '1.1.0' })
})

test('the vectors cover every case the rules list', () => {
  const byName = new Map(FILE.vectors.map(v => [v.name, v]))
  const accepted = [
    'diag2: two crosses, both turned 45°',
    'only one step',
    'single-tile groups, each its own piece (turned -90, 30, 90, 0)',
    'crosses without a turn (the same as cross2)',
    'two groups in one piece (the grid left whole)',
  ]
  const refused = [
    'four steps', 'turn 91', 'turn -91', 'turn 45.5', 'tile key b4', 'the same tile twice in one step',
    'a group split over two pieces', 'a piece not joined edge to edge in the last step', 'two pieces that overlap once turned 45°',
    'the last step misses a cell', 'feet for one group only', 'feet not on its own piece', 'layout id not declared in game.json',
    'layout id is a preset layout', 'an unknown key at the top', 'text is empty', 'padSetup value is not pad-setup.json',
    'padSetup without minPlay (formatVersion 2)', 'formatVersion 2 without minPlay', 'minPlay "1.1" is not a version',
    'formatVersion 1 with padSetup',
  ]
  for (const name of accepted) assert.equal(byName.get(name)?.expect, 'ok', name)
  for (const name of refused) assert.equal(byName.get(name)?.expect?.code, 'manifest_field', name)
  const diag = byName.get(accepted[0])
  assert.deepEqual(Object.keys(diag.padSetup.layouts), ['diag2'])
  const steps = diag.padSetup.layouts.diag2.steps
  assert.equal(steps.length, 3)
  assert.deepEqual(steps[2].pieces.map(p => p.turn), [45, 45])
})

test('the vectors pin a lone surrogate as judged before the length', () => {
  const byName = new Map(FILE.vectors.map(v => [v.name, v]))
  for (const [name, field, max] of [
    ['a title of 30 letters and a lone high surrogate, written \\ud800', 'title', 24],
    ['a body of 130 letters and a lone low surrogate, written \\ude00', 'body', 120],
  ]) {
    const v = byName.get(name)
    assert.equal(typeof v?.padSetup, 'string', name)
    assert.equal(v.expect.code, 'manifest_field', name)
    assert.ok(v.expect.reasonContains.endsWith(`${field} has a lone surrogate`), `${name}: ${v.expect.reasonContains}`)
    const value = JSON.parse(v.padSetup).layouts.diag2.steps[0].text.en[field]
    assert.equal(value.isWellFormed(), false, name)
    assert.ok([...value].length > max, `${name}: ${[...value].length} code points`)
  }
})

// One custom layout of one single-tile group, in one step: the smallest file, for the limits.
const ONE = { id: 'one', groups: [{ cells: { step: 1 } }] }
const TWO = { id: 'two', groups: [{ cells: { step: 9 } }] }
const M2 = { formatVersion: 2, minPlay: '1.1.0', padSetup: 'pad-setup.json', files: [{ path: 'index.html' }, { path: 'pad-setup.json' }] }
const step = ({ texts = { en: { title: 'Stand', body: 'Stand on it.' } }, at = [0, 0], turn, feet } = {}) => ({
  text: texts,
  pieces: [{ at, ...(turn === undefined ? {} : { turn }), tiles: { 1: [0, 0] } }],
  feet: [feet ?? [at[0], at[1], 0]],
})
const file = (options) => ({ version: 1, layouts: { one: { steps: [step(options)] } } })
const judge = (setup, gameLayouts = [ONE]) =>
  validatePadSetup({ manifest: M2, gameLayouts, padSetup: typeof setup === 'string' || setup instanceof Uint8Array ? setup : JSON.stringify(setup) })
const refusedFor = (r, part) => !r.ok && r.code === 'manifest_field' && r.reason.includes(part)

test('64 KiB: the UTF-8 bytes of the file, as text or as bytes', () => {
  const base = JSON.stringify(file())
  const exact = base + ' '.repeat(PAD_SETUP_MAX_BYTES - Buffer.byteLength(base))
  assert.equal(PAD_SETUP_MAX_BYTES, 65536)
  assert.equal(judge(exact).ok, true)
  assert.equal(judge(Buffer.from(exact)).ok, true)
  assert.ok(refusedFor(judge(`${exact} `), 'larger than 65536 bytes'))
  assert.ok(refusedFor(judge(Buffer.from(`${exact} `)), 'larger than 65536 bytes'))

  // Bytes, not characters: two layouts at every text limit in 32 languages are about 35,000
  // characters of JavaScript string but more than 65536 bytes, and one layout alone fits.
  const texts = Object.fromEntries(['zh-Hant', 'zh-Hans', 'ja', 'ko', 'en', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi', 'th', 'vi', 'id',
    'ms', 'tr', 'pl', 'nl', 'sv', 'da', 'fi', 'nb', 'cs', 'hu', 'ro', 'el', 'he', 'uk', 'bg', 'hr'].map(tag => [tag, { title: '站'.repeat(24), body: '站'.repeat(120) }]))
  const full = (id, cell) => ({ steps: [
    { text: texts, pieces: [{ at: [0, 0], tiles: { [cell]: [0, 0] } }] },
    { text: texts, pieces: [{ at: [0, 0], turn: 45, tiles: { [cell]: [0, 0] } }] },
    { text: texts, pieces: [{ at: [0, 0], turn: 45, tiles: { [cell]: [0, 0] } }], feet: [[0, 0, 0]] },
  ] })
  const one = JSON.stringify({ version: 1, layouts: { one: full('one', '1') } })
  const both = JSON.stringify({ version: 1, layouts: { one: full('one', '1'), two: full('two', '9') } })
  assert.ok(Buffer.byteLength(one) < PAD_SETUP_MAX_BYTES)
  assert.equal(judge(one, [ONE, TWO]).ok, true)
  assert.ok(both.length < PAD_SETUP_MAX_BYTES && Buffer.byteLength(both) > PAD_SETUP_MAX_BYTES, `${both.length} characters, ${Buffer.byteLength(both)} bytes`)
  assert.ok(refusedFor(judge(both, [ONE, TWO]), 'larger than 65536 bytes'))
})

test('1 to 32 languages, with the tag rule of "languages"', () => {
  const tags = ['en', 'ja', 'ko', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi', 'th', 'vi', 'id', 'ms', 'tr', 'pl', 'nl', 'sv', 'da', 'fi',
    'nb', 'cs', 'hu', 'ro', 'el', 'he', 'uk', 'bg', 'hr', 'sk', 'sl', 'lt']
  const texts = (n) => Object.fromEntries(tags.slice(0, n).map(tag => [tag, { title: 'Stand', body: 'Stand on it.' }]))
  assert.equal(judge(file({ texts: texts(1) })).ok, true)
  assert.equal(judge(file({ texts: texts(32) })).ok, true)
  assert.ok(refusedFor(judge(file({ texts: texts(33) })), 'text must hold 1 to 32 languages'))
  assert.ok(refusedFor(judge(file({ texts: {} })), 'text must hold 1 to 32 languages'))
  for (const tag of ['zh-Hant', 'pt-BR', 'yue-Hant-HK']) assert.equal(judge(file({ texts: { [tag]: { title: 'a', body: 'b' } } })).ok, true, tag)
  for (const tag of ['e', 'en_US', 'english', '']) assert.ok(refusedFor(judge(file({ texts: { [tag]: { title: 'a', body: 'b' } } })), 'not a language tag'), tag)
  assert.ok(refusedFor(judge(file({ texts: { 'zh-Hant': { title: 'a', body: 'b' }, 'ZH-hant': { title: 'a', body: 'b' } } })), 'listed twice'))
})

test('title 24 and body 120 characters, counted as code points', () => {
  // Not grapheme clusters, whose count follows the segmenter's Unicode version, and not UTF-16
  // units (JavaScript length). Each kind is cut to exactly n code points, even mid-cluster.
  const kinds = {
    ascii: 'a',
    cjk: '\u7ad9',
    combining: 'e\u0301',
    khmer: '\u1780\u17d2\u1780',
    flag: '\u{1F1F9}\u{1F1FC}',
    family: '\u{1F468}\u200d\u{1F469}\u200d\u{1F467}',
  }
  const cut = (unit, n) => [...unit.repeat(n)].slice(0, n).join('')
  const title = (s) => file({ texts: { en: { title: s, body: 'Stand on it.' } } })
  const body = (s) => file({ texts: { en: { title: 'Stand', body: s } } })
  for (const [kind, unit] of Object.entries(kinds)) {
    assert.equal(judge(title(cut(unit, 24))).ok, true, `title of 24 ${kind}`)
    assert.ok(refusedFor(judge(title(cut(unit, 25))), 'title must be 1 to 24 characters'), `title of 25 ${kind}`)
    assert.equal(judge(body(cut(unit, 120))).ok, true, `body of 120 ${kind}`)
    assert.ok(refusedFor(judge(body(cut(unit, 121))), 'body must be 1 to 120 characters'), `body of 121 ${kind}`)
  }
  // Five code points, one grapheme cluster, eight UTF-16 units: 24 of them are 120 code points.
  assert.ok(refusedFor(judge(title(kinds.family.repeat(24))), 'title must be 1 to 24 characters'))
  assert.equal(judge(body(kinds.family.repeat(24))).ok, true)
  // No NFC: e and U+0301 stay two code points.
  assert.ok(refusedFor(judge(title('e\u0301'.repeat(13))), 'title must be 1 to 24 characters'))
  // A lone surrogate is refused before the length; a pair is one code point.
  const lone = (s) => refusedFor(judge(title(s)), 'title has a lone surrogate')
  for (const s of ['\ud800', 'a\udc00b', '\udc00\ud800', 'Stand \ud83d', `${'a'.repeat(30)}\ud800`]) assert.ok(lone(s), JSON.stringify(s))
  assert.ok(refusedFor(judge(body('\ude00 on it.')), 'body has a lone surrogate'))
  assert.equal(judge(title('\u{1F600}'.repeat(24))).ok, true)
  assert.ok(refusedFor(judge(title('\u{1F600}'.repeat(25))), 'title must be 1 to 24 characters'))
  // White space counts as written; a text of only white space (Unicode's White_Space) is empty.
  assert.equal(judge(title(` ${'a'.repeat(22)} `)).ok, true)
  assert.ok(refusedFor(judge(title(` ${'a'.repeat(23)} `)), 'title must be 1 to 24 characters'))
  for (const blank of ['', ' ', '\n\t', '\u3000', '\u0085', '\u00A0\u2028']) assert.ok(refusedFor(judge(title(blank)), 'title must be 1 to 24 characters'), JSON.stringify(blank))
  for (const notBlank of ['\uFEFF', '\u200B', '\u0001']) assert.equal(judge(title(notBlank)).ok, true, JSON.stringify(notBlank))
  assert.ok(refusedFor(judge(title(24)), 'title must be 1 to 24 characters'), 'a number is not a text')
})

test('at and feet: at most two decimals, judged on the number read and after the range', () => {
  for (const x of [1.25, 0.01, -0.05, 1.1, 2.68, 11.99]) assert.equal(judge(file({ at: [x, 0] })).ok, true, String(x))
  for (const x of [1.255, 0.001, 2.675, 1.005, 1 / 3]) assert.ok(refusedFor(judge(file({ at: [x, 0], feet: [0, 0, 0] })), 'more than two decimals'), String(x))
  assert.ok(refusedFor(judge(file({ feet: [0.125, 0, 0] })), 'more than two decimals'))
  // The readers see the number, not how it was written.
  const raw = JSON.stringify(file()).replace('"at":[0,0]', '"at":[1.100,1e-2]').replace('"feet":[[0,0,0]]', '"feet":[[1.1,0.01,0]]')
  assert.ok(raw.includes('1.100'))
  assert.equal(judge(raw).ok, true)
  for (const x of [1e17, 1e300, 12.001, -6.001]) assert.ok(refusedFor(judge(file({ at: [x, 0], feet: [0, 0, 0] })), 'at: x must be from -6 to 12'), String(x))
})

test('the floor: x from -6 to 12, y from -6 to 8, for at and for feet', () => {
  for (const at of [[-6, 0], [12, 0], [0, -6], [0, 8], [-6, -6], [12, 8]]) assert.equal(judge(file({ at })).ok, true, JSON.stringify(at))
  for (const [at, axis] of [[[-6.01, 0], 'x'], [[12.01, 0], 'x'], [[0, -6.01], 'y'], [[0, 8.01], 'y'], [[100, 0], 'x']]) {
    assert.ok(refusedFor(judge(file({ at, feet: [at[0], at[1], 0] })), `at: ${axis} must be from`), JSON.stringify(at))
  }
  assert.ok(refusedFor(judge(file({ at: [12, 8], feet: [12.3, 8, 0] })), 'feet 1: x must be from -6 to 12'))
  assert.ok(refusedFor(judge(file({ at: [0, 8], feet: [0, 8.3, 0] })), 'feet 1: y must be from -6 to 8'))
  for (const at of [['1', 0], [null, 0], [0, 0, 0]]) assert.equal(judge(file({ at, feet: [0, 0, 0] })).ok, false, JSON.stringify(at))
})

test('turn: a whole number from -90 to 90, 0 when left out', () => {
  for (const turn of [-90, -45, 0, 1, 89, 90, undefined]) assert.equal(judge(file({ turn })).ok, true, String(turn))
  for (const turn of [-91, 91, 180, 45.5, '45', null, true]) assert.ok(refusedFor(judge(file({ turn })), 'turn must be a whole number'), String(turn))
})

test('versions are compared part by part as numbers', () => {
  assert.equal(compareVersions('1.10.0', '1.9.0'), 1)
  assert.equal(compareVersions('1.9.0', '1.10.0'), -1)
  assert.equal(compareVersions('1.1.0', '1.1.0'), 0)
  assert.equal(compareVersions('2.0.0', '1.999.999'), 1)
  assert.equal(compareVersions('1.0.10', '1.1.0'), -1)
  for (const v of ['0.0.0', '1.1.0', '999.999.999', '10.0.1']) assert.equal(isPlayVersion(v), true, v)
  for (const v of ['1.0', '1.0.0.0', '01.0.0', '1.00.0', '1000.0.0', '1.0.0 ', ' 1.0.0', '1.0.0-beta', '1.0.0+5', '', null, 1]) assert.equal(isPlayVersion(v), false, String(v))
})

test('a formatVersion other than 1 and 2 is the package reader\'s manifest_version, not a pad setup rule', () => {
  for (const formatVersion of [0, 3, '2', undefined]) {
    const r = validatePadSetup({ manifest: { ...M2, formatVersion }, gameLayouts: [ONE], padSetup: JSON.stringify(file()) })
    assert.equal(r.ok, false, String(formatVersion))
    assert.equal(r.code, 'manifest_version', String(formatVersion))
  }
})

test('the file as read: not UTF-8, not JSON, and what comes back when it is accepted', () => {
  assert.ok(refusedFor(judge(Uint8Array.from([0x7b, 0xff, 0x7d])), 'not valid JSON'))
  const ok = judge(file())
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.setup, file())
  const none = validatePadSetup({ manifest: { formatVersion: 1, files: [] }, gameLayouts: undefined, padSetup: JSON.stringify(file()) })
  assert.deepEqual(none, { ok: true, setup: null }, 'a file the manifest does not name is not read')
  const noPad = validatePadSetup({ manifest: M2, gameLayouts: undefined, padSetup: JSON.stringify(file()) })
  assert.ok(refusedFor(noPad, 'not a custom layout declared'), 'no pad in game.json: only "full"')
})
