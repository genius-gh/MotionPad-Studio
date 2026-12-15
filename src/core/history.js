// What was exported when, kept in the person's own data folder and keyed by game id, never in the
// project: a project folder gets zipped, shared and committed, and a list of release dates and
// package hashes is not meant to travel with it. See docs/security.md.
import { createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, open, realpath, rename, rm } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { keyDir } from './authorkey.js'
import { readRegularFile } from './confine.js'
import { withLock } from './lockfile.js'
import { collectPackage, PROJECT_FILE } from './package.js'
import { GAME_ID } from './spec.js'

export const HISTORY_FORMAT = 'mpstudio-history'
export const HISTORY_VERSION = 1
export const HISTORY_CAP = 50
const MAX_FILE_BYTES = 256 * 1024
const HEX64 = /^[0-9a-f]{64}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A digest of the candidate: the manifest and the hash of every file's bytes as they are now. */
export function candidateDigest(manifest, data) {
  const h = createHash('sha256').update(JSON.stringify(manifest))
  for (const f of manifest.files) h.update(createHash('sha256').update(data.get(f.path) ?? Buffer.alloc(0)).digest())
  return h.digest('hex')
}

/**
 * The folder the history lives in. MPSTUDIO_STATE_DIR (or `override`) wins; otherwise it is a
 * `state` folder inside the key folder's location, so a test that points the key folder at a
 * temporary place keeps its history there too.
 */
export function stateFolder(override, keyFolder) {
  return resolve(override ?? process.env.MPSTUDIO_STATE_DIR ?? join(keyDir(keyFolder), 'state'))
}

const fileOf = (id, folder) => join(folder, `${id}.history.json`)

const clean = (e) => {
  if (e === null || typeof e !== 'object') return null
  const { version, sha256, contentDigest, date, fingerprint, keyFolder } = e
  if (typeof version !== 'string' || version.length > 64 || !HEX64.test(sha256) || !HEX64.test(contentDigest) || !DAY.test(date) || typeof fingerprint !== 'string' || fingerprint.length > 128) return null
  return { version, sha256, contentDigest, date, fingerprint, ...(keyFolder === 'non-default' ? { keyFolder } : {}) }
}

/**
 * Throws unless `dir` can be trusted as the private folder of the history: not inside a project
 * (it, or a folder above it, holds game.json or is `projectDir`), and, where POSIX permissions
 * exist and the folder is there, owned by this user with no group or other access.
 */
export async function checkStateFolder(dir, projectDir) {
  const real = await realpath(dir).catch(() => resolve(dir))
  if (projectDir !== undefined) {
    const project = await realpath(projectDir).catch(() => resolve(projectDir))
    if (real === project || real.startsWith(project + sep)) throw new Error('the state folder is inside the project; the export history is not kept there')
  }
  for (let at = real; ; at = dirname(at)) {
    if (await lstat(join(at, PROJECT_FILE)).then(() => true, () => false)) throw new Error('the state folder is inside a game project (a folder above it holds game.json)')
    if (dirname(at) === at) break
  }
  const info = await lstat(dir).catch((error) => { if (error.code === 'ENOENT') return null; throw error })
  if (info === null) return
  if (!info.isDirectory()) throw new Error('the state folder is not a folder')
  if (process.platform !== 'win32' && typeof process.getuid === 'function') {
    if (info.uid !== process.getuid()) throw new Error('the state folder is not owned by you')
    if ((info.mode & 0o077) !== 0) throw new Error('the state folder can be read or changed by other accounts; make it private (chmod 700)')
  }
}

/** The recorded exports of a game, oldest first; a missing, damaged or untrusted file is an empty history. */
export async function readHistory(id, { folder, keyFolder, projectDir } = {}) {
  if (!GAME_ID.test(id)) return []
  try {
    const dir = stateFolder(folder, keyFolder)
    await checkStateFolder(dir, projectDir)
    const read = await readRegularFile(fileOf(id, dir), { maxBytes: MAX_FILE_BYTES })
    if (read === null) return []
    const o = JSON.parse(read.bytes.toString('utf8'))
    if (o?.format !== HISTORY_FORMAT || o.version !== HISTORY_VERSION || o.game !== id || !Array.isArray(o.exports)) return []
    return o.exports.map(clean).filter(Boolean).slice(-HISTORY_CAP)
  } catch {
    return []
  }
}

