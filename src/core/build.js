// Turns a game project's sources into its output folder. A project without a `build` field has no
// build step of its own (a hand-written folder): its output folder is used as it is. `build.type`
// "godot" runs the Godot web export (build-godot.js); anything else is the esbuild bundle.
import * as esbuild from 'esbuild-wasm'
import { cp, lstat, mkdir, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { confineProject } from './confine.js'
import { StudioError } from './findings.js'
import { STAMP, assertOwned, prepareOutput } from './output-folder.js'
import { buildGodotProject } from './build-godot.js'

export async function stopEsbuild() {
  await esbuild.stop()
}

function describe(error) {
  if (!error.errors?.length) return error.message
  return error.errors.map(e => `${e.location ? `${e.location.file}:${e.location.line}: ` : ''}${e.text}`).join('\n')
}

// esbuild names shared chunks with an upper-case hash and package paths are lower case only; the
// hash is a unique token, so renaming the file and every mention of its base name is safe.
function lowerCaseNames(outputs) {
  const renames = new Map()
  for (const o of outputs) {
    const name = o.rel.split('/').pop()
    if (name !== name.toLowerCase()) renames.set(name, name.toLowerCase())
  }
  if (renames.size === 0) return outputs
  return outputs.map(o => {
    let text = o.rel.endsWith('.js') ? Buffer.from(o.contents).toString('utf8') : null
    if (text !== null) for (const [from, to] of renames) text = text.split(from).join(to)
    const parts = o.rel.split('/')
    const base = parts.pop()
    parts.push(renames.get(base) ?? base)
    return { rel: parts.join('/'), contents: text !== null ? Buffer.from(text, 'utf8') : o.contents }
  })
}

const linkRefused = (what) => new StudioError(`${what} is a symbolic link; the build does not follow links out of the project`, 'E_SYMLINK', 'Replace the link with a real copy of the folder or file, or remove it.')

/** Throws when anything in the tree is a link (dot files included): copying it would place the link in the output. */
async function assertNoLinks(root, sub = '') {
  for (const e of await readdir(join(root, sub), { withFileTypes: true })) {
    const rel = sub ? `${sub}/${e.name}` : e.name
    if (e.isSymbolicLink()) throw linkRefused(`static/${rel}`)
    if (e.isDirectory()) await assertNoLinks(root, rel)
  }
}

/** Makes the folders of `rel` under `root` one at a time, refusing a link at any step, so a write never leaves the output folder. */
async function ensureFolder(root, rel) {
  let at = root
  for (const part of ['', ...rel.split('/').filter(Boolean)]) {
    at = part ? join(at, part) : at
    const info = await lstat(at).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
    if (info === null) await mkdir(at)
    else if (info.isSymbolicLink()) throw linkRefused(`${relative(root, at).split(sep).join('/') || 'the output folder'} in the output folder`)
    else if (!info.isDirectory()) throw new Error(`${relative(root, at).split(sep).join('/')} in the output folder is not a folder`)
  }
}

/**
 * config: from readProjectConfig (with projectDir and distDir). Returns { built, files, warnings }.
 * The output folder is emptied first, so it never keeps a file the sources no longer make.
 */
export async function buildProject(config) {
  const spec = config.build
  if (spec === undefined) {
    const present = await stat(config.distDir).then(s => s.isDirectory(), () => false)
    if (!present) throw new Error(`game.json has no "build" field and ${config.distDir} does not exist; put the game's files there or add "build"`)
    return { built: false, files: [], warnings: [] }
  }
  await confineProject(config.projectDir, config)
  if (spec.type === 'godot') return buildGodotProject(config)
  if (spec.type !== undefined && spec.type !== 'esbuild') throw new Error(`game.json: build.type "${spec.type}" is unknown (use "esbuild" or "godot")`)
  // esbuild compares real paths; a project under a symlinked folder (macOS temp) would otherwise
  // get output paths relative to the wrong base.
  const requested = resolve(config.projectDir)
  const root = await realpath(requested)
  const dist = join(root, relative(requested, resolve(config.distDir)))
  if (dist === root || relative(requested, resolve(config.distDir)).startsWith('..')) throw new Error(`"dist" must be a folder inside the project (got ${config.distDir})`)
  await assertOwned(dist, config.dist ?? 'dist')
  const entries = spec.entries
  if (!Array.isArray(entries) || entries.length === 0 || entries.some(e => typeof e !== 'string')) throw new Error('game.json: build.entries must be a list of source files')
  const outbase = resolve(root, spec.outbase ?? dirname(entries[0]))

  let result
  try {
    result = await esbuild.build({
      absWorkingDir: root,
      entryPoints: entries,
      outbase,
      bundle: true,
      format: 'esm',
      splitting: true,
      target: 'es2022',
      minify: spec.minify === true,
      entryNames: '[dir]/[name]',
      chunkNames: 'chunks/[name]-[hash]',
      outdir: dist,
      write: false,
      logLevel: 'silent',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
  } catch (error) {
    throw new Error(`build failed:\n${describe(error)}`)
  }

  const outputs = lowerCaseNames(result.outputFiles.map(f => ({ rel: relative(dist, f.path).split(sep).join('/'), contents: f.contents })))
  await prepareOutput(dist, config.dist ?? 'dist')
  if (spec.static !== undefined) {
    const from = resolve(root, spec.static)
    const fromInfo = await lstat(from).catch(() => null)
    if (fromInfo?.isSymbolicLink()) throw linkRefused('the static folder')
    if (fromInfo?.isDirectory()) {
      await assertNoLinks(from)
      await cp(from, dist, { recursive: true })
    }
  }
  for (const o of outputs) {
    const target = join(dist, o.rel)
    await ensureFolder(dist, dirname(o.rel) === '.' ? '' : dirname(o.rel))
    const existing = await lstat(target).catch(() => null)
    if (existing?.isSymbolicLink()) throw linkRefused(`${o.rel} in the output folder`)
    await writeFile(target, o.contents)
  }
  const files = []
  async function walk(sub) {
    for (const e of await readdir(join(dist, sub), { withFileTypes: true })) {
      const rel = sub ? `${sub}/${e.name}` : e.name
      if (e.isDirectory()) await walk(rel)
      else if (rel !== STAMP) files.push(rel)
    }
  }
  await walk('')
  return { built: true, files: files.sort(), warnings: result.warnings.map(w => w.text) }
}
