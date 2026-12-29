// The build of a Godot web game: headless import, the project's own prepare and test scripts, the
// single-threaded web export, then the output folder assembled with the project's own page.
// The engine's default page starts the game from an inline script, which the package policy
// blocks, so the page and boot script of the project's shell folder replace it and the engine
// configuration Godot generated is written into boot.js.
import { startBlockedNote } from './hint.js'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { confineProject } from './confine.js'
import { STAMP, assertOwned, prepareOutput } from './output-folder.js'

const run = promisify(execFile)

// The files of an export that the game needs; everything else the export writes is dropped.
const ENGINE_FILES = new Set(['index.js', 'index.wasm', 'index.pck', 'index.audio.worklet.js', 'index.audio.position.worklet.js'])
const CONFIG_MARK = '/*GODOT_CONFIG*/null'
const LICENSE_SCRIPT = fileURLToPath(new URL('./godot-licenses.gd', import.meta.url))
const TESTED_LINE = '4.7'
const EXPORT_TIMEOUT_MS = 15 * 60 * 1000

export const godotBinary = () => process.env.MPSTUDIO_GODOT || 'godot'

/** The engine's version string, or null when there is no usable binary. */
export async function godotVersion() {
  try {
    return (await run(godotBinary(), ['--version'], { timeout: 20000 })).stdout.trim()
  } catch {
    return null
  }
}

async function godot(project, args, what) {
  try {
    const { stdout, stderr } = await run(godotBinary(), ['--headless', '--path', project, ...args], { timeout: EXPORT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 })
    return `${stdout}${stderr}`
  } catch (error) {
    const out = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split('\n').slice(-25).join('\n')
    throw new Error(`${what} failed (godot exit ${error.code})${startBlockedNote(error)}:\n${out}`)
  }
}

// Godot exits 0 when a --script file does not parse (4.7 prints "SCRIPT ERROR: Parse Error: ..." and
// "Failed to load script ... with error "Parse error""), so the exit code alone passes a broken test.
const SCRIPT_ERROR = /SCRIPT ERROR|Parse Error|Failed to load script/

/** Runs a prepare or test script; it fails on a non-zero exit and on Godot's script error lines. */
async function godotScript(project, script) {
  const out = await godot(project, ['--script', script], script)
  if (SCRIPT_ERROR.test(out)) {
    throw new Error(`${script} failed (godot printed a script error but exited 0):\n${out.trim().split('\n').slice(-25).join('\n')}`)
  }
}

const isDir = (path) => stat(path).then(s => s.isDirectory(), () => false)

function scriptList(spec, key) {
  const list = spec[key] ?? []
  if (!Array.isArray(list) || list.some(s => typeof s !== 'string')) throw new Error(`game.json: build.${key} must be a list of res:// script paths`)
  return list
}

// Godot's web runtime copies a sample's whole AudioBuffer each time the sample starts, the music on
// every loop included. Nothing in the runtime writes to a sample's buffer and Web Audio lets many
// sources play one buffer, so each copy is only garbage; on phones the page grew by tens of MB a
// minute while a game played (iOS WebContent about 120 MB a minute with lava-hop).
const SAMPLE_COPY = 'getAudioBuffer(){return this._duplicateAudioBuffer()}'
const SAMPLE_SHARE = 'getAudioBuffer(){return this._audioBuffer}'
const SAMPLE_COPY_WARNING = 'the Godot web runtime does not have the sample-copy code Studio removes exactly once; sound starts may copy each sample again (check memory on a phone)'

/** The runtime with sample buffers shared instead of copied per start, or null if the code is not there once. */
export function shareSampleBuffers(js) {
  const at = js.indexOf(SAMPLE_COPY)
  if (at < 0 || js.indexOf(SAMPLE_COPY, at + 1) >= 0) return null
  return js.slice(0, at) + SAMPLE_SHARE + js.slice(at + SAMPLE_COPY.length)
}

