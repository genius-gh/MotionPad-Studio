import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FILES = ['README.md', '.github/README.zh-Hant.md', '.github/README.zh-Hans.md', '.github/README.ja.md']

const read = (file) => readFileSync(join(ROOT, file), 'utf8').replace(/```[\s\S]*?```/g, '')

function sections(file) {
  return read(file).split('\n').filter((line) => /^## /.test(line)).length
}

// Relative targets (links, images, href and src), resolved to paths from the repository root.
function targets(file) {
  const text = read(file)
  const found = [...text.matchAll(/\]\(([^)\s]+)[^)]*\)/g)].map((m) => m[1])
  found.push(...[...text.matchAll(/(?:href|src|srcset)="([^"]+)"/g)].map((m) => m[1]))
  return [...new Set(found
    .filter((t) => !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(t))
    .map((t) => t.split('#')[0])
    .filter(Boolean)
    .map((t) => relative(ROOT, resolve(ROOT, dirname(file), t)).split(sep).join('/')))].sort()
}

test('the four READMEs have the same number of sections', () => {
  const counts = FILES.map(sections)
  assert.ok(counts[0] >= 10, `README.md has ${counts[0]} sections`)
  assert.deepEqual(counts, counts.map(() => counts[0]), FILES.map((f, i) => `${f}: ${counts[i]}`).join(', '))
})

test('the command table names the same commands in the four READMEs', () => {
  const commands = (file) => [...read(file).matchAll(/^\| (`\w+`(?: · `\w+`)*) \|/gm)].map((m) => m[1])
  const [english, ...others] = FILES.map(commands)
  assert.ok(english.length > 5, `${english.length} rows`)
  for (const [i, list] of others.entries()) assert.deepEqual(list, english, FILES[i + 1])
})

// The current language is bold in the switcher and not a link, so the README files themselves are left out here and checked below.
const withoutSwitcher = (list) => list.filter((t) => !FILES.includes(t))

// The opening animation carries words, so each README shows the one in its own language.
const LANG = { 'README.md': 'en', '.github/README.zh-Hant.md': 'zh-Hant', '.github/README.zh-Hans.md': 'zh-Hans', '.github/README.ja.md': 'ja' }
const sameOpening = (t) => t.replace(/opening-(en|zh-Hant|zh-Hans|ja)\./, 'opening-*.')

test('each README opens with the animation in its own language, and a still for people who turned motion off', () => {
  for (const file of FILES) {
    const opening = targets(file).filter((t) => t.includes('/opening-'))
    assert.deepEqual(opening, ['gif', 'png'].map((ext) => `.github/media/opening-${LANG[file]}.${ext}`), file)
  }
})

test('the four READMEs link to the same files', () => {
  const [english, ...others] = FILES.map((f) => withoutSwitcher(targets(f)).map(sameOpening))
  for (const [i, list] of others.entries()) assert.deepEqual(list, english, FILES[i + 1])
})

test('every relative link and image in the READMEs resolves to a file in the repository', () => {
  for (const file of FILES) {
    for (const target of targets(file)) {
      assert.ok(!target.startsWith('..'), `${file}: ${target} leaves the repository`)
      assert.ok(existsSync(join(ROOT, target)), `${file}: ${target} does not exist`)
    }
  }
})

test('each README carries the language switcher that links the other three', () => {
  for (const file of FILES) {
    const text = readFileSync(join(ROOT, file), 'utf8')
    const linked = targets(file)
    for (const other of FILES.filter((f) => f !== file)) assert.ok(linked.includes(other), `${file} does not link ${other}`)
    assert.match(text, /English/, file)
  }
})

test('no README states a frequency number', () => {
  for (const file of FILES) assert.ok(!/\d\s*k?hz/i.test(readFileSync(join(ROOT, file), 'utf8')), file)
})
