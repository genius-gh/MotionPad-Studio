// The plugin lines a person copies from the READMEs name this repository, this marketplace and this
// plugin, and the plugin's own README does not call public what is public "not public yet".
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { STUDIO_ROOT } from './kit-helpers.mjs'

const read = (file) => readFileSync(join(STUDIO_ROOT, file), 'utf8')
const json = (file) => JSON.parse(read(file))
const READMES = ['README.md', '.github/README.zh-Hant.md', '.github/README.zh-Hans.md', '.github/README.ja.md']
const PLUGIN = 'plugin/README.md'

const repository = /github\.com\/([\w-]+\/[\w-]+?)\.git/.exec(json('package.json').repository.url)[1]
const claudeMarket = json('.claude-plugin/marketplace.json')
const codexMarket = json('.agents/plugins/marketplace.json')
const plugin = json('plugin/.claude-plugin/plugin.json').name

// Every `claude plugin ...` or `codex plugin ...` command in a text, without its comment.
const commands = (text) => [...text.matchAll(/\b(claude|codex) plugin [^`\n#]+/g)].map(m => m[0].trim())

test('the marketplace, the plugin and the repository in every documented line are the real ones', () => {
  for (const file of [...READMES, PLUGIN]) {
    const found = commands(read(file)).filter(c => /plugin (marketplace )?(add|install|update|upgrade)\b/.test(c))
    assert.ok(found.length >= 6, `${file}: ${found.length} lines`)
    for (const line of found) {
      const market = (line.startsWith('claude') ? claudeMarket : codexMarket).name
      const target = line.split(/\s+/).at(-1)
      if (/marketplace add/.test(line)) assert.ok(target === repository || target === '/path/to/MotionPad-Studio', `${file}: ${line}`)
      else if (/ --marketplace /.test(line)) assert.ok(line.endsWith(` ${plugin} --marketplace ${repository}`), `${file}: ${line}`)
      else if (/marketplace (update|upgrade)/.test(line)) assert.equal(target, market, `${file}: ${line}`)
      else assert.equal(target, `${plugin}@${market}`, `${file}: ${line}`)
    }
  }
})

test('the four READMEs give the same plugin lines', () => {
  const [english, ...others] = READMES.map(f => commands(read(f)))
  for (const [i, list] of others.entries()) assert.deepEqual(list, english, READMES[i + 1])
})

test('the plugin README says the repository is public, and a documented server line keeps the server in a folder', () => {
  const text = read(PLUGIN)
  assert.doesNotMatch(text, /not public/)
  const lines = [...text.matchAll(/^codex mcp add .*$/gm), ...text.matchAll(/`codex mcp add [^`]*`/g)].map(m => m[0]).filter(l => l.includes('mpstudio-mcp'))
  assert.ok(lines.length >= 1)
  for (const line of lines) assert.match(line, /mpstudio-mcp --root \S+/)
})
