import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { recordAuto } from '../src/core/export-video.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'
import { checkTarget, playtestProject } from '../src/core/project-check.js'
import { FOLDER_LINKS, lead, linkFolder, links, linkTitle, noLinks } from './link-kit.mjs'
import { showGame } from './video-games.mjs'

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

test('the recording that an export keeps is not written through a link', { skip: noLinks }, async () => {
  const dir = showGame()
  const folder = join(dir, '.mpstudio', 'auto-video')
  const written = lead(folder, ['.gitignore', 'recorded-by-export.mp4', 'recorded-by-export.json'])
  const said = []
  await recordAuto(dir, await collectPackage(await readProjectConfig(dir)), { log: (line) => said.push(line), record: async () => ({ mp4: Buffer.from('film'), findings: [] }) })
  assert.deepEqual([written(), links(folder)], [[], []])
  assert.equal(readFileSync(join(folder, '.gitignore'), 'utf8'), '*\n')
  assert.ok(!said.some(line => /could not be kept/.test(line)), said.join('\n'))
})

for (const kind of FOLDER_LINKS) test(linkTitle('a folder of its own that is a link: the recording is used and not kept, and what is said of it and of the check folder says so', kind), { skip: noLinks }, async () => {
  const dir = showGame()
  const ext = temp('outside')
  mkdirSync(join(dir, '.mpstudio'))
  for (const name of ['auto-video', 'check']) linkFolder(ext, join(dir, '.mpstudio', name), kind)
  const said = []
  const made = await recordAuto(dir, await collectPackage(await readProjectConfig(dir)), { log: (line) => said.push(line), record: async () => ({ mp4: Buffer.from('film'), findings: [] }) })
  assert.equal(made.bytes.toString(), 'film')
  assert.match(said.at(-1), /auto-video is a symbolic link; nothing is written through it$/)
  await assert.rejects(checkTarget(dir), /check is a symbolic link; the check results are not written through it$/)
  assert.deepEqual(readdirSync(ext), [])
})

for (const kind of FOLDER_LINKS) test(linkTitle('a folder in the check folder that is a link is refused before anything is written', kind), { skip: noLinks }, async () => {
  for (const name of ['shots', 'session', join('session', 'shots')]) {
    const dir = project()
    const ext = temp('outside')
    const at = join(dir, '.mpstudio', 'check', name)
    mkdirSync(join(at, '..'), { recursive: true })
    linkFolder(ext, at, kind)
    await assert.rejects(checkTarget(dir), (error) => error.studioCode === 'E_SYMLINK' && error.message.includes(name), name)
    assert.deepEqual(readdirSync(ext), [])
  }
})
