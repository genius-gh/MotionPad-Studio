import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { godotVersion } from '../src/core/build-godot.js'
import { buildProject } from '../src/core/build.js'
import { createProject, kitHash } from '../src/core/create.js'
import { readProjectConfig } from '../src/core/package.js'
import { checkTarget } from '../src/core/project-check.js'

export const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
export const STUDIO_ROOT = fileURLToPath(new URL('..', import.meta.url))

/** A kit's game.json starts with no tags, and check and export refuse a game without a Genre tag: this gives it one. */
export function addGenreTag(dir, tags = ['arcade']) {
  const file = join(dir, 'game.json')
  writeFileSync(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), tags }, null, 2)}\n`)
}

function templateFolders() {
  if (process.platform === 'darwin') return [join(homedir(), 'Library', 'Application Support', 'Godot', 'export_templates')]
  if (process.platform === 'win32') return [join(process.env.APPDATA ?? '', 'Godot', 'export_templates')]
  return [join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'godot', 'export_templates')]
}

/** Returns null when Godot and its single-threaded web templates are present, else the reason to skip. */
export async function godotSkipReason() {
  const version = await godotVersion()
  if (!version) return 'no `godot` binary (set MPSTUDIO_GODOT or put Godot 4.7.x on the PATH)'
  // `4.7.2.stable.official.<hash>` is installed under `4.7.2.stable`.
  const folder = version.split('.').slice(0, 4).join('.')
  const found = templateFolders().some(root => existsSync(join(root, folder, 'web_nothreads_release.zip')))
  if (!found) return `Godot ${version} has no web export templates installed`
  return null
}

/** Runs test files in a runner of their own. With NODE_TEST_CONTEXT a run inside a test runs nothing and exits 0. */
export function nodeTest(files, { cwd }) {
  const { NODE_TEST_CONTEXT, ...env } = process.env
  return spawnSync(process.execPath, ['--test', ...files], { cwd, encoding: 'utf8', env })
}

/** npm install in a project folder; returns false when it cannot (no network, no npm). */
export function npmInstall(dir, args = ['install']) {
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', [...args, '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: dir, encoding: 'utf8', timeout: 240000, shell: process.platform === 'win32' })
  return r.status === 0
}

/** A copy of an example in a temp folder, without build output, so a test never leaves anything in the repository. */
export function copyExample(name) {
  const source = join(STUDIO_ROOT, 'examples', name)
  const dir = join(temp(`ex-${name}`), name)
  cpSync(source, dir, { recursive: true, filter: (p) => !/(^|[\\/])(node_modules|dist|\.mpstudio|\.godot)([\\/]|$)/.test(p.slice(source.length)) && !p.endsWith('.mpsg') })
  const modules = join(source, 'node_modules')
  if (existsSync(modules)) symlinkSync(modules, join(dir, 'node_modules'), 'dir')
  return dir
}

/** Build, then check, a project folder; the check output goes to a temp folder. */
export async function buildAndCheck(dir, { sessionAudio = false } = {}) {
  const config = await readProjectConfig(dir)
  const built = await buildProject(config)
  const checked = await checkTarget(dir, { outDir: temp('check'), sessionAudio })
  return { built, checked }
}

// A project as an older Studio made it, as far as the menu goes: the kit files that draw, feed and
// test the menu and have changed since are that version's (test/fixtures/kit-<version>, with what its
// create recorded for them), and the kit files it did not have are absent. AGENTS.md, which changed
// too, is left as it is now.
export const NEW_IN_KIT = { 'webgl-2d': [], godot: ['project/test/glyph_vectors.json'] }
const NEW_SINCE = { '0.1.2': NEW_IN_KIT, '0.2.0': {} }

/** That project, made in a temp folder; throws when a fixture file is not the one that version recorded. */
export async function madeWith(version, name, kit) {
  const old = new URL(`./fixtures/kit-${version}/`, import.meta.url)
  const record = JSON.parse(readFileSync(new URL('record.json', old), 'utf8'))
  const dir = join(temp(`upgrade-${name}`), 'game')
  await createProject({ dir, kit, title: 'Upgrade Test' })
  const file = join(dir, 'game.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  config.studio.version = record.version
  for (const [path, entry] of Object.entries(record.files[kit])) {
    const bytes = readFileSync(new URL(`${kit}/${path}`, old))
    if (kitHash(path.split('/').pop(), bytes) !== entry.kit) throw new Error(`${path} is not the file ${version} recorded`)
    writeFileSync(join(dir, ...path.split('/')), bytes)
    config.studio.files[path] = entry
  }
  for (const path of NEW_SINCE[version][kit] ?? []) {
    rmSync(join(dir, ...path.split('/')))
    delete config.studio.files[path]
  }
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`)
  return dir
}

export const madeWith012 = (name, kit) => madeWith('0.1.2', name, kit)
