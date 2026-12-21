import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SECTIONS, coachLines } from '../src/logic.js'
import { DEFAULT_LANGUAGE, HTML_KEYS, LANGUAGES, STRINGS, chooseLanguage, coachText, pickLanguage } from '../src/strings.js'

/** Every text of one language, functions called with sample values, as [key, text] pairs. */
function texts(table) {
  const out = []
  const walk = (key, value) => {
    if (typeof value === 'string') out.push([key, value])
    else if (typeof value === 'function') out.push([key, value(2, 'S')])
    else for (const [k, v] of Object.entries(value)) walk(`${key}.${k}`, v)
  }
  for (const [key, value] of Object.entries(table)) if (key !== 'font') walk(key, value)
  return out
}

test('the four languages are the ones game.json declares, and each has every text', () => {
  const game = JSON.parse(readFileSync(new URL('../game.json', import.meta.url), 'utf8'))
  assert.deepEqual([...game.languages].sort(), [...LANGUAGES].sort())
  assert.deepEqual(Object.keys(STRINGS).sort(), [...LANGUAGES].sort())
  const keys = texts(STRINGS['zh-Hant']).map(([k]) => k)
  for (const lang of LANGUAGES) {
    assert.deepEqual(texts(STRINGS[lang]).map(([k]) => k), keys, lang)
    for (const [key, text] of texts(STRINGS[lang])) assert.ok(text.trim().length > 0, `${lang} ${key}`)
    for (const s of SECTIONS) assert.ok(STRINGS[lang].sections[s.id], `${lang} section ${s.id}`)
  }
})

test('only the entries set as HTML carry markup', () => {
  for (const lang of LANGUAGES) {
    for (const [key, text] of texts(STRINGS[lang])) {
      if (!HTML_KEYS.includes(key.split('.')[0])) assert.doesNotMatch(text, /[<>&]/, `${lang} ${key}`)
    }
  }
})

