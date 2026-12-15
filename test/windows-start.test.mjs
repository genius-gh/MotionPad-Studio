// What a person or agent on Windows, or inside a sandbox, is told when the short command or a
// program start does not work.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runDoctor } from '../src/core/doctor.js'
import { mpstudioCommand, startBlockedNote } from '../src/core/hint.js'

function pathWithShims(names) {
  const dir = mkdtempSync(join(tmpdir(), 'mp-shims-'))
  for (const n of names) writeFileSync(join(dir, n), '', { mode: 0o755 })
  return dir
}

test('on Windows the command to paste is mpstudio.cmd, elsewhere mpstudio, without the PATH the node form', () => {
  const dir = pathWithShims(['mpstudio', 'mpstudio.cmd'])
  assert.equal(mpstudioCommand({ PATH: dir }, 'win32'), 'mpstudio.cmd')
  assert.equal(mpstudioCommand({ PATH: dir }, 'linux'), 'mpstudio')
  assert.match(mpstudioCommand({ PATH: '' }, 'win32'), /^node .*mpstudio\.mjs"?$/)
})

test('a program start refused by the environment is named as such, other failures are not', () => {
  for (const error of [Object.assign(new Error('spawn EPERM'), { code: 'EPERM' }), Object.assign(new Error('x'), { code: 'EACCES' }), new Error('browserType.launch: spawn EPERM')]) {
    assert.match(startBlockedNote(error), /does not allow starting programs/, error.message)
  }
  for (const error of [Object.assign(new Error('spawn chrome ENOENT'), { code: 'ENOENT' }), new Error('Executable doesn\'t exist'), null]) {
    assert.equal(startBlockedNote(error), '')
  }
})

test('doctor tells a Windows user to type mpstudio.cmd in PowerShell when the .ps1 shim is there', { skip: process.platform !== 'win32' && 'Windows only' }, async () => {
  const withPs1 = pathWithShims(['mpstudio', 'mpstudio.cmd', 'mpstudio.ps1'])
  const without = pathWithShims(['mpstudio', 'mpstudio.cmd'])
  const line = async (dir) => (await runDoctor({ env: { ...process.env, PATH: dir }, keyFolder: mkdtempSync(join(tmpdir(), 'mp-key-')) })).items.find(i => i.id === 'on-path')
  const a = await line(withPs1)
  assert.equal(a.status, 'ok')
  assert.match(a.message, /in PowerShell type `mpstudio\.cmd`/)
  assert.equal((await line(without)).message, 'mpstudio is on the PATH')
})
