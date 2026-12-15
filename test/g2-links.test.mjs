import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { readProjectConfig } from '../src/core/package.js'
import { playtestProject } from '../src/core/project-check.js'
import { FOLDER_LINKS, linkFolder, linkTitle, noLinks } from './link-kit.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
test.after(() => stopEsbuild())

function project() {
  const dir = temp('proj')
  mkdirSync(join(dir, 'src', 'assets'), { recursive: true })
  mkdirSync(join(dir, 'static'))
  writeFileSync(join(dir, 'src', 'assets', 'main.js'), 'console.log(1)\n')
  writeFileSync(join(dir, 'static', 'index.html'), '<!doctype html><html><head></head><body></body></html>')
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'links', title: 'Links', version: '1', entry: 'index.html', build: { entries: ['src/assets/main.js'], outbase: 'src', static: 'static' } }))
  return dir
}

// An external folder with a marker the build must never touch.
function outside() {
  const dir = temp('outside')
  writeFileSync(join(dir, 'main.js'), 'marker')
  return dir
}

for (const kind of FOLDER_LINKS) test(linkTitle('build refuses a symlinked folder in the static tree and writes nothing outside the project', kind), { skip: noLinks }, async () => {
  const dir = project()
  const ext = outside()
  linkFolder(ext, join(dir, 'static', 'assets'), kind)
  await assert.rejects(async () => buildProject(await readProjectConfig(dir)), (error) => {
    assert.equal(error.studioCode, 'E_SYMLINK')
    assert.match(error.message, /assets/)
    return true
  })
  assert.deepEqual(readdirSync(ext), ['main.js'])
  assert.equal(readFileSync(join(ext, 'main.js'), 'utf8'), 'marker')
})

test('build refuses a link in the static tree even when nothing overlaps it', { skip: noLinks }, async () => {
  const dir = project()
  symlinkSync(join(dir, 'static', 'index.html'), join(dir, 'static', 'copy.html'))
  await assert.rejects(async () => buildProject(await readProjectConfig(dir)), (error) => error.studioCode === 'E_SYMLINK')
})

for (const kind of FOLDER_LINKS) test(linkTitle('playtest does not create .mpstudio/check through a link', kind), { skip: noLinks }, async () => {
  const dir = project()
  const ext = temp('outside')
  linkFolder(ext, join(dir, '.mpstudio'), kind)
  await assert.rejects(playtestProject(dir), (error) => error.studioCode === 'E_SYMLINK')
  assert.deepEqual(readdirSync(ext), [])
})

for (const kind of FOLDER_LINKS) test(linkTitle('playtest does not write into a check folder that is a link', kind), { skip: noLinks }, async () => {
  const dir = project()
  const ext = temp('outside')
  mkdirSync(join(dir, '.mpstudio'))
  linkFolder(ext, join(dir, '.mpstudio', 'check'), kind)
  await assert.rejects(playtestProject(dir), (error) => error.studioCode === 'E_SYMLINK')
  assert.deepEqual(readdirSync(ext), [])
  assert.equal(existsSync(join(ext, 'report.json')), false)
})
