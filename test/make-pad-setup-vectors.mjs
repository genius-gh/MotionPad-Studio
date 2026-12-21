#!/usr/bin/env node
// Writes test/fixtures/pad-setup/vectors.json, the pad-setup cases Play runs too: node test/make-pad-setup-vectors.mjs test/fixtures/pad-setup/vectors.json
import { writeFileSync } from 'node:fs'
import { validatePadSetup } from '../src/core/pad-setup.js'

const out = process.argv[2]
const clone = (v) => JSON.parse(JSON.stringify(v))

const FILES = [{ path: 'index.html' }, { path: 'pad-setup.json' }]
const M2 = { formatVersion: 2, minPlay: '1.1.0', padSetup: 'pad-setup.json', files: FILES }
const M1 = { formatVersion: 1, files: [{ path: 'index.html' }] }

// diag2: two crosses, both turned 45°.
const DIAG2 = { id: 'diag2', groups: [
  { cells: { 'up-left': 1, 'up-right': 3, 'down-left': 7, 'down-right': 9 } },
  { cells: { 'up-left': 4, 'up-right': 2, 'down-left': 8, 'down-right': 6 } },
] }
const PA = { 3: [0, -1], 1: [-1, 0], 5: [0, 0], 9: [1, 0], 7: [0, 1] }
const PB = { 2: [0, -1], 4: [-1, 0], b1: [0, 0], 6: [1, 0], 8: [0, 1] }

const T1 = {
  'zh-Hant': { title: '拼成兩個十字', body: '四邊的四片（黑色）拿到右邊，照原本的位置拼在一片空白地墊四周，是玩家 2。四角各往逆時針方向滑一格，拼在中央那片四周，是玩家 1。' },
  en: { title: 'Make two crosses', body: 'Edge mats go right around a spare blank mat: player 2. Each corner slides one place anticlockwise: player 1.' },
}
const T2 = {
  'zh-Hant': { title: '兩塊都轉 45°', body: '兩個十字各自整塊順時針轉 45°，出音孔都朝右前方。' },
  en: { title: 'Turn both by 45°', body: 'Turn each cross clockwise by 45° in one piece. Every sound hole now faces front right.' },
}
const T3 = {
  'zh-Hant': { title: '站上去', body: '兩人各站在自己那塊中央的空白地墊上。手機放在前方 1 到 2 公尺。' },
  en: { title: 'Step on', body: 'Each player stands on the blank mat in the middle of their own piece. The phone goes 1 to 2 metres in front.' },
}
const TX = { en: { title: 'Lay out the mats', body: 'Put the mats down as shown.' } }

const S1 = { text: T1, pieces: [{ at: [1, 1], tiles: PA }, { at: [5, 1], tiles: PB }] }
const S2 = { text: T2, pieces: [{ at: [1, 1], turn: 45, tiles: PA }, { at: [5, 1], turn: 45, tiles: PB }] }
const S3 = { text: T3, pieces: [{ at: [1, 1], turn: 45, tiles: PA }, { at: [5, 1], turn: 45, tiles: PB }], feet: [[1, 1, 0], [5, 1, 1]] }
const setup = (id, steps) => ({ version: 1, layouts: { [id]: { steps } } })
const DIAG = setup('diag2', [S1, S2, S3])

// Changes a copy of the diag2 file.
function diag(change) {
  const s = clone(DIAG)
  change(s.layouts.diag2.steps, s)
  return s
}

// The file as text with one spelling changed, for what JSON.stringify would write another way.
function respell(text, from, to) {
  if (!text.includes(from)) throw new Error(`respell: ${from} is not in the text`)
  return text.replaceAll(from, to)
}

const vectors = []
const ok = (name, v, extra = {}) => vectors.push({ name, manifest: M2, gameLayouts: [DIAG2], padSetup: DIAG, ...v, expect: 'ok', ...extra })
const no = (name, reasonContains, v, extra = {}) => vectors.push({ name, manifest: M2, gameLayouts: [DIAG2], padSetup: DIAG, ...v, expect: { code: 'manifest_field', reasonContains }, ...extra })

// --- the layouts the rules list
ok('diag2: two crosses, both turned 45°', {})
ok('only one step', { padSetup: setup('diag2', [S3]) })

const SOLO4 = { id: 'solo4', groups: [{ cells: { step: 1 } }, { cells: { step: 3 } }, { cells: { step: 7 } }, { cells: { step: 9 } }] }
ok('single-tile groups, each its own piece (turned -90, 30, 90, 0)', { gameLayouts: [SOLO4], padSetup: setup('solo4', [{ text: TX, pieces: [
  { at: [0, 0], turn: -90, tiles: { 1: [0, 0] } },
  { at: [3, 0], turn: 30, tiles: { 3: [0, 0] } },
  { at: [0, 3], turn: 90, tiles: { 7: [0, 0] } },
  { at: [3, 3], tiles: { 9: [0, 0] } },
], feet: [[0, 0, 0], [3, 0, 1], [0, 3, 2], [3, 3, 3]] }]) })

