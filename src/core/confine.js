// Where game.json may point. Every path it names must stay inside the project after symbolic
// links are resolved, and a build output folder must not be (or hold) anything the author wrote.
import { constants } from 'node:fs'
import { lstat, open, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'

// Folders the kits and examples use for sources; a build never owns them even when game.json does not name them.
const CONVENTIONAL_SOURCES = ['src', 'public', 'project', 'shell', 'kit']

const hasParentSegment = (text) => text.split(/[\\/]/).includes('..')
const isInside = (root, path) => path === root || path.startsWith(root + sep)

async function realWithTail(path) {
  const tail = []
  let probe = path
  for (;;) {
    try {
      return join(await realpath(probe), ...tail)
    } catch {
      const parent = dirname(probe)
      if (parent === probe) return path
      tail.unshift(basename(probe))
      probe = parent
    }
  }
}

/** Resolves `value` (a path relative to the project) to its real location; throws naming `field`. */
export async function confinedPath(realRoot, projectDir, value, field) {
  if (typeof value !== 'string' || value === '') throw new Error(`game.json: ${field} must be a non-empty path inside the project`)
  if (isAbsolute(value) || /^[a-zA-Z]:/.test(value) || hasParentSegment(value)) throw new Error(`game.json: ${field} "${value}" must be a relative path inside the project (no absolute path, no "..")`)
  const real = await realWithTail(resolve(projectDir, value))
  if (!isInside(realRoot, real)) throw new Error(`game.json: ${field} "${value}" resolves outside the project (a symbolic link?)`)
  return real
}

/** A path inside the package or the output folder: relative, no "..". */
export function relativePathProblem(value, field) {
  if (typeof value !== 'string' || value === '' || isAbsolute(value) || /^[a-zA-Z]:/.test(value) || hasParentSegment(value)) {
    return `game.json: ${field} "${value}" must be a relative path without ".."`
  }
  return null
}

/** A Godot script as game.json names it: res:// then a path that stays in the project. */
export function scriptPathProblem(value, field) {
  if (typeof value !== 'string' || !value.startsWith('res://') || value.length === 6 || hasParentSegment(value) || value.includes('\\')) {
    return `game.json: ${field} entry "${value}" must be a res:// path inside the Godot project (no "..")`
  }
  return null
}

/**
 * Checks every path of the project file. Returns the real folders the build rules need:
 * { root, dist, sources: [{ field, path }] }. Throws a message that names the field.
 */
export async function confineProject(projectDir, config) {
  const root = await realpath(resolve(projectDir))
  const at = (value, field) => confinedPath(root, projectDir, value, field)
  const dist = await at(config.dist ?? 'dist', 'dist')
  const first = String(config.dist ?? 'dist').split(/[\\/]/).find(s => s !== '' && s !== '.') ?? ''
  if (first.startsWith('.') || first.toLowerCase() === 'node_modules') throw new Error(`game.json: "dist" (${config.dist}) must not be inside a hidden folder (.git, .github) or node_modules; choose a folder of its own such as "dist"`)
  const sources = []
  const build = config.build
  if (config.cover !== undefined) {
    const problem = relativePathProblem(config.cover, 'cover')
    if (problem) throw new Error(problem)
  }
  if (build !== undefined && build !== null && typeof build === 'object') {
    if (build.static !== undefined) sources.push({ field: 'build.static', path: await at(build.static, 'build.static') })
    if (build.outbase !== undefined) await at(build.outbase, 'build.outbase')
    if (build.type === 'godot') {
      sources.push({ field: 'build.project', path: await at(build.project ?? 'project', 'build.project') })
      sources.push({ field: 'build.shell', path: await at(build.shell ?? 'shell', 'build.shell') })
      for (const key of ['prepare', 'tests']) {
        for (const script of Array.isArray(build[key]) ? build[key] : []) {
          const problem = scriptPathProblem(script, `build.${key}`)
          if (problem) throw new Error(problem)
        }
      }
      if (build.engineLicenses !== undefined) {
        const problem = relativePathProblem(build.engineLicenses, 'build.engineLicenses')
        if (problem) throw new Error(problem)
      }
    } else if (Array.isArray(build.entries)) {
      for (const entry of build.entries) sources.push({ field: 'build.entries', path: await at(entry, 'build.entries') })
    }
  }
  if (build !== undefined) {
    const named = new Set(sources.map(s => s.path))
    for (const name of CONVENTIONAL_SOURCES) {
      const path = join(root, name)
      if (!named.has(path)) sources.push({ field: name, path })
    }
    if (dist === root) throw new Error('game.json: "dist" must be a build output folder inside the project, not the project folder itself')
    for (const s of sources) {
      if (isInside(dist, s.path) || isInside(s.path, dist)) {
        throw new Error(`game.json: "dist" (${config.dist ?? 'dist'}) is a source folder of the project (it is, holds or sits inside ${s.field}); a build empties its output folder, so choose a folder of its own`)
      }
    }
  }
  return { root, dist, sources }
}

// O_NONBLOCK: opening a FIFO that nobody writes to must not hang the request; it is refused on the handle instead.
const NOFOLLOW = (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
const NOFOLLOW_MISSING = constants.O_NOFOLLOW === undefined

/** The default most bytes one served or read file may have: the package's own per-file limit. */
export const DEFAULT_READ_CAP = 128 * 1024 * 1024

/** Reads an open handle to its end but never more than cap + 1 bytes; null when there is more than cap. */
export async function readCapped(handle, cap) {
  const chunks = []
  let total = 0
  while (total <= cap) {
    const buffer = Buffer.allocUnsafe(Math.min(64 * 1024, cap + 1 - total))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
    if (bytesRead === 0) break
    chunks.push(buffer.subarray(0, bytesRead))
    total += bytesRead
  }
  return total > cap ? null : Buffer.concat(chunks, total)
}

/**
 * Opens `path` without following a link in its last part and reads it when, on the handle, it is a
 * regular file of at most maxBytes. Returns { bytes, info } (info: the handle's stat), or null.
 */
export async function readRegularFile(path, { maxBytes }) {
  let handle
  try {
    handle = await open(path, constants.O_RDONLY | NOFOLLOW)
    const info = await handle.stat()
    if (!info.isFile() || info.size > maxBytes) return null
    // Without O_NOFOLLOW (Windows) the open went through a link; the path itself says whether there was one.
    if (NOFOLLOW_MISSING && (await lstat(path)).isSymbolicLink()) return null
    const bytes = await readCapped(handle, maxBytes)
    return bytes === null ? null : { bytes, info }
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}

/**
 * Fixes a root for a long-lived reader: its real location now. A later call that finds the root
 * at another real location (a link put in its place) is refused; the folder being deleted and made
 * again at the same place (a rebuild) is not a change.
 */
export async function fixRoot(root) {
  const given = resolve(root)
  let real = null
  try { real = await realpath(given) } catch { /* not there yet: fixed at the first use */ }
  return {
    async current() {
      const now = await realpath(given)
      real ??= now
      return now === real ? now : null
    },
  }
}

/**
 * Reads one regular file under `root` the way a request for it needs: the folder part is
 * resolved and checked, the file is opened without following a link in its last part, and the
 * answer is decided on the open handle (regular file, size, and still the file that path names
 * inside the root). A check that ran before the open cannot be trusted by the open, so a link
 * swapped in between is caught here. At most maxBytes + 1 bytes are ever read. Returns the bytes,
 * or null when anything is wrong. `root` is a path or what fixRoot returned.
 * beforeOpen(path) runs between the folder check and the open (tests swap a link in there).
 */
export async function readConfinedFile(root, path, { maxBytes = DEFAULT_READ_CAP, beforeOpen } = {}) {
  let handle
  try {
    const realRoot = typeof root === 'string' ? await realpath(root) : await root.current()
    if (realRoot === null) return null
    const parent = await realpath(dirname(resolve(path)))
    if (!isInside(realRoot, parent)) return null
    const target = join(parent, basename(path))
    await beforeOpen?.(target)
    handle = await open(target, constants.O_RDONLY | NOFOLLOW)
    const info = await handle.stat()
    if (!info.isFile() || info.size > maxBytes) return null
    if ((await lstat(target)).isSymbolicLink()) return null
    const real = await realpath(target)
    if (dirname(real) !== parent || !isInside(realRoot, real)) return null
    const now = await stat(real)
    if (now.ino !== info.ino || now.dev !== info.dev) return null
    return await readCapped(handle, maxBytes)
  } catch {
    return null
  } finally {
    await handle?.close().catch(() => {})
  }
}
