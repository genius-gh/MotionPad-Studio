// G1.4: a failed status-record write must not abort a signing the person already confirmed.
import assert from 'node:assert/strict'
import fs, { chmodSync, existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey, META_FILE } from '../src/core/authorkey.js'
import { fingerprint, rawPublicKey } from '../src/core/keys.js'
import { cleanProject } from './helpers.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-g1-${name}-`))
const keyFolder = () => join(temp('keys'), 'k')
const printOf = (key) => fingerprint(rawPublicKey(key))
const posix = process.platform !== 'win32' && process.getuid?.() !== 0

// G1.4
test('G1.4 a legacy key whose status record cannot be written still signs after the person confirmed, and says so', { skip: !posix && 'POSIX modes' }, async () => {
  const { exportGame } = await import('../src/core/export.js')
  const keys = keyFolder()
  const { key } = await createAuthorKey(keys)
  fs.rmSync(join(keys, META_FILE))
  const dir = cleanProject()
  const out = join(temp('out'), 'g.mpsg')
  let asked = 0
  try {
    const r = await exportGame({
      projectDir: dir,
      keyFolder: keys,
      stateFolder: temp('state'),
      out,
      log: () => {},
      confirm: async () => { if (asked++ === 0) chmodSync(keys, 0o500); return true },
      confirmNoBackup: async () => true,
    })
    assert.equal(r.ok, true)
    assert.equal(r.fingerprint, printOf(key))
    assert.ok(existsSync(out))
    assert.ok(r.notices.some(n => /status record could not be updated/.test(n)), r.notices.join('\n'))
    assert.equal(asked, 2, 'the second confirmation for an unknown fingerprint still came')
  } finally {
    chmodSync(keys, 0o700)
  }
})