const PLUS2 = { id: 'plus2', groups: [{ cells: { front: 1, left: 7, right: 3, back: 9 } }, { cells: { front: 2, left: 4, right: 6, back: 8 } }] }
const PLUS_A = { 1: [0, -1], 7: [-1, 0], 5: [0, 0], 3: [1, 0], 9: [0, 1] }
const plusPieces = [{ at: [1, 1], tiles: PLUS_A }, { at: [5, 1], tiles: PB }]
ok('crosses without a turn (the same as cross2)', { gameLayouts: [PLUS2], padSetup: setup('plus2', [
  { text: TX, pieces: plusPieces },
  { text: TX, pieces: plusPieces, feet: [[1, 1, 0], [5, 1, 1]] },
]) })

const ROWS2 = { id: 'rows2', groups: [{ cells: { left: 1, front: 2, right: 3 } }, { cells: { left: 7, back: 8, right: 9 } }] }
const GRID = { 1: [-1, -1], 2: [0, -1], 3: [1, -1], 4: [-1, 0], 5: [0, 0], 6: [1, 0], 7: [-1, 1], 8: [0, 1], 9: [1, 1] }
ok('two groups in one piece (the grid left whole)', { gameLayouts: [ROWS2], padSetup: setup('rows2', [
  { text: TX, pieces: [{ at: [1, 1], tiles: GRID }], feet: [[1, 0, 0], [1, 2, 1]] },
]) })

// --- the manifest
ok('manifest only: a 0.1.2 package (formatVersion 1, no minPlay, no padSetup)', { manifest: M1, gameLayouts: ['cross2'], padSetup: null })
ok('manifest only: formatVersion 1 with minPlay 1.0.0', { manifest: { ...M1, minPlay: '1.0.0' }, gameLayouts: ['cross2'], padSetup: null })
ok('manifest only: formatVersion 2 with minPlay 1.1.0 and no padSetup', { manifest: { formatVersion: 2, minPlay: '1.1.0', files: [{ path: 'index.html' }] }, gameLayouts: ['cross2'], padSetup: null })
ok('padSetup with minPlay 1.10.0 (each part compared as a number)', { manifest: { ...M2, minPlay: '1.10.0' } })
no('padSetup value is not pad-setup.json', 'padSetup must be "pad-setup.json"', { manifest: { ...M2, padSetup: 'setup.json' } })
no('padSetup without minPlay (formatVersion 2)', 'minPlay', { manifest: { formatVersion: 2, padSetup: 'pad-setup.json', files: FILES } },
  { note: 'breaks two rules (formatVersion 2 needs minPlay; padSetup needs 1.1.0); "minPlay" is in both reasons' })
no('padSetup with minPlay 1.0.10, older than the feature table\'s 1.1.0', 'padSetup needs minPlay 1.1.0', { manifest: { ...M2, minPlay: '1.0.10' } })
no('formatVersion 2 without minPlay', 'formatVersion 2', { manifest: { formatVersion: 2, files: [{ path: 'index.html' }] }, gameLayouts: ['cross2'], padSetup: null })
no('formatVersion 2 with minPlay 1.0.0', 'formatVersion 2', { manifest: { formatVersion: 2, minPlay: '1.0.0', files: [{ path: 'index.html' }] }, gameLayouts: ['cross2'], padSetup: null })
no('formatVersion 1 with minPlay 1.1.0', 'formatVersion 2', { manifest: { ...M1, minPlay: '1.1.0' }, gameLayouts: ['cross2'], padSetup: null })
no('formatVersion 1 with padSetup', 'formatVersion 2', { manifest: { ...M2, formatVersion: 1 } },
  { note: 'minPlay 1.1.0 also needs formatVersion 2; "formatVersion 2" is in both reasons' })
for (const bad of ['1.1', '01.1.0', '1.1.0-beta', '1000.0.0', 'v1.1.0', 1.1]) {
  no(`minPlay ${JSON.stringify(bad)} is not a version`, 'minPlay must be a version', { manifest: { ...M2, minPlay: bad } })
}
no('minPlay 0.9.0 is older than the first Play', 'older than 1.0.0', { manifest: { formatVersion: 1, minPlay: '0.9.0', files: [{ path: 'index.html' }] }, gameLayouts: ['cross2'], padSetup: null })
no('padSetup names a file that is not in files', 'not in files', { manifest: { ...M2, files: [{ path: 'index.html' }] } })
no('padSetup names the file but the package has none', 'pad-setup.json is missing', { padSetup: null })
ok('the package has pad-setup.json but the manifest has no padSetup', { manifest: { formatVersion: 2, minPlay: '1.1.0', files: FILES }, padSetup: JSON.stringify(DIAG).slice(0, -1) },
  { note: 'the file is not read: its text is not JSON, so a reader that read it would refuse' })

