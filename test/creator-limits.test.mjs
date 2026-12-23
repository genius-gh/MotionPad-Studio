// The command the export skill gives for a new creator's limits on MotionPad Plaza: 32 MB (of
// 1,000,000 bytes) and 500 files, counted with manifest.json and manifest.sig as Plaza counts them.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateKey } from '../src/core/keys.js'
import { buildPackage, collectPackage, readProjectConfig } from '../src/core/package.js'
import { LIMITS } from '../src/core/spec.js'
import { run } from './helpers.mjs'
import { STUDIO_ROOT } from './kit-helpers.mjs'

const read = (file) => readFileSync(join(STUDIO_ROOT, file), 'utf8')
const COMMAND = /`mpstudio verify <id>\.mpsg ((?:--limit \w+=\d+ ?)+)`/
const PAGE = 'https://motionpad-plaza.genius-gh.com/en/make/limits'

// A signed package with `files` files of the game's own (the page included) and `bytes` more in one picture.
async function packageWith({ files = 1, bytes = 0 }) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-creator-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'big', title: 'Big', version: '1.0.0', entry: 'index.html', tags: ['arcade'] }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  for (let i = 1; i < files; i++) writeFileSync(join(dir, 'dist', `f${i}.txt`), `${i}`)
  if (bytes) writeFileSync(join(dir, 'dist', 'noise.png'), randomBytes(bytes))
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  const file = join(dir, 'big.mpsg')
  writeFileSync(file, buildPackage(manifest, data, generateKey()))
  return file
}
const flags = () => COMMAND.exec(read('skills/export-game/SKILL.md'))[1].trim().split(' ')
const verify = (file) => run(['verify', file, ...flags()])

test('the export skill gives the command in bytes and the page that has the numbers, and the example in commands.md is the same', () => {
  const skill = read('skills/export-game/SKILL.md')
  assert.deepEqual(flags(), ['--limit', 'packageBytes=32000000', '--limit', 'entries=500'])
  assert.ok(skill.includes(PAGE))
  const docs = read('docs/commands.md')
  assert.ok(docs.includes(PAGE))
  assert.deepEqual(JSON.parse(/\*\*Stricter limits\.\*\*.*?`(\{[^`]*\})`/.exec(docs)[1]), { packageBytes: 32000000, entries: 500 })
  assert.ok(LIMITS.packageBytes > 32000000 && LIMITS.entries > 500, 'check itself keeps the limits of the format: other channels allow more')
})

test('a package within both passes; 500 files count manifest.json and manifest.sig', async () => {
  const ok = verify(await packageWith({ files: 498 }))
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  assert.match(ok.stdout, /limits: packageBytes=32000000 \(built-in \d+\), entries=500 \(built-in \d+\)/)
  const over = verify(await packageWith({ files: 499 }))
  assert.equal(over.status, 1)
  assert.match(over.stdout, /REJECTED zip_limits: entries: 501 is over the entries limit of 500/)
})

test('a package of exactly 32,000,000 bytes passes, one byte more fails with the limit named', async () => {
  const bare = statSync(await packageWith({ bytes: 1_000_000 })).size - 1_000_000
  // The manifest names the size of the file, so eight digits are one byte longer than seven.
  const file = await packageWith({ bytes: 32_000_000 - bare - 1 })
  assert.equal(statSync(file).size, 32_000_000)
  const ok = verify(file)
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  const over = await packageWith({ bytes: 32_000_000 - bare })
  assert.equal(statSync(over).size, 32_000_001)
  const r = verify(over)
  assert.equal(r.status, 1)
  assert.match(r.stdout, /REJECTED zip_limits: package: 32000001 bytes is over the packageBytes limit of 32000000/)
  assert.equal(run(['verify', over]).status, 0, 'without the options the same package is fine')
})
