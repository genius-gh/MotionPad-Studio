// Scaffolds a game project from a kit.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { StudioError } from './findings.js'
import { initProject, stripBlock } from './init.js'
import { GAME_ID } from './spec.js'
import { PROJECT_FILE, VERSION } from './package.js'

const KIT_ROOT = new URL('../../kits/', import.meta.url)

export const KITS = Object.freeze({
  'webgl-2d': new URL('webgl/starter-2d/', KIT_ROOT),
  'webgl-3d': new URL('webgl/starter-3d/', KIT_ROOT),
  godot: new URL('godot/starter/', KIT_ROOT),
})

// Only these get {{id}} and {{title}} filled in; everything else (sounds, images) is copied byte for byte.
const TEXT = new Set(['.json', '.js', '.mjs', '.html', '.css', '.md', '.txt', '.gd', '.gdshader', '.tscn', '.cfg', '.godot', '.uid', '.gitignore'])
const isText = (name) => TEXT.has(name.slice(name.lastIndexOf('.')).toLowerCase())

const RENAMED = { _gitignore: '.gitignore' }

/**
 * A short fingerprint of a file as the kit record keeps it. Text is read with Windows line ends
 * made plain, so a checkout that converts them does not read as an author's change. AGENTS.md is
 * read without the rules block init manages, so that block is never counted as the author's.
 */
export function kitHash(name, data) {
  let text = isText(name) ? data.toString('utf8').replaceAll('\r\n', '\n') : null
  if (name === 'AGENTS.md') text = stripBlock(text)
  const bytes = text === null ? data : Buffer.from(text, 'utf8')
  return createHash('sha256').update(bytes).digest('hex').slice(0, 32)
}

/** The project text of a kit file: the placeholders filled in for this project. */
export function renderKitFile(name, data, { id, title }) {
  if (!isText(name)) return data
  return Buffer.from(data.toString('utf8').replaceAll('{{id}}', () => id).replaceAll('{{title}}', () => title.replace(/[<>&"]/g, '')), 'utf8')
}

/**
 * The files a kit puts in a project, game.json left out (it is the author's from the first edit):
 * [{ path, source, name }] where path is the project path and source the kit's own bytes.
 */
export async function kitFiles(kit) {
  const url = KITS[kit]
  if (!url) throw new StudioError(`unknown kit "${kit}"; available: ${Object.keys(KITS).join(', ')}`, 'E_ARGS', `Pass --kit with one of: ${Object.keys(KITS).join(', ')}.`)
  const out = []
  for await (const rel of walk(url)) {
    const parts = rel.split('/')
    const base = parts.pop()
    parts.push(RENAMED[base] ?? base)
    const path = parts.join('/')
    if (path === PROJECT_FILE) continue
    out.push({ path, name: parts.at(-1), source: await readFile(new URL(rel, url)) })
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

/** The record game.json keeps of the kit a project came from (see docs/commands.md, upgrade). */
export const kitRecord = (kit, files) => ({ version: VERSION, kit, files })

function slug(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)
}

async function* walk(url, sub = '') {
  for (const e of await readdir(new URL(sub, url), { withFileTypes: true })) {
    const rel = sub ? `${sub}${e.name}` : e.name
    if (e.isDirectory()) yield* walk(url, `${rel}/`)
    else yield rel
  }
}

const plainWord = /^[\w@%+=:,./\\-]+$/

/** A folder as one word of the shell the person types it into: sh, or PowerShell on Windows. */
function shellWord(path, platform) {
  if (plainWord.test(path) && (platform === 'win32' || !path.includes('\\'))) return path
  return platform === 'win32' ? `"${path}"` : `'${path.replaceAll("'", "'\\''")}'`
}

/**
 * What to do after `create`, one command to a step (Windows PowerShell 5.1 refuses `&&`), in the
 * order that ends in a first check that passes. `installed` false: the kit's libraries are not in
 * node_modules yet. On Windows the names end in .cmd: PowerShell picks the .ps1 shims first, and
 * Windows' default script policy refuses to run them.
 */
export function nextSteps({ dir, kit, installed = true, platform = process.platform }) {
  const name = (tool) => (platform === 'win32' ? `${tool}.cmd` : tool)
  const cmd = name('mpstudio')
  return [
    `cd ${shellWord(dir, platform)}`,
    ...(installed ? [] : [`${name('npm')} install   (the kit's libraries; the build needs them)`]),
    `choose a Genre: \`${cmd} tags --group kind\` lists the ids; put one or two in "tags" in game.json, for example "tags": ["arcade"] (check and export refuse a game without one)`,
    `${cmd} check .   (builds the game first; it ends with PASS${kit === 'godot' ? `; needs Godot, and \`${cmd} doctor\` says what is missing` : ''})`,
    `${cmd} preview .   (play it with the keyboard; Ctrl+C stops it)`,
  ]
}

/**
 * Returns { dir, id, files, init }. Refuses a folder that already has anything in it. game.json gets a
 * `studio` record: the Studio version, the kit, and for every other kit file the fingerprints of
 * the kit's bytes and of the bytes written, which `upgrade` compares later. Then it runs init on the
 * folder (the rules block, the CLAUDE.md import, and with `mcp` the project's MCP entries); `init`
 * is init's result.
 */
export async function createProject({ dir, kit = 'webgl-2d', id, title, mcp = false }) {
  const source = KITS[kit]
  if (!source) throw new StudioError(`unknown kit "${kit}"; available: ${Object.keys(KITS).join(', ')}`, 'E_ARGS', `Pass --kit with one of: ${Object.keys(KITS).join(', ')}.`)
  const target = resolve(dir)
  if (existsSync(target) && (await readdir(target)).length > 0) throw new Error(`${target} is not empty`)
  const name = id ?? (slug(basename(target)) || 'my-game')
  if (!GAME_ID.test(name)) throw new StudioError(`game id "${name}" must be 1 to 32 characters: lower-case letters, digits, - and _`, 'E_ARGS', 'Pass --id with a spelling that follows that rule, for example my-game.')
  const heading = title ?? basename(target)
  const record = {}
  const files = []
  const write = async (path, data) => {
    const out = join(target, ...path.split('/'))
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, data)
    files.push(path)
  }
  for (const f of await kitFiles(kit)) {
    const data = renderKitFile(f.name, f.source, { id: name, title: heading })
    await write(f.path, data)
    record[f.path] = { kit: kitHash(f.name, f.source), project: kitHash(f.name, data) }
  }
  const config = JSON.parse(renderKitFile(PROJECT_FILE, await readFile(new URL(PROJECT_FILE, source)), { id: name, title: heading }).toString('utf8'))
  await write(PROJECT_FILE, `${JSON.stringify({ ...config, studio: kitRecord(kit, record) }, null, 2)}\n`)
  const init = await initProject({ dir: target, mcp })
  for (const f of init.files) if (f.action === 'create' && !files.includes(f.path)) files.push(f.path)
  return { dir: target, id: name, files: files.sort(), init }
}