// --- the file as a whole
const diagText = JSON.stringify(DIAG)
no('not JSON', 'not valid JSON', { padSetup: diagText.slice(0, -1) })
no('a byte order mark', 'not valid JSON', { padSetup: `\uFEFF${diagText}` })
no('a key twice in one object', 'not valid JSON', { padSetup: diagText.replace('{"version":1,', '{"version":1,"version":1,') })
no('not an object', 'must hold one JSON object', { padSetup: [DIAG] })
no('version 2', 'version must be 1', { padSetup: { ...DIAG, version: 2 } })
no('an unknown key at the top', 'unknown key "extra"', { padSetup: { ...DIAG, extra: true } })
no('layouts is empty', 'at least one layout', { padSetup: { version: 1, layouts: {} } })
no('layout id not declared in game.json', 'is not a custom layout declared', { padSetup: setup('diag3', [S1, S2, S3]) })
no('layout id is a preset layout', 'is a preset layout', { gameLayouts: ['cross2', DIAG2], padSetup: setup('cross2', [S1, S2, S3]) },
  { note: 'a preset id is not a declared custom layout either; the preset rule is judged first' })
no('an unknown key in a layout', 'unknown key "name"', { padSetup: diag((_, s) => { s.layouts.diag2.name = 'X' }) })
ok('version written as 1.0', { padSetup: respell(diagText, '{"version":1,', '{"version":1.0,') },
  { note: 'the readers judge the number, not how it is written' })
ok('a custom layout in game.json that the file leaves out', { gameLayouts: [DIAG2, PLUS2] },
  { note: 'Play lays out plus2 the automatic way' })

// --- steps
no('four steps', 'steps must be a list of 1 to 3 steps', { padSetup: setup('diag2', [S1, S2, S2, S3]) })
no('no steps', 'steps must be a list of 1 to 3 steps', { padSetup: setup('diag2', []) })
no('an unknown key in a step', 'unknown key "note"', { padSetup: diag(st => { st[0].note = 'x' }) })
no('feet in a step that is not the last', 'feet belongs only in the last step', { padSetup: diag(st => { st[1].feet = [[1, 1, 0], [5, 1, 1]] }) })
no('the last step without feet', 'feet must list one', { padSetup: diag(st => { delete st[2].feet }) })

// --- text
no('text is empty', 'text must hold 1 to 32 languages', { padSetup: diag(st => { st[0].text = {} }) })
const LANGS = ['en', 'ja', 'ko', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'hi', 'th', 'vi', 'id', 'ms', 'tr', 'pl', 'nl', 'sv', 'da', 'fi', 'nb', 'cs', 'hu', 'ro', 'el', 'he', 'uk', 'bg', 'hr', 'sk', 'sl', 'lt']
const withText = (text) => setup('diag2', [{ ...clone(S3), text }])
const many = (n) => Object.fromEntries(LANGS.slice(0, n).map(tag => [tag, { title: 'Stand', body: 'Stand on your piece.' }]))
ok('32 languages', { padSetup: withText(many(32)) })
no('33 languages', 'text must hold 1 to 32 languages', { padSetup: withText(many(33)) })
no('a tag that is not a language tag', 'not a language tag', { padSetup: withText({ en_US: { title: 'Stand', body: 'Stand on your piece.' } }) })
no('two tags that differ only in case', 'listed twice', { padSetup: withText({ en: { title: 'Stand', body: 'Stand.' }, EN: { title: 'Stand', body: 'Stand.' } }) })
no('an unknown key in a text', 'unknown key "subtitle"', { padSetup: withText({ en: { title: 'Stand', body: 'Stand.', subtitle: 'x' } }) })
no('a text without body', 'body must be 1 to 120 characters', { padSetup: withText({ en: { title: 'Stand' } }) })
const cjk = (n) => '站'.repeat(n)
const ascii = (n) => 'a'.repeat(n)
ok('title of 24 characters (CJK)', { padSetup: withText({ 'zh-Hant': { title: cjk(24), body: '站上去。' } }) })
no('title of 25 characters (CJK)', 'title must be 1 to 24 characters', { padSetup: withText({ 'zh-Hant': { title: cjk(25), body: '站上去。' } }) })
ok('body of 120 characters (ASCII)', { padSetup: withText({ en: { title: 'Stand', body: ascii(120) } }) })
no('body of 121 characters (ASCII)', 'body must be 1 to 120 characters', { padSetup: withText({ en: { title: 'Stand', body: ascii(121) } }) })
no('title is empty', 'title must be 1 to 24 characters', { padSetup: withText({ en: { title: '', body: 'Stand.' } }) })
no('title is only spaces', 'title must be 1 to 24 characters', { padSetup: withText({ en: { title: '   ', body: 'Stand.' } }) })
no('title is only U+0085 (next line), which is white space', 'title must be 1 to 24 characters', { padSetup: withText({ en: { title: '\u0085', body: 'Stand.' } }) },
  { note: 'JavaScript\'s String.trim() keeps U+0085' })
