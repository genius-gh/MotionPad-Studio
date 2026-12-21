import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { buildProject, stopEsbuild } from '../src/core/build.js'
import { cleanProject } from '../src/core/clean.js'
import { createProject } from '../src/core/create.js'
import { exportGame } from '../src/core/export.js'
import { collectPackage, listFiles, readProjectConfig } from '../src/core/package.js'
import { STAMP } from '../src/core/output-folder.js'
import { startGameServer, folderSource } from '../src/core/server.js'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))

async function project(patch = {}, kit = 'webgl-2d') {
  const dir = join(temp('confine'), 'g')
  await createProject({ dir, kit })
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  const merged = { ...config, tags: ['arcade'], ...patch, ...(patch.build ? { build: { ...config.build, ...patch.build } } : {}) }
  writeFileSync(file, JSON.stringify(merged))
  return dir
}

test.after(() => stopEsbuild())

test('a build output folder that holds sources is refused by read, build and clean, and nothing is touched', async () => {
  for (const [patch, what] of [
    [{ dist: 'src' }, /source folder/],
    [{ dist: 'public' }, /source folder/],
    [{ dist: 'src/out' }, /source folder/],
    [{ dist: '.' }, /project folder|must be/],
    [{ dist: 'docs', build: { static: 'docs' } }, /source folder/],
  ]) {
    const dir = await project(patch)
    mkdirSync(join(dir, 'docs'), { recursive: true })
    writeFileSync(join(dir, 'docs', 'notes.md'), 'keep')
    await assert.rejects(readProjectConfig(dir), what, JSON.stringify(patch))
    await assert.rejects(cleanProject(dir), what)
    assert.equal(readFileSync(join(dir, 'docs', 'notes.md'), 'utf8'), 'keep')
    assert.ok(existsSync(join(dir, 'src', 'main.js')))
  }
})

test('build never empties src when dist is src', async () => {
  const dir = await project({ dist: 'src' })
  const config = { ...JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')), projectDir: dir, distDir: join(dir, 'src') }
  await assert.rejects(buildProject(config), /source folder/)
  assert.ok(existsSync(join(dir, 'src', 'main.js')))
})

test('the game id has one rule: create, read and export refuse an id the package reader would', async () => {
  const long = 'a'.repeat(33)
  await assert.rejects(createProject({ dir: join(temp('id'), 'g'), id: long }), /game id/)
  assert.ok((await createProject({ dir: join(temp('id'), 'g'), id: 'a'.repeat(32) })).id.length === 32)
  const dir = await project({ id: long })
  await assert.rejects(readProjectConfig(dir), /"id"/)
  let asked = false
  await assert.rejects(exportGame({ projectDir: dir, keyFolder: temp('key'), confirm: async () => { asked = true; return true } }), /"id"/)
  assert.equal(asked, false)
})

test('paths in game.json stay inside the project: absolute, .. and symlinks are refused with the field name', async () => {
  const outside = temp('outside')
  const cases = [
    [{ dist: '../x' }, 'dist'], [{ dist: outside }, 'dist'],
    [{ build: { static: '../x' } }, 'build.static'], [{ build: { static: outside } }, 'build.static'],
    [{ build: { entries: ['../x.js'] } }, 'build.entries'], [{ build: { entries: [join(outside, 'x.js')] } }, 'build.entries'],
    [{ cover: '../x.png' }, 'cover'], [{ cover: '/x.png' }, 'cover'],
  ]
  for (const [patch, field] of cases) {
    const dir = await project(patch)
    await assert.rejects(readProjectConfig(dir), (e) => e.message.includes(field), JSON.stringify(patch))
  }
  for (const field of ['dist', 'static']) {
    const dir = await project()
    symlinkSync(outside, join(dir, 'link'))
    await project()
    writeFileSync(join(dir, 'game.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8')), ...(field === 'dist' ? { dist: 'link/out' } : { build: { entries: ['src/main.js'], static: 'link' } }) }))
    await assert.rejects(readProjectConfig(dir), (e) => e.message.includes(field === 'dist' ? 'dist' : 'build.static'))
  }
})

test('Godot paths are confined: scripts stay under res://, the licence file stays in dist', async () => {
  const cases = [
    [{ build: { prepare: ['res://../x.gd'] } }, 'build.prepare'], [{ build: { tests: ['/etc/x.gd'] } }, 'build.tests'],
    [{ build: { tests: ['x.gd'] } }, 'build.tests'], [{ build: { engineLicenses: '../x.txt' } }, 'build.engineLicenses'],
    [{ build: { engineLicenses: '/tmp/x.txt' } }, 'build.engineLicenses'], [{ build: { project: '../p' } }, 'build.project'],
    [{ build: { shell: '/s' } }, 'build.shell'],
  ]
  for (const [patch, field] of cases) {
    const dir = await project(patch, 'godot')
    await assert.rejects(readProjectConfig(dir), (e) => e.message.includes(field), JSON.stringify(patch))
  }
  await readProjectConfig(await project({}, 'godot'))
})

