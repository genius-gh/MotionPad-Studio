// The preview's MotionPad.storage: what a game saves while it runs in the preview is kept in the
// person's state folder on this computer, one file per game id, never in the project and never
// sent anywhere. The limits are the ones a host app keeps (contract proposal, saved data).
import { lstat, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { readRegularFile } from './confine.js'
import { checkStateFolder, replaceFile, stateFolder } from './history.js'
import { withLock } from './lockfile.js'
import { GAME_ID } from './spec.js'

export const SAVES_ROUTE = '/__motionpad/storage'
export const SAVE_LIMITS = Object.freeze({ keyChars: 64, valueBytes: 65536, totalBytes: 1024 * 1024, keys: 256 })
// A value's JSON text travels as a string inside the request; escaping at most doubles it.
export const MAX_REQUEST_BYTES = 4 * SAVE_LIMITS.valueBytes + 4096
const SAVES_FORMAT = 'mpstudio-preview-saves'
const SAVES_VERSION = 1
// 1 MiB of keys and JSON text, stored as escaped strings with the file's own JSON around them.
const MAX_FILE_BYTES = 8 * 1024 * 1024
const KEY = /^[A-Za-z0-9_.-]{1,64}$/
const OPS = ['get', 'set', 'remove', 'keys', 'clear']

const bytes = (text) => Buffer.byteLength(text, 'utf8')
const isJsonText = (text) => {
  try { JSON.parse(text); return true } catch { return false }
}
const validValue = (v) => typeof v === 'string' && bytes(v) <= SAVE_LIMITS.valueBytes && isJsonText(v)

export const savesFile = (id, folder) => join(folder, `${id}.saves.json`)

/** The game's saved data as a Map key -> JSON text; an absent file is empty. A damaged file throws: it is never overwritten silently. */
async function readSaves(id, path) {
  const read = await readRegularFile(path, { maxBytes: MAX_FILE_BYTES })
  if (read === null) {
    const there = await lstat(path).then(() => true, (error) => { if (error.code === 'ENOENT') return false; throw error })
    if (there) throw new Error(`${path} is not a readable saves file`)
    return new Map()
  }
  const o = JSON.parse(read.bytes.toString('utf8'))
  if (o?.format !== SAVES_FORMAT || o.version !== SAVES_VERSION || o.game !== id || o.data === null || typeof o.data !== 'object' || Array.isArray(o.data)) {
    throw new Error(`${path} is not a saves file of ${id}`)
  }
  const data = new Map(Object.entries(o.data))
  for (const [key, value] of data) if (!KEY.test(key) || !validValue(value)) throw new Error(`${path} holds an entry that is not valid`)
  return data
}

const usedBytes = (data) => {
  let n = 0
  for (const [key, value] of data) n += bytes(key) + bytes(value)
  return n
}

/** Where the saves of the game live, after the same checks as the export history's folder. */
async function savesPath(id, { folder, keyFolder, projectDir, create = false }) {
  if (!GAME_ID.test(id)) throw new Error('bad game id')
  const dir = stateFolder(folder, keyFolder)
  await checkStateFolder(dir, projectDir)
  if (create) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await checkStateFolder(dir, projectDir)
  }
  return savesFile(id, dir)
}

/**
 * Answers one request a page posted, as a storageResult. Returns null for a request that is not
 * a storage request at all (the server answers 400). The key and value are checked again here:
 * the page, not only the runtime, can post to the route.
 */
export async function answerStorage(id, m, options = {}) {
  if (m === null || typeof m !== 'object' || Array.isArray(m) || m.t !== 'storage' || !OPS.includes(m.op)) return null
  if (!Number.isSafeInteger(m.id) || m.id < 1) return null
  const withKey = m.op === 'get' || m.op === 'set' || m.op === 'remove'
  if (withKey !== ('key' in m) || (m.op === 'set') !== ('value' in m)) return null
  const fail = (error) => ({ t: 'storageResult', id: m.id, ok: false, error })
  if (withKey && (typeof m.key !== 'string' || !KEY.test(m.key))) return fail('InvalidKey')
  if (m.op === 'set' && !validValue(m.value)) return fail('InvalidValue')
  const ok = (extra = {}) => ({ t: 'storageResult', id: m.id, ok: true, ...extra })
  try {
    const path = await savesPath(id, { ...options, create: m.op !== 'get' && m.op !== 'keys' })
    if (m.op === 'get') {
      const data = await readSaves(id, path)
      return data.has(m.key) ? ok({ value: data.get(m.key) }) : ok()
    }
    if (m.op === 'keys') return ok({ keys: [...(await readSaves(id, path)).keys()] })
    if (m.op === 'clear') {
      await withLock(path, () => rm(path, { force: true }))
      return ok()
    }
    return await withLock(path, async () => {
      const data = await readSaves(id, path)
      if (m.op === 'remove') {
        if (!data.delete(m.key)) return ok()
      } else {
        data.set(m.key, m.value)
        if (data.size > SAVE_LIMITS.keys || usedBytes(data) > SAVE_LIMITS.totalBytes) return fail('QuotaExceeded')
      }
      await replaceFile(path, `${JSON.stringify({ format: SAVES_FORMAT, version: SAVES_VERSION, game: id, data: Object.fromEntries(data) })}\n`)
      return ok()
    })
  } catch {
    return fail('Failed')
  }
}

/** Removes the game's preview saves. Returns { removed: true } when there was a file. */
export async function clearSaves(id, options = {}) {
  const path = await savesPath(id, options)
  if (!(await lstat(path).then(() => true, () => false))) return { removed: false, file: path }
  await withLock(path, () => rm(path, { force: true }))
  return { removed: true, file: path }
}