ok('title is only U+FEFF, which is not white space', { padSetup: withText({ en: { title: '\uFEFF', body: 'Stand.' } }) },
  { note: 'String.trim() in JavaScript and Dart strips U+FEFF, which has no White_Space property' })
ok('control characters and line breaks in a text', { padSetup: withText({ en: { title: 'Stand\nup', body: 'Line one.\nLine two.\r\nA tab\there, then \u0001, \u001F and \u007F.' } }) })
no('title of 24 letters, each with a combining mark: 48 code points', 'title must be 1 to 24 characters', { padSetup: withText({ en: { title: 'x\u0301'.repeat(24), body: 'Stand.' } }) },
  { note: '24 grapheme clusters; x and U+0301 have no precomposed form, so NFC would not shorten it either' })
no('title of 26 code points that NFC would make 13 (e and U+0301)', 'title must be 1 to 24 characters', { padSetup: withText({ en: { title: 'e\u0301'.repeat(13), body: 'Stand.' } }) },
  { note: 'the readers do not normalise: with NFC this would be 13 \u00e9 and pass' })

// Each kind at the limit, and one code point over. The extra code point joins the last cluster,
// so a reader counting grapheme clusters would count no more characters.
const codePoints = (s) => [...s].length
const KINDS = [
  // Khmer ka, coeng, ka: one stacked letter of three code points.
  ['Khmer stacked letters', 'km', '\u1780\u17d2\u1780', '\u17d2'],
  ['letters with a combining mark', 'en', 'x\u0301', '\u0301'],
  // Woman, ZWJ, heart, VS16, ZWJ, man: one emoji of six code points, two of them outside the BMP.
  ['ZWJ emoji', 'en', '\u{1F469}\u200d\u2764\ufe0f\u200d\u{1F468}', '\u200d'],
]
for (const [kind, tag, unit, extra] of KINDS) {
  for (const [field, max] of [['title', 24], ['body', 120]]) {
    const n = max / codePoints(unit)
    const exact = unit.repeat(n)
    if (!Number.isInteger(n) || codePoints(exact) !== max || codePoints(exact + extra) !== max + 1) throw new Error(`${kind}: not ${max} code points`)
    const entry = (s) => field === 'title' ? { title: s, body: 'Stand.' } : { title: 'Stand', body: s }
    ok(`${field} of ${max} code points: ${n} ${kind}`, { padSetup: withText({ [tag]: entry(exact) }) })
    no(`${field} of ${max + 1} code points: ${n} ${kind} and one more code point that joins the last`, `${field} must be 1 to ${max} characters`, { padSetup: withText({ [tag]: entry(exact + extra) }) })
  }
}

// Stacked letters as the row 4 review wrote them: one step's zh-Hant text, each cluster repeated
// to the limit in clusters, so a grapheme count passes them.
const repeated = (field, cluster, n) => setup('diag2', [{ ...clone(S3), text: { ...T3, 'zh-Hant': { ...T3['zh-Hant'], [field]: cluster.repeat(n) } } }])
for (const [kind, cluster, field, n] of [
  ['Khmer \u1780\u17d2\u1780', '\u1780\u17d2\u1780', 'title', 24],
  ['Myanmar \u1019\u1039\u1019', '\u1019\u1039\u1019', 'body', 120],
  ['a with U+1AD0 (a Unicode 17 combining mark)', 'a\u1ad0', 'title', 24],
  ['Devanagari \u0915\u094d\u0937', '\u0915\u094d\u0937', 'body', 120],
]) {
  const max = field === 'title' ? 24 : 120
  no(`${kind} \u00d7${n} as a ${field}: ${codePoints(cluster.repeat(n))} code points`, `${field} must be 1 to ${max} characters`, { padSetup: repeated(field, cluster, n) },
    { note: `${n} grapheme clusters, which a segmenter on an older Unicode version may count as more` })
}

// A lone surrogate reaches a reader only as a \u escape: its raw bytes are not UTF-8, and
// JSON.stringify and jsonEncode write one as an escape too. So these files are text.
const escapedText = (title, body) => respell(respell(JSON.stringify(withText({ en: { title: 'TITLE', body: 'BODY' } })), '"TITLE"', `"${title}"`), '"BODY"', `"${body}"`)
no('a title with a lone high surrogate, written \\ud83d', 'title has a lone surrogate', { padSetup: escapedText('Stand \\ud83d', 'Stand.') })
no('a body with a lone low surrogate, written \\ude00', 'body has a lone surrogate', { padSetup: escapedText('Stand', '\\ude00 on your piece.') })
no('a title with a low surrogate before a high one', 'title has a lone surrogate', { padSetup: escapedText('\\ude00\\ud83d', 'Stand.') },
  { note: 'two surrogates in the wrong order are two lone ones, not a pair' })
ok('a title of 24 emoji written as \\u escape pairs: 24 code points, 48 UTF-16 units', { padSetup: escapedText('\\ud83d\\ude00'.repeat(24), 'Stand.') },
  { note: 'a pair written as two escapes is one code point' })
