import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { exportGame } from '../src/core/export.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, cleanProject } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

// G2.1: what is checked is what is signed, even when game.json changes after the first read.
test('export checks and plays the candidate it signs, not whatever game.json says by then', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = cleanProject()
  const original = readFileSync(join(dir, 'dist', 'index.html'))
  // A second output folder that would fail the check and has another entry.
  mkdirSync(join(dir, 'other'))
  writeFileSync(join(dir, 'other', 'start.html'), '<!doctype html><html><head></head><body>another game</body></html>')
  const out = join(temp('out'), 'g.mpsg')
  const r = await exportGame({
    projectDir: dir, keyFolder: keys, out, confirmNoBackup: async () => true, confirm: async () => true,
    hooks: {
      beforeCheck: () => {
        const file = join(dir, 'game.json')
        writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), dist: 'other', entry: 'start.html' }))
      },
    },
  })
  if (r.ok) {
    const back = readPackage(readFileSync(out))
    assert.ok(back.ok)
    assert.deepEqual(back.files.get('index.html'), original, 'the signed bytes are the candidate that was checked')
    assert.equal(back.manifest.entry, 'index.html')
  } else {
    assert.match(r.reason, /the project changed/)
    assert.equal(existsSync(out), false)
  }
})

