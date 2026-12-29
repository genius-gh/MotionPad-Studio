// Writing a file so that its name stands for all of it or for nothing: a full disk, or a program that is
// ended meanwhile, leaves no half of it, and what was there before stays as it was.
import { randomBytes } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

/** Removes what may not be there. */
export const gone = (path) => rm(path, { force: true }).catch(() => {})

/**
 * Writes all of `bytes` into a new file beside `path`, for a rename to `path` once it is there. Returns its path;
 * when it fails, nothing is left of it. write(handle, bytes) is for tests, which let the disk be full in it.
 */
export async function writeAside(path, bytes, { write = (handle, all) => handle.writeFile(all) } = {}) {
  const aside = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString('hex')}.tmp`)
  const out = await open(aside, 'wx')
  try {
    // Some disks say only at the sync that they are full.
    try { await write(out, bytes); await out.sync() } finally { await out.close() }
  } catch (error) {
    await gone(aside)
    throw error
  }
  return aside
}

/** Writes all of `bytes` as the file `path`. A link of that name is replaced: what it leads to is not written. */
export async function writeWhole(path, bytes) {
  const aside = await writeAside(path, bytes)
  try { await rename(aside, path) } catch (error) { await gone(aside); throw error }
}

/** Gives the file at `from` the name `to`, which nothing may have yet (EEXIST). A rename alone would go over what has it. */
export async function renameNew(from, to) {
  await (await open(to, 'wx')).close()
  try { await rename(from, to) } catch (error) {
    await gone(to)
    throw error
  }
}

const FULL = ['ENOSPC', 'EDQUOT']
const DENIED = ['EACCES', 'EPERM', 'EROFS', 'EBUSY']

/** What a person can do something about when a file could not be written: { why: 'full' | 'denied' | 'other', text }. */
export function writeTrouble(error) {
  if (FULL.includes(error.code)) return { why: 'full', text: `there is no room left on the disk (${error.code})` }
  if (DENIED.includes(error.code)) return { why: 'denied', text: `Studio may not write there, or another program has the file open (${error.code})` }
  return { why: 'other', text: error.message }
}