no('a title of 30 letters and a lone high surrogate, written \\ud800', 'title has a lone surrogate', { padSetup: escapedText(`${'a'.repeat(30)}\\ud800`, 'Stand.') },
  { note: 'also over 24 code points: the lone surrogate is judged first' })
no('a body of 130 letters and a lone low surrogate, written \\ude00', 'body has a lone surrogate', { padSetup: escapedText('Stand', `${'a'.repeat(130)}\\ude00`) },
  { note: 'also over 120 code points: the lone surrogate is judged first' })

// --- pieces and tiles
no('turn 91', 'turn must be a whole number from -90 to 90', { padSetup: diag(st => { st[1].pieces[0].turn = 91 }) })
no('turn -91', 'turn must be a whole number from -90 to 90', { padSetup: diag(st => { st[1].pieces[0].turn = -91 }) })
no('turn 45.5', 'turn must be a whole number from -90 to 90', { padSetup: diag(st => { st[1].pieces[0].turn = 45.5 }) })
no('turn null', 'turn must be a whole number from -90 to 90', { padSetup: diag(st => { st[1].pieces[0].turn = null }) })
ok('turn written as 45.0 (a whole number)', { padSetup: respell(diagText, '"turn":45', '"turn":45.0') },
  { note: 'a JSON reader that keeps 45.0 as a double must judge the value, as the readers already do for formatVersion' })
ok('turn -90 and 90', { gameLayouts: [SOLO4], padSetup: setup('solo4', [{ text: TX, pieces: [
  { at: [0, 0], turn: -90, tiles: { 1: [0, 0] } }, { at: [3, 0], turn: 90, tiles: { 3: [0, 0] } },
  { at: [0, 3], turn: -90, tiles: { 7: [0, 0] } }, { at: [3, 3], turn: 90, tiles: { 9: [0, 0] } },
], feet: [[0, 0, 0], [3, 0, 1], [0, 3, 2], [3, 3, 3]] }]) })
no('tile key b4', 'unknown tile "b4"', { padSetup: diag(st => { const t = st[0].pieces[1].tiles; t.b4 = t.b1; delete t.b1 }) })
no('the same tile twice in one step', 'tile 5 is in pieces 1 and 2', { padSetup: diag(st => { const t = st[0].pieces[1].tiles; t[5] = t.b1; delete t.b1 }) })
no('two tiles of a piece on the same cell', 'on the same cell', { padSetup: diag(st => { st[0].pieces[1].tiles[8] = [0, -1] }) })
no('a piece with no tile at [0, 0]', 'no tile at [0, 0]', { padSetup: diag(st => { st[0].pieces[1].tiles.b1 = [2, 2] }) })
no('an unknown key in a piece', 'unknown key "rotate"', { padSetup: diag(st => { st[0].pieces[0].rotate = 45 }) })
no('no pieces', 'pieces must be a list of 1 to 12 pieces', { padSetup: diag(st => { st[0].pieces = [] }) })
no('a piece with no tiles', 'tiles must hold 1 to 9 tiles', { padSetup: diag(st => { st[0].pieces[1].tiles = {} }) })
no('at with one number', 'at must be [x, y]', { padSetup: diag(st => { st[0].pieces[0].at = [1] }) })
no('an offset of 4', 'offset must be two whole numbers from -3 to 3', { padSetup: diag(st => { st[0].pieces[1].tiles[8] = [0, 4] }) })
no('an offset of 0.5', 'offset must be two whole numbers from -3 to 3', { padSetup: diag(st => { st[0].pieces[1].tiles[8] = [0, 0.5] }) })
ok('a tile offset written as [0.0, -1.0]', { padSetup: respell(diagText, '"3":[0,-1]', '"3":[0.0,-1.0]') })

const BAR1 = { id: 'bar1', groups: [{ cells: { a: 1, b: 7 } }] }
const BAR = { 1: [-3, 0], 2: [-2, 0], 3: [-1, 0], 5: [0, 0], 4: [1, 0], 6: [2, 0], 7: [3, 0] }
ok('offsets from -3 to 3', { gameLayouts: [BAR1], padSetup: setup('bar1', [{ text: TX, pieces: [{ at: [3, 0], tiles: BAR }], feet: [[3, 0, 0]] }]) })
no('offset 4 in a joined piece', 'offset must be two whole numbers from -3 to 3', { gameLayouts: [BAR1], padSetup: setup('bar1', [{ text: TX, pieces: [{ at: [3, 0], tiles: { ...BAR, 8: [4, 0] } }], feet: [[3, 0, 0]] }]) })
no('ten tiles in a piece', 'tiles must hold 1 to 9 tiles', { gameLayouts: [ROWS2], padSetup: setup('rows2', [
  { text: TX, pieces: [{ at: [1, 1], tiles: { ...GRID, b1: [2, 0] } }], feet: [[1, 0, 0], [1, 2, 1]] },
]) })

