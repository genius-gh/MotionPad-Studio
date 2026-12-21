import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { LANGS, MENU_TEXT, STRINGS, charactersFor, pickLanguage } from '../src/strings.js'
import { W } from '../src/core/params.js'
import { RESULTS, plusTiles } from '../src/render/scene.js'

const root = new URL('../', import.meta.url)
const font = JSON.parse(readFileSync(new URL('public/assets/font.json', root), 'utf8'))
const game = JSON.parse(readFileSync(new URL('game.json', root), 'utf8'))

// The shape of a table: its keys, the length of every list, the type of every leaf.
const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v)
// Width as assets.js measures it: the glyph advances at `size` pixels of text height.
const width = (lang, str, size) => [...str].reduce((w, ch) => w + font.pages[lang].glyphs[ch][4], 0) * (size / font.size)
// The room right of results column i on the text row centred at y, its height the glyph cells as
// assets.js draws them: up to the next column less a 40 px gap, so two columns do not read as one
// line; for the last column, up to the first tile of the right-hand plus picture that the row's
// height meets, else the safe band.
function roomRight(i, y) {
  if (i < RESULTS.x.length - 1) return RESULTS.x[i + 1] - RESULTS.x[i] - 40
  const k = RESULTS.size / font.size
  const top = y + RESULTS.size * 0.36 - font.baseline * k
  const bottom = top + font.cell * k
  const { pad } = RESULTS
  const edges = plusTiles(pad.x[1], pad.y, pad.tile).filter(([, , ty]) => ty < bottom && ty + pad.tile > top).map(([, tx]) => tx)
  return Math.min(W - 70, ...edges) - RESULTS.x[i]
}

test('the four languages have the same strings and game.json declares exactly them', () => {
  assert.deepEqual([...game.languages].sort(), [...LANGS].sort())
  for (const lang of LANGS) {
    assert.deepEqual(shape(STRINGS[lang]), shape(STRINGS.en), `STRINGS ${lang}`)
    assert.deepEqual(shape(MENU_TEXT[lang]), shape(MENU_TEXT.en), `MENU_TEXT ${lang}`)
    assert.equal(typeof MENU_TEXT[lang].captainNow(2), 'string')
    assert.ok(MENU_TEXT[lang].captainNow(2).includes('2'))
  }
})

test('each language has its own glyph page holding every character its strings and numbers use', () => {
  for (const lang of LANGS) {
    const page = font.pages[lang]
    assert.ok(page, lang)
    assert.ok(existsSync(new URL(`public/${page.file}`, root)), page.file)
    // MotionPad.assets.url throws for anything but a lower-case package path.
    assert.match(page.file, /^[a-z0-9_-][a-z0-9_./-]*$/)
    const missing = charactersFor(lang).filter((ch) => !page.glyphs[ch])
    assert.deepEqual(missing, [], lang)
    for (const ch of '0123456789+x ') assert.ok(page.glyphs[ch], `${lang} ${ch}`)
  }
})

test('the shown language: the app\'s first, then the browser\'s list, else English', () => {
  assert.equal(pickLanguage('ja', ['zh-TW']), 'ja')
  assert.equal(pickLanguage('zh-Hant', []), 'zh-Hant')
  assert.equal(pickLanguage('zh-Hans', ['zh-TW']), 'zh-Hans')
  assert.equal(pickLanguage('ko', ['zh-TW']), 'en', 'a language the game lacks shows English, not the browser\'s')
  assert.equal(pickLanguage(null, ['ko-KR', 'ja-JP', 'en']), 'ja', 'the first one the game has')
  assert.equal(pickLanguage(null, ['zh-TW']), 'zh-Hant')
  assert.equal(pickLanguage(null, ['zh-HK']), 'zh-Hant')
  assert.equal(pickLanguage(null, ['zh-MO']), 'zh-Hant')
  assert.equal(pickLanguage(null, ['zh-Hant-CN']), 'zh-Hant')
  assert.equal(pickLanguage(null, ['zh-Hans-TW']), 'zh-Hans')
  assert.equal(pickLanguage(null, ['zh_CN']), 'zh-Hans')
  assert.equal(pickLanguage(null, ['zh']), 'zh-Hans')
  assert.equal(pickLanguage(null, ['en-GB']), 'en')
  assert.equal(pickLanguage(null, ['fr-FR', 'de']), 'en')
  assert.equal(pickLanguage(null, []), 'en')
  assert.equal(pickLanguage(undefined), 'en')
})

test('canvas text fits its place in every language', () => {
  for (const lang of LANGS) {
    const S = STRINGS[lang]
    const fits = (str, size, room, where) => assert.ok(width(lang, str, size) <= room, `${lang} ${where}: "${str}" is ${Math.round(width(lang, str, size))} of ${room}`)
    fits(S.title, 190, W - 140, 'title')
    fits(S.subtitle, 52, W - 140, 'subtitle')
    for (const line of S.stages) { fits(line, 84, W - 140, 'stage banner'); fits(line, 30, 560, 'top band') }
    // The name beside the plus picture in a player's panel (610 wide, the plus 176 from its right).
    for (const name of [S.p0, S.p1, S.helper]) fits(name, 42, 610 - 88 - 186, 'panel name')
    fits(S.helper, 30, 300, 'helper label')
    fits(`${S.score} 99999`, 58, 560, 'score')
    for (const line of Object.values(S.lines)) fits(line, 46, 560, 'bonus line')
    fits(S.clear, 96, 1000, 'clear')
    fits(S.resultsTitle, 110, W - 140, 'results title')
    for (const rank of S.ranks) fits(rank, 84, W - 140, 'rank')
    fits(`${S.total} 99999`, 84, W - 140, 'total')
    // A column per stage the run cleared: column i shows stage i or, in a run started later, a
    // later one. A seat whose hero is on the right puts its plus picture beside the last column.
    for (const i of RESULTS.x.keys()) {
      for (const name of S.stageNames.slice(i)) fits(name, RESULTS.size, roomRight(i, RESULTS.nameY), `results column ${i + 1} stage name`)
      fits(`${S.stars} 99   999${S.seconds}`, RESULTS.size, roomRight(i, RESULTS.lineY), `results column ${i + 1} stars line`)
    }
    fits(S.guided, 48, W - 140, 'guide line')
    fits(S.boss, 34, W - (W + 520) / 2 - 24 - 70, 'boss name')
    // Prompt boxes grow with their text; with their icons they must stay inside the safe band.
    for (const [line, icons] of [[S.walk, 2], [S.jump, 1], [S.attack, 1], [S.team, 1], [S.revive, 1], [S.plate, 0], [S.shield, 1]]) fits(line, 34, W - 140 - 80 - icons * 62, 'prompt')
  }
})

test('no wording the listing rules keep out of player-facing text', () => {
  const texts = JSON.stringify([STRINGS, Object.values(MENU_TEXT).map((t) => ({ ...t, captainNow: t.captainNow(1) })), JSON.parse(readFileSync(new URL('listing.json', root), 'utf8'))])
  for (const word of ['失敗', '失败', '健康', '親子', '亲子', '小朋友', '子ども', '子供', 'child', 'kid', 'parent']) assert.ok(!texts.toLowerCase().includes(word), word)
})
