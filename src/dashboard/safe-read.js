// Bounded reads of project files for the dashboard. A file is opened without following a link
// and without waiting (a FIFO or a device cannot hold the server), checked on the open handle,
// and read in chunks that stop one byte past the cap. The project folder is identified once, at
// start-up, and every file must lie inside that same folder.
import { constants } from 'node:fs'
import { lstat, open, opendir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, join, sep } from 'node:path'

const CHUNK = 64 * 1024
const OPEN_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0) | (constants.O_NOCTTY ?? 0)

export const isInside = (child, parent) => child !== parent && child.startsWith(parent.endsWith(sep) ? parent : parent + sep)

/** The project folder as it is at start-up: its real path and identity. Later reads must still find it. */
export async function fixRoot(projectDir) {
  const real = await realpath(projectDir)
  const info = await stat(real)
  if (!info.isDirectory()) throw new Error('the project is not a folder')
  return { real, dev: info.dev, ino: info.ino }
}

/** Throws when the folder at the path is no longer the one that was fixed. */
export async function checkRoot(root, projectDir) {
  const now = await fixRoot(projectDir)
  if (now.real !== root.real || now.dev !== root.dev || now.ino !== root.ino) throw new Error('the project folder changed')
}

/** A reading budget shared by everything one snapshot reads. */
export const newBudget = ({ bytes, files }) => ({ bytes, files })

/**
 * { data, mtime } for a regular file of at most `max` bytes under `root`, else { reason }:
 * missing, outside, not-regular, too-large, unreadable, budget.
 */
export async function readBounded(root, path, max, budget, hooks = {}) {
  let handle
  try {
    const parent = await realpath(dirname(path))
    if (parent !== root.real && !isInside(parent, root.real)) return { reason: 'outside' }
    const target = join(parent, basename(path))
    if (budget && budget.files <= 0) return { reason: 'budget' }
    if (budget) budget.files--
    try {
      handle = await open(target, OPEN_FLAGS)
    } catch (error) {
      return { reason: error.code === 'ENOENT' ? 'missing' : 'unreadable' }
    }
    const info = await handle.stat()
    if (!info.isFile() || info.nlink > 1) return { reason: 'not-regular' }
    if (info.size > max) return { reason: 'too-large' }
    if (budget && info.size > budget.bytes) return { reason: 'budget' }
    await hooks.afterStat?.()
    const again = await lstat(target)
    if (again.ino !== info.ino || again.dev !== info.dev || (await realpath(parent)) !== parent) return { reason: 'unreadable' }
    const chunks = []
    let total = 0
    for (;;) {
      const buffer = Buffer.allocUnsafe(Math.min(CHUNK, max + 1 - total))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      total += bytesRead
      if (total > max) {
        if (budget) budget.bytes -= total
        return { reason: 'too-large' }
      }
      chunks.push(buffer.subarray(0, bytesRead))
    }
    if (budget) budget.bytes -= total
    return { data: Buffer.concat(chunks, total), mtime: info.mtime }
  } catch {
    return { reason: 'unreadable' }
  } finally {
    await handle?.close().catch(() => {})
  }
}

/** Up to `limit` directory entries that pass `keep`, never scanning more than `scan` entries; `more` says some were not looked at. */
export async function listBounded(dir, keep, { scan, limit }) {
  const names = []
  let more = false
  let dirHandle
  try {
    dirHandle = await opendir(dir)
    let seen = 0
    for await (const entry of dirHandle) {
      if (++seen > scan) { more = true; break }
      if (!entry.isFile() || !keep(entry.name)) continue
      if (names.length >= limit) { more = true; break }
      names.push(entry.name)
    }
  } catch {
    // an unreadable folder shows nothing
  } finally {
    await dirHandle?.close().catch(() => {})
  }
  return { names, more }
}