const SOLO8 = { id: 'solo8x', groups: [1, 2, 3, 4, 6, 7, 8, 9].map(cell => ({ cells: { step: cell } })) }
const keys12 = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'b1', 'b2', 'b3']
const spread = keys12.map((key, i) => ({ at: [(i % 4) * 2, Math.floor(i / 4) * 2], tiles: { [key]: [0, 0] } }))
const soloLast = [1, 2, 3, 4, 6, 7, 8, 9].map((cell, i) => ({ at: [(i % 4) * 2, Math.floor(i / 4) * 2], tiles: { [cell]: [0, 0] } }))
const soloFeet = soloLast.map((p, i) => [p.at[0], p.at[1], i])
ok('12 pieces in a step', { gameLayouts: [SOLO8], padSetup: setup('solo8x', [{ text: TX, pieces: spread }, { text: TX, pieces: soloLast, feet: soloFeet }]) })
no('13 pieces in a step', 'pieces must be a list of 1 to 12 pieces', { gameLayouts: [SOLO8], padSetup: setup('solo8x', [{ text: TX, pieces: [...spread, { at: [8, 6], tiles: { 1: [0, 0] } }] }, { text: TX, pieces: soloLast, feet: soloFeet }]) },
  { note: 'a 13th piece has to repeat a tile, so the length of pieces is judged before the pieces' })

const CORNERS2 = { id: 'corners2', groups: [{ cells: { step: 1 } }, { cells: { step: 9 } }] }
const corners = (a, b, feet) => ({ gameLayouts: [CORNERS2], padSetup: setup('corners2', [{ text: TX, pieces: [{ at: a, tiles: { 1: [0, 0] } }, { at: b, tiles: { 9: [0, 0] } }], feet }]) })
ok('at on the edges of the floor (x -6 and 12, y -6 and 8)', corners([-6, -6], [12, 8], [[-6, -6, 0], [12, 8, 1]]))
no('at x -6.01', 'x must be from -6 to 12', corners([-6.01, -6], [12, 8], [[-6, -6, 0], [12, 8, 1]]))
no('at x 12.01', 'x must be from -6 to 12', corners([-6, -6], [12.01, 8], [[-6, -6, 0], [12, 8, 1]]))
no('at y -6.01', 'y must be from -6 to 8', corners([-6, -6.01], [12, 8], [[-6, -6, 0], [12, 8, 1]]))
no('at y 8.01', 'y must be from -6 to 8', corners([-6, -6], [12, 8.01], [[-6, -6, 0], [12, 8, 1]]))
ok('at with two decimals', corners([1.25, 0], [4, 0.05], [[1.25, 0, 0], [4, 0.05, 1]]))
no('at with three decimals', 'at has more than two decimals', corners([1.255, 0], [4, 0], [[1.25, 0, 0], [4, 0, 1]]))
const spelt = JSON.stringify(corners([3, 3], [0, 0], [[3, 3, 0], [0, 0, 1]]).padSetup)
ok('at written as 3.000, 3e0 and -0', { gameLayouts: [CORNERS2], padSetup: respell(respell(spelt, '"at":[3,3]', '"at":[3.000,3e0]'), '"at":[0,0]', '"at":[-0,-0]') })
no('at x 1e17, a whole number far off the floor', 'x must be from -6 to 12', { padSetup: diag(st => { st[0].pieces = [{ at: [1e17, 1], tiles: PA }] }) },
  { note: 'the range is judged before the decimals, where Dart\'s round() would saturate; the piece is alone in its step, so no reader measures a tile that far off' })

// --- the last step
no('a group split over two pieces', 'group 1 is split across pieces', { padSetup: diag(st => {
  st[2].pieces = [st[2].pieces[0], { at: [5, 1], turn: 45, tiles: { 2: [0, -1], 4: [-1, 0], b1: [0, 0] } }, { at: [8, 1], turn: 45, tiles: { 6: [0, 0], 8: [0, 1] } }]
}) })
no('a piece not joined edge to edge in the last step', 'piece 1: its tiles are not all joined', { padSetup: diag(st => { st[2].pieces[0].tiles[9] = [2, 0] }) })
ok('a piece not joined in a step before the last', { padSetup: diag(st => { st[0].pieces[0].tiles[9] = [2, 0]; st[0].pieces[1].at = [6, 1] }) })
no('the last step misses a cell', 'cell 8 of group 1 is missing', { padSetup: diag(st => { delete st[2].pieces[1].tiles[8] }) })
no('feet for one group only', 'feet must list one', { padSetup: diag(st => { st[2].feet = [[1, 1, 0]] }) })
no('feet not on its own piece', 'the feet of group 1 are not on its piece', { padSetup: diag(st => { st[2].feet = [[1, 1, 0], [1, 1, 1]] }) })
const eachGroup = 'feet must list one [x, y, group] for each of the 2 groups'
const leftOut = 'group 1 is left without feet, so this also breaks one feet for each group; the reason for either rule holds the phrase'
no('two feet for one group', eachGroup, { padSetup: diag(st => { st[2].feet = [[1, 1, 0], [1, 1, 0]] }) }, { note: leftOut })
no('feet with a group number that is not a group', eachGroup, { padSetup: diag(st => { st[2].feet = [[1, 1, 0], [5, 1, 2]] }) }, { note: leftOut })
ok('a feet group number written as 1.0', { padSetup: respell(diagText, '[5,1,1]]', '[5,1,1.0]]') })
no('feet with three decimals', 'has more than two decimals', { padSetup: diag(st => { st[2].feet = [[1.005, 1, 0], [5, 1, 1]] }) })
no('feet outside the floor', 'x must be from -6 to 12', corners([-6, -6], [12, 8], [[-6, -6, 0], [12.3, 8, 1]]))
no('a piece in the last step with no cell of any group', 'piece 3 holds no cell of any group', { padSetup: diag(st => { st[2].pieces.push({ at: [3, 4], tiles: { b2: [0, 0] } }) }) })
no('pieces overlap in a step before the last', 'pieces 1 and 2 overlap', { padSetup: diag(st => { st[0].pieces[1].at = [3, 1] }) })