test('no text names a cell by number or uses a word kept out of player-facing text', () => {
  const cellNumber = [/[1-9]\s*(?:號|号)/, /第\s*[1-9]\s*(?:格|マス)/, /(?<![㐀-鿿])格\s*[1-9]/, /\b(?:cell|tile|square)\s*#?\s*[1-9]/i, /[1-9]\s*番の?マス/]
  const words = /失敗|失败|健康|親子|亲子|小朋友|子ども|子供|\bchild|\bkid|\bparent/i
  for (const lang of LANGUAGES) {
    for (const [key, text] of texts(STRINGS[lang])) {
      for (const re of cellNumber) assert.doesNotMatch(text, re, `${lang} ${key}`)
      assert.doesNotMatch(text, words, `${lang} ${key}`)
    }
  }
})

test('each results tip is its own advice in every language', () => {
  const cases = {
    early: { perfect: 60, good: 10, miss: 27, early: 8, late: 2 },
    late: { perfect: 60, good: 10, miss: 27, early: 1, late: 9 },
    home: { perfect: 50, good: 2, miss: 45, early: 1, late: 1 },
    beat: { perfect: 85, good: 2, miss: 10, early: 1, late: 1 },
  }
  const pinned = {
    'zh-Hant': { early: '步子偏早：等光圈收到最小再踩', late: '步子偏晚：光圈快收完就出腳', home: '踩完回到休息格，下一拍更好接', beat: '跟著鼓點踩，光圈收到最小就是拍點' },
    en: { early: 'Stepping early: wait for the smallest ring', late: 'Stepping late: move as the ring closes in', home: 'After each step, go back to the rest square', beat: 'Step with the drums: the smallest ring is the beat' },
  }
  // The words that carry each tip, one per language, so a swap in any language shows.
  const words = {
    early: { 'zh-Hant': '偏早', 'zh-Hans': '偏早', en: 'early', ja: '早め' },
    late: { 'zh-Hant': '偏晚', 'zh-Hans': '偏晚', en: 'late', ja: '遅め' },
    home: { 'zh-Hant': '休息格', 'zh-Hans': '休息格', en: 'rest square', ja: '休憩マス' },
    beat: { 'zh-Hant': '鼓點', 'zh-Hans': '鼓点', en: 'drums', ja: 'ドラム' },
  }
  for (const lang of LANGUAGES) assert.deepEqual(Object.keys(STRINGS[lang].tips).sort(), Object.keys(cases).sort(), lang)
  for (const [key, counts] of Object.entries(cases)) {
    const coach = coachLines(counts, 97)
    assert.equal(coach.tip, key)
    for (const lang of LANGUAGES) {
      const { tip } = coachText(STRINGS[lang], coach)
      if (pinned[lang]) assert.equal(tip, pinned[lang][key], `${lang} ${key}`)
      for (const [other, word] of Object.entries(words)) {
        assert.equal(tip.includes(word[lang]), other === key, `${lang} ${key}: ${tip}`)
      }
    }
  }
})

test('the goal line keeps the count and the rank in their places; the top rank has its own line', () => {
  const near = coachLines({ perfect: 80, good: 0, miss: 17, early: 0, late: 0 }, 97)
  const far = coachLines({ perfect: 0, good: 0, miss: 97, early: 0, late: 0 }, 97)
  const top = coachLines({ perfect: 97, good: 0, miss: 0, early: 0, late: 0 }, 97)
  assert.deepEqual([near.next, far.next, top.next], [{ rank: 'A', perfects: 3 }, { rank: 'C', perfects: 49 }, null])
  const pinned = {
    'zh-Hant': ['再 3 個 <span class="perfect">PERFECT</span><br>就升 <b class="next">A</b> 級', '最高等級！換下一位來挑戰'],
    en: ['3 more <span class="perfect">PERFECT</span>s<br>to reach rank <b class="next">A</b>', 'Top rank! Next player, your turn'],
  }
  for (const lang of LANGUAGES) {
    const T = STRINGS[lang]
    if (pinned[lang]) assert.deepEqual([coachText(T, near).head, coachText(T, top).head], pinned[lang], lang)
    assert.equal(coachText(T, top).head, T.coachTop, lang)
    assert.equal(coachText(T, top).tip, '', lang)
    const head = coachText(T, far).head
    assert.ok(head.includes('<b class="next">C</b>'), `${lang}: ${head}`)
    assert.match(head.replace('<b class="next">C</b>', ''), /(?<!\d)49(?!\d)/, `${lang}: ${head}`)
  }
  const one = coachText(STRINGS.en, { next: { rank: 'S', perfects: 1 }, tip: null }).head
  assert.equal(one, '1 more <span class="perfect">PERFECT</span><br>to reach rank <b class="next">S</b>')
})

test('a language tag maps as the platform maps a phone language', () => {
  const cases = {
    'zh-Hant': 'zh-Hant', 'zh-TW': 'zh-Hant', 'zh-HK': 'zh-Hant', zh_MO: 'zh-Hant', 'zh-Hant-CN': 'zh-Hant',
    'zh-Hans': 'zh-Hans', 'zh-CN': 'zh-Hans', 'zh-SG': 'zh-Hans', zh: 'zh-Hans', 'zh-Hans-TW': 'zh-Hans',
    ja: 'ja', 'ja-JP': 'ja', en: 'en', 'en-GB': 'en', 'EN-us': 'en', ko: null, fr: null, '': null,
  }
  for (const [tag, lang] of Object.entries(cases)) assert.equal(pickLanguage(tag), lang, tag)
  assert.equal(pickLanguage(undefined), null)
  assert.equal(pickLanguage(null), null)
})

test('the host language wins; without one the browser list, then English', () => {
  assert.equal(DEFAULT_LANGUAGE, 'en')
  assert.equal(chooseLanguage('ja', ['zh-TW']), 'ja')
  assert.equal(chooseLanguage('ko', ['zh-TW']), 'en', 'a host language the game lacks gives the default')
  assert.equal(chooseLanguage(null, ['ko-KR', 'zh-TW', 'en']), 'zh-Hant')
  assert.equal(chooseLanguage(null, ['ko-KR', 'fr']), 'en')
  assert.equal(chooseLanguage(null, []), 'en')
})
