// A short-lived lock next to a file two Studio processes might both rewrite. The lock file holds a
// random owner token written when it is created. While the work runs, the holder refreshes the
// file's mtime, so a long operation is never judged abandoned. Only a lock whose mtime is older
// than LOCK_STALE_MS can be broken, by one waiter at a time, and only if it still holds the token
// that waiter judged. The holder removes the lock only if it still holds its own token.
import { randomBytes } from 'node:crypto'
import { open, readFile, rm, stat, utimes } from 'node:fs/promises'

// A crashed holder's lock becomes breakable after 10 s; a waiter waits 15 s, so it outlasts that.
export const LOCK_STALE_MS = 10000
export const LOCK_WAIT_MS = 15000

const sleep = (ms) => new Promise(ok => setTimeout(ok, ms))
// On Windows a file another process just deleted stays "delete pending" while a handle is open, and creating or
// removing it then fails with EPERM, EACCES or EBUSY instead of EEXIST: that is contention to wait out, not a failure.
const CONTENDED = process.platform === 'win32' ? new Set(['EEXIST', 'EPERM', 'EACCES', 'EBUSY']) : new Set(['EEXIST'])
const tokenOf = (lock) => readFile(lock, 'utf8').catch(() => null)

// One waiter at a time judges and breaks; a second guard file keeps two breakers from removing
// each other's fresh lock. A guard left by a crashed breaker is itself dropped when it is stale.
async function breakStale(lock, staleMs, judged) {
  const guard = `${lock}.break`
  try {
    await (await open(guard, 'wx', 0o600)).close()
  } catch (error) {
    if (!CONTENDED.has(error.code)) throw error
    const age = await stat(guard).then(s => Date.now() - s.mtimeMs, () => null)
    if (age !== null && age > staleMs) await rm(guard, { force: true }).catch((e) => { if (!CONTENDED.has(e.code)) throw e })
    return
  }
  try {
    const st = await stat(lock).catch(() => null)
    if (st && Date.now() - st.mtimeMs > staleMs && (await tokenOf(lock)) === judged) await rm(lock, { force: true }).catch((e) => { if (!CONTENDED.has(e.code)) throw e })
  } finally {
    await rm(guard, { force: true }).catch(() => {})
  }
}

/**
 * Runs `work` while holding `${path}.lock`. `onNote(text)` receives a problem that does not
 * make the work fail (the lock could not be removed afterwards).
 */
export async function withLock(path, work, { staleMs = LOCK_STALE_MS, waitMs = LOCK_WAIT_MS, onNote = () => {} } = {}) {
  const lock = `${path}.lock`
  const token = randomBytes(16).toString('hex')
  const until = Date.now() + waitMs
  for (;;) {
    try {
      const handle = await open(lock, 'wx', 0o600)
      try {
        await handle.writeFile(token)
      } catch (error) {
        await handle.close()
        await rm(lock, { force: true }).catch(() => {})
        throw error
      }
      await handle.close()
      break
    } catch (error) {
      if (!CONTENDED.has(error.code)) throw error
      const age = await stat(lock).then(s => Date.now() - s.mtimeMs, () => null)
      if (age !== null && age > staleMs) { await breakStale(lock, staleMs, await tokenOf(lock)); continue }
      if (Date.now() > until) throw new Error(`another mpstudio is updating ${path} (remove ${lock} if no other mpstudio is running)`)
      await sleep(25 + Math.random() * 50)
    }
  }
  const beat = setInterval(async () => {
    if ((await tokenOf(lock)) !== token) return
    const now = new Date()
    await utimes(lock, now, now).catch(() => {})
  }, Math.max(20, Math.floor(staleMs / 4)))
  beat.unref()
  let result
  try {
    result = await work()
  } finally {
    clearInterval(beat)
    await release(lock, token, onNote)
  }
  return result
}

async function release(lock, token, onNote) {
  try {
    if ((await tokenOf(lock)) !== token) return
    await rm(lock)
  } catch (error) {
    if (error?.code === 'ENOENT') return
    onNote(`the lock file ${lock} could not be removed (${error?.code ?? 'error'}); the work itself finished; delete that file if no other mpstudio is running`)
  }
}
