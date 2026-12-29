// The advice about a cover reaches the person on check and on export, and changes neither the exit
// code nor what is packed.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { candidateDigest } from '../src/core/export.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, cleanProject, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-cover-${name}-`))

// A PNG header for a square picture and more bytes than the suggestion; the check reads no pixels.
// They are random because the package refuses a file that compresses as far as zeros do.
function heavySquare(size) {
  const bytes = randomBytes(size)
  Buffer.from('89504e470d0a1a0a0000000d49484452000004b0000004b0', 'hex').copy(bytes)
  return bytes
}

for (const [what, size, advice, plaza] of [
  ['no cover', 0, ['W_NO_COVER'], false],
  ['a square cover of 400 KB', 400 * 1024, ['W_COVER_RATIO', 'W_COVER_LARGE'], false],
  ['a cover MotionPad Plaza refuses', 5 * 1024 * 1024 + 1, ['W_COVER_RATIO', 'W_COVER_LARGE'], true],
]) {
  const cover = size ? 'cover.png' : undefined
  test(`${what}: check passes and export exits 0, both say it, and the package is what it would be without the advice`, { skip }, async () => {
    const dir = cleanProject()
    const file = join(dir, 'game.json')
    if (cover) {
      writeFileSync(join(dir, 'dist', cover), heavySquare(size))
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), cover }))
    }
    const collected = await collectPackage(await readProjectConfig(dir))
    const checked = run(['check', dir, '--json'])
    assert.equal(checked.status, 0, checked.stdout + checked.stderr)
    const said = JSON.parse(checked.stdout).findings.filter(f => /COVER/.test(f.code))
    assert.deepEqual(said.map(f => [f.code, f.severity]), advice.map(code => [code, 'warning']))
    assert.equal(said.some(f => /MotionPad Plaza refuses/.test(f.message)), plaza)

    const exported = run(['export', dir, '--json'], { MPSTUDIO_KEY_DIR: join(temp('key'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
    assert.equal(exported.status, 0, exported.stdout + exported.stderr)
    const r = JSON.parse(exported.stdout)
    for (const f of said) assert.ok(r.notices.includes(`warning: ${f.message}`), `${f.message}\nnot in\n${r.notices.join('\n')}`)
    const back = readPackage(readFileSync(join(dir, 'clean.mpsg')))
    assert.equal(back.ok, true, back.detail)
    assert.deepEqual(back.manifest, JSON.parse(JSON.stringify(collected.manifest)))
    assert.equal(candidateDigest(back.manifest, back.files), candidateDigest(collected.manifest, collected.data))

    const packed = run(['check', join(dir, 'clean.mpsg'), '--json'])
    assert.equal(packed.status, 0, packed.stdout + packed.stderr)
    assert.deepEqual(JSON.parse(packed.stdout).findings.filter(f => /COVER/.test(f.code)).map(f => f.code), advice)
  })
}