// Emscripten's WebGL layer numbers every GL object from one counter that never goes back and pads
// each table with nulls up to the newest number (emscripten issue #21921). Godot's canvas renderer
// makes and drops buffers and vertex arrays for the polygons it redraws, and a fence every frame,
// so on an iPhone the tables grew by about 660,000 slots a minute each with lava-hop and the page
// by about 30 MB a minute. Numbering per table and reusing a deleted object's number keeps each
// table as long as its most live objects; OpenGL reuses names too, so the engine does not rely on
// them staying unique. A number goes back only if it named a live object (slot 0 is always
// empty): glDeleteVertexArrays has no check of its own, and deleting 0 or the same object twice
// would hand one number to two.
const GL_NEW_ID = 'getNewId:table=>{var ret=GL.counter++;for(var i=table.length;i<ret;i++){table[i]=null}return ret}'
const GL_REUSE_ID = 'getNewId:table=>{var f=table.freeIds;if(f&&f.length)return f.pop();var ret=Math.max(1,table.length);for(var i=table.length;i<ret;i++){table[i]=null}return ret}'
// glGetProgramiv refuses a number at or past the shared counter, which no longer moves.
const GL_PROGRAM_BOUND = 'if(program>=GL.counter)'
const GL_PROGRAM_TABLE_BOUND = 'if(program>=GL.programs.length)'
const GL_TABLES = ['buffers', 'framebuffers', 'programs', 'queries', 'renderbuffers', 'shaders', 'syncs', 'textures', 'vaos']
const GL_ID_WARNING = 'the Godot web runtime does not have the GL id code Studio replaces exactly once (another Godot version, or an export with GDExtension support); GL object tables may grow while a game plays (check memory on a phone)'

const once = (text, find) => {
  const at = text.indexOf(find)
  return at >= 0 && text.indexOf(find, at + 1) < 0
}

/** The runtime with GL object numbers reused per table, or null if any code it changes is not there exactly once. */
export function reuseGlIds(js) {
  if (!once(js, GL_NEW_ID) || !once(js, GL_PROGRAM_BOUND)) return null
  let out = js.replace(GL_NEW_ID, () => GL_REUSE_ID).replace(GL_PROGRAM_BOUND, () => GL_PROGRAM_TABLE_BOUND)
  for (const t of GL_TABLES) {
    const del = `GL.${t}[id]=null`
    if (!once(out, del)) return null
    out = out.replace(del, () => `(GL.${t}[id]&&(GL.${t}.freeIds||(GL.${t}.freeIds=[])).push(id),GL.${t}[id]=null)`)
  }
  // A use of the counter that this does not know would still hand out numbers from it.
  if (out.includes('GL.counter')) return null
  return out
}

/** Both changes to the runtime, each made or left out with its warning on its own. */
export function patchRuntime(runtime) {
  const warnings = []
  let js = shareSampleBuffers(runtime)
  if (js === null) {
    warnings.push(SAMPLE_COPY_WARNING)
    js = runtime
  }
  const reused = reuseGlIds(js)
  if (reused === null) warnings.push(GL_ID_WARNING)
  else js = reused
  return { js, warnings }
}

// The engine's sound worklets send the page one message for every audio block, about 375 a second from
// the mixer and as many from each sound that is playing. WebKit keeps a small record of every message
// that reaches a page's script until a full collection, which can be many minutes away on an iPhone,
// so the page grows meanwhile. Fewer messages make get_playback_position() coarse, which a rhythm game
// may live by, so only a game that asks for it with build.fewerSoundMessages gets this.
const POSITION_MESSAGE = "this.port.postMessage({ type: 'position', data: this.position });"
const POSITION_TENTHS = `if (currentTime >= (this.reportAt ?? 0)) { this.reportAt = currentTime + 0.1; ${POSITION_MESSAGE} }`
const READ_MESSAGE = "this.port.postMessage({ 'cmd': 'read', 'data': chunk });"
// Every fourth block, or sooner when the project's own latency leaves the mixer a buffer too short to wait that long.
const READ_FOURTHS = "this.played = (this.played ?? 0) + chunk; if (this.played >= Math.min(4 * chunk, this.output.buffer.length / 4)) { this.port.postMessage({ 'cmd': 'read', 'data': this.played }); this.played = 0; }"
const SOUND_MESSAGES = [['index.audio.position.worklet.js', POSITION_MESSAGE, POSITION_TENTHS], ['index.audio.worklet.js', READ_MESSAGE, READ_FOURTHS]]

/** The engine's sound worklet `name` with fewer messages, or null when the code it changes is not there exactly once. */
export function fewerSoundMessages(name, js) {
  const [, find, put] = SOUND_MESSAGES.find(([file]) => file === name)
  return once(js, find) ? js.replace(find, () => put) : null
}

/**
 * config: from readProjectConfig, with config.build.type === "godot". Fields of build:
 *   project  the Godot project folder (default "project")
 *   shell    the folder with index.html and boot.js (default "shell")
 *   preset   the export preset name (default "Web")
 *   prepare  scripts run before the export (font baking, asset checks); one that fails stops the build
 *   tests    scripts run after prepare; one that fails stops the build
 *   static   a folder copied into the output as it is (cover, licence texts)
 *   engineLicenses  output path for the engine's licence text, written by a script of the core
 *   fewerSoundMessages  true: the engine's sound worklets send far fewer messages, and
 *            get_playback_position() moves only ten times a second (default false)
 * Returns { built, files, warnings }. The output folder is replaced only after the export worked.
 */