// Two bars of three, one above the other: they touch at 0 and overlap once both turn 45.
const BARS2 = { id: 'bars2', groups: [{ cells: { left: 1, front: 2, right: 3 } }, { cells: { left: 7, back: 8, right: 9 } }] }
const bars = (turn, a = [1, 0], b = [1, 1]) => ({ gameLayouts: [BARS2], padSetup: setup('bars2', [{ text: TX, pieces: [
  { at: a, turn, tiles: { 1: [-1, 0], 2: [0, 0], 3: [1, 0] } },
  { at: b, turn, tiles: { 7: [-1, 0], 8: [0, 0], 9: [1, 0] } },
], feet: [[a[0], a[1], 0], [b[0], b[1], 1]] }]) })
ok('two pieces that touch along an edge (turn 0)', bars(0))
no('two pieces that overlap once turned 45°', 'pieces 1 and 2 overlap', bars(45))
ok('two pieces that touch along an edge (both turned 90°)', bars(90, [0, 0], [1, 0]),
  { note: 'cos 90° is not exactly 0 in floating point; touching edges must still not count as an overlap' })

// A corner of a piece turned 80° pokes 3.05e-6 deep into a piece that is not turned, over an area
// of 2.7e-11. In a step before the last, so the last step can be right.
no('a corner 3.05e-6 deep into another piece (area 2.7e-11)', 'pieces 1 and 2 overlap', { gameLayouts: [CORNERS2], padSetup: setup('corners2', [
  { text: TX, pieces: [{ at: [1, 2], turn: 80, tiles: { 2: [0, 0], 3: [-1, -3] } }, { at: [4.86, 0.9], tiles: { 4: [0, 0] } }] },
  { text: TX, pieces: [{ at: [0, 0], tiles: { 1: [0, 0] } }, { at: [3, 0], tiles: { 9: [0, 0] } }], feet: [[0, 0, 0], [3, 0, 1]] },
]) }, { note: 'the overlap tolerance is a depth: an area test would call this a touch' })
ok('feet 1.29e-6 inside the outline of a piece turned -53°', { gameLayouts: [CORNERS2], padSetup: setup('corners2', [{ text: TX, pieces: [
  { at: [0, 0], turn: -53, tiles: { 1: [0, 0] } }, { at: [3, 0], tiles: { 9: [0, 0] } },
], feet: [[0.4, 0.3, 0], [3, 0, 1]] }]) }, { note: 'probes along the floor\'s diagonals instead of the piece\'s would leave the tile' })

// The pivot and the direction: a two-tile piece turned 90° about its [0, 0] tile puts tile 2 at
// [0, 1] (clockwise, y away from the phone). Turning about the middle of the piece, or the other
// way, puts it elsewhere.
const PAIR1 = { id: 'pair1', groups: [{ cells: { a: 1, b: 2 } }] }
const pair = (turn, foot) => ({ gameLayouts: [PAIR1], padSetup: setup('pair1', [{ text: TX, pieces: [{ at: [0, 0], turn, tiles: { 1: [0, 0], 2: [1, 0] } }], feet: [[...foot, 0]] }]) })
ok('turn 90 about the [0, 0] tile puts tile 2 at [0, 1]', pair(90, [0, 1]), { note: 'pins the point a piece turns about and the direction of a positive turn' })
no('turn 90: tile 2 is not at [0, -1] (that would be anticlockwise)', 'the feet of group 0 are not on its piece', pair(90, [0, -1]), { note: 'pins the direction of a positive turn' })
no('turn 90: tile 2 is not left at [1, 0]', 'the feet of group 0 are not on its piece', pair(90, [1, 0]), { note: 'pins the point a piece turns about' })
ok('feet on the edge between two tiles of its piece', pair(0, [0.5, 0]), { note: 'the piece is the union of its tiles, so an edge inside it is on the piece; only the outline is refused' })
no('feet on the outline of its piece', 'the feet of group 0 are not on its piece', pair(0, [1.5, 0]))

