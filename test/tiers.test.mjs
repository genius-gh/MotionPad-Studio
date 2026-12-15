import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FAST, FULL_ONLY } from './tiers.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const onDisk = readdirSync(new URL('.', import.meta.url)).filter(n => n.endsWith('.test.mjs')).sort()
const fullOnly = Object.keys(FULL_ONLY)

test('every test file is in exactly one tier, and no tier names a file that is gone', () => {
  const named = [...FAST, ...fullOnly]
  assert.deepEqual(onDisk.filter(n => !named.includes(n)), [], 'in neither tier: add it to FAST or FULL_ONLY in test/tiers.mjs')
  assert.deepEqual(named.filter(n => !onDisk.includes(n)), [], 'named in test/tiers.mjs but not in test/')
  assert.deepEqual(FAST.filter(n => fullOnly.includes(n)), [], 'in both tiers')
  assert.equal(new Set(FAST).size, FAST.length, 'a file listed twice in FAST')
})

test('each full-only file has a reason, and CONTRIBUTING.md lists it', () => {
  const doc = readFileSync(`${ROOT}CONTRIBUTING.md`, 'utf8')
  for (const [name, why] of Object.entries(FULL_ONLY)) {
    assert.ok(typeof why === 'string' && why.length > 10, `${name}: a reason`)
    assert.ok(doc.includes(`\`${name}\``), `${name} is not listed in CONTRIBUTING.md`)
  }
})

test('npm test stays the whole glob, and test:fast goes through the tier runner', () => {
  const { scripts } = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8'))
  assert.equal(scripts.test, "node --test --test-concurrency=1 'test/*.test.mjs'")
  assert.equal(scripts['test:fast'], 'node test/run-tier.mjs fast')
})