test('the dev server does not follow a symlink out of its folder', async () => {
  const dir = temp('serve')
  const outside = temp('serve-out')
  writeFileSync(join(outside, 'secret.txt'), 'secret')
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'a.txt'), 'a')
  symlinkSync(join(outside, 'secret.txt'), join(dir, 'dist', 'link.txt'))
  symlinkSync(outside, join(dir, 'dist', 'linkdir'))
  const source = folderSource(join(dir, 'dist'))
  assert.equal((await source('a.txt')).toString(), 'a')
  assert.equal(await source('link.txt'), null)
  assert.equal(await source('linkdir/secret.txt'), null)
})

const mark = (dir, rel, text = 'mine') => {
  mkdirSync(join(dir, rel, '..'), { recursive: true })
  writeFileSync(join(dir, rel), text)
}
const config = async (dir) => readProjectConfig(dir)

test('a build owns its output folder only when it is absent, empty or stamped; build and clean refuse the rest', async () => {
  for (const name of ['docs', 'mine', 'notes/out']) {
    const dir = await project({ dist: name })
    mark(dir, `${name}/keep.md`)
    await assert.rejects(buildProject(await config(dir)), /not empty|was not made by a build/, name)
    await assert.rejects(cleanProject(dir), /not empty|was not made by a build/, name)
    assert.equal(readFileSync(join(dir, name, 'keep.md'), 'utf8'), 'mine')
    assert.ok(existsSync(join(dir, 'src', 'main.js')))
  }
})

test('hidden folders and node_modules are refused as dist by name, content untouched', async () => {
  for (const name of ['.git', './.git', '.github/out', 'node_modules', 'Node_Modules/x', '.hidden']) {
    const dir = await project({ dist: name })
    mark(dir, `${name}/keep`)
    await assert.rejects(readProjectConfig(dir), /hidden folder|node_modules/, name)
    await assert.rejects(cleanProject(dir), /hidden folder|node_modules/, name)
    assert.equal(readFileSync(join(dir, name, 'keep'), 'utf8'), 'mine')
  }
})

test('an absent, an empty and a stamped output folder are built into, cleaned, and rebuilt', async () => {
  for (const state of ['absent', 'empty', 'stamped']) {
    const dir = await project({ dist: 'out' })
    if (state !== 'absent') mkdirSync(join(dir, 'out'))
    if (state === 'stamped') { writeFileSync(join(dir, 'out', STAMP), ''); writeFileSync(join(dir, 'out', 'old.js'), 'old') }
    const first = await buildProject(await config(dir))
    assert.ok(first.files.includes('index.html'), state)
    assert.ok(!first.files.includes(STAMP), 'the stamp is not a game file')
    assert.ok(!existsSync(join(dir, 'out', 'old.js')))
    assert.ok(existsSync(join(dir, 'out', STAMP)))
    await buildProject(await config(dir))
    const { removed } = await cleanProject(dir)
    assert.ok(removed.includes('out'), state)
    assert.ok(!existsSync(join(dir, 'out')))
  }
})

test('the stamp is never packed, listed by check, or served', async () => {
  const dir = await project()
  await buildProject(await config(dir))
  assert.ok(existsSync(join(dir, 'dist', STAMP)))
  const { files, problems } = await listFiles(join(dir, 'dist'))
  assert.deepEqual(problems, [])
  assert.ok(!files.includes(STAMP))
  const collected = await collectPackage(await config(dir))
  assert.ok(![...collected.data.keys()].includes(STAMP))
  const server = await startGameServer({ source: folderSource(join(dir, 'dist')), manifest: async () => Buffer.from('{}') })
  try {
    for (const path of [STAMP, `${STAMP}.json`]) assert.equal((await fetch(`${server.origin}/${path}`)).status, 404, path)
  } finally { await server.close() }
})

test('a project without a build step: build empties nothing and clean keeps dist', async () => {
  const dir = await project()
  const file = join(dir, 'game.json')
  const { build, ...rest } = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...rest, dist: 'site' }))
  mark(dir, 'site/index.html', '<html></html>')
  mark(dir, 'site/extra.txt')
  const result = await buildProject(await config(dir))
  assert.equal(result.built, false)
  assert.deepEqual(readdirSync(join(dir, 'site')).sort(), ['extra.txt', 'index.html'])
  const { removed } = await cleanProject(dir)
  assert.ok(!removed.includes('site'))
  assert.ok(existsSync(join(dir, 'site', 'extra.txt')))
})

test('the Godot build refuses a folder that is not its own before it runs anything', async () => {
  const dir = await project({ dist: 'docs' }, 'godot')
  mark(dir, 'docs/keep.md')
  await assert.rejects(buildProject(await config(dir)), /not empty|was not made by a build/)
  assert.equal(readFileSync(join(dir, 'docs', 'keep.md'), 'utf8'), 'mine')
})
