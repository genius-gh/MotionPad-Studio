import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fixRoot, readCapped, readConfinedFile } from '../src/core/confine.js'
import { folderSource } from '../src/core/server.js'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-cc-${name}-`))

test('readCapped never reads more than the cap plus one byte, and never asks for the whole file', async () => {
  let asked = 0
  const endless = { async read(buffer) { asked += buffer.length; buffer.fill(1); return { bytesRead: buffer.length } } }
  assert.equal(await readCapped(endless, 1000), null)
  assert.ok(asked <= 1001, `asked for ${asked}`)
  const small = Buffer.from('hello')
  let used = false
  const finite = { async read(buffer) { if (used) return { bytesRead: 0 }; used = true; small.copy(buffer); return { bytesRead: small.length } } }
  assert.equal((await readCapped(finite, 1000)).toString(), 'hello')
  let sizeOnly = 0
  const exact = { async read(buffer) { if (sizeOnly >= 10) return { bytesRead: 0 }; const n = Math.min(buffer.length, 10 - sizeOnly); sizeOnly += n; return { bytesRead: n } } }
  assert.equal((await readCapped(exact, 10)).length, 10, 'a file of exactly the cap is accepted')
})

test('a root swapped for a link after start-up is refused; a folder made again at the same place is not', async () => {
  const dir = temp('root')
  const outside = temp('outside')
  writeFileSync(join(outside, 'a.txt'), 'secret')
  writeFileSync(join(dir, 'a.txt'), 'inside')
  const source = folderSource(dir)
  assert.equal((await source('a.txt')).toString(), 'inside')
  rmSync(dir, { recursive: true })
  mkdirSync(dir)
  writeFileSync(join(dir, 'a.txt'), 'rebuilt')
  assert.equal((await source('a.txt')).toString(), 'rebuilt', 'a rebuild is not a change of root')
  rmSync(dir, { recursive: true })
  symlinkSync(outside, dir)
  assert.equal(await source('a.txt'), null, 'the root now leads somewhere else')
})

test('a root that does not exist yet is fixed at its first use', async () => {
  const base = temp('late')
  const dir = join(base, 'dist')
  const source = folderSource(dir)
  assert.equal(await source('a.txt'), null)
  mkdirSync(dir)
  writeFileSync(join(dir, 'a.txt'), 'later')
  assert.equal((await source('a.txt')).toString(), 'later')
})

test('a parent folder that is a link leaving the root is refused, and a file over the cap is not read', async () => {
  const dir = temp('parent')
  const outside = temp('away')
  writeFileSync(join(outside, 'b.txt'), 'secret')
  symlinkSync(outside, join(dir, 'sub'))
  assert.equal(await readConfinedFile(dir, join(dir, 'sub', 'b.txt')), null)
  const pinned = await fixRoot(dir)
  assert.equal(await readConfinedFile(pinned, join(dir, 'sub', 'b.txt')), null)
  writeFileSync(join(dir, 'big.txt'), 'x'.repeat(50))
  assert.equal(await readConfinedFile(dir, join(dir, 'big.txt'), { maxBytes: 49 }), null)
  assert.equal((await readConfinedFile(dir, join(dir, 'big.txt'), { maxBytes: 50 })).length, 50)
})
