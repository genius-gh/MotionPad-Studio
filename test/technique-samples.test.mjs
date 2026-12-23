// The code samples in the skills are what an agent copies into a game, so each implementation in
// technique-picker is run against the test printed beside it, and the language sample on its own.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REFS = fileURLToPath(new URL('../skills/technique-picker/references/', import.meta.url))
const read = (name) => readFileSync(join(REFS, name), 'utf8')
const techniques = readdirSync(join(REFS, 'techniques')).filter(f => f.endsWith('.md'))

test('every technique is listed in a category file, and every listed one exists', () => {
  const listed = new Set()
  for (const f of readdirSync(REFS).filter(f => f.endsWith('.md') && f !== 'index.md')) {
    for (const [, name] of read(f).matchAll(/\]\(techniques\/([\w-]+\.md)\)/g)) listed.add(name)
  }
  assert.deepEqual([...listed].sort(), [...techniques].sort())
})

test('only the techniques SKILL.md lists as usual defaults say "Add by default"', () => {
  const skill = readFileSync(join(REFS, '../SKILL.md'), 'utf8')
  const usual = [...skill.match(/^Usual defaults, .*$/m)[0].matchAll(/`([\w-]+)`/g)].map(m => `${m[1]}.md`)
  assert.deepEqual(techniques.filter(f => read(`techniques/${f}`).includes('Add by default')).sort(), usual.sort())
})

test('the term index gives each of the 309 source terms one verdict', () => {
  const index = read('index.md')
  const table = [...index.matchAll(/^\| (\d+) \| .+? \| (?:USE|ADAPT) \| \[/gm)].map(m => Number(m[1]))
  const lists = ['RARE', 'NO'].map(verdict => index.split(`\n## ${verdict}\n`)[1].split('\n## ')[0])
  const listed = lists.flatMap(text => [...text.matchAll(/ \((\d+)\)/g)].map(m => Number(m[1])))
  assert.deepEqual([...table, ...listed].sort((a, b) => a - b), Array.from({ length: 309 }, (_, i) => i + 1))
})

test('kinds.md has one line for each Genre tag', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli/mpstudio.mjs', import.meta.url)), 'tags', '--group', 'kind'], { encoding: 'utf8' })
  const ids = [...run.stdout.matchAll(/^ +\[.\] (\w+)/gm)].map(m => m[1])
  assert.ok(ids.length > 0)
  assert.deepEqual([...read('kinds.md').matchAll(/^\| `(\w+)`/gm)].map(m => m[1]), ids)
})

test('the JavaScript samples pass their own tests', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-samples-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const sub of ['src', 'test']) mkdirSync(join(dir, sub))
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}')
  const tests = []
  for (const f of ['scripted-events.md', ...techniques.map(f => `techniques/${f}`)]) {
    for (const [, body, name] of read(f).matchAll(/```js\r?\n(\/\/ ((?:src|test)\/[\w.-]+\.js)\r?\n[\s\S]*?)```/g)) {
      writeFileSync(join(dir, name), body)
      if (name.endsWith('.test.js')) tests.push(name)
    }
  }
  assert.ok(tests.length > 50, `${tests.length} sample tests found`)
  // Without this a test runner started from a test only reports to its parent and exits 0.
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const run = spawnSync(process.execPath, ['--test', ...tests], { cwd: dir, env, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stdout.slice(-4000))
})

test('the language sample shows any language game.json declares, and gives the menu one it has', async () => {
  const { pickLang } = await import('../kits/webgl/starter-2d/src/menu.js')
  const page = readFileSync(fileURLToPath(new URL('../skills/webgl-game/references/wiring-motionpad.md', import.meta.url)), 'utf8')
  const [, sample] = page.split('\n## Language\n')[1].match(/```js\n([\s\S]*?)```/)
  const play = (languages, { app = null, browser = 'en-US' }) => {
    const menu = { lang: null, setLang(l) { this.lang = l } }
    const host = { language: app, on(type, fn) { this.change = (language) => fn({ type, language }) } }
    const run = new Function('game', 'pickLang', 'MotionPad', 'navigator', 'document', 'menu', 'redrawTexts', `${sample.replace(/^import .*$/gm, '')}\nreturn () => lang`)
    const lang = run({ languages }, pickLang, host, { language: browser }, { documentElement: {} }, menu, () => {})
    return { lang, host, menu }
  }
  for (const [languages, tag, want] of [
    [['ko', 'en'], 'ko', 'ko'], [['en', 'ko'], 'ko-KR', 'ko'], [['en', 'es', 'ja'], 'es-MX', 'es'], [['ko', 'en'], 'fr', 'ko'],
    [['en', 'zh-Hant'], 'zh-TW', 'zh-Hant'], [['en', 'zh-Hans', 'zh-Hant'], 'zh-HK', 'zh-Hant'], [['en', 'zh-Hans'], 'zh-TW', 'en'], [['pt-PT', 'pt-BR'], 'pt-br', 'pt-BR'],
  ]) {
    assert.equal(play(languages, { app: tag }).lang(), want, `${languages}: the app asks for ${tag}`)
    assert.equal(play(languages, { browser: tag }).lang(), want, `${languages}: the browser asks for ${tag}`)
    assert.equal(play(languages, { app: tag }).menu.lang, pickLang(want), `${languages}: the menu starts with a key it has`)
  }
  const late = play(['en', 'ko', 'zh-Hant'], {})
  late.host.change('ko')
  assert.deepEqual([late.lang(), late.menu.lang], ['ko', 'en'], 'the menu has no Korean: it speaks English')
  late.host.change('zh-TW')
  assert.deepEqual([late.lang(), late.menu.lang], ['zh-Hant', 'zh-TW'])
})
