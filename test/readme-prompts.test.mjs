// The prompts a person pastes into an agent, and what the READMEs say about the design notes, in all
// four languages.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { STUDIO_ROOT } from './kit-helpers.mjs'

const FILES = ['README.md', '.github/README.zh-Hant.md', '.github/README.zh-Hans.md', '.github/README.ja.md']
const read = (file) => readFileSync(join(STUDIO_ROOT, file), 'utf8')
const prompts = (file) => [...read(file).matchAll(/^\*\*(\d)\. .*\n\n```text\n([\s\S]*?)\n```$/gm)].map(m => ({ n: Number(m[1]), text: m[2] }))
const commands = (text) => [...text.matchAll(/`(mpstudio[^`]*)`/g)].map(m => m[1])

test('the four READMEs have the same prompts, numbered in order, with the same commands', () => {
  const english = prompts(FILES[0])
  assert.deepEqual(english.map(p => p.n), [1, 2, 3, 4, 5])
  for (const file of FILES.slice(1)) assert.deepEqual(prompts(file).map(p => [p.n, commands(p.text)]), english.map(p => [p.n, commands(p.text)]), file)
})

test('one prompt is for a person who already has a game, and every skill a prompt names exists', () => {
  for (const file of FILES) {
    const bring = prompts(file).filter(p => p.text.includes('mpstudio skill adapt-game'))
    assert.equal(bring.length, 1, file)
    assert.match(bring[0].text, /<[^>]+>/, `${file}: the folder is for the person to fill in`)
    for (const p of prompts(file)) {
      for (const [, name, page] of p.text.matchAll(/mpstudio skill ([a-z-]+)(?: ([a-z-]+\.md))?/g)) assert.ok(existsSync(join(STUDIO_ROOT, 'skills', name, page ? `references/${page}` : 'SKILL.md')), `${file}: ${name} ${page ?? ''}`)
    }
  }
})

test('the first step says which design note every game has, and which one only a larger game has', () => {
  for (const file of FILES) {
    const row = read(file).split('\n').find(l => l.startsWith('|') && l.includes('`mat-game-design`、`technique-picker`') || l.startsWith('| Idea |'))
    assert.ok(row.indexOf('`DESIGN-CHOICES.md`') > 0 && row.indexOf('`DESIGN-CHOICES.md`') < row.indexOf('`CONCEPT.md`'), `${file}: ${row}`)
  }
})
