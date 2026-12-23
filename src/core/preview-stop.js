// A command-line preview runs until it is stopped. An agent that starts it in the background, in a
// run that has to end (claude -p, codex exec), needs a way to stop it by name, so the running
// preview leaves a note of its process and address in the project's .mpstudio/ folder, and
// `preview <dir> --stop` ends the process that note names.
import { lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Not rmSync: on Windows, Node 25.2.1 ends the whole process for a path with other letters than ASCII in it.
const remove = (file) => { try { unlinkSync(file) } catch (e) { if (e.code !== 'ENOENT') throw e } }

const NOTE = 'preview.json'
const STOP_WAIT_MS = 5000

const folderOf = (projectDir) => join(projectDir, '.mpstudio')

/** Writes the note; returns its path, or null when it could not be written (the preview runs anyway). */
export function notePreview(projectDir, { pid = process.pid, url }) {
  const folder = folderOf(projectDir)
  try {
    const info = (() => { try { return lstatSync(folder) } catch (error) { if (error.code === 'ENOENT') return null; throw error } })()
    // A link here would put the note outside the project.
    if (info && (info.isSymbolicLink() || !info.isDirectory())) return null
    if (!info) mkdirSync(folder)
    const file = join(folder, NOTE)
    writeFileSync(file, `${JSON.stringify({ pid, url })}\n`, { mode: 0o600 })
    return file
  } catch {
    return null
  }
}

/** Removes the note if it still names this process. */
export function forgetPreview(projectDir, pid = process.pid) {
  const file = join(folderOf(projectDir), NOTE)
  try {
    if (JSON.parse(readFileSync(file, 'utf8')).pid === pid) remove(file)
  } catch {
    // No note, or not one of ours: nothing to remove.
  }
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

const answers = (url) => fetch(url, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false)

/**
 * Stops the preview the note names. A note whose process is gone or whose address no longer
 * answers is stale (the process number may belong to another program by now) and is only removed.
 * Resolves to { stopped: boolean }.
 */
export async function stopPreview(projectDir) {
  const file = join(folderOf(projectDir), NOTE)
  let note
  try { note = JSON.parse(readFileSync(file, 'utf8')) } catch { return { stopped: false } }
  const { pid, url } = note ?? {}
  const valid = Number.isSafeInteger(pid) && pid > 0 && typeof url === 'string' && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)
  if (!valid || pid === process.pid || !alive(pid) || !(await answers(url))) {
    remove(file)
    return { stopped: false }
  }
  process.kill(pid, 'SIGTERM')
  const until = Date.now() + STOP_WAIT_MS
  while (alive(pid) && Date.now() < until) await new Promise((ok) => setTimeout(ok, 100))
  remove(file)
  return { stopped: true }
}