/**
 * Adds one export (the last HISTORY_CAP are kept). The read and the rewrite happen under a lock,
 * so two exports at once keep both records; the file is written new and renamed over the old, mode 0600.
 */
export async function recordExport(id, entry, { folder, keyFolder, projectDir, tempSuffix = () => randomBytes(4).toString('hex') } = {}) {
  if (!GAME_ID.test(id)) throw new Error('bad game id')
  const record = clean({ ...entry, date: entry.date ?? new Date().toISOString().slice(0, 10) })
  if (!record) throw new Error('the export record is not valid')
  const dir = stateFolder(folder, keyFolder)
  await checkStateFolder(dir, projectDir)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await checkStateFolder(dir, projectDir)
  const path = fileOf(id, dir)
  await withLock(path, async () => {
    const exports = [...await readHistory(id, { folder, keyFolder, projectDir }), record].slice(-HISTORY_CAP)
    await replaceFile(path, `${JSON.stringify({ format: HISTORY_FORMAT, version: HISTORY_VERSION, game: id, exports }, null, 2)}\n`, tempSuffix)
  })
  return record
}

/** Writes `text` to a new file, mode 0600, and renames it over `path`: a reader sees the old file or the new one, never half of one. */
export async function replaceFile(path, text, tempSuffix = () => randomBytes(4).toString('hex')) {
  const tmp = `${path}.${tempSuffix()}.tmp`
  let created = false
  try {
    const fh = await open(tmp, 'wx', 0o600)
    created = true
    try {
      await fh.writeFile(text)
    } finally {
      await fh.close()
    }
    await rename(tmp, path)
  } catch (error) {
    if (created) await rm(tmp, { force: true })
    throw error
  }
}

/**
 * The project's content digest as the next export would compute it, or null when the output folder
 * cannot be read as a package (not built, a refused file). The digest covers the manifest, which
 * names the Studio version, so a new Studio version changes it.
 */
export async function currentDigest(config, { budget } = {}) {
  try {
    const { manifest, data } = await collectPackage(config, { budget })
    return candidateDigest(manifest, data)
  } catch {
    return null
  }
}

/** What `status` says about the last export: { last, changedSinceExport: 'yes'|'no'|'unknown', versionBumped: true|false|null }. */
export async function exportState(config, { folder, keyFolder, budget } = {}) {
  const list = await readHistory(config.id, { folder, keyFolder, projectDir: config.projectDir })
  const last = list.at(-1) ?? null
  if (!last) return { last: null, changedSinceExport: 'unknown', versionBumped: null }
  const digest = await currentDigest(config, { budget })
  return { last, changedSinceExport: digest === null ? 'unknown' : digest === last.contentDigest ? 'no' : 'yes', versionBumped: config.version !== last.version }
}

/** What `history` reports: the recorded exports of a game, newest last, and the state against the project. */
export async function historyReport(config, { folder, keyFolder, budget } = {}) {
  const exports = await readHistory(config.id, { folder, keyFolder, projectDir: config.projectDir })
  const state = await exportState(config, { folder, keyFolder, budget })
  return { game: config.id, version: config.version, exports, changedSinceExport: state.changedSinceExport, versionBumpedSinceExport: state.versionBumped, kept: HISTORY_CAP }
}

/** The plain-text lines of a historyReport. */
export function historyLines(r) {
  if (!r.exports.length) return ['no export recorded for this game on this computer']
  const lines = [`${r.exports.length} export(s) recorded on this computer (the last ${r.kept} are kept; this is not stored in the project)`]
  for (const e of r.exports) lines.push(`  ${e.date}  version ${e.version}  package ${e.sha256.slice(0, 12)}  content ${e.contentDigest.slice(0, 12)}  key ${e.fingerprint}`)
  lines.push(`changed since the last export: ${r.changedSinceExport}; version ${r.versionBumpedSinceExport ? 'was' : 'was not'} bumped since`)
  return lines
}
