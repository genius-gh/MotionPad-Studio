import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { EFFECTS, MUSIC_FILE, SOUND_FILES } from '../src/audio.js'
import { BAR_SEC, LOOP_BARS, MUSIC_FILE_SEC, MUSIC_LOOP } from '../src/music-timing.js'
import { LAYOUT_SEATS, PLAYER_STYLE, POSITION_CELLS } from '../src/pad-map.js'
import { STRINGS, fontCharacters, pickLanguage } from '../src/strings.js'
import { menuCharacters } from '../src/menu.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const game = JSON.parse(readFileSync(join(ROOT, 'game.json'), 'utf8'))

test('game.json declares the two built-in layouts and no custom one', () => {
  assert.deepEqual(game.pad.layouts, ['cross2', 'pairs4'])
  assert.deepEqual(game.pad.players, { min: 2, max: 4 })
  assert.deepEqual(game.players, [2])
  assert.equal(game.pad.checkin, 'host')
  assert.deepEqual(game.logicalSize, { width: 1920, height: 1080 })
  assert.equal(game.orientation, 'landscape')
})

test('the layouts are valid by the Studio rules, and the presets give the cells and names the logic assumes', async (t) => {
  const pad = await import('../../../src/core/pad.js').catch(() => null)
  if (!pad) return t.skip('Studio core not next to this example')
  assert.equal(pad.padProblem(game.pad), null)
  for (const id of ['cross2', 'pairs4']) {
    assert.deepEqual(pad.PRESETS[id].map(g => Object.values(g.cells).sort()), LAYOUT_SEATS[id].map(c => [...c].sort()), id)
    assert.deepEqual(pad.PRESETS[id].map(g => g.cells), POSITION_CELLS[id].map(c => ({ ...c })), `${id}: position names`)
  }
})

test('there is no custom three-player layout anywhere in the example', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.name === 'node_modules' || e.name === 'dist' ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
  for (const file of walk(ROOT).filter(f => /\.(js|mjs|json|md|html|css)$/.test(f) && !f.endsWith('package-lock.json') && !f.includes('/test/'))) {
    assert.ok(!/trio/i.test(readFileSync(file, 'utf8')), `${file} mentions the custom layout`)
  }
})

test('menu.js is a copy of the starter kit module', (t) => {
  const kit = join(ROOT, '..', '..', 'kits', 'webgl', 'starter-3d', 'src')
  if (!existsSync(join(kit, 'menu.js'))) return t.skip('kits not next to this example')
  assert.equal(readFileSync(join(ROOT, 'src', 'menu.js'), 'utf8'), readFileSync(join(kit, 'menu.js'), 'utf8'))
})

test('four player styles: red circle, yellow square, green triangle, purple diamond', () => {
  assert.deepEqual(PLAYER_STYLE.map(p => [p.name, p.shape]), [['red', 'circle'], ['yellow', 'square'], ['green', 'triangle'], ['purple', 'diamond']])
})

test('both languages have the same keys, and the browser language picks one', () => {
  assert.deepEqual(Object.keys(STRINGS['zh-TW']).sort(), Object.keys(STRINGS.en).sort())
  assert.equal(pickLanguage('zh-TW'), 'zh-TW')
  assert.equal(pickLanguage('zh-Hant-HK'), 'zh-TW')
  assert.equal(pickLanguage('en-US'), 'en')
  assert.equal(pickLanguage('ja'), 'en')
  assert.equal(pickLanguage(undefined), 'en')
})

test('every character the game can show is in the bundled font subset', () => {
  const have = new Set(readFileSync(join(ROOT, 'tools', 'ui-font-chars.txt'), 'utf8'))
  const missing = [...fontCharacters()].filter(ch => !have.has(ch))
  assert.deepEqual(missing, [], 'run tools/subset-font.py again')
  const menuMissing = [...menuCharacters(game.languages)].filter(ch => ch > ' ' && !have.has(ch))
  assert.deepEqual(menuMissing, [], 'the menu words of the declared languages are in the font')
  assert.ok(statSync(join(ROOT, 'public', 'fonts', 'ui.woff2')).size > 10000)
})

test('every sound the game plays is a file in the package, effects are short, the music is the loop', () => {
  for (const f of SOUND_FILES) {
    const p = join(ROOT, 'public', f)
    assert.ok(existsSync(p), f)
    assert.ok(statSync(p).size < 300 * 1024, `${f} is over 300 KB`)
    const head = readFileSync(p).subarray(0, 12)
    assert.equal(head.toString('latin1', 0, 4), 'RIFF')
  }
  assert.ok(existsSync(join(ROOT, 'public', MUSIC_FILE)))
  assert.equal(EFFECTS.length, new Set(EFFECTS).size)
  const declared = Object.values(game.assets.groups).flat().sort()
  assert.deepEqual(declared, [...SOUND_FILES, MUSIC_FILE, 'fonts/ui.woff2'].sort())
  assert.equal(MUSIC_LOOP.end - MUSIC_LOOP.start, BAR_SEC * LOOP_BARS)
  assert.equal(MUSIC_FILE_SEC, BAR_SEC * (LOOP_BARS + 2))
})

test('the source holds no address, no eval and no timer string', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]))
  for (const file of [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'public')).filter(f => /\.(html|css)$/.test(f))]) {
    const text = readFileSync(file, 'utf8')
    assert.ok(!/https?:\/\//.test(text.replace(/http:\/\/www\.w3\.org\/2000\/svg/g, '')), `${file} has an address`)
    assert.ok(!/\beval\s*\(|new Function|setTimeout\(\s*['"`]/.test(text), `${file}`)
  }
})
