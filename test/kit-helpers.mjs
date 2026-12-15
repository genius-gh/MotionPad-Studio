import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, symlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { godotVersion } from '../src/core/build-godot.js'
import { buildProject } from '../src/core/build.js'
import { readProjectConfig } from '../src/core/package.js'
import { checkTarget } from '../src/core/project-check.js'

export const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
export const STUDIO_ROOT = fileURLToPath(new URL('..', import.meta.url))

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