export async function buildGodotProject(config) {
  const spec = config.build
  await confineProject(config.projectDir, config)
  const root = await realpath(resolve(config.projectDir))
  const project = join(root, spec.project ?? 'project')
  const shell = join(root, spec.shell ?? 'shell')
  const dist = join(root, relative(resolve(config.projectDir), resolve(config.distDir)))
  if (dist === root || relative(root, dist).startsWith('..')) throw new Error(`"dist" must be a folder inside the project (got ${config.distDir})`)
  await assertOwned(dist, config.dist ?? 'dist')
  if (![undefined, true, false].includes(spec.fewerSoundMessages)) throw new Error('game.json: build.fewerSoundMessages must be true or false')
  if (!(await isDir(project))) throw new Error(`game.json: build.project ${spec.project ?? 'project'} is not a folder`)
  for (const name of ['index.html', 'boot.js']) {
    if (!(await stat(join(shell, name)).then(s => s.isFile(), () => false))) throw new Error(`the shell folder needs ${name} (${shell})`)
  }
  const warnings = []
  const version = await godotVersion()
  if (!version) throw new Error(`Godot was not found. Install Godot ${TESTED_LINE}.x with its web export templates and put it on the PATH, or set MPSTUDIO_GODOT to its path.`)
  if (!version.startsWith(`${TESTED_LINE}.`)) warnings.push(`Godot ${version} is not the tested ${TESTED_LINE} line; trust \`check\`, not the build`)

  await godot(project, ['--import'], 'godot import')
  const prepare = scriptList(spec, 'prepare')
  for (const script of prepare) await godotScript(project, script)
  if (prepare.length > 0) await godot(project, ['--import'], 'godot import after prepare')
  for (const script of scriptList(spec, 'tests')) await godotScript(project, script)

  const work = await mkdtemp(join(tmpdir(), 'mpstudio-godot-'))
  try {
    const page = join(work, 'index.html')
    await godot(project, ['--export-release', spec.preset ?? 'Web', page], `export preset "${spec.preset ?? 'Web'}" (are the web export templates installed?)`)
    const match = (await readFile(page, 'utf8')).match(/const GODOT_CONFIG = (\{.*?\});/s)
    if (!match) throw new Error('GODOT_CONFIG was not found in the exported page; is this a Godot web export?')
    const names = await readdir(work)
    const missing = [...ENGINE_FILES].filter(n => !names.includes(n))
    if (missing.length > 0) throw new Error(`the export did not write ${missing.join(', ')}`)

    await prepareOutput(dist, config.dist ?? 'dist')
    for (const name of ENGINE_FILES) await cp(join(work, name), join(dist, name))
    const runtime = await readFile(join(dist, 'index.js'), 'utf8')
    const patched = patchRuntime(runtime)
    warnings.push(...patched.warnings)
    if (patched.js !== runtime) await writeFile(join(dist, 'index.js'), patched.js)
    if (spec.fewerSoundMessages) {
      for (const [name] of SOUND_MESSAGES) {
        const js = fewerSoundMessages(name, await readFile(join(dist, name), 'utf8'))
        if (js === null) warnings.push(`the Godot web runtime does not have the code in ${name} that build.fewerSoundMessages changes exactly once (another Godot version); it sends as many messages as without it (check memory on a phone)`)
        else await writeFile(join(dist, name), js)
      }
    }
    await cp(join(shell, 'index.html'), join(dist, 'index.html'))
    const boot = await readFile(join(shell, 'boot.js'), 'utf8')
    if (!boot.includes(CONFIG_MARK)) throw new Error(`${join(shell, 'boot.js')} must contain ${CONFIG_MARK} where the engine configuration goes`)
    await writeFile(join(dist, 'boot.js'), boot.replace(CONFIG_MARK, () => match[1]))
    if (spec.static !== undefined) {
      const from = resolve(root, spec.static)
      if (await isDir(from)) await cp(from, dist, { recursive: true })
    }
    if (spec.engineLicenses !== undefined) {
      const out = join(dist, spec.engineLicenses)
      await mkdir(join(out, '..'), { recursive: true })
      // Something copied from `static` could be a link out of dist; the script must write inside it.
      const realDist = await realpath(dist)
      const realOut = await realpath(join(out, '..'))
      if (realOut !== realDist && !realOut.startsWith(realDist + sep)) throw new Error(`game.json: build.engineLicenses "${spec.engineLicenses}" resolves outside the output folder`)
      await godot(project, ['--script', LICENSE_SCRIPT, '--', out], 'writing the engine licence text')
    }
  } finally {
    await rm(work, { recursive: true, force: true })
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
  return { built: true, files: files.sort(), warnings }
}
