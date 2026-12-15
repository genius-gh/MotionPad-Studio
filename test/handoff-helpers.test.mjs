import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanEnv, requireTempKeyDirs, run } from './helpers.mjs'

const temp = () => mkdtempSync(join(tmpdir(), 'mpstudio-guard-'))

test('every test process runs with MPSTUDIO_NO_OPEN set', () => {
  assert.equal(cleanEnv().MPSTUDIO_NO_OPEN, '1')
  assert.equal(cleanEnv({ OTHER: 'x' }).MPSTUDIO_NO_OPEN, '1')
  const r = run(['--help'], {})
  assert.ok(r.status !== null)
})

test('requireTempKeyDirs refuses unset and non-temporary key or state folders', () => {
  const a = temp()
  const b = temp()
  assert.doesNotThrow(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: a, MPSTUDIO_STATE_DIR: b }))
  assert.throws(() => requireTempKeyDirs({}), /MPSTUDIO_KEY_DIR/)
  assert.throws(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: a }), /MPSTUDIO_STATE_DIR/)
  assert.throws(() => requireTempKeyDirs({ MPSTUDIO_STATE_DIR: b }), /MPSTUDIO_KEY_DIR/)
  assert.throws(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: join(homedir(), '.config', 'x'), MPSTUDIO_STATE_DIR: b }), /under the temporary folder/)
  assert.throws(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: a, MPSTUDIO_STATE_DIR: join(homedir(), 'state') }), /under the temporary folder/)
  assert.throws(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: `${tmpdir()}/../outside`, MPSTUDIO_STATE_DIR: b }), /under the temporary folder/)
  assert.doesNotThrow(() => requireTempKeyDirs({ MPSTUDIO_KEY_DIR: a }, { stateFromKey: true }))
  assert.throws(() => requireTempKeyDirs({}, { stateFromKey: true }), /MPSTUDIO_KEY_DIR/)
})

test('run() refuses to start export, keygen or key without temporary key folders', () => {
  const saved = { key: process.env.MPSTUDIO_KEY_DIR, state: process.env.MPSTUDIO_STATE_DIR }
  delete process.env.MPSTUDIO_KEY_DIR
  delete process.env.MPSTUDIO_STATE_DIR
  try {
    for (const args of [['keygen'], ['key', 'show'], ['export', '.']]) {
      assert.throws(() => run(args, {}), /MPSTUDIO_KEY_DIR/, args.join(' '))
      assert.throws(() => run(args, { MPSTUDIO_KEY_DIR: join(homedir(), 'k') }), /under the temporary folder/, args.join(' '))
    }
    assert.doesNotThrow(() => run(['key', 'show'], { MPSTUDIO_KEY_DIR: temp(), MPSTUDIO_STATE_DIR: temp() }))
  } finally {
    if (saved.key !== undefined) process.env.MPSTUDIO_KEY_DIR = saved.key
    if (saved.state !== undefined) process.env.MPSTUDIO_STATE_DIR = saved.state
  }
})