// Where a reason has a place (layout, step, piece, tile, text, feet) right before the phrase,
// the phrase is extended to hold it, so every reader names the same place.
const PLACE = /^layout [a-z0-9_-]+( step \d+( piece \d+( tile \S+)?| text \S+| feet \d+)?)?(: at: |: | )$/
for (const v of vectors) {
  const raw = v.padSetup === null ? null : typeof v.padSetup === 'string' ? v.padSetup : JSON.stringify(v.padSetup)
  const r = validatePadSetup({ manifest: v.manifest, gameLayouts: v.gameLayouts ?? undefined, padSetup: raw })
  if (v.expect === 'ok') {
    if (!r.ok) throw new Error(`${v.name}: ${r.reason}`)
    continue
  }
  if (r.ok || !r.reason.includes(v.expect.reasonContains)) throw new Error(`${v.name}: ${JSON.stringify(r)}`)
  const start = r.reason.indexOf('layout ')
  const at = r.reason.indexOf(v.expect.reasonContains)
  if (start >= 0 && start < at && PLACE.test(r.reason.slice(start, at))) v.expect.reasonContains = r.reason.slice(start, at) + v.expect.reasonContains
}
const head = {
  about: [
    'Shared test vectors for pad-setup.json and the manifest fields minPlay, formatVersion and padSetup. Studio (test/pad-setup.test.mjs) and Play judge every vector; Plaza copies the file and pins its sha256.',
    'manifest holds only the fields the rules read: formatVersion, minPlay, padSetup and the paths of files.',
    'gameLayouts is pad.layouts of game.json: a preset as its name, a custom layout as { id, groups }. null means game.json has no pad.',
    'padSetup is the file: a string is its text as written (encode as UTF-8), for where the spelling matters (a byte order mark, a key twice, a lone surrogate written as a \\u escape, a number written 1.0, 3e0 or -0, which the readers judge by its value); null means the package has no such file; any other value is the JSON value of the file, written out with JSON.stringify or jsonEncode.',
    'A manifest without padSetup means pad-setup.json is not read, even when the package has it.',
    'expect is "ok", or { code, reasonContains }: the reject code and a piece of the reason that is the same in every reader. Each refused vector breaks one rule; where a change cannot help breaking two, a note says so, and either reasonContains is in the reason for both or the note names the rule judged first.',
    'In reasons, steps, pieces and feet count from 1; a group is its index in the layout\'s groups, from 0, as in feet.',
    'Characters in title and body are Unicode code points of the text as written: no NFC, no trimming. Not grapheme clusters: a segmenter follows its Unicode version, and readers on different versions count stacked letters such as Khmer ក្ក (three code points) differently. Not UTF-16 units either: an emoji outside the BMP is one code point.',
    'A title or body with a lone surrogate (U+D800 to U+DFFF not in a high-then-low pair, so not well-formed UTF-16) is refused, before its length is judged: a title or body that has one and is also over its limit is refused for the lone surrogate. One can only arrive as a \\u escape, so those vectors are strings.',
    'A title or body is empty when every character in it has the Unicode White_Space property, which takes in U+0085 and leaves out U+FEFF. String.trim() in JavaScript or Dart is not that set.',
  ],
  playFeatures: { padSetup: '1.1.0' },
  tolerances: {
    overlap: 1e-9,
    footProbe: 1e-6,
    measures: {
      overlap: 'Depth, not area. Two pieces overlap when a tile of one and a tile of the other go deeper into each other than this along every separating axis (the edge directions of the two tiles, as turned). Tiles that touch, or meet by no more than this, do not overlap.',
      footProbe: 'Distance. The feet point is moved this far along each of the four diagonals of its piece\'s own frame, turned with the piece; it is on the piece when each of the four moved points is on a tile of the piece, edges included. A point on an edge between two of its tiles is on the piece; a point on its outline is not.',
    },
  },
}
const lines = ['{']
lines.push(`  "about": [\n${head.about.map(a => `    ${JSON.stringify(a)}`).join(',\n')}\n  ],`)
lines.push(`  "playFeatures": ${JSON.stringify(head.playFeatures)},`)
lines.push(`  "tolerances": ${JSON.stringify(head.tolerances, null, 2).replaceAll('\n', '\n  ')},`)
lines.push(`  "vectors": [\n${vectors.map(v => `    ${JSON.stringify(v)}`).join(',\n')}\n  ]`)
lines.push('}')
// Characters that editors and line readers take for a line break, or do not show, are written as
// escapes: the same JSON value, a file that reads one vector per line.
const escaped = (json) => json.replace(/[\u007f-\u009f\u0300-\u036f\u200b-\u200f\u2028\u2029\ufe00-\ufe0f\ufeff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
writeFileSync(out, escaped(`${lines.join('\n')}\n`))
console.log(vectors.length, vectors.filter(v => v.expect === 'ok').length)
