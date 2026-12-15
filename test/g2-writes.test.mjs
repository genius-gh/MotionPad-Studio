import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { writePackage } from '../src/core/export.js'
import { recordExport } from '../src/core/history.js'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

// G2.3: a temp name that already exists is somebody else's file.
test('writePackage: a temp name that already exists is not removed', async () => {
  const base = temp('wp')
  const path = join(base, 'g.mpsg')
  const name = `.g.mpsg.deadbeef.tmp`
  writeFileSync(join(base, name), 'not ours')
  await assert.rejects(writePackage(path, Buffer.from('x'), { replace: false, tempSuffix: () => 'deadbeef' }), /EEXIST/)
  assert.equal(readFileSync(join(base, name), 'utf8'), 'not ours')
  assert.equal(existsSync(path), false)
})

// G2.4
test('writePackage: no --overwrite hint when the file does not exist and links are unsupported', async () => {
  const base = temp('wp')
  const path = join(base, 'g.mpsg')
  const link = async () => { throw Object.assign(new Error('nope'), { code: 'EPERM' }) }
  await assert.rejects(writePackage(path, Buffer.from('x'), { replace: false, link }), (error) => {
    assert.doesNotMatch(error.message, /--overwrite/)
    assert.match(error.message, /another folder/)
    return true
  })
  assert.deepEqual(readdirSync(base), [])
})

test('recordExport: a temp name that already exists is not removed', async () => {
  const state = join(temp('state'), 's')
  mkdirSync(state, { recursive: true, mode: 0o700 })
  const mine = join(state, 'tmp-game.history.json.cafe.tmp')
  writeFileSync(mine, 'not ours')
  const digest = 'e'.repeat(64)
  await assert.rejects(recordExport('tmp-game', { version: '1', sha256: digest, contentDigest: digest, fingerprint: 'f' }, { folder: state, tempSuffix: () => 'cafe' }), /EEXIST/)
  assert.equal(readFileSync(mine, 'utf8'), 'not ours')
})
