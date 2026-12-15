import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey, loadAuthorKey } from '../src/core/authorkey.js'
import { readConfinedFile, readRegularFile } from '../src/core/confine.js'
import { fixRoot, readBounded } from '../src/dashboard/safe-read.js'
import { FOLDER_LINKS, linkFolder, linkTitle, noLinks } from './link-kit.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

// Where the OS has no O_NOFOLLOW (Windows), a link in the last part of a path has to be refused by looking at the path itself.
test('a file that is a link is not read by the bounded readers', { skip: noLinks }, async () => {
  const dir = temp('link')
  const outside = temp('link-out')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  symlinkSync(join(outside, 'secret.txt'), join(dir, 'link.txt'))
  writeFileSync(join(dir, 'real.txt'), 'real')
  assert.equal(await readRegularFile(join(dir, 'link.txt'), { maxBytes: 100 }), null)
  assert.equal((await readRegularFile(join(dir, 'real.txt'), { maxBytes: 100 })).bytes.toString(), 'real')
  assert.equal(await readConfinedFile(dir, join(dir, 'link.txt')), null)
  assert.equal((await readConfinedFile(dir, join(dir, 'real.txt'))).toString(), 'real')
  const root = await fixRoot(dir)
  assert.notEqual((await readBounded(root, join(dir, 'link.txt'), 100, null)).reason, undefined)
  assert.equal((await readBounded(root, join(dir, 'real.txt'), 100, null)).reason, undefined)
})

for (const kind of FOLDER_LINKS) test(linkTitle('a file reached through a linked folder is not read as confined', kind), { skip: noLinks }, async () => {
  const dir = temp('linkdir')
  const outside = temp('linkdir-out')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  mkdirSync(join(dir, 'sub'))
  linkFolder(outside, join(dir, 'sub', 'out'), kind)
  assert.equal(await readConfinedFile(dir, join(dir, 'sub', 'out', 'secret.txt')), null)
})

test('an author key file that is a link is refused', { skip: noLinks }, async () => {
  const keys = join(temp('keys'), 'k')
  const { file } = await createAuthorKey(keys)
  const real = `${file}.real`
  const { renameSync } = await import('node:fs')
  renameSync(file, real)
  symlinkSync(real, file)
  await assert.rejects(loadAuthorKey(keys))
})
